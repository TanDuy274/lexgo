import { EntityManager } from 'typeorm';

/**
 * Cấp mã hiển thị kế tiếp cho câu lẻ / nhóm câu của một Part: P5-0031, P7-0012.
 * Tăng bộ đếm bằng một câu lệnh nguyên tử (INSERT … ON CONFLICT … RETURNING) nên không trùng
 * khi nhiều request tạo cùng lúc. Mã đã cấp không dùng lại, kể cả khi câu bị xóa.
 */
export async function nextItemCode(
  em: EntityManager,
  partCode: string,
): Promise<string> {
  const rows: { last: number }[] = await em.query(
    `INSERT INTO content_svc.code_counters (prefix, last) VALUES ($1, 1)
     ON CONFLICT (prefix) DO UPDATE SET last = content_svc.code_counters.last + 1
     RETURNING last`,
    [partCode],
  );
  return `${partCode}-${String(rows[0].last).padStart(4, '0')}`;
}
