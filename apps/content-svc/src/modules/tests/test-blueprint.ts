import { Question } from '../questions/entities/question.entity';

/**
 * Khung đề TOEIC LR (docs/chuan_de_toeic_lr.md §2) và bộ kiểm tra đề theo khung.
 * Hàm thuần, không đụng DB. Kết quả chia 2 mức:
 * - blocking: vi phạm thì không publish được.
 * - warnings: phân bổ "thường gặp", chỉ nhắc.
 * Dữ liệu mẫu (source = mock) chưa gắn dạng câu / số người nói / số văn bản → các quy tắc
 * dựa trên những trường đó chỉ cảnh báo với nhóm mock, không chặn.
 */

export const PART_CODES = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7'] as const;
export type PartCode = (typeof PART_CODES)[number];
const GROUP_PARTS: PartCode[] = ['P3', 'P4', 'P6', 'P7'];

/** Chỉ tiêu một Part: số câu, số nhóm (Part nhóm câu). Thiếu trường = không ràng buộc. */
export type PartTarget = { questions?: number; groups?: number };
/** Khung lưu ở tests.blueprint cho Mini test / khung tùy chỉnh / luyện Part */
export type Blueprint = { parts: Partial<Record<PartCode, PartTarget>> };

export const FULL_TEST: Record<PartCode, PartTarget> = {
  P1: { questions: 6 },
  P2: { questions: 25 },
  P3: { questions: 39, groups: 13 },
  P4: { questions: 30, groups: 10 },
  P5: { questions: 30 },
  P6: { questions: 16, groups: 4 },
  P7: { questions: 54, groups: 15 },
};
/** Số câu cố định mỗi nhóm (P7 thay đổi theo loại nhóm) */
const GROUP_SIZE: Partial<Record<PartCode, number>> = { P3: 3, P4: 3, P6: 4 };

export function targetsFor(test: {
  type: string;
  blueprint?: Blueprint | null;
}): Partial<Record<PartCode, PartTarget>> {
  if (test.type === 'full_test') return FULL_TEST;
  return test.blueprint?.parts ?? {};
}

type Q = Pick<
  Question,
  'id' | 'code' | 'source' | 'reviewStatus' | 'audioUrl' | 'content'
> & {
  part: { code: string; skill: string };
  passage?: {
    id: string;
    code?: string | null;
    source?: string;
    audioUrl?: string | null;
    content?: string | null;
    documents?: { type: string; content: string }[] | null;
    speakerCount?: number | null;
    type?: { labelEn?: string | null; name?: string } | null;
  } | null;
  questionFormats?: { code: string }[];
};

export type BuilderItem = {
  kind: 'question' | 'group';
  /** id câu (câu lẻ) hoặc id nhóm (passage) */
  id: string;
  code: string | null;
  source: string;
  questionIds: string[];
  size: number;
  documents: number | null;
  speakerCount: number | null;
  label: string | null;
  formats: string[];
  status: 'approved' | 'pending' | 'rejected';
  missingAudio: boolean;
};

export type PartProgress = {
  code: PartCode;
  unit: 'question' | 'group';
  target: PartTarget;
  current: { questions: number; groups: number };
  items: BuilderItem[];
};

export type TestCheck = {
  parts: PartProgress[];
  blocking: string[];
  warnings: string[];
};

const partLabel = (c: string) => c.replace('P', 'Part ');

/** Đoạn đầu nội dung câu lẻ (bỏ ảnh markdown, thẻ HTML) để admin nhận ra câu. */
function snippet(content?: string | null): string | null {
  const text = (content ?? '')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text ? text.slice(0, 120) : null;
}

/** Loại nhóm: tên tiếng Anh của loại, hoặc lấy từ câu dẫn "…refer to the following X." (dữ liệu mẫu) */
function groupLabel(p: NonNullable<Q['passage']>): string | null {
  if (p.type?.labelEn) return p.type.labelEn;
  const m = (p.content ?? '').match(/refers? to the following ([^.*\n]+)/i);
  return m ? m[1].trim() : (p.type?.name ?? null);
}

/** Gom câu (đã theo order_no) thành các mục: câu lẻ, hoặc nhóm câu liền nhau cùng passage. */
export function toItems(questions: Q[]): (BuilderItem & { part: PartCode })[] {
  const items: (BuilderItem & { part: PartCode })[] = [];
  for (const q of questions) {
    const part = q.part.code as PartCode;
    const statusOf = (s: string) => s as BuilderItem['status'];
    const formats = (q.questionFormats ?? []).map((f) => f.code);
    const last = items[items.length - 1];
    if (q.passage && last?.kind === 'group' && last.id === q.passage.id) {
      last.questionIds.push(q.id);
      last.size += 1;
      last.formats.push(...formats);
      if (q.reviewStatus === 'rejected') last.status = 'rejected';
      else if (q.reviewStatus === 'pending' && last.status !== 'rejected')
        last.status = 'pending';
      continue;
    }
    const p = q.passage;
    items.push({
      part,
      kind: p ? 'group' : 'question',
      id: p ? p.id : q.id,
      code: p ? (p.code ?? null) : q.code,
      source: p ? (p.source ?? 'manual') : q.source,
      questionIds: [q.id],
      size: 1,
      documents: p?.documents?.length ?? null,
      speakerCount: p?.speakerCount ?? null,
      label: p ? groupLabel(p) : snippet(q.content),
      formats,
      status: statusOf(q.reviewStatus),
      missingAudio: q.part.skill === 'listening' && !q.audioUrl && !p?.audioUrl,
    });
  }
  return items;
}

