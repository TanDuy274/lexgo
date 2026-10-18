/**
 * F7 – Duyệt câu hỏi: QuestionsService.review(). Mỗi `it` là một ca UTCID trong scripts/testing/specs/F7.json
 * (sheet F7_DuyetCauHoi của docs/testing/Lexgo_TestCase.xlsx); sửa ca ở một bên thì sửa cả hai.
 *
 * Repo giả: questionRepo.findOne (đi qua _findOneWithRelations thật), choiceRepo.find, questionRepo.save.
 * Điều kiện duyệt là approvalIssues() thật (question-rules.ts).
 */
import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { Repository } from 'typeorm';
import type { Choice } from './entities/choice.entity';
import type { Question } from './entities/question.entity';
import { QuestionsService } from './questions.service';
import type { ReviewQuestionDto } from './dto/review-question.dto';

const REVIEWER = 'reviewer-1';

/** Câu Part 5 đủ điều kiện duyệt */
const validQuestion = (over: Partial<Question> = {}): Question =>
  ({
    id: 'q1',
    source: 'manual',
    pool: 'practice',
    reviewStatus: 'pending',
    reviewNote: null,
    content: 'The quarterly report ------- by Friday.',
    difficulty: 'medium',
    explanation: 'Câu bị động thì tương lai: will be submitted.',
    part: { code: 'P5' },
    passage: null,
    grammarTopics: [{ id: 1 }],
    vocabTopics: [],
    difficultyConfirmedAt: null,
    difficultyConfirmedBy: null,
    ...over,
  }) as unknown as Question;

const choices = (correct = 1): Partial<Choice>[] =>
  ['A', 'B', 'C', 'D'].map((label, i) => ({ label, isCorrect: i < correct }));

