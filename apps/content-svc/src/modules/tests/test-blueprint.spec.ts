/**
 * F8 – Kiểm tra đề trước khi xuất bản: checkTest() (test-blueprint.ts). Mỗi `it` là một ca UTCID trong
 * scripts/testing/specs/F8.json (sheet F8_KiemTraDe của docs/testing/Lexgo_TestCase.xlsx); sửa ca ở một bên thì sửa cả hai.
 *
 * fullTest() dựng một Full test hợp lệ theo khung (200 câu, mọi quy tắc chặn lẫn cảnh báo đều thỏa), mỗi ca
 * chỉ đổi đúng một chỗ rồi kiểm danh sách chặn (blocking) và cảnh báo (warnings).
 */
import { checkTest } from './test-blueprint';

type Q = Parameters<typeof checkTest>[1][number];
type Unit = Q[]; // một câu lẻ hoặc một nhóm câu (passage)

const LISTENING = ['P1', 'P2', 'P3', 'P4'];
const skillOf = (part: string) =>
  LISTENING.includes(part) ? 'listening' : 'reading';
const pad = (n: number) => String(n).padStart(2, '0');

let seq = 0;

function single(part: string, n: number, over: Partial<Q> = {}): Unit {
  const code = `${part}-${pad(n)}`;
  return [
    {
      id: `q-${code}-${++seq}`,
      code,
      source: 'manual',
      reviewStatus: 'approved',
      audioUrl: LISTENING.includes(part) ? `audio/${code}.mp3` : null,
      content: `Câu ${code}`,
      part: { code: part, skill: skillOf(part) },
      passage: null,
      questionFormats: [],
      ...over,
    } as Q,
  ];
}

type GroupOpts = {
  speakerCount?: number | null;
  documents?: number | null;
  /** dạng câu của từng câu trong nhóm */
  formats?: string[][];
  source?: string;
};

function group(
  part: string,
  code: string,
  size: number,
  opts: GroupOpts = {},
): Unit {
  const passage = {
    id: `g-${code}`,
    code,
    source: opts.source ?? 'manual',
    audioUrl: LISTENING.includes(part) ? `audio/${code}.mp3` : null,
    content: null,
    documents:
      opts.documents == null
        ? null
        : Array.from({ length: opts.documents }, (_, i) => ({
            type: 'email',
            content: `Văn bản ${i + 1}`,
          })),
    speakerCount: opts.speakerCount ?? null,
  };
  return Array.from({ length: size }, (_, i) => ({
    id: `q-${code}-${i + 1}-${++seq}`,
    code: `${code}.${i + 1}`,
    source: opts.source ?? 'manual',
    reviewStatus: 'approved',
    audioUrl: null, // câu nghe trong nhóm dùng audio của nhóm
    content: `Câu ${i + 1} của ${code}`,
    part: { code: part, skill: skillOf(part) },
    passage,
    questionFormats: (opts.formats?.[i] ?? []).map((c) => ({ code: c })),
  })) as Q[];
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
const P7_SINGLE_SIZES = [2, 2, 2, 3, 3, 3, 3, 3, 4, 4]; // 10 bài đơn / 29 câu

/** Full test hợp lệ, theo từng Part (mỗi Part là danh sách mục) để các ca dễ sửa đúng một chỗ */
function fullTest(): Record<string, Unit[]> {
  return {
    P1: range(6).map((i) => single('P1', i)),
    P2: range(25).map((i) => single('P2', i)),
    // 13 hội thoại × 3 câu: 1 hội thoại 3 người, 3 nhóm cuối có câu graphic
    P3: range(13).map((i) =>
      group('P3', `P3-G${pad(i)}`, 3, {
        speakerCount: i === 1 ? 3 : 2,
        formats: i > 10 ? [[], [], ['graphic']] : [],
      }),
    ),
    // 10 bài nói × 3 câu: 2 nhóm cuối có câu graphic
    P4: range(10).map((i) =>
      group('P4', `P4-G${pad(i)}`, 3, {
        formats: i > 8 ? [[], [], ['graphic']] : [],
      }),
    ),
    P5: range(30).map((i) => single('P5', i)),
    // 4 đoạn × 4 câu, mỗi đoạn đúng 1 câu chèn câu (câu đầu)
    P6: range(4).map((i) =>
      group('P6', `P6-G${pad(i)}`, 4, { formats: [['sentence-insertion']] }),
    ),
    // 10 bài đơn → 2 bộ đôi → 3 bộ ba, mỗi bộ nhiều văn bản có câu nối thông tin
    P7: [
      ...P7_SINGLE_SIZES.map((size, i) =>
        group('P7', `P7-S${pad(i + 1)}`, size, { documents: 1 }),
      ),
      ...range(2).map((i) =>
        group('P7', `P7-D${i}`, 5, {
          documents: 2,
          formats: [[], ['cross-reference']],
        }),
      ),
      ...range(3).map((i) =>
        group('P7', `P7-T${i}`, 5, {
          documents: 3,
          formats: [[], ['cross-reference']],
        }),
      ),
    ],
  };
}

const flat = (parts: Record<string, Unit[]>) =>
  ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7'].flatMap((p) =>
    (parts[p] ?? []).flat(),
  );

