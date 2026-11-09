import {
  BadRequestException,
  Injectable,
  ConflictException,
  UnauthorizedException,
  ForbiddenException,
  Logger,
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
import { PasswordResetToken } from './entities/password-reset-token.entity';
import { Role } from './entities/role.entity';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { MailService } from '../mail/mail.service';
import { LIMITS, RateLimitService } from './rate-limit.service';
import { PermissionsService } from './permissions.service';

// true: tài khoản mới chờ xác minh email (gửi qua Gmail, cấu hình MAIL_* trong .env).
// false: kích hoạt ngay khi đăng ký — dùng khi chưa cấu hình mail, để người dùng mới không bị kẹt ở pending_verify.
const EMAIL_VERIFICATION_REQUIRED =
  process.env.EMAIL_VERIFICATION_REQUIRED === 'true';
const GRACE_PERIOD_SECONDS = parseInt(
  process.env.REFRESH_TOKEN_GRACE_PERIOD_SECONDS ?? '10',
  10,
);

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private redis: Redis;

  constructor(
    @InjectRepository(User) private userRepo: Repository<User>,
    @InjectRepository(OAuthAccount) private oauthRepo: Repository<OAuthAccount>,
    @InjectRepository(RefreshToken)
    private refreshRepo: Repository<RefreshToken>,
    @InjectRepository(EmailVerificationToken)
    private verifyRepo: Repository<EmailVerificationToken>,
    @InjectRepository(PasswordResetToken)
    private resetRepo: Repository<PasswordResetToken>,
    @InjectRepository(Role) private roleRepo: Repository<Role>,
    private jwtService: JwtService,
    private mailService: MailService,
    private rateLimit: RateLimitService,
    private permissions: PermissionsService,
  ) {
    this.redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379');
  }

  // ─────────────── REGISTER ───────────────

  async register(dto: RegisterDto, ip = 'unknown') {
    await this.rateLimit.consume(`register:ip:${ip}`, ...LIMITS.registerPerIp);
    if (dto.password !== dto.confirmPassword) {
      throw new ConflictException('Mật khẩu xác nhận không khớp');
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

    await this.sendVerification(user);
    return {
      message:
        'Đăng ký thành công. Vui lòng kiểm tra email để xác minh tài khoản',
    };
  }

  /**
   * Gửi lại mail xác minh. Luôn trả cùng một thông báo dù email có tồn tại hay không (chống dò tài khoản).
   */
  async resendVerification(email: string, ip = 'unknown') {
    const message =
      'Nếu email đã đăng ký và chưa xác minh, chúng tôi đã gửi lại link xác minh';
    await this.rateLimit.consume(`mail:ip:${ip}`, ...LIMITS.mailPerIp);
    if (!EMAIL_VERIFICATION_REQUIRED || !email) return { message };

    const cooldownKey = `mail-cooldown:${email}`;
    if (await this.redis.get(cooldownKey)) {
      throw new ConflictException(
        'Vui lòng đợi một chút trước khi gửi lại email xác minh',
      );
    }
    const user = await this.userRepo.findOne({ where: { email } });
    if (user?.status === 'pending_verify') {
      await this.sendVerification(user);
    }
    return { message };
  }

  /** Sinh token mới (xóa token cũ của user), gửi mail chứa link xác minh, đặt cooldown chống spam mail */
  private async sendVerification(user: User) {
    const rawToken = crypto.randomBytes(32).toString('hex');
    await this.verifyRepo.delete({ userId: user.id });
    await this.verifyRepo.save(
      this.verifyRepo.create({
        userId: user.id,
        tokenHash: this.sha256(rawToken),
        expiresAt: this.addHours(
          new Date(),
          parseInt(process.env.EMAIL_VERIFICATION_EXPIRES_IN_HOURS ?? '2', 10),
        ),
      }),
    );

    await this.redis.set(
      `mail-cooldown:${user.email}`,
      '1',
      'EX',
      parseInt(process.env.EMAIL_COOLDOWN_SECONDS ?? '60', 10),
    );

    // Link mở trang /verify-email của web-client; xác minh chỉ xảy ra khi người dùng bấm nút trên trang
    const baseUrl = (process.env.APP_PUBLIC_URL ?? 'http://localhost').replace(
      /\/+$/,
      '',
    );
    const link = `${baseUrl}/verify-email?token=${rawToken}`;
    try {
      await this.mailService.sendVerificationEmail(
        user.email,
        user.fullName,
        link,
      );
    } catch (err) {
      // Không chặn đăng ký vì lỗi SMTP: người dùng bấm "Gửi lại email xác minh" ở trang đăng nhập
      this.logger.error(
        `Gửi mail xác minh tới ${user.email} thất bại: ${(err as Error).message}`,
      );
    }
  }

  /**
   * Xác minh email rồi đăng nhập luôn (trả cặp token như login, gateway đặt cookie).
   * Gọi bằng POST từ trang /verify-email khi người dùng bấm nút "Xác nhận email" — không xác minh bằng GET,
   * vì trình quét link của hộp thư sẽ mở link trước và nhận luôn phiên đăng nhập.
   * Chỉ cấp phiên cho tài khoản đang chờ xác minh; token dùng một lần.
   */
  async verifyEmail(rawToken: string, ip = 'unknown') {
    await this.rateLimit.consume(`token:ip:${ip}`, ...LIMITS.tokenPerIp);
    const record = rawToken
      ? await this.verifyRepo.findOne({
          where: { tokenHash: this.sha256(rawToken) },
        })
      : null;
    if (!record || record.expiresAt < new Date()) {
      throw new UnauthorizedException(
        'Link xác minh không hợp lệ hoặc đã hết hạn',
      );
    }
    await this.verifyRepo.delete({ userId: record.userId });

    const user = await this.userRepo.findOne({
      where: { id: record.userId },
      relations: { roles: true },
    });
    if (!user || user.status === 'banned') {
      throw new UnauthorizedException(
        'Tài khoản không tồn tại hoặc đã bị khóa',
      );
    }
    if (user.status !== 'pending_verify') {
      throw new ConflictException('Email đã được xác minh, vui lòng đăng nhập');
    }

    user.status = 'active';
    await this.userRepo.update({ id: user.id }, { status: 'active' });
    return this.issueTokenPair(
      user,
      (user.roles ?? []).map((r) => r.name),
    );
  }

  // ─────────────── LOGIN ───────────────

  async login(dto: LoginDto, ip = 'unknown') {
    // NFR-9: giới hạn theo IP (mọi lần thử) và theo tài khoản (chỉ lần sai, đúng thì xóa đếm)
    const failKey = `login:fail:${dto.usernameOrEmail.trim().toLowerCase()}`;
    await this.rateLimit.consume(`login:ip:${ip}`, ...LIMITS.loginPerIp);
    await this.rateLimit.check(failKey, LIMITS.loginFailPerAccount[0]);
    const fail = async (message: string): Promise<never> => {
      await this.rateLimit.consume(
        failKey,
        Infinity,
        LIMITS.loginFailPerAccount[1],
      );
      throw new UnauthorizedException(message);
    };

    const isEmail = dto.usernameOrEmail.includes('@');
    const user = await this.userRepo.findOne({
      where: isEmail
        ? { email: dto.usernameOrEmail }
        : { username: dto.usernameOrEmail },
      relations: { roles: true },
    });

    // Dùng chung thông báo lỗi → chống user-enumeration
    if (!user || user.status === 'banned') {
      return fail('Sai thông tin đăng nhập');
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
      return fail('Sai thông tin đăng nhập');
    }
    await this.rateLimit.reset(failKey);

    const roleNames = user.roles.map((r) => r.name);
    const permissions = await this.permissions.forRoles(roleNames);

    // FR-5, phòng thủ backend: vai trò không có quyền admin.portal (mặc định: student) không vào cổng quản trị
    if (dto.portal === 'admin' && !permissions.includes('admin.portal')) {
      throw new ForbiddenException(
        'Tài khoản của bạn không có quyền truy cập trang quản trị',
      );
    }

    return this.issueTokenPair(user, roleNames, dto.rememberMe, permissions);
  }

  // ─────────────── QUÊN MẬT KHẨU ───────────────

  /**
   * Gửi link đặt lại mật khẩu. Luôn trả cùng một thông báo dù email có tồn tại hay không (chống dò tài khoản).
   * Tài khoản chỉ đăng nhập Google (chưa có mật khẩu) cũng nhận được link: đặt xong thì đăng nhập được bằng mật khẩu.
   */
  async forgotPassword(email: string, ip = 'unknown') {
    const message =
      'Nếu email đã đăng ký, chúng tôi đã gửi link đặt lại mật khẩu. Hãy kiểm tra hộp thư (cả thư mục Spam).';
    await this.rateLimit.consume(`mail:ip:${ip}`, ...LIMITS.mailPerIp);

    const cooldownKey = `reset-cooldown:${email}`;
    if (await this.redis.get(cooldownKey)) {
      throw new ConflictException(
        'Vui lòng đợi một chút trước khi yêu cầu gửi lại email',
      );
    }
    const user = await this.userRepo.findOne({ where: { email } });
    if (!user || user.status === 'banned') return { message };

    const rawToken = crypto.randomBytes(32).toString('hex');
    const minutes = parseInt(
      process.env.PASSWORD_RESET_EXPIRES_IN_MINUTES ?? '30',
      10,
    );
    await this.resetRepo.delete({ userId: user.id });
    await this.resetRepo.save(
      this.resetRepo.create({
        userId: user.id,
        tokenHash: this.sha256(rawToken),
        expiresAt: new Date(Date.now() + minutes * 60_000),
      }),
    );
    await this.redis.set(
      cooldownKey,
      '1',
      'EX',
      parseInt(process.env.EMAIL_COOLDOWN_SECONDS ?? '60', 10),
    );

    const baseUrl = (process.env.APP_PUBLIC_URL ?? 'http://localhost').replace(
      /\/+$/,
      '',
    );
    const link = `${baseUrl}/reset-password?token=${rawToken}`;
    try {
      await this.mailService.sendPasswordResetEmail(
        user.email,
        user.fullName,
        link,
        minutes,
      );
    } catch (err) {
      this.logger.error(
        `Gửi mail đặt lại mật khẩu tới ${user.email} thất bại: ${(err as Error).message}`,
      );
    }
    return { message };
  }

  /**
   * Đặt mật khẩu mới bằng token trong mail. Token dùng một lần; đổi xong thì thu hồi mọi phiên đăng nhập
   * (refresh token) của tài khoản, kẻ đang giữ phiên cũ bị đăng xuất. Mở link trong mail cũng chứng minh
   * sở hữu email, nên tài khoản đang chờ xác minh được kích hoạt luôn.
   */
  async resetPassword(dto: ResetPasswordDto, ip = 'unknown') {
    await this.rateLimit.consume(`token:ip:${ip}`, ...LIMITS.tokenPerIp);
    if (dto.password !== dto.confirmPassword) {
      throw new ConflictException('Mật khẩu xác nhận không khớp');
    }
    const record = await this.resetRepo.findOne({
      where: { tokenHash: this.sha256(dto.token) },
    });
    if (!record || record.expiresAt < new Date()) {
      throw new UnauthorizedException(
        'Link đặt lại mật khẩu không hợp lệ hoặc đã hết hạn',
      );
    }
    const user = await this.userRepo.findOne({ where: { id: record.userId } });
    if (!user || user.status === 'banned') {
      throw new UnauthorizedException(
        'Tài khoản không tồn tại hoặc đã bị khóa',
      );
    }

    await this.resetRepo.delete({ userId: user.id });
    await this.userRepo.update(
      { id: user.id },
      {
        passwordHash: await hash(dto.password),
        ...(user.status === 'pending_verify' ? { status: 'active' } : {}),
      },
    );
    await this.refreshRepo.delete({ userId: user.id });
    await this.rateLimit.reset(`login:fail:${user.email.toLowerCase()}`);
    await this.rateLimit.reset(`login:fail:${user.username.toLowerCase()}`);
    this.logger.log(`User ${user.id} đã đặt lại mật khẩu`);
    return { message: 'Đã đặt mật khẩu mới. Bạn có thể đăng nhập ngay.' };
  }

  // ─────────────── ĐỔI MẬT KHẨU (đang đăng nhập) ───────────────

  /**
   * Đổi mật khẩu khi đang đăng nhập. Có mật khẩu thì phải nhập đúng mật khẩu hiện tại (sai 5 lần → khóa 15 phút,
   * chống kẻ cầm được phiên dò mật khẩu); tài khoản chỉ đăng nhập Google thì đặt mật khẩu lần đầu, không cần.
   * Sai mật khẩu hiện tại trả 400 (không phải 401: web-client gặp 401 sẽ làm mới phiên / đăng xuất).
   * Xong: thu hồi mọi phiên cũ rồi cấp cặp token mới → thiết bị đang dùng vẫn đăng nhập, thiết bị khác bị đăng xuất.
   */
  async changePassword(dto: ChangePasswordDto) {
    const failKey = `pwchange:fail:${dto.userId}`;
    await this.rateLimit.check(failKey, LIMITS.loginFailPerAccount[0]);
    if (dto.newPassword !== dto.confirmPassword) {
      throw new BadRequestException('Mật khẩu nhập lại không khớp');
    }
    const user = await this.userRepo.findOne({
      where: { id: dto.userId },
      relations: { roles: true },
    });
    if (!user || user.status === 'banned') {
      throw new UnauthorizedException(
        'Tài khoản không tồn tại hoặc đã bị khóa',
      );
    }
    if (user.passwordHash) {
      if (
        !dto.currentPassword ||
        !(await verify(user.passwordHash, dto.currentPassword))
      ) {
        await this.rateLimit.consume(
          failKey,
          Infinity,
          LIMITS.loginFailPerAccount[1],
        );
        throw new BadRequestException('Mật khẩu hiện tại không đúng');
      }
      if (dto.currentPassword === dto.newPassword) {
        throw new BadRequestException(
          'Mật khẩu mới phải khác mật khẩu hiện tại',
        );
      }
    }

    await this.userRepo.update(
      { id: user.id },
      { passwordHash: await hash(dto.newPassword) },
    );
    await this.refreshRepo.delete({ userId: user.id });
    await this.rateLimit.reset(failKey);
    this.logger.log(
      `User ${user.id} đã ${user.passwordHash ? 'đổi' : 'đặt'} mật khẩu`,
    );
    return this.issueTokenPair(
      user,
      (user.roles ?? []).map((r) => r.name),
    );
  }

  // ─────────────── GOOGLE OAUTH ───────────────

  async loginWithGoogleProfile(profile: {
    providerUid: string;
    email: string;
    fullName: string;
    avatarUrl?: string;
  }) {
    // Tìm liên kết OAuth đã có
    const link = await this.oauthRepo.findOne({
      where: { provider: 'google', providerUid: profile.providerUid },
      relations: { user: { roles: true } },
    });

    let user: User;

    if (link) {
      user = link.user;
    } else {
      // Tìm user local theo email (tự động liên kết); đăng ký không hạ chữ thường email nên so không phân biệt hoa thường
      const existingUser = await this.userRepo
        .createQueryBuilder('u')
        .leftJoinAndSelect('u.roles', 'r')
        .where('LOWER(u.email) = LOWER(:email)', { email: profile.email })
        .getOne();

      if (existingUser) {
        user = existingUser;
        // Chưa xác minh email = mật khẩu do người không chứng minh được sở hữu email đặt (có thể là kẻ đăng ký
        // trước bằng email của nạn nhân). Google vừa xác minh email → kích hoạt, bỏ mật khẩu đó và mọi phiên cũ;
        // chủ thật muốn dùng mật khẩu thì đặt lại ở trang Tài khoản.
        if (user.status === 'pending_verify') {
          await this.userRepo.update(
            { id: user.id },
            { status: 'active', passwordHash: null },
          );
          await this.refreshRepo.delete({ userId: user.id });
          user.status = 'active';
          user.passwordHash = null;
        }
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

    // Bị admin khoá sau khi đăng nhập: không cấp access token mới, bỏ mọi phiên còn lại
    // (trước đây refresh không xem trạng thái → tài khoản bị khoá vẫn dùng tiếp được)
    if (record.user.status === 'banned') {
      await this.refreshRepo.delete({ userId: record.userId });
      throw new UnauthorizedException('Tài khoản đã bị khóa');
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
          const permissions = await this.permissions.forRoles(roleNames);
          const accessToken = this.signAccessToken(
            record.user,
            roleNames,
            permissions,
          );
          return {
            accessToken,
            rawRefreshToken: null, // gateway signal: đừng ghi đè refresh_token cookie
            expiresAt: newRecord.expiresAt,
            user: this.toPublicUser(record.user, roleNames, permissions),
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
    record.replacedByTokenHash = this.sha256(result.rawRefreshToken);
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
    knownPermissions?: string[],
  ) {
    const permissions =
      knownPermissions ?? (await this.permissions.forRoles(roleNames));
    const accessToken = this.signAccessToken(user, roleNames, permissions);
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
      user: this.toPublicUser(user, roleNames, permissions),
    };
  }

  private signAccessToken(
    user: User,
    roleNames: string[],
    permissions: string[],
  ) {
    return this.jwtService.sign({
      sub: user.id,
      username: user.username,
      email: user.email,
      fullName: user.fullName,
      // Thanh trên cùng của web-client hiện ảnh đại diện từ payload; sửa hồ sơ xong FE gọi /auth/refresh để lấy token mới
      avatarUrl: user.avatarUrl ?? null,
      roles: roleNames,
      // RBAC: quyền theo ma trận vai trò–quyền lúc cấp token; các service kiểm claim này (PermissionsGuard)
      permissions,
    });
  }

  private toPublicUser(user: User, roleNames: string[], permissions: string[]) {
    return {
      id: user.id,
      username: user.username,
      fullName: user.fullName,
      roles: roleNames,
      permissions,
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
