import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { KnowledgeBase } from './entities/knowledge-base.entity';
import { CreateKnowledgeBaseDto } from './dto/create-knowledge-base.dto';
import {
  KbSearchFilters,
  UpdateKnowledgeBaseDto,
} from './dto/update-knowledge-base.dto';

const AI_SVC_URL = process.env.AI_SVC_URL || 'http://ai-svc:8000';
/**
 * Khoảng cách cosine tối đa để một mục được coi là liên quan. Vượt ngưỡng thì không đưa vào prompt:
 * RAG kéo quy tắc sai vào còn tệ hơn không có RAG. Hiệu chỉnh bằng panel "Thử truy vấn" ở admin.
 */
const DEFAULT_MAX_DISTANCE = Number(process.env.KB_MAX_DISTANCE ?? 0.4);
/**
 * Chỉ giữ mục gần ngang mục tốt nhất (chênh ≤ RELATIVE_GAP): tránh kéo theo quy tắc "ăn theo".
 * Hiệu chỉnh 27/9 trên 25 mục cũ: mục đúng 0,15–0,44, mục sai 0,36–0,39 (câu hỏi tiếng Anh ↔ nội dung
 * tiếng Việt ngắn) → ngưỡng một mình không tách được, cần thêm lọc Part / chủ đề và nội dung có từ khóa.
 */
const RELATIVE_GAP = 0.06;
/** Mục cùng chủ đề ngữ pháp với câu hỏi được trừ khoảng cách này khi xếp hạng */
const TOPIC_BONUS = 0.05;
const KIND_LABEL: Record<string, string> = {
  grammar: 'Ngữ pháp',
  strategy: 'Chiến thuật làm bài',
  vocabulary: 'Từ vựng',
  tip: 'Mẹo',
};

type ListFilters = {
  kind?: string;
  part?: number;
  topic?: string;
  status?: string;
  q?: string;
};

@Injectable()
export class KnowledgeBaseService {
  constructor(
    @InjectRepository(KnowledgeBase)
    private readonly repo: Repository<KnowledgeBase>,
    private readonly dataSource: DataSource,
  ) {}

  // ─── Vector ────────────────────────────────────────────────

