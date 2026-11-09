/**
 * Seed script — Users data cho user-svc.
 * Chạy bằng: ts-node -r tsconfig-paths/register src/database/seeds/users.seed.ts
 */
import * as dotenv from 'dotenv';
import * as path from 'path';
dotenv.config({ path: path.resolve(__dirname, '../../../.env.local') });
import { DataSource } from 'typeorm';
import { hash } from '@node-rs/argon2';

const DB_SCHEMA = 'user_svc';

async function seed() {
  const ds = new DataSource({
    type: 'postgres',
    url: process.env.DATABASE_URL,
    schema: DB_SCHEMA,
    entities: [],
    synchronize: false,
  });
  await ds.initialize();
  const q = ds.createQueryRunner();
  await q.connect();
  await q.startTransaction();

  try {
    // ─── Roles ───────────────────────────────────────────────
    await q.query(`
      INSERT INTO ${DB_SCHEMA}.roles (name) VALUES
        ('admin'),
        ('content_manager'),
        ('student')
      ON CONFLICT (name) DO NOTHING
    `);

    const rolesRes = await q.query(`SELECT id, name FROM ${DB_SCHEMA}.roles`);
    const roleMap: Record<string, number> = {};
    for (const r of rolesRes) {
      roleMap[r.name] = r.id;
    }

    // ─── Users ────────────────────────────────────────
    const defaultPassword = 'password123';
    const passwordHash = await hash(defaultPassword);

    await q.query(
      `
      INSERT INTO ${DB_SCHEMA}.users (username, email, password_hash, full_name, status) VALUES
        ('admin', 'admin@example.com', $1, 'System Admin', 'active'),
        ('content', 'content@example.com', $1, 'Content Manager', 'active')
      ON CONFLICT (email) DO NOTHING
    `,
      [passwordHash],
    );

    const usersRes = await q.query(`
      SELECT id, email FROM ${DB_SCHEMA}.users 
      WHERE email IN ('admin@example.com', 'content@example.com')
    `);
    const userMap: Record<string, string> = {};
    for (const u of usersRes) {
      userMap[u.email] = u.id;
    }

    // ─── User Roles ────────────────────────────────────────
    const assignRole = async (email: string, roleName: string) => {
      const userId = userMap[email];
      const roleId = roleMap[roleName];
      if (!userId || !roleId) return;

      const existing = await q.query(
        `
        SELECT 1 FROM ${DB_SCHEMA}.user_roles 
        WHERE user_id = $1 AND role_id = $2
      `,
        [userId, roleId],
      );

      if (existing.length === 0) {
        await q.query(
          `
          INSERT INTO ${DB_SCHEMA}.user_roles (user_id, role_id) 
          VALUES ($1, $2)
        `,
          [userId, roleId],
        );
      }
    };

    await assignRole('admin@example.com', 'admin');
    await assignRole('content@example.com', 'content_manager');

    await q.commitTransaction();
    console.log('✅ Users seed completed successfully.');
    console.log('🔑 Admin: admin@example.com / password123');
    console.log('🔑 Content Manager: content@example.com / password123');
  } catch (err) {
    await q.rollbackTransaction();
    console.error('❌ Seed failed:', err);
    process.exit(1);
  } finally {
    await q.release();
    await ds.destroy();
  }
}

seed();
