import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditLog } from './entities/audit-log.entity';
import { AuditLogQueryDto, CreateAuditLogDto } from './dto/audit-log.dto';

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const UUID_G = new RegExp(UUID.source, 'gi');

@Injectable()
export class AuditLogsService {
  constructor(
    @InjectRepository(AuditLog) private readonly repo: Repository<AuditLog>,
  ) {}

  async create(dto: CreateAuditLogDto) {
    const path = dto.path.split('?')[0];
    // Khóa thao tác: id (uuid) và số trong đường dẫn thay bằng :id để gom các lần cùng một thao tác
    const normalized = path
      .replace(UUID_G, ':id')
      .replace(/\/\d+(?=\/|$)/g, '/:id');
    await this.repo.save(
      this.repo.create({
        actorId: dto.actorId ?? null,
        actorUsername: dto.actorUsername ?? null,
        actorRoles: dto.actorRoles ?? [],
        action:
          `${dto.service} ${dto.method.toUpperCase()} ${normalized}`.slice(
            0,
            200,
          ),
        service: dto.service,
        method: dto.method.toUpperCase(),
        path,
        resourceId:
          path.match(UUID)?.[0] ?? path.match(/\/(\d+)(?=\/|$)/)?.[1] ?? null,
        statusCode: dto.statusCode,
        detail: dto.detail ?? {},
        ip: dto.ip ?? null,
        userAgent: dto.userAgent?.slice(0, 300) ?? null,
      }),
    );
  }

  async findAll(q: AuditLogQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 30;
    const qb = this.repo.createQueryBuilder('a').orderBy('a.createdAt', 'DESC');

    if (q.actor?.trim())
      qb.andWhere('a.actorUsername ILIKE :actor', {
        actor: `%${q.actor.trim()}%`,
      });
    if (q.service) qb.andWhere('a.service = :service', { service: q.service });
    if (q.action?.trim())
      qb.andWhere('a.action ILIKE :action', { action: `%${q.action.trim()}%` });
    if (q.resourceId?.trim())
      qb.andWhere('a.resourceId = :rid', { rid: q.resourceId.trim() });
    if (q.result === 'ok') qb.andWhere('a.statusCode < 400');
    if (q.result === 'failed') qb.andWhere('a.statusCode >= 400');
    const from = this.parseDate(q.from);
    const to = this.parseDate(q.to);
    if (from) qb.andWhere('a.createdAt >= :from', { from });
    // `to` dạng ngày (YYYY-MM-DD) thì lấy hết ngày đó
    if (to)
      qb.andWhere('a.createdAt < :to', {
        to: q.to!.length <= 10 ? new Date(to.getTime() + 86_400_000) : to,
      });

    const [data, total] = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();
    return {
      data,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) || 1 },
    };
  }

  private parseDate(v?: string) {
    if (!v) return null;
    const d = new Date(v);
    if (Number.isNaN(d.getTime()))
      throw new BadRequestException(`Ngày không hợp lệ: ${v}`);
    return d;
  }
}