  /** Văn bản đem đi tạo vector: gồm cả loại, Part, từ khóa, ví dụ để câu hỏi tiếng Anh cũng khớp được */
  private embedText(kb: Partial<KnowledgeBase>) {
    return [
      kb.title,
      `${KIND_LABEL[kb.kind ?? 'grammar'] ?? ''}${kb.parts?.length ? ` · Part ${kb.parts.join(', ')}` : ''}`,
      kb.keywords ? `Từ khóa: ${kb.keywords}` : '',
      kb.content,
      kb.examples ? `Ví dụ:\n${kb.examples}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  /** Gọi ai-svc tạo vector. Lỗi thì ném 502: không bao giờ lưu nội dung mới kèm vector cũ. */
  async embed(text: string): Promise<{ vector: number[]; model: string }> {
    try {
      const res = await fetch(`${AI_SVC_URL}/rag/embed`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-internal-secret':
            process.env.INTERNAL_SECRET ?? 'change-me-in-env',
        },
        body: JSON.stringify({ text }),
      });
      if (!res.ok) throw new Error(`ai-svc ${res.status}`);
      return (await res.json()) as { vector: number[]; model: string };
    } catch (e) {
      throw new BadGatewayException(
        `Không tạo được vector cho mục tri thức (${(e as Error).message}). Thử lại sau.`,
      );
    }
  }

  private async withEmbedding(kb: KnowledgeBase) {
    const { vector, model } = await this.embed(this.embedText(kb));
    kb.embedding = JSON.stringify(vector);
    kb.embeddingModel = model;
    return kb;
  }

  // ─── CRUD ──────────────────────────────────────────────────

  async create(dto: CreateKnowledgeBaseDto, userId?: string) {
    if (dto.slug && (await this.repo.exists({ where: { slug: dto.slug } })))
      throw new ConflictException(`slug "${dto.slug}" đã tồn tại`);
    const kb = this.repo.create({
      ...dto,
      parts: dto.parts ?? [],
      status: dto.status ?? 'draft',
      updatedBy: userId ?? null,
    });
    await this.repo.save(await this.withEmbedding(kb));
    return this.findOne(kb.id);
  }

  async update(id: string, dto: UpdateKnowledgeBaseDto, userId?: string) {
    const kb = await this.repo.findOne({ where: { id } });
    if (!kb) throw new NotFoundException(`Không tìm thấy mục tri thức ${id}`);
    if (
      dto.slug &&
      dto.slug !== kb.slug &&
      (await this.repo.exists({ where: { slug: dto.slug } }))
    )
      throw new ConflictException(`slug "${dto.slug}" đã tồn tại`);
    const before = this.embedText(kb);
    Object.assign(kb, dto, { updatedBy: userId ?? kb.updatedBy });
    // Chỉ tạo lại vector khi phần đem đi nhúng thay đổi (đổi trạng thái thì không)
    if (this.embedText(kb) !== before || !kb.embeddingModel)
      await this.withEmbedding(kb);
    await this.repo.save(kb);
    return this.findOne(id);
  }

  async upsertBySlug(dto: CreateKnowledgeBaseDto & { slug: string }) {
    const found = await this.repo.findOne({ where: { slug: dto.slug } });
    return found ? this.update(found.id, dto) : this.create(dto);
  }

  findAll(f: ListFilters = {}) {
    const qb = this.repo
      .createQueryBuilder('kb')
      .orderBy('kb.kind')
      .addOrderBy('kb.title');
    if (f.kind) qb.andWhere('kb.kind = :kind', { kind: f.kind });
    if (f.status) qb.andWhere('kb.status = :status', { status: f.status });
    if (f.topic)
      qb.andWhere('kb.grammar_topic_code = :topic', { topic: f.topic });
    if (f.part) qb.andWhere(':part = ANY(kb.parts)', { part: f.part });
    if (f.q)
      qb.andWhere(
        '(kb.title ILIKE :q OR kb.content ILIKE :q OR kb.keywords ILIKE :q)',
        {
          q: `%${f.q}%`,
        },
      );
    return qb.getMany();
  }

  async findOne(id: string) {
    const kb = await this.repo.findOne({ where: { id } });
    if (!kb) throw new NotFoundException(`Không tìm thấy mục tri thức ${id}`);
    return kb;
  }

  async remove(id: string) {
    const res = await this.repo.delete(id);
    if (!res.affected)
      throw new NotFoundException(`Không tìm thấy mục tri thức ${id}`);
    return { id };
  }

  // ─── Tìm kiếm ──────────────────────────────────────────────

  /**
   * Mục đã duyệt gần nhất với vector, kèm khoảng cách cosine. Lọc loại / Part (mục không gắn Part
   * coi là chung); ưu tiên mục cùng chủ đề ngữ pháp; bỏ mục vượt ngưỡng khoảng cách.
   */
  async search(
    vector: number[],
    f: KbSearchFilters = {},
    { raw = false }: { raw?: boolean } = {},
  ) {
    if (!vector?.length) throw new BadRequestException('Thiếu vector');
    // raw: không cắt ngưỡng / độ chênh (panel thử truy vấn cần xem cả mục bị loại)
    const maxDistance = raw ? 2 : (f.maxDistance ?? DEFAULT_MAX_DISTANCE);
    const params: unknown[] = [
      JSON.stringify(vector),
      maxDistance,
      f.limit ?? 3,
    ];
    const where = [`status = 'published'`, `embedding IS NOT NULL`];
    if (f.kinds?.length) {
      params.push(f.kinds);
      where.push(`kind = ANY($${params.length})`);
    }
    if (f.parts?.length) {
      params.push(f.parts);
      where.push(
        `(parts && $${params.length}::smallint[] OR cardinality(parts) = 0)`,
      );
    }
    params.push(f.topicCodes ?? []);
    const topicParam = `$${params.length}`;
    const rows: {
      id: string;
      title: string;
      kind: string;
      parts: number[];
      grammar_topic_code: string | null;
      content: string;
      examples: string | null;
      distance: number;
    }[] = await this.dataSource.query(
      `SELECT * FROM (
         SELECT id, title, kind, parts, grammar_topic_code, content, examples,
                (embedding <=> $1::vector) AS distance
         FROM content_svc.knowledge_bases
         WHERE ${where.join(' AND ')}
       ) s
       WHERE distance <= $2
       ORDER BY distance - CASE WHEN grammar_topic_code = ANY(${topicParam}::text[]) THEN ${TOPIC_BONUS} ELSE 0 END
       LIMIT $3`,
      params,
    );
    const best = rows.length ? Number(rows[0].distance) : 0;
    return rows
      .filter((r) => raw || Number(r.distance) <= best + RELATIVE_GAP)
      .map((r) => ({
        id: r.id,
        title: r.title,
        kind: r.kind,
        parts: r.parts,
        grammarTopicCode: r.grammar_topic_code,
        content: r.content,
        examples: r.examples,
        distance: Math.round(Number(r.distance) * 1000) / 1000,
      }));
  }

  /**
   * Panel "Thử truy vấn" ở admin: tạo vector cho câu hỏi, trả 5 mục gần nhất kèm khoảng cách và
   * cờ `used` = mục có thật sự được đưa vào prompt theo luật hiện hành (ngưỡng + độ chênh + bộ lọc).
   */
  async searchText(query: string, f: KbSearchFilters = {}) {
    const { vector } = await this.embed(query);
    const filters = {
      kinds: f.kinds,
      parts: f.parts,
      topicCodes: f.topicCodes,
    };
    const [all, used] = await Promise.all([
      this.search(vector, { ...filters, limit: 5 }, { raw: true }),
      this.search(vector, { ...filters, limit: f.limit ?? 3 }),
    ]);
    const usedIds = new Set(used.map((r) => r.id));
    return {
      maxDistance: DEFAULT_MAX_DISTANCE,
      relativeGap: RELATIVE_GAP,
      results: all.map((r) => ({ ...r, used: usedIds.has(r.id) })),
    };
  }

  /** Tạo lại vector cho mọi mục (sau khi đổi model embedding) */
  async reembedAll() {
    const all = await this.repo.find();
    let model = '';
    for (const kb of all) {
      await this.withEmbedding(kb);
      model = kb.embeddingModel ?? model;
      await this.repo.save(kb);
    }
    return { count: all.length, model };
  }

  // ─── Độ phủ ────────────────────────────────────────────────

  /** Số mục đã duyệt / nháp theo chủ đề ngữ pháp, dạng câu và Part: thấy ngay chỗ còn trống */
  async coverage() {
    const byTopic: {
      code: string;
      name: string;
      published: number;
      draft: number;
    }[] = await this.dataSource.query(`
        SELECT g.code, g.name,
          count(kb.id) FILTER (WHERE kb.status = 'published')::int AS published,
          count(kb.id) FILTER (WHERE kb.status = 'draft')::int AS draft
        FROM content_svc.grammar_topics g
        LEFT JOIN content_svc.knowledge_bases kb ON kb.grammar_topic_code = g.code
        GROUP BY g.code, g.name ORDER BY g.name`);
    const byFormat: {
      code: string;
      name: string;
      published: number;
      draft: number;
    }[] = await this.dataSource.query(`
        SELECT f.code, f.name,
          count(kb.id) FILTER (WHERE kb.status = 'published')::int AS published,
          count(kb.id) FILTER (WHERE kb.status = 'draft')::int AS draft
        FROM content_svc.question_formats f
        LEFT JOIN content_svc.knowledge_bases kb ON kb.format_code = f.code
        GROUP BY f.code, f.name ORDER BY f.name`);
    const byPart: { part: number; published: number; draft: number }[] =
      await this.dataSource.query(`
        SELECT p.part,
          count(kb.id) FILTER (WHERE kb.status = 'published')::int AS published,
          count(kb.id) FILTER (WHERE kb.status = 'draft')::int AS draft
        FROM generate_series(1, 7) AS p(part)
        LEFT JOIN content_svc.knowledge_bases kb ON p.part = ANY(kb.parts)
        GROUP BY p.part ORDER BY p.part`);
    const models: { model: string | null; n: number }[] =
      await this.dataSource.query(
        `SELECT embedding_model AS model, count(*)::int AS n FROM content_svc.knowledge_bases GROUP BY 1`,
      );
    return { byTopic, byFormat, byPart, embeddingModels: models };
  }
}