describe('F7 – Duyệt câu hỏi', () => {
  let question: Question | null;
  let choiceRows: Partial<Choice>[];
  let save: jest.Mock;
  let findChoices: jest.Mock;
  let service: QuestionsService;

  beforeEach(() => {
    question = validQuestion();
    choiceRows = choices();
    save = jest.fn((q: Question) => Promise.resolve(q));
    findChoices = jest.fn(() => Promise.resolve(choiceRows));
    const questionRepo = {
      findOne: jest.fn(() => Promise.resolve(question)),
      save,
    };
    const repo = {} as never;
    service = new QuestionsService(
      questionRepo as unknown as Repository<Question>,
      { find: findChoices } as unknown as Repository<Choice>,
      repo,
      repo,
      repo,
      repo,
      repo,
      repo,
      repo,
      repo,
      {} as never,
    );
  });

  const review = (dto: Partial<ReviewQuestionDto>) =>
    service.review('q1', dto as ReviewQuestionDto, REVIEWER);

  /** Lỗi 400 của review(): [thông báo, issues] */
  const badRequest = async (p: Promise<unknown>) => {
    const err = await p.then(
      () => {
        throw new Error('review() không ném lỗi');
      },
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(BadRequestException);
    const body = (err as BadRequestException).getResponse() as {
      message: string;
      issues?: string[];
    };
    return { message: body.message, issues: body.issues };
  };

  it('UTCID01: duyệt câu soạn tay đủ điều kiện → approved, xóa ghi chú', async () => {
    question = validQuestion({ reviewNote: 'Sửa lại đáp án C' });
    await expect(review({ status: 'approved' })).resolves.toEqual({
      id: 'q1',
      status: 'approved',
      reviewedBy: REVIEWER,
    });
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        reviewStatus: 'approved',
        reviewedBy: REVIEWER,
        reviewNote: null,
      }),
    );
  });

  it('UTCID02: câu AI thuộc kho luyện → duyệt được, không cần xác nhận độ khó', async () => {
    question = validQuestion({ source: 'ai', pool: 'practice' });
    await expect(review({ status: 'approved' })).resolves.toHaveProperty(
      'status',
      'approved',
    );
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('UTCID03: câu AI thuộc kho đề chưa xác nhận độ khó → 400', async () => {
    question = validQuestion({ source: 'ai', pool: 'exam' });
    expect(await badRequest(review({ status: 'approved' }))).toEqual({
      message: 'Câu AI thuộc kho đề cần xác nhận độ khó trước khi duyệt.',
      issues: ['Chưa xác nhận độ khó.'],
    });
    expect(save).not.toHaveBeenCalled();
  });

  it('UTCID04: câu AI kho đề, người duyệt xác nhận độ khó kèm lần duyệt → approved, ghi người / thời điểm', async () => {
    question = validQuestion({ source: 'ai', pool: 'exam' });
    await expect(
      review({ status: 'approved', difficultyConfirmed: true }),
    ).resolves.toHaveProperty('status', 'approved');
    const saved = save.mock.calls[0][0] as Question;
    expect(saved.difficultyConfirmedBy).toBe(REVIEWER);
    expect(saved.difficultyConfirmedAt).toBeInstanceOf(Date);
  });

  it('UTCID05: câu AI kho đề đã xác nhận độ khó từ trước → duyệt được', async () => {
    question = validQuestion({
      source: 'ai',
      pool: 'exam',
      difficultyConfirmedAt: new Date('2026-10-10'),
      difficultyConfirmedBy: 'reviewer-0',
    });
    await expect(review({ status: 'approved' })).resolves.toHaveProperty(
      'status',
      'approved',
    );
    expect((save.mock.calls[0][0] as Question).difficultyConfirmedBy).toBe(
      'reviewer-0',
    );
  });

  it('UTCID06: câu chưa đủ điều kiện (2 đáp án đúng, thiếu giải thích) → 400 kèm danh sách lỗi', async () => {
    question = validQuestion({ explanation: '  ' });
    choiceRows = choices(2);
    expect(await badRequest(review({ status: 'approved' }))).toEqual({
      message: 'Câu hỏi chưa đủ điều kiện duyệt.',
      issues: ['Phải có đúng 1 đáp án đúng.', 'Chưa có giải thích.'],
    });
    expect(save).not.toHaveBeenCalled();
  });

  it('UTCID07: trả lại có lý do → rejected, ghi chú là lý do đã bỏ khoảng trắng', async () => {
    await expect(
      review({ status: 'rejected', reason: '  Đáp án B cũng đúng.  ' }),
    ).resolves.toHaveProperty('status', 'rejected');
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        reviewStatus: 'rejected',
        reviewNote: 'Đáp án B cũng đúng.',
      }),
    );
  });

  it('UTCID08: trả lại không ghi lý do → 400', async () => {
    expect(await badRequest(review({ status: 'rejected' }))).toEqual({
      message: 'Trả lại câu hỏi cần ghi lý do cho người soạn.',
      issues: undefined,
    });
    expect(save).not.toHaveBeenCalled();
  });

  it('UTCID09: trả lại với lý do toàn khoảng trắng → 400', async () => {
    expect(
      await badRequest(review({ status: 'rejected', reason: '   \n ' })),
    ).toEqual({
      message: 'Trả lại câu hỏi cần ghi lý do cho người soạn.',
      issues: undefined,
    });
    expect(save).not.toHaveBeenCalled();
  });

  it('UTCID10: trả lại câu chưa đủ điều kiện duyệt → vẫn trả lại được (không kiểm điều kiện duyệt)', async () => {
    question = validQuestion({ explanation: null as unknown as string });
    choiceRows = choices(0);
    await expect(
      review({ status: 'rejected', reason: 'Thiếu đáp án đúng' }),
    ).resolves.toHaveProperty('status', 'rejected');
    expect(findChoices).not.toHaveBeenCalled();
  });

  it('UTCID11: đưa câu đã trả lại về chờ duyệt → pending, xóa ghi chú', async () => {
    question = validQuestion({
      reviewStatus: 'rejected' as Question['reviewStatus'],
      reviewNote: 'Đáp án B cũng đúng.',
    });
    await expect(review({ status: 'pending' })).resolves.toHaveProperty(
      'status',
      'pending',
    );
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ reviewStatus: 'pending', reviewNote: null }),
    );
  });

  it('UTCID12: người duyệt chốt lại độ khó khi duyệt → lưu độ khó mới', async () => {
    await review({ status: 'approved', difficulty: 'hard' });
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ reviewStatus: 'approved', difficulty: 'hard' }),
    );
  });

  it('UTCID13: câu AI kho đề, đổi độ khó nhưng không đánh dấu đã xác nhận → 400', async () => {
    question = validQuestion({ source: 'ai', pool: 'exam' });
    expect(
      await badRequest(review({ status: 'approved', difficulty: 'hard' })),
    ).toEqual({
      message: 'Câu AI thuộc kho đề cần xác nhận độ khó trước khi duyệt.',
      issues: ['Chưa xác nhận độ khó.'],
    });
    expect(save).not.toHaveBeenCalled();
  });

  it('UTCID14: id câu hỏi không tồn tại → 404', async () => {
    question = null;
    await expect(review({ status: 'approved' })).rejects.toThrow(
      new NotFoundException('Question q1 not found'),
    );
    expect(save).not.toHaveBeenCalled();
  });

  // ─── Luật duyệt theo Part (approvalIssues / structureIssues) ───────────────

  /** Duyệt câu phải bị chặn với đúng danh sách lỗi, không lưu */
  const expectIssues = async (issues: string[]) => {
    expect(await badRequest(review({ status: 'approved' }))).toEqual({
      message: 'Câu hỏi chưa đủ điều kiện duyệt.',
      issues,
    });
    expect(save).not.toHaveBeenCalled();
  };
  const expectApproved = async () => {
    await expect(review({ status: 'approved' })).resolves.toHaveProperty(
      'status',
      'approved',
    );
    expect(save).toHaveBeenCalledTimes(1);
  };
  const listeningGroup = (audioUrl: string | null) =>
    ({ id: 'g1', audioUrl, imageUrl: null }) as unknown as Question['passage'];

  it('UTCID15: Part 1 thiếu ảnh và audio → 400', async () => {
    question = validQuestion({ part: { code: 'P1' } as Question['part'] });
    await expectIssues(['Part 1 cần ảnh.', 'Part 1 cần audio.']);
  });

  it('UTCID16: Part 1 có ảnh và audio → duyệt được', async () => {
    question = validQuestion({
      part: { code: 'P1' } as Question['part'],
      imageUrl: 'images/p1.jpg',
      audioUrl: 'audio/p1.mp3',
      grammarTopics: [],
    });
    await expectApproved();
  });

  it('UTCID17: Part 2 có 4 đáp án (cần 3) và thiếu audio → 400', async () => {
    question = validQuestion({ part: { code: 'P2' } as Question['part'] });
    await expectIssues([
      'Part 2 cần 3 đáp án (đang có 4).',
      'Part 2 cần audio.',
    ]);
  });

  it('UTCID18: Part 2 có 3 đáp án và audio → duyệt được', async () => {
    question = validQuestion({
      part: { code: 'P2' } as Question['part'],
      audioUrl: 'audio/p2.mp3',
    });
    choiceRows = choices().slice(0, 3);
    await expectApproved();
  });

  it('UTCID19: câu Part 3 không thuộc nhóm nào → 400', async () => {
    question = validQuestion({ part: { code: 'P3' } as Question['part'] });
    await expectIssues(['Part 3 phải thuộc một nhóm câu (đoạn văn/bài nghe).']);
  });

  it('UTCID20: câu Part 4 thuộc nhóm nhưng bài nghe chưa có audio → 400', async () => {
    question = validQuestion({
      part: { code: 'P4' } as Question['part'],
      passage: listeningGroup(null),
    });
    await expectIssues(['Bài nghe của nhóm chưa có audio.']);
  });

  it('UTCID21: câu Part 7 thuộc nhóm (không cần audio) → duyệt được', async () => {
    question = validQuestion({
      part: { code: 'P7' } as Question['part'],
      passage: listeningGroup(null),
      grammarTopics: [],
    });
    await expectApproved();
  });

  it('UTCID22: câu Part 5 không có chỗ trống → 400', async () => {
    question = validQuestion({
      content: 'The quarterly report is due Friday.',
    });
    await expectIssues(['Câu Part 5 cần chỗ trống (-------).']);
  });

  it('UTCID23: chưa có độ khó → 400', async () => {
    question = validQuestion({ difficulty: null as unknown as string });
    await expectIssues(['Chưa có độ khó.']);
  });

  it('UTCID24: câu Part 5 không gắn chủ đề ngữ pháp / từ vựng → 400', async () => {
    question = validQuestion({ grammarTopics: [], vocabTopics: [] });
    await expectIssues([
      'Part 5/6 cần ít nhất 1 chủ đề ngữ pháp hoặc từ vựng.',
    ]);
  });

  it('UTCID25: câu Part 5 chỉ gắn chủ đề từ vựng → duyệt được', async () => {
    question = validQuestion({
      grammarTopics: [],
      vocabTopics: [{ id: 3 }] as Question['vocabTopics'],
    });
    await expectApproved();
  });

  it('UTCID26: câu chưa chọn Part → 400', async () => {
    question = validQuestion({ part: null as unknown as Question['part'] });
    await expectIssues(['Chưa chọn Part.']);
  });
});
