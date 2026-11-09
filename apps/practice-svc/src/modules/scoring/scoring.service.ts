import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { AttemptScore } from './entities/attempt-score.entity';
import {
  computeScaledScores,
  loadConversionTable,
  questionsInScope,
} from './scaled-score';
import { Attempt } from '../attempts/entities/attempt.entity';
import { AttemptAnswer } from '../attempts/entities/attempt-answer.entity';
import { AttemptAnswerGrading } from '../attempts/entities/attempt-answer-grading.entity';
import {
  fetchGrading,
  type GradingData,
} from '../../common/clients/content-svc.client';

@Injectable()
export class UscoringService {
  private readonly logger = new Logger(UscoringService.name);

  constructor(
    private dataSource: DataSource,
    @InjectRepository(Attempt)
    private attemptRepository: Repository<Attempt>,
    @InjectRepository(AttemptAnswer)
    private attemptAnswerRepository: Repository<AttemptAnswer>,
    @InjectRepository(AttemptAnswerGrading)
    private attemptAnswerGradingRepository: Repository<AttemptAnswerGrading>,
  ) {}

  /**
   * Chấm một lượt đã lưu. `grading`: dữ liệu chấm đã lấy sẵn (submitAttempt lấy trước khi lưu bài,
   * để content-svc không trả lời thì báo lỗi mà chưa ghi gì); không truyền thì tự gọi content-svc.
   */
  async scoreAttempt(attemptId: string, grading?: GradingData): Promise<any> {
    this.logger.log(`Starting scoring for attempt ${attemptId}`);

    const attempt = await this.attemptRepository.findOne({
      where: { id: attemptId },
    });
    if (!attempt) {
      this.logger.error(`Attempt ${attemptId} not found`);
      return;
    }

    const answers = await this.attemptAnswerRepository.find({
      where: { attempt: { id: attemptId } },
    });

    if (!answers || answers.length === 0) {
      this.logger.warn(`Attempt ${attemptId} has no answers to score`);
      return;
    }

    // Đáp án, Part, chủ đề, kho của câu: content-svc là chủ dữ liệu (FR-15: chấm theo phiên bản
    // câu hỏi hiện hành — content-svc đã tính sẵn correctLabel từ snapshot của phiên bản đó)
    const data =
      grading ??
      (await fetchGrading(
        attempt.testId,
        answers.map((a) => a.questionId),
      ));

    let listeningCorrect = 0;
    let readingCorrect = 0;

    const gradingsToSave: AttemptAnswerGrading[] = [];
    const answersToUpdate: AttemptAnswer[] = [];

    for (const ans of answers) {
      const q = data.questions[ans.questionId];
      if (!q?.correctLabel) {
        continue;
      }

      // Chấm theo nhãn của phiên bản: lựa chọn học viên chọn mang nhãn nào
      const isCorrect =
        !!ans.selectedChoiceId &&
        q.choiceLabels[ans.selectedChoiceId] === q.correctLabel;

      ans.isCorrect = isCorrect;
      if (q.revisionId) ans.questionRevisionId = q.revisionId;
      // Lưu kèm để báo cáo / dashboard không phải join sang content_svc
      ans.partNumber = q.part;
      ans.skill = q.skill;
      ans.grammarTopicIds = q.grammarTopicIds;
      ans.vocabTopicIds = q.vocabTopicIds;
      ans.pool = q.pool;
      answersToUpdate.push(ans);

      const graded = this.attemptAnswerGradingRepository.create({
        attemptAnswer: ans,
        graderType: 'ai',
        rawScore: isCorrect ? 1 : 0,
        maxRawScore: 1,
        feedback: isCorrect ? 'Correct' : 'Incorrect',
      });
      gradingsToSave.push(graded);

      if (isCorrect) {
        if (q.skill === 'listening') {
          listeningCorrect++;
        } else if (q.skill === 'reading') {
          readingCorrect++;
        }
      }
    }

    const scores = await this.dataSource.transaction(async (manager) => {
      if (answersToUpdate.length > 0) {
        await manager.save(AttemptAnswer, answersToUpdate);
      }
      if (gradingsToSave.length > 0) {
        await manager.save(AttemptAnswerGrading, gradingsToSave);
      }

      // Mini / làm theo phần: quy số câu đúng về thang 100 câu theo số câu của đề trong phạm vi bài.
      // Kỹ năng không có trong bài thì không ghi điểm; điểm tổng chỉ ghi khi có cả Nghe lẫn Đọc.
      const scaled = computeScaledScores(
        { listening: listeningCorrect, reading: readingCorrect },
        questionsInScope(data.test?.partCounts ?? [], attempt.scope),
        await loadConversionTable(manager, data.test?.examId),
      );

      const rows: AttemptScore[] = [];
      for (const [skill, score, maxScore] of [
        ['listening', scaled.listeningScaled, 495],
        ['reading', scaled.readingScaled, 495],
        ['total', scaled.totalScaled, 990],
      ] as const) {
        if (score != null)
          rows.push(
            manager.create(AttemptScore, { attempt, skill, score, maxScore }),
          );
      }
      if (rows.length) await manager.save(AttemptScore, rows);

      return scaled;
    });

    this.logger.log(
      `Scoring completed for attempt ${attemptId}: L=${listeningCorrect}, R=${readingCorrect}, Scaled=${scores.totalScaled}`,
    );

    // Gửi kèm event attempt.submitted cho analytics-svc (docs/api-contracts/attempt-submitted-event.md)
    const detailedAnswers = answersToUpdate.map((ans) => {
      const q = data.questions[ans.questionId];
      return {
        questionId: ans.questionId,
        selectedChoiceId: ans.selectedChoiceId,
        answerText: ans.answerText,
        isCorrect: ans.isCorrect,
        partId: q.part,
        grammarTopicId: q.grammarTopicIds[0],
        grammarTopicIds: q.grammarTopicIds,
        vocabTopicId: q.vocabTopicId,
        // Đủ mọi chủ đề từ vựng của câu (vocabTopicId chỉ giữ để tương thích consumer cũ)
        vocabTopicIds: q.vocabTopicIds ?? [],
        // Dạng câu → analytics tính năng lực Listening theo dạng câu (Part 1–4)
        formatIds: q.formatIds ?? [],
        difficulty: q.difficulty,
        pool: q.pool,
        timeSpentSeconds: ans.timeSpentSeconds,
      };
    });

    return {
      raw: {
        listening: listeningCorrect,
        reading: readingCorrect,
      },
      scaled: scores,
      detailedAnswers,
    };
  }
}
