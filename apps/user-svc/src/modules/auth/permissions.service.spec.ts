/**
 * RBAC theo quyền: PermissionsService (ma trận vai trò–quyền) và PermissionsGuard.
 * Repo là bản giả trong bộ nhớ; truy vấn SQL của forRoles() được giả lập theo ma trận.
 */
import {
  BadRequestException,
  ExecutionContext,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PermissionsService } from './permissions.service';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { PERMISSIONS_KEY } from '../../common/decorators/permissions.decorator';

type P = { id: number; code: string; description: string | null };
type R = { id: number; name: string; permissions: P[] };

describe('PermissionsService', () => {
  let perms: P[];
  let roles: R[];
  let service: PermissionsService;
  let roleSave: jest.Mock;

  beforeEach(() => {
    perms = [
      'admin.portal',
      'question.manage',
      'question.review',
      'role.manage',
    ].map((code, i) => ({ id: i + 1, code, description: null }));
    const pick = (...codes: string[]) =>
      perms.filter((p) => codes.includes(p.code));
    roles = [
      {
        id: 1,
        name: 'admin',
        permissions: pick(
          'admin.portal',
          'question.manage',
          'question.review',
          'role.manage',
        ),
      },
      {
        id: 2,
        name: 'content_manager',
        permissions: pick('admin.portal', 'question.manage'),
      },
      { id: 3, name: 'student', permissions: [] },
    ];
    roleSave = jest.fn((r: R) => Promise.resolve(r));
    const roleRepo = {
      findOne: ({ where }: { where: { id: number } }) =>
        Promise.resolve(roles.find((r) => r.id === where.id) ?? null),
      find: () => Promise.resolve(roles),
      save: roleSave,
    };
    const permissionRepo = {
      find: (opts?: { where?: { code: { _value: string[] } } }) =>
        Promise.resolve(
          opts?.where
            ? perms.filter((p) => opts.where!.code._value.includes(p.code))
            : perms,
        ),
      query: (_sql: string, [names]: [string[]]) =>
        Promise.resolve(
          [
            ...new Set(
              roles
                .filter((r) => names.includes(r.name))
                .flatMap((r) => r.permissions.map((p) => p.code)),
            ),
          ].map((code) => ({ code })),
        ),
    };
    service = new PermissionsService(
      roleRepo as never,
      permissionRepo as never,
    );
  });

  it('forRoles: hợp quyền của nhiều vai trò, không trùng, có sắp xếp', async () => {
    expect(await service.forRoles(['content_manager', 'admin'])).toEqual([
      'admin.portal',
      'question.manage',
      'question.review',
      'role.manage',
    ]);
    expect(await service.forRoles([])).toEqual([]);
  });

  it('matrix: hàng admin không sửa được, các hàng khác sửa được', async () => {
    const m = await service.matrix();
    expect(m.permissions).toHaveLength(4);
    expect(m.roles.map((r) => [r.name, r.editable])).toEqual([
      ['admin', false],
      ['content_manager', true],
      ['student', true],
    ]);
  });

  it('setRolePermissions: thay toàn bộ quyền của vai trò', async () => {
    const r = await service.setRolePermissions(2, [
      'question.review',
      'question.review',
    ]);
    expect(r.permissions).toEqual(['question.review']);
    expect(roleSave).toHaveBeenCalledWith(
      expect.objectContaining({
        permissions: [expect.objectContaining({ code: 'question.review' })],
      }),
    );
  });

  it('setRolePermissions: không sửa được vai trò admin', async () => {
    await expect(service.setRolePermissions(1, [])).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(roleSave).not.toHaveBeenCalled();
  });

  it('setRolePermissions: không cấp role.manage cho vai trò khác', async () => {
    await expect(
      service.setRolePermissions(2, ['role.manage']),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(roleSave).not.toHaveBeenCalled();
  });

  it('setRolePermissions: mã quyền lạ / vai trò không có → lỗi', async () => {
    await expect(
      service.setRolePermissions(3, ['khong.ton.tai']),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.setRolePermissions(99, [])).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});

describe('PermissionsGuard', () => {
  const guard = (required: string[] | undefined, user: unknown) => {
    const reflector = {
      getAllAndOverride: jest.fn(() => required),
    } as unknown as Reflector;
    const ctx = {
      getHandler: () => undefined,
      getClass: () => undefined,
      switchToHttp: () => ({ getRequest: () => ({ user }) }),
    } as unknown as ExecutionContext;
    return () => new PermissionsGuard(reflector).canActivate(ctx);
  };

  it('dùng đúng khóa metadata', () => {
    expect(PERMISSIONS_KEY).toBe('permissions');
  });

  it('route không khai báo quyền → cho qua', () => {
    expect(guard(undefined, undefined)()).toBe(true);
  });

  it('có một trong các quyền yêu cầu → cho qua', () => {
    expect(guard(['a', 'b'], { permissions: ['b', 'c'] })()).toBe(true);
  });

  it('không có quyền nào trong danh sách → 403', () => {
    expect(guard(['a', 'b'], { permissions: ['c'] })).toThrow(
      ForbiddenException,
    );
  });

  it('token cũ không có claim permissions → 401 (client tự refresh)', () => {
    expect(guard(['a'], { roles: ['admin'] })).toThrow(UnauthorizedException);
  });
});