export function checkTest(
  test: {
    type: string;
    durationMinutes?: number | null;
    blueprint?: Blueprint | null;
  },
  questions: Q[],
): TestCheck {
  const blocking: string[] = [];
  const warnings: string[] = [];
  const targets = targetsFor(test);
  const items = toItems(questions);
  const isFull = test.type === 'full_test';

  if (questions.length === 0) blocking.push('Đề chưa có câu hỏi.');

  // Thứ tự Part 1 → 7 và nhóm câu phải liền một khối
  for (let i = 1; i < items.length; i++) {
    if (items[i].part < items[i - 1].part) {
      blocking.push('Câu hỏi chưa xếp theo thứ tự Part 1 → 7.');
      break;
    }
  }
  const seenGroups = new Set<string>();
  for (const it of items.filter((x) => x.kind === 'group')) {
    if (seenGroups.has(it.id)) {
      blocking.push(
        `Nhóm ${it.code ?? ''} bị tách rời, các câu của một nhóm phải liền nhau.`,
      );
    }
    seenGroups.add(it.id);
  }

  const partsInTest = [...new Set(items.map((x) => x.part))];
  if (test.type === 'part_practice' && partsInTest.length > 1) {
    blocking.push(
      `Đề luyện theo Part chỉ được có 1 Part (đang có ${partsInTest.map(partLabel).join(', ')}).`,
    );
  }

  const parts: PartProgress[] = [];
  for (const code of PART_CODES) {
    const partItems = items.filter((x) => x.part === code);
    const target = targets[code] ?? {};
    const unit = GROUP_PARTS.includes(code) ? 'group' : 'question';
    const current = {
      questions: partItems.reduce((s, x) => s + x.size, 0),
      groups: partItems.filter((x) => x.kind === 'group').length,
    };
    if (partItems.length || targets[code]) {
      parts.push({
        code,
        unit,
        target,
        current,
        // Bỏ trường part (đã nằm ở cấp PartProgress)
        items: partItems.map((x) => {
          const item: BuilderItem & { part?: PartCode } = { ...x };
          delete item.part;
          return item;
        }),
      });
    }

    // Chỉ tiêu số câu / số nhóm
    if (target.groups != null && current.groups !== target.groups)
      blocking.push(
        `${partLabel(code)} có ${current.groups} nhóm, cần ${target.groups}.`,
      );
    if (target.questions != null && current.questions !== target.questions)
      blocking.push(
        `${partLabel(code)} có ${current.questions} câu, cần ${target.questions}.`,
      );

    // Cỡ nhóm cố định (P3, P4, P6)
    const size = GROUP_SIZE[code];
    if (size) {
      const wrong = partItems.filter(
        (x) => x.kind === 'group' && x.size !== size,
      );
      if (wrong.length)
        blocking.push(
          `${partLabel(code)}: mỗi nhóm phải có ${size} câu (${wrong.map((x) => x.code ?? '?').join(', ')}).`,
        );
    }
    // Câu lẻ lọt vào Part nhóm, hoặc nhóm lọt vào Part câu lẻ
    if (unit === 'group' && partItems.some((x) => x.kind === 'question'))
      blocking.push(`${partLabel(code)} có câu không thuộc nhóm nào.`);
    if (unit === 'question' && partItems.some((x) => x.kind === 'group'))
      blocking.push(`${partLabel(code)} chỉ gồm câu lẻ.`);
  }

  // Quy tắc dựa trên thuộc tính nhóm: chặn với nội dung mới; với dữ liệu mẫu chỉ cảnh báo,
  // gom theo loại lỗi thành một dòng để danh sách cảnh báo không bị lặp.
  const mockGaps = new Map<string, string[]>();
  const rule = (
    item: { source: string; code: string | null },
    key: string,
    msg: string,
  ) => {
    if (item.source !== 'mock') return blocking.push(msg);
    mockGaps.set(key, [...(mockGaps.get(key) ?? []), item.code ?? '?']);
  };

  for (const g of items.filter((x) => x.kind === 'group')) {
    if (g.part === 'P3' && !(g.speakerCount === 2 || g.speakerCount === 3))
      rule(
        g,
        'chưa khai báo số người nói',
        `Hội thoại ${g.code ?? ''} chưa khai báo số người nói (2 hoặc 3).`,
      );
    if (
      g.part === 'P6' &&
      g.formats.filter((f) => f === 'sentence-insertion').length !== 1
    )
      rule(
        g,
        'chưa có đúng 1 câu chèn câu',
        `Đoạn ${g.code ?? ''} (Part 6) phải có đúng 1 câu chèn câu.`,
      );
    if (g.part === 'P7') {
      if (g.size === 5 && g.documents != null && g.documents < 2)
        rule(
          g,
          'bộ 5 câu thiếu văn bản',
          `Bộ ${g.code ?? ''} có 5 câu nhưng chỉ có ${g.documents} văn bản (bộ đôi/ba cần 2–3).`,
        );
      if (g.size === 5 && g.documents == null)
        rule(
          g,
          'chưa tách các văn bản của bộ đôi/ba',
          `Bộ ${g.code ?? ''} chưa khai báo các văn bản (bộ đôi/ba).`,
        );
      if (g.size < 5 && (g.size < 2 || g.size > 4))
        rule(
          g,
          'bài đơn không có 2–4 câu',
          `Bài đơn ${g.code ?? ''} phải có 2–4 câu.`,
        );
    }
  }
  for (const [key, codes] of mockGaps)
    warnings.push(
      `Dữ liệu mẫu: ${codes.length} nhóm ${key} (${codes.slice(0, 4).join(', ')}${codes.length > 4 ? '…' : ''}).`,
    );

  // Khung Full test: cấu trúc Part 7 và phân bổ thường gặp
  if (isFull) {
    const p7 = items.filter((x) => x.part === 'P7');
    const singles = p7.filter((x) => x.size < 5);
    const multis = p7.filter((x) => x.size === 5);
    if (p7.length) {
      if (
        singles.length !== 10 ||
        singles.reduce((s, x) => s + x.size, 0) !== 29
      )
        blocking.push(
          `Part 7 bài đơn cần 10 bài / 29 câu (đang có ${singles.length} bài / ${singles.reduce((s, x) => s + x.size, 0)} câu).`,
        );
      if (multis.length !== 5)
        blocking.push(
          `Part 7 cần 5 bộ nhiều văn bản (đang có ${multis.length}).`,
        );
      const known = multis.filter((x) => x.documents != null);
      if (known.length === 5) {
        const doubles = known.filter((x) => x.documents === 2).length;
        const triples = known.filter((x) => x.documents === 3).length;
        if (doubles !== 2 || triples !== 3)
          blocking.push(
            `Part 7 cần 2 bộ đôi + 3 bộ ba (đang có ${doubles} đôi, ${triples} ba).`,
          );
      }
      // Thứ tự: bài đơn → bộ đôi → bộ ba
      const kinds = p7.map((x) => (x.size < 5 ? 1 : (x.documents ?? 2)));
      if (kinds.some((k, i) => i > 0 && k < kinds[i - 1]))
        warnings.push('Part 7 nên xếp bài đơn → bộ đôi → bộ ba.');
    }

    const p3 = items.filter((x) => x.part === 'P3');
    const three = p3.filter((x) => x.speakerCount === 3).length;
    if (p3.length && (three < 1 || three > 2))
      warnings.push(
        `Part 3 thường có 1–2 hội thoại 3 người (đang có ${three}).`,
      );
    const graphicTail = (list: typeof items, n: number, name: string) => {
      const tail = list.slice(-n);
      const ok = tail.filter((x) => x.formats.includes('graphic')).length;
      if (list.length && ok < n)
        warnings.push(
          `${name}: ${n} nhóm cuối thường có câu graphic (đang có ${ok}/${n}).`,
        );
    };
    graphicTail(p3, 3, 'Part 3');
    graphicTail(
      items.filter((x) => x.part === 'P4'),
      2,
      'Part 4',
    );
    const noCross = multis.filter(
      (m) => !m.formats.includes('cross-reference'),
    );
    if (noCross.length)
      warnings.push(
        `Part 7: mỗi bộ nhiều văn bản thường có 1–2 câu nối thông tin, ${noCross.length} bộ chưa có (${noCross.map((m) => m.code ?? '?').join(', ')}).`,
      );
  }

  // Trạng thái duyệt, audio, thời lượng
  const notApproved = items.filter((x) => x.status !== 'approved');
  if (notApproved.length)
    blocking.push(
      `${notApproved.reduce((s, x) => s + x.size, 0)} câu chưa được duyệt (${notApproved
        .map((x) => x.code ?? '?')
        .slice(0, 5)
        .join(', ')}${notApproved.length > 5 ? '…' : ''}).`,
    );
  const noAudio = items.filter((x) => x.missingAudio);
  if (noAudio.length)
    blocking.push(
      `${noAudio.length} mục phần Nghe chưa có audio (${noAudio
        .map((x) => x.code ?? '?')
        .slice(0, 5)
        .join(', ')}).`,
    );
  if (!test.durationMinutes || test.durationMinutes <= 0)
    blocking.push('Chưa đặt thời lượng.');

  return { parts, blocking, warnings };
}
