import type { ValueTransformer } from 'typeorm';

/** Cột `numeric` của Postgres về dạng chuỗi qua driver `pg` → đổi sang number khi đọc. */
export const numericTransformer: ValueTransformer = {
  to: (value?: number | null) => value,
  from: (value?: string | null) =>
    value === null || value === undefined ? null : Number(value),
};
