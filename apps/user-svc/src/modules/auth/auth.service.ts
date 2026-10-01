import {
  Injectable,
  ConflictException,
  UnauthorizedException,
  ForbiddenException,
  InternalServerErrorException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import { hash, verify } from '@node-rs/argon2';
import * as crypto from 'crypto';
import Redis from 'ioredis';
import { User } from '../users/entities/user.entity';
import { OAuthAccount } from './entities/oauth-account.entity';
import { RefreshToken } from './entities/refresh-token.entity';
import { EmailVerificationToken } from './entities/email-verification-token.entity';
import { Role } from './entities/role.entity';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';

const ADMIN_ROLES = ['admin', 'content_manager'];
// Chưa có dịch vụ gửi mail: mặc định kích hoạt tài khoản ngay khi đăng ký. Trước đây tài khoản mới kẹt ở
// pending_verify (email không bao giờ được gửi) nên không đăng nhập được. Có mail thì đặt biến này = true.
const EMAIL_VERIFICATION_REQUIRED =
  process.env.EMAIL_VERIFICATION_REQUIRED === 'true';
const GRACE_PERIOD_SECONDS = parseInt(
  process.env.REFRESH_TOKEN_GRACE_PERIOD_SECONDS ?? '10',
  10,
);

@Injectable()
export class AuthService {
  private redis: Redis;

  constructor(
    @InjectRepository(User) private userRepo: Repository<User>,
    @InjectRepository(OAuthAccount) private oauthRepo: Repository<OAuthAccount>,
    @InjectRepository(RefreshToken)
    private refreshRepo: Repository<RefreshToken>,
    @InjectRepository(EmailVerificationToken)
    private verifyRepo: Repository<EmailVerificationToken>,
    @InjectRepository(Role) private roleRepo: Repository<Role>,
    private jwtService: JwtService,
  ) {
    this.redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379');
  }

  // ─────────────── REGISTER ───────────────

  async register(dto: RegisterDto) {
    if (dto.password !== dto.confirmPassword) {
      throw new ConflictException('Mật khẩu xác nhận không khớp');
    }

    // Email cooldown — chống email bombing
    const cooldownKey = `mail-cooldown:${dto.email}`;
    if (EMAIL_VERIFICATION_REQUIRED && (await this.redis.get(cooldownKey))) {
      throw new ConflictException(
        'Vui lòng đợi trước khi gửi lại email xác minh',
      );
    }

    const existing = await this.userRepo.findOne({
      where: [{ username: dto.username }, { email: dto.email }],
    });
    if (existing) {
      throw new ConflictException('username hoặc email đã được sử dụng');
    }

    const passwordHash = await hash(dto.password);

    // Gán role student mặc định (tự khởi tạo nếu chưa có)
    let studentRole = await this.roleRepo.findOne({
      where: { name: 'student' },
    });
    if (!studentRole) {
      studentRole = await this.roleRepo.save(
        this.roleRepo.create({ name: 'student' }),
      );
    }

    const user = await this.userRepo.save(
      this.userRepo.create({
        username: dto.username,
        email: dto.email,
        fullName: dto.fullName,
        passwordHash,
        status: EMAIL_VERIFICATION_REQUIRED ? 'pending_verify' : 'active',
        roles: [studentRole],
      }),
    );

    if (!EMAIL_VERIFICATION_REQUIRED) {
      return { message: 'Đăng ký thành công, bạn có thể đăng nhập ngay' };
    }

    // Sinh verification token
    const rawToken = crypto.randomBytes(32).toString('hex');
    await this.verifyRepo.save(
      this.verifyRepo.create({
        userId: user.id,
        tokenHash: this.sha256(rawToken),
        expiresAt: this.addHours(
          new Date(),
          parseInt(process.env.EMAIL_VERIFICATION_EXPIRES_IN_HOURS ?? '24', 10),
        ),
      }),
    );

    // Đặt cooldown
    await this.redis.set(
      cooldownKey,
      '1',
      'EX',
      parseInt(process.env.EMAIL_COOLDOWN_SECONDS ?? '60', 10),
    );

    // TODO Phase mail: gọi mailService.sendVerificationEmail(user.email, rawToken)
    // Trong dev: log token để test
    console.log(`[DEV] Verify email token for ${user.email}: ${rawToken}`);

    return { message: 'Vui lòng kiểm tra email để xác minh tài khoản' };
  }

  async verifyEmail(rawToken: string) {
    const record = await this.verifyRepo.findOne({
      where: { tokenHash: this.sha256(rawToken) },
    });
    if (!record || record.expiresAt < new Date()) {
      throw new UnauthorizedException(
        'Link xác minh không hợp lệ hoặc đã hết hạn',
      );
    }
    await this.userRepo.update({ id: record.userId }, { status: 'active' });
    await this.verifyRepo.delete({ id: record.id });
    return { verified: true };
  }

  // ─────────────── LOGIN ───────────────

  async login(dto: LoginDto) {
    const isEmail = dto.usernameOrEmail.includes('@');
    const user = await this.userRepo.findOne({
      where: isEmail
        ? { email: dto.usernameOrEmail }
        : { username: dto.usernameOrEmail },
      relations: { roles: true },
    });

    // Dùng chung thông báo lỗi → chống user-enumeration
    if (!user || user.status === 'banned') {
      throw new UnauthorizedException('Sai thông tin đăng nhập');
    }
    if (EMAIL_VERIFICATION_REQUIRED && user.status === 'pending_verify') {
      throw new ForbiddenException(
        'Vui lòng xác minh email trước khi đăng nhập',
      );
    }
    if (!user.passwordHash) {
      throw new UnauthorizedException(
        'Tài khoản này đăng nhập bằng Google, vui lòng dùng nút "Đăng nhập với Google"',
      );
    }

    const passwordOk = await verify(user.passwordHash, dto.password);
    if (!passwordOk) {
      throw new UnauthorizedException('Sai thông tin đăng nhập');
    }

    const roleNames = user.roles.map((r) => r.name);

    // Phòng thủ backend: chặn student truy cập admin portal
    if (
      dto.portal === 'admin' &&
      !roleNames.some((r) => ADMIN_ROLES.includes(r))
    ) {
      throw new ForbiddenException(
        'Tài khoản của bạn không có quyền truy cập trang quản trị',
      );
    }

    return this.issueTokenPair(user, roleNames, dto.rememberMe);
  }

  // ─────────────── GOOGLE OAUTH ───────────────

  async loginWithGoogleProfile(profile: {
    providerUid: string;
    email: string;
    fullName: string;
    avatarUrl?: string;
  }) {
    // Tìm liên kết OAuth đã có
    let link = await this.oauthRepo.findOne({
      where: { provider: 'google', providerUid: profile.providerUid },
      relations: { user: { roles: true } },
    });

    let user: User;

    if (link) {
      user = link.user;
    } else {
      // Tìm user local theo email (tự động liên kết)
      const existingUser = await this.userRepo.findOne({
        where: { email: profile.email },
        relations: { roles: true },
      });

      if (existingUser) {
        user = existingUser;
      } else {
        // Tạo user mới với role student mặc định
        let studentRole = await this.roleRepo.findOne({
          where: { name: 'student' },
        });
        if (!studentRole) {
          studentRole = await this.roleRepo.save(
            this.roleRepo.create({ name: 'student' }),
          );
        }
        user = await this.userRepo.save(
          this.userRepo.create({
            username: await this.generateUniqueUsername(profile.email),
            email: profile.email,
            fullName: profile.fullName,
            avatarUrl: profile.avatarUrl,
            passwordHash: null,
            status: 'active',
            roles: [studentRole],
          }),
        );
      }

      // Tạo liên kết OAuth
      await this.oauthRepo.save(
        this.oauthRepo.create({
          userId: user.id,
          provider: 'google',
          providerUid: profile.providerUid,
          providerEmail: profile.email,
        }),
      );
    }

    if (user.status === 'banned') {
      throw new UnauthorizedException('Tài khoản đã bị khóa');
    }

    const roleNames = (user.roles ?? []).map((r) => r.name);
    return this.issueTokenPair(user, roleNames);
  }

  // ─────────────── REFRESH TOKEN (Grace Period) ───────────────

  async refresh(rawRefreshToken: string) {
    if (!rawRefreshToken) {
      throw new UnauthorizedException('Refresh token không được để trống');
    }

    const tokenHash = this.sha256(rawRefreshToken);
    const record = await this.refreshRepo.findOne({
      where: { tokenHash },
      relations: { user: { roles: true } },
    });

    if (!record) {
      throw new UnauthorizedException('Refresh token không hợp lệ');
    }

    // Trong grace period — request trùng lặp (concurrent tabs)
    if (record.usedAt) {
      const secondsSinceUsed = (Date.now() - record.usedAt.getTime()) / 1000;

      if (
        secondsSinceUsed <= GRACE_PERIOD_SECONDS &&
        record.replacedByTokenHash
      ) {
        // Trả lại access_token mới nhưng KHÔNG thay đổi refresh_token cookie
        // (gateway sẽ biết rawRefreshToken === null → giữ nguyên cookie cũ)
        const newRecord = await this.refreshRepo.findOne({
          where: { tokenHash: record.replacedByTokenHash },
        });
        if (newRecord) {
          const roleNames = record.user.roles.map((r) => r.name);
          const accessToken = this.signAccessToken(record.user, roleNames);
          return {
            accessToken,
            rawRefreshToken: null, // gateway signal: đừng ghi đè refresh_token cookie
            expiresAt: newRecord.expiresAt,
            user: this.toPublicUser(record.user, roleNames),
          };
        }
      }

      // Ngoài grace period → có thể là replay attack → vô hiệu hoá toàn bộ session
      await this.refreshRepo.delete({ userId: record.userId });
      throw new UnauthorizedException(
        'Phiên đăng nhập không hợp lệ, vui lòng đăng nhập lại',
      );
    }

    if (record.expiresAt < new Date()) {
      throw new UnauthorizedException('Refresh token đã hết hạn');
    }

    const roleNames = record.user.roles.map((r) => r.name);
    const result = await this.issueTokenPair(record.user, roleNames);

    // Đánh dấu token cũ đã dùng (giữ lại trong GRACE_PERIOD để handle race condition)
    record.usedAt = new Date();
    record.replacedByTokenHash = this.sha256(result.rawRefreshToken!);
    await this.refreshRepo.save(record);

    return result;
  }

  // ─────────────── LOGOUT ───────────────

  async logout(rawRefreshToken: string) {
    if (rawRefreshToken) {
      await this.refreshRepo.delete({
        tokenHash: this.sha256(rawRefreshToken),
      });
    }
    return { success: true };
  }

  // ─────────────── HELPERS ───────────────

  private async issueTokenPair(
    user: User,
    roleNames: string[],
    rememberMe = false,
  ) {
    const accessToken = this.signAccessToken(user, roleNames);
    const rawRefreshToken = crypto.randomBytes(48).toString('hex');
    const days = rememberMe
      ? 30
      : parseInt(process.env.REFRESH_TOKEN_EXPIRES_IN_DAYS ?? '7', 10);
    const expiresAt = this.addDays(new Date(), days);

    const refreshTokenEntity = new RefreshToken();
    refreshTokenEntity.user = user;
    refreshTokenEntity.userId = user.id;
    refreshTokenEntity.tokenHash = this.sha256(rawRefreshToken);
    refreshTokenEntity.expiresAt = expiresAt;

    await this.refreshRepo.save(refreshTokenEntity);

    return {
      accessToken,
      rawRefreshToken,
      expiresAt,
      user: this.toPublicUser(user, roleNames),
    };
  }

  private signAccessToken(user: User, roleNames: string[]) {
    return this.jwtService.sign({
      sub: user.id,
      username: user.username,
      email: user.email,
      fullName: user.fullName,
      roles: roleNames,
    });
  }

  private toPublicUser(user: User, roleNames: string[]) {
    return {
      id: user.id,
      username: user.username,
      fullName: user.fullName,
      roles: roleNames,
    };
  }

  private sha256(raw: string): string {
    return crypto.createHash('sha256').update(raw).digest('hex');
  }

  private addHours(d: Date, h: number): Date {
    const r = new Date(d);
    r.setHours(r.getHours() + h);
    return r;
  }

  private addDays(d: Date, n: number): Date {
    const r = new Date(d);
    r.setDate(r.getDate() + n);
    return r;
  }

  private async generateUniqueUsername(email: string): Promise<string> {
    const base =
      email
        .split('@')[0]
        .replace(/[^a-zA-Z0-9_]/g, '')
        .slice(0, 40) || 'user';
    let candidate = base;
    let suffix = 0;
    while (await this.userRepo.findOne({ where: { username: candidate } })) {
      suffix += 1;
      candidate = `${base}${suffix}`;
    }
    return candidate;
  }
}
