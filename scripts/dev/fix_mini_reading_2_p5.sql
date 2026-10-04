-- Mini Reading 2: thay 15 câu Part 5 đang nằm chung với "Luyện Part 5 · Hoàn thành câu · Bộ 1–5" bằng 15 câu
-- kho luyện chưa nằm trong đề nào (P5-0156…0173, cùng mức độ khó, giữ nguyên thứ tự câu).
-- Nguyên nhân: rebuild_practice_sets.py (29/09) tự lấp Mini Reading 2 sau các bộ Part 5; autofill đề luyện
-- được phép dùng lại câu (chọn câu ít đề dùng nhất) nên lấy lại câu của các bộ. B phát hiện ở Bộ 3 (P5-0150, P5-0032).
--
-- Không dùng bank:export / bank:import cho việc này: import chỉ thêm câu vào đề đã có, không gỡ câu cũ.
-- Chạy lại an toàn (đã thay thì không làm gì):
--   docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < scripts/dev/fix_mini_reading_2_p5.sql
BEGIN;

CREATE TEMP TABLE swap (order_no int, old_id uuid, new_id uuid) ON COMMIT DROP;
INSERT INTO swap VALUES
  (1, '47cfa534-b078-4844-8e0c-3f4d61e5c111', 'dc4d0bc5-1653-4123-98af-80a5ff96a9f0'), -- P5-0051 → P5-0156 (easy)
  (2, '6c2a7590-f5de-4437-bfb4-09cc3ed02f32', '56ea3827-f87b-4dde-bc21-e77d5c856ee9'), -- P5-0057 → P5-0170 (hard)
  (3, '9bd70a3b-36ec-45ca-b97c-a38e477b0318', '07f10a62-03f5-4f8e-af11-8a71ecb2b66d'), -- P5-0081 → P5-0171 (hard)
  (4, '91b99264-1e95-44ce-9049-08e003698695', '1a3baf86-4372-4bab-8c0f-d2a91a05c8b5'), -- P5-0105 → P5-0172 (hard)
  (5, '4753cb35-19e5-4f8e-80cf-d82ffe8d4fb3', '6d4c7070-d4b7-45c4-b41c-aec75b028b32'), -- P5-0039 → P5-0157 (easy)
  (6, '1c6e129c-8bb3-435b-980d-8b1596f8b4ae', '4ad9501a-0f9b-46d0-ac94-f448618ad9a4'), -- P5-0047 → P5-0173 (hard)
  (7, '3ecfdf83-7ac6-40d6-ab15-6b0baf210524', '4092b576-3978-480f-bfb1-cb24182b78d0'), -- P5-0053 → P5-0163 (medium)
  (8, 'f0a3aa35-1b57-446f-ab62-75e93627ec6a', '1d95b0b7-797a-48d8-8ff2-6c69547aa42b'), -- P5-0061 → P5-0158 (easy)
  (9, '064a6f2d-2d51-4792-b67f-53566c19c8b0', 'eef73c7e-ef7a-4a2c-9803-2d24b550a8e9'), -- P5-0136 → P5-0164 (medium)
  (10, 'c5ae3e22-81ca-471a-ade1-9199e4e8513a', '7f3263ee-7c21-4949-a108-523bd66819cd'), -- P5-0065 → P5-0165 (medium)
  (11, '81b8b259-d41b-4f8c-bef8-ccd25f03aa32', '5cfaebd0-3fa4-4bda-8a85-30830e8e73a9'), -- P5-0146 → P5-0159 (easy)
  (12, '03af8d4d-6fbf-45a5-a533-250a1494a850', 'e34138ad-2b5c-42e1-8abf-87f22df2854c'), -- P5-0148 → P5-0166 (medium)
  (13, '3be57118-0004-4aa6-9452-a7cbb2d0ab56', 'db96723f-28f0-4e82-a19d-463381391e93'), -- P5-0150 → P5-0167 (medium)
  (14, '94f23574-6d77-4028-a91c-e5ccc656fff1', '8ec8929b-6934-489e-9c46-627240f8b41f'), -- P5-0087 → P5-0160 (easy)
  (15, 'f2aea038-5bff-44c0-80b4-32efd4c5f15f', '36a7304c-ef3e-470b-a379-1fe655b8b197'); -- P5-0032 → P5-0168 (medium)

-- Chỉ thay câu cũ còn trong đề, và câu mới phải có trên máy này (đã duyệt, kho luyện)
UPDATE content_svc.test_questions tq
SET question_id = s.new_id
FROM swap s
WHERE tq.test_id = 'eb2d7e3f-5055-48cc-a0aa-e025fb9f8036'
  AND tq.question_id = s.old_id
  AND EXISTS (SELECT 1 FROM content_svc.questions q
              WHERE q.id = s.new_id AND q.deleted_at IS NULL AND q.pool = 'practice' AND q.review_status = 'approved')
  AND NOT EXISTS (SELECT 1 FROM content_svc.test_questions x
                  WHERE x.test_id = tq.test_id AND x.question_id = s.new_id);

-- Kiểm tra: Mini Reading 2 không còn câu Part 5 nằm chung với đề chưa lưu trữ khác
SELECT t.title AS de, count(*) AS cau_p5_dung_chung
FROM content_svc.test_questions tq
JOIN content_svc.questions q ON q.id = tq.question_id
JOIN content_svc.parts p ON p.id = q.part_id AND p.code = 'P5'
JOIN content_svc.test_questions o ON o.question_id = tq.question_id AND o.test_id <> tq.test_id
JOIN content_svc.tests t ON t.id = o.test_id AND t.status <> 'archived' AND t.deleted_at IS NULL
WHERE tq.test_id = 'eb2d7e3f-5055-48cc-a0aa-e025fb9f8036'
GROUP BY t.title;

COMMIT;
