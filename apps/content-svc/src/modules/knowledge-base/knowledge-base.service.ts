import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository, IsNull } from 'typeorm';
import { KnowledgeBase } from './entities/knowledge-base.entity';
import { CreateKnowledgeBaseDto } from './dto/create-knowledge-base.dto';
import {
  KbSearchFilters,
  UpdateKnowledgeBaseDto,
} from './dto/update-knowledge-base.dto';
import { internalSecret } from '../../common/internal-call';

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
/** Số mục tối đa lấy theo nhãn chủ đề của câu hỏi */
const TOPIC_LIMIT = 2;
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
          'x-internal-secret': internalSecret(),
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

  /**
   * Như withEmbedding nhưng AI tạm dừng thì vẫn cho lưu nội dung: bỏ vector cũ (không bao giờ để vector
   * lệch nội dung), mục chưa có vector thì RAG bỏ qua (search lọc embedding IS NOT NULL) tới khi tạo lại.
   * Trả về true nếu chưa tạo được vector.
   */
  private async tryEmbedding(kb: KnowledgeBase) {
    try {
      await this.withEmbedding(kb);
      return false;
    } catch {
      kb.embedding = null as unknown as string;
      kb.embeddingModel = null;
      return true;
    }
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
    const vectorPending = await this.tryEmbedding(kb);
    await this.repo.save(kb);
    return { ...(await this.findOne(kb.id)), vectorPending };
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
    const vectorPending =
      this.embedText(kb) !== before || !kb.embeddingModel
        ? await this.tryEmbedding(kb)
        : false;
    await this.repo.save(kb);
    return { ...(await this.findOne(id)), vectorPending };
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
   * Tài liệu (đã duyệt) cho một câu hỏi, theo hai nguồn:
   * 1. **Theo nhãn**: câu hỏi đã gắn chủ đề ngữ pháp (`topicCodes`) → lấy trước tối đa TOPIC_LIMIT mục
   *    cùng chủ đề, gần nhất theo vector, không xét ngưỡng (nhãn đáng tin hơn độ giống câu chữ).
   * 2. **Theo vector**: bù thêm mục đủ gần (≤ maxDistance và chênh ≤ RELATIVE_GAP so với mục gần nhất).
   * Lọc loại / Part (mục không gắn Part là mục chung). `raw`: trả mọi mục theo khoảng cách (panel thử).
   */
  async search(
    vector: number[],
    f: KbSearchFilters = {},
    { raw = false }: { raw?: boolean } = {},
  ) {
    if (!vector?.length) throw new BadRequestException('Thiếu vector');
    const maxDistance = f.maxDistance ?? DEFAULT_MAX_DISTANCE;
    const limit = f.limit ?? 3;
    const params: unknown[] = [JSON.stringify(vector)];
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
      `SELECT id, title, kind, parts, grammar_topic_code, content, examples,
              (embedding <=> $1::vector) AS distance
       FROM content_svc.knowledge_bases
       WHERE ${where.join(' AND ')}
       ORDER BY distance
       LIMIT 30`,
      params,
    );
    const out = rows.map((r) => ({
      id: r.id,
      title: r.title,
      kind: r.kind,
      parts: r.parts,
      grammarTopicCode: r.grammar_topic_code,
      content: r.content,
      examples: r.examples,
      distance: Math.round(Number(r.distance) * 1000) / 1000,
      matchedBy: null as 'topic' | 'vector' | null,
    }));
    if (raw) return out;

    const topics = new Set(f.topicCodes ?? []);
    const byTopic = out
      .filter((r) => r.grammarTopicCode && topics.has(r.grammarTopicCode))
      .slice(0, TOPIC_LIMIT)
      .map((r) => ({ ...r, matchedBy: 'topic' as const }));
    const taken = new Set(byTopic.map((r) => r.id));
    const near = out.filter(
      (r) => !taken.has(r.id) && r.distance <= maxDistance,
    );
    const best = near[0]?.distance ?? 0;
    // Đã có mục theo chủ đề thì chỉ bù mục còn gần hơn chúng (tránh kéo mục "ăn theo")
    const cap = byTopic.length
      ? Math.min(...byTopic.map((r) => r.distance))
      : best + RELATIVE_GAP;
    const byVector = near
      .filter((r) => r.distance <= Math.min(cap, best + RELATIVE_GAP))
      .map((r) => ({ ...r, matchedBy: 'vector' as const }));
    return [...byTopic, ...byVector].slice(0, Math.max(limit, byTopic.length));
  }

  /**
   * Panel "Thử AI tra cứu" ở admin: dùng đúng luật tìm kiếm thật; trả các mục AI sẽ dùng (kèm lý do:
   * theo chủ đề / theo độ giống) rồi tới các mục gần nhưng không được dùng.
   */
  async searchText(query: string, f: KbSearchFilters = {}) {
    const { vector } = await this.embed(query);
    const filters = {
      kinds: f.kinds,
      parts: f.parts,
      topicCodes: f.topicCodes,
    };
    const [all, used] = await Promise.all([
      this.search(vector, filters, { raw: true }),
      this.search(vector, { ...filters, limit: f.limit ?? 3 }),
    ]);
    const usedIds = new Set(used.map((r) => r.id));
    return {
      maxDistance: DEFAULT_MAX_DISTANCE,
      relativeGap: RELATIVE_GAP,
      results: [
        ...used.map((r) => ({ ...r, used: true })),
        ...all
          .filter((r) => !usedIds.has(r.id))
          .slice(0, 4)
          .map((r) => ({ ...r, used: false })),
      ],
    };
  }

  /** Tạo lại vector cho mọi mục (sau khi đổi model embedding) */
  /** onlyMissing: chỉ mục chưa có vector (lưu lúc AI tạm dừng) */
  async reembedAll(onlyMissing = false) {
    const all = await this.repo.find(
      onlyMissing ? { where: { embeddingModel: IsNull() } } : {},
    );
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