const FULL = { type: 'full_test', durationMinutes: 120 };

/** Kiểm Full test sau khi sửa: trả { blocking, warnings } */
function checkFull(
  mutate: (parts: Record<string, Unit[]>) => void = () => {},
  test = FULL,
) {
  const parts = fullTest();
  mutate(parts);
  const { blocking, warnings } = checkTest(test, flat(parts));
  return { blocking, warnings };
}

describe('F8 – Kiểm tra đề trước khi xuất bản', () => {
  it('UTCID01: Full test đúng khung → không chặn, không cảnh báo', () => {
    const parts = fullTest();
    expect(flat(parts)).toHaveLength(200);
    const r = checkTest(FULL, flat(parts));
    expect(r.blocking).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(r.parts.map((p) => [p.code, p.current.questions])).toEqual([
      ['P1', 6],
      ['P2', 25],
      ['P3', 39],
      ['P4', 30],
      ['P5', 30],
      ['P6', 16],
      ['P7', 54],
    ]);
  });

  it('UTCID02: thiếu 1 câu Part 5 → chặn', () => {
    expect(checkFull((p) => p.P5.pop())).toEqual({
      blocking: ['Part 5 có 29 câu, cần 30.'],
      warnings: [],
    });
  });

  it('UTCID03: câu Part 5 xếp trước Part 1 → chặn sai thứ tự', () => {
    const parts = fullTest();
    const questions = flat(parts);
    const p5 = questions.findIndex((q) => q.part.code === 'P5');
    const [moved] = questions.splice(p5, 1);
    questions.unshift(moved);
    const { blocking, warnings } = checkTest(FULL, questions);
    expect({ blocking, warnings }).toEqual({
      blocking: ['Câu hỏi chưa xếp theo thứ tự Part 1 → 7.'],
      warnings: [],
    });
  });

  it('UTCID04: nhóm Part 3 có 4 câu (nhóm kế bên 2 câu) → chặn cỡ nhóm', () => {
    expect(
      checkFull((p) => {
        p.P3[0] = group('P3', 'P3-G01', 4, { speakerCount: 3 });
        p.P3[1] = group('P3', 'P3-G02', 2, { speakerCount: 2 });
      }),
    ).toEqual({
      blocking: ['Part 3: mỗi nhóm phải có 3 câu (P3-G01, P3-G02).'],
      warnings: [],
    });
  });

  it('UTCID05: đoạn Part 6 có 5 câu (đoạn kế bên 3 câu) → chặn cỡ nhóm', () => {
    expect(
      checkFull((p) => {
        p.P6[0] = group('P6', 'P6-G01', 5, {
          formats: [['sentence-insertion']],
        });
        p.P6[1] = group('P6', 'P6-G02', 3, {
          formats: [['sentence-insertion']],
        });
      }),
    ).toEqual({
      blocking: ['Part 6: mỗi nhóm phải có 4 câu (P6-G01, P6-G02).'],
      warnings: [],
    });
  });

  it('UTCID06: các câu của một nhóm không liền nhau → chặn nhóm bị tách rời', () => {
    const r = checkFull((p) => {
      const first = p.P3[0].shift()!;
      p.P3.splice(2, 0, [first]); // câu 1 của P3-G01 nằm sau P3-G02
    });
    // Hai mảnh của P3-G01 bị đếm thành 2 nhóm → kéo theo sai số nhóm và cỡ nhóm
    expect(r).toEqual({
      blocking: [
        'Nhóm P3-G01 bị tách rời, các câu của một nhóm phải liền nhau.',
        'Part 3 có 14 nhóm, cần 13.',
        'Part 3: mỗi nhóm phải có 3 câu (P3-G01, P3-G01).',
      ],
      warnings: [],
    });
  });

  it('UTCID07: câu lẻ lọt vào Part nhóm (Part 4) → chặn', () => {
    // Giữ đủ 30 câu / 10 nhóm: nhóm đầu bớt 1 câu, câu đó thành câu lẻ ngay sau nhóm
    const r = checkFull((p) => {
      p.P4[0] = group('P4', 'P4-G01', 2);
      p.P4.splice(1, 0, single('P4', 99));
    });
    expect(r).toEqual({
      blocking: [
        'Part 4: mỗi nhóm phải có 3 câu (P4-G01).',
        'Part 4 có câu không thuộc nhóm nào.',
      ],
      warnings: [],
    });
  });

  it('UTCID08: nhóm câu lọt vào Part câu lẻ (Part 5) → chặn', () => {
    const r = checkFull((p) => {
      p.P5.splice(28, 2, group('P5', 'P5-G01', 2));
    });
    expect(r).toEqual({ blocking: ['Part 5 chỉ gồm câu lẻ.'], warnings: [] });
  });

  it('UTCID09: hội thoại Part 3 (nội dung mới) chưa khai báo số người nói → chặn', () => {
    expect(
      checkFull((p) => {
        p.P3[4] = group('P3', 'P3-G05', 3, { speakerCount: null });
      }),
    ).toEqual({
      blocking: ['Hội thoại P3-G05 chưa khai báo số người nói (2 hoặc 3).'],
      warnings: [],
    });
  });

  it('UTCID10: hội thoại Part 3 dữ liệu mẫu chưa khai báo số người nói → chỉ cảnh báo', () => {
    expect(
      checkFull((p) => {
        p.P3[4] = group('P3', 'P3-G05', 3, {
          speakerCount: null,
          source: 'mock',
        });
      }),
    ).toEqual({
      blocking: [],
      warnings: ['Dữ liệu mẫu: 1 nhóm chưa khai báo số người nói (P3-G05).'],
    });
  });

  it('UTCID11: đoạn Part 6 không có câu chèn câu → chặn', () => {
    expect(
      checkFull((p) => {
        p.P6[1] = group('P6', 'P6-G02', 4);
      }),
    ).toEqual({
      blocking: ['Đoạn P6-G02 (Part 6) phải có đúng 1 câu chèn câu.'],
      warnings: [],
    });
  });

  it('UTCID12: đoạn Part 6 có 2 câu chèn câu → chặn', () => {
    expect(
      checkFull((p) => {
        p.P6[1] = group('P6', 'P6-G02', 4, {
          formats: [['sentence-insertion'], ['sentence-insertion']],
        });
      }),
    ).toEqual({
      blocking: ['Đoạn P6-G02 (Part 6) phải có đúng 1 câu chèn câu.'],
      warnings: [],
    });
  });

  it('UTCID13: bộ 5 câu Part 7 chỉ có 1 văn bản → chặn', () => {
    const r = checkFull((p) => {
      p.P7[10] = group('P7', 'P7-D1', 5, {
        documents: 1,
        formats: [[], ['cross-reference']],
      });
    });
    expect(r).toEqual({
      blocking: [
        'Bộ P7-D1 có 5 câu nhưng chỉ có 1 văn bản (bộ đôi/ba cần 2–3).',
        'Part 7 cần 2 bộ đôi + 3 bộ ba (đang có 1 đôi, 3 ba).',
      ],
      warnings: [],
    });
  });

  it('UTCID14: bộ 5 câu Part 7 chưa khai báo các văn bản → chặn', () => {
    expect(
      checkFull((p) => {
        p.P7[10] = group('P7', 'P7-D1', 5, {
          documents: null,
          formats: [[], ['cross-reference']],
        });
      }),
    ).toEqual({
      blocking: ['Bộ P7-D1 chưa khai báo các văn bản (bộ đôi/ba).'],
      warnings: [],
    });
  });

  it('UTCID15: 3 bộ đôi + 2 bộ ba → chặn', () => {
    expect(
      checkFull((p) => {
        p.P7[12] = group('P7', 'P7-D3', 5, {
          documents: 2,
          formats: [[], ['cross-reference']],
        });
      }),
    ).toEqual({
      blocking: ['Part 7 cần 2 bộ đôi + 3 bộ ba (đang có 3 đôi, 2 ba).'],
      warnings: [],
    });
  });

  it('UTCID16: Part 7 có 11 bài đơn (vẫn 29 câu) → chặn', () => {
    const r = checkFull((p) => {
      // bài đơn 4 câu cuối tách thành 2 bài 2 câu
      p.P7.splice(
        9,
        1,
        group('P7', 'P7-S10', 2, { documents: 1 }),
        group('P7', 'P7-S11', 2, { documents: 1 }),
      );
    });
    expect(r).toEqual({
      blocking: [
        'Part 7 có 16 nhóm, cần 15.',
        'Part 7 bài đơn cần 10 bài / 29 câu (đang có 11 bài / 29 câu).',
      ],
      warnings: [],
    });
  });

  it('UTCID17: bài đơn Part 7 chỉ có 1 câu → chặn', () => {
    const r = checkFull((p) => {
      p.P7[0] = group('P7', 'P7-S01', 1, { documents: 1 });
      p.P7[3] = group('P7', 'P7-S04', 4, { documents: 1 });
    });
    expect(r).toEqual({
      blocking: ['Bài đơn P7-S01 phải có 2–4 câu.'],
      warnings: [],
    });
  });

  it('UTCID18: 1 câu lẻ chưa duyệt → chặn', () => {
    expect(
      checkFull((p) => {
        p.P5[0][0].reviewStatus = 'pending' as Q['reviewStatus'];
      }),
    ).toEqual({
      blocking: ['1 câu chưa được duyệt (P5-01).'],
      warnings: [],
    });
  });

  it('UTCID19: 1 câu trong nhóm bị trả lại → cả nhóm chưa duyệt', () => {
    expect(
      checkFull((p) => {
        p.P3[0][1].reviewStatus = 'rejected' as Q['reviewStatus'];
      }),
    ).toEqual({
      blocking: ['3 câu chưa được duyệt (P3-G01).'],
      warnings: [],
    });
  });

  it('UTCID20: câu Part 2 chưa có audio → chặn', () => {
    expect(
      checkFull((p) => {
        p.P2[0][0].audioUrl = null;
      }),
    ).toEqual({
      blocking: ['1 mục phần Nghe chưa có audio (P2-01).'],
      warnings: [],
    });
  });

  it('UTCID21: thời lượng 0 phút → chặn', () => {
    expect(
      checkFull(undefined, { type: 'full_test', durationMinutes: 0 }),
    ).toEqual({
      blocking: ['Chưa đặt thời lượng.'],
      warnings: [],
    });
  });

  it('UTCID22: chưa đặt thời lượng (null) → chặn', () => {
    expect(
      checkFull(undefined, {
        type: 'full_test',
        durationMinutes: null as unknown as number,
      }),
    ).toEqual({ blocking: ['Chưa đặt thời lượng.'], warnings: [] });
  });

  it('UTCID23: đề chưa có câu nào → chặn', () => {
    const r = checkTest(FULL, []);
    expect(r.blocking).toEqual([
      'Đề chưa có câu hỏi.',
      'Part 1 có 0 câu, cần 6.',
      'Part 2 có 0 câu, cần 25.',
      'Part 3 có 0 nhóm, cần 13.',
      'Part 3 có 0 câu, cần 39.',
      'Part 4 có 0 nhóm, cần 10.',
      'Part 4 có 0 câu, cần 30.',
      'Part 5 có 0 câu, cần 30.',
      'Part 6 có 0 nhóm, cần 4.',
      'Part 6 có 0 câu, cần 16.',
      'Part 7 có 0 nhóm, cần 15.',
      'Part 7 có 0 câu, cần 54.',
    ]);
    expect(r.warnings).toEqual([]);
  });

  it('UTCID24: đề luyện theo Part có 2 Part → chặn', () => {
    const questions = [
      ...range(3).flatMap((i) => single('P5', i)),
      ...group('P6', 'P6-G01', 4, { formats: [['sentence-insertion']] }),
    ];
    const r = checkTest(
      { type: 'part_practice', durationMinutes: 15 },
      questions,
    );
    expect(r.blocking).toEqual([
      'Đề luyện theo Part chỉ được có 1 Part (đang có Part 5, Part 6).',
    ]);
  });

  it('UTCID25: Mini test đủ theo khung tùy chỉnh → không chặn, không cảnh báo', () => {
    const questions = [
      ...range(2).flatMap((i) => single('P1', i)),
      ...range(5).flatMap((i) => single('P2', i)),
      ...range(10).flatMap((i) => single('P5', i)),
      ...group('P6', 'P6-G01', 4, { formats: [['sentence-insertion']] }),
    ];
    const blueprint = {
      parts: {
        P1: { questions: 2 },
        P2: { questions: 5 },
        P5: { questions: 10 },
        P6: { groups: 1, questions: 4 },
      },
    };
    const r = checkTest(
      { type: 'mini_test', durationMinutes: 20, blueprint },
      questions,
    );
    expect(r.blocking).toEqual([]);
    expect(r.warnings).toEqual([]);
  });

  it('UTCID26: nhóm Part 3 cuối không có câu graphic → cảnh báo', () => {
    expect(
      checkFull((p) => {
        p.P3[12] = group('P3', 'P3-G13', 3, { speakerCount: 2 });
      }),
    ).toEqual({
      blocking: [],
      warnings: ['Part 3: 3 nhóm cuối thường có câu graphic (đang có 2/3).'],
    });
  });

  it('UTCID27: bộ nhiều văn bản không có câu nối thông tin → cảnh báo', () => {
    expect(
      checkFull((p) => {
        p.P7[14] = group('P7', 'P7-T3', 5, { documents: 3 });
      }),
    ).toEqual({
      blocking: [],
      warnings: [
        'Part 7: mỗi bộ nhiều văn bản thường có 1–2 câu nối thông tin, 1 bộ chưa có (P7-T3).',
      ],
    });
  });

  it('UTCID28: Part 3 không có hội thoại 3 người → cảnh báo', () => {
    expect(
      checkFull((p) => {
        p.P3[0] = group('P3', 'P3-G01', 3, { speakerCount: 2 });
      }),
    ).toEqual({
      blocking: [],
      warnings: ['Part 3 thường có 1–2 hội thoại 3 người (đang có 0).'],
    });
  });

  it('UTCID29: bộ ba xếp trước bộ đôi → cảnh báo thứ tự Part 7', () => {
    expect(
      checkFull((p) => {
        const doubles = p.P7.splice(10, 2);
        p.P7.push(...doubles);
      }),
    ).toEqual({
      blocking: [],
      warnings: ['Part 7 nên xếp bài đơn → bộ đôi → bộ ba.'],
    });
  });

  it('UTCID30: 1 câu trong nhóm còn chờ duyệt (pending) → cả nhóm chưa duyệt', () => {
    expect(
      checkFull((p) => {
        p.P3[0][1].reviewStatus = 'pending' as Q['reviewStatus'];
      }),
    ).toEqual({
      blocking: ['3 câu chưa được duyệt (P3-G01).'],
      warnings: [],
    });
  });

  it('UTCID31: Part 7 chỉ có 4 bộ nhiều văn bản → chặn', () => {
    expect(checkFull((p) => p.P7.pop())).toEqual({
      blocking: [
        'Part 7 có 14 nhóm, cần 15.',
        'Part 7 có 49 câu, cần 54.',
        'Part 7 cần 5 bộ nhiều văn bản (đang có 4).',
      ],
      warnings: [],
    });
  });
});
