import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration UpdateVectorSize1789485863596 đã được ghi nhận là "đã chạy" trong bảng migrations,
 * nhưng cột "embedding" trên DB thực tế vẫn là vector(768) (đúng bằng trạng thái down() của nó) —
 * lệch với entity (vector(1536)) và với ai-svc, nơi luôn pad/cắt vector về đúng 1536 chiều
 * (app/core/llm_client.py, comment "Pad to 1536 to match db schema vector(1536)"). Mọi lần ghi
 * embedding vì vậy đều lỗi "expected 768 dimensions, not 1536". Các vector 768 chiều hiện có là từ
 * pipeline embedding cũ nên bỏ đi và tạo lại (nút "Tạo lại vector" / reembed) là đúng ý đồ ban đầu.
 */
export class FixKnowledgeBaseEmbeddingDim1790540000000
  implements MigrationInterface
{
  name = 'FixKnowledgeBaseEmbeddingDim1790540000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE "content_svc"."knowledge_bases" DROP COLUMN "embedding"`,
    );
    await q.query(
      `ALTER TABLE "content_svc"."knowledge_bases" ADD "embedding" vector(1536)`,
    );
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE "content_svc"."knowledge_bases" DROP COLUMN "embedding"`,
    );
    await q.query(
      `ALTER TABLE "content_svc"."knowledge_bases" ADD "embedding" vector(768)`,
    );
  }
}
