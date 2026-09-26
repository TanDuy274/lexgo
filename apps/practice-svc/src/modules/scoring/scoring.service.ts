import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository, In } from 'typeorm';
import { AttemptScore } from './entities/attempt-score.entity';
import { ScoreConversionTable } from './entities/score-conversion-table.entity';
import { Attempt } from '../attempts/entities/attempt.entity';
import { AttemptAnswer } from '../attempts/entities/attempt-answer.entity';
import { AttemptAnswerGrading } from '../attempts/entities/attempt-answer-grading.entity';

@Injectable()
export class UscoringService {
  private readonly logger = new Logger(UscoringService.name);

  constructor(
    private dataSource: DataSource,
    @InjectRepository(AttemptScore)
    private attemptScoreRepository: Repository<AttemptScore>,
    @InjectRepository(ScoreConversionTable)
    private scoreConversionTableRepository: Repository<ScoreConversionTable>,
    @InjectRepository(Attempt)
    private attemptRepository: Repository<Attempt>,
    @InjectRepository(AttemptAnswer)
    private attemptAnswerRepository: Repository<AttemptAnswer>,
    @InjectRepository(AttemptAnswerGrading)
    private attemptAnswerGradingRepository: Repository<AttemptAnswerGrading>,
  ) {}

  async scoreAttempt(attemptId: string): Promise<any> {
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

    const questionIds = answers.map((a) => a.questionId);

    // Bảng quy đổi điểm phụ thuộc exam_id (mỗi đề/format TOEIC có 1 bảng riêng)
    let examId: number | undefined;
    try {
      const examRow = await this.dataSource.query(
        `SELECT exam_id FROM content_svc.tests WHERE id = $1`,
        [attempt.testId],
      );
      examId = examRow[0]?.exam_id;
    } catch (error) {
      this.logger.warn(`Could not resolve exam_id for test ${attempt.testId}: ${error}`);
    }

    // Fetch correct choices and their skills from content_svc
    let correctAnswersMap: Record<string, { choiceId: string; skill: string; partNum?: number; grammarTopicIds: number[]; vocabTopicId?: number; difficulty?: string }> = {};
    try {
      const correctAnswersRaw = await this.dataSource.query(
        `SELECT c.question_id,
                c.id as choice_id,
                p.skill,
                p.name as part_name,
                array_agg(DISTINCT qgt.topic_id) FILTER (WHERE qgt.topic_id IS NOT NULL) as grammar_topic_ids,
                MIN(qvt.topic_id) as vocab_topic_id,
                q.difficulty
         FROM content_svc.choices c
         JOIN content_svc.questions q ON q.id = c.question_id
         JOIN content_svc.parts p ON p.id = q.part_id
         LEFT JOIN content_svc.question_grammar_topics qgt ON qgt.question_id = q.id
         LEFT JOIN content_svc.question_vocab_topics qvt ON qvt.question_id = q.id
         WHERE c.question_id = ANY($1) AND c.is_correct = true
         GROUP BY c.question_id, c.id, p.skill, p.name, q.difficulty`,
        [questionIds],
      );

      correctAnswersRaw.forEach((row: any) => {
        let pNum: number | undefined = undefined;
        if (row.part_name) {
          const match = row.part_name.match(/Part (\d+)/);
          if (match) pNum = parseInt(match[1], 10);
        }

        correctAnswersMap[row.question_id] = {
          choiceId: row.choice_id,
          skill: row.skill,
          partNum: pNum,
          grammarTopicIds: row.grammar_topic_ids || [],
          vocabTopicId: row.vocab_topic_id,
          difficulty: row.difficulty,
        };
      });
    } catch (error) {
      this.logger.error(`Failed to fetch correct answers from content_svc: ${error}`);
      return;
    }

    // FR-15: chấm theo đúng "phiên bản câu hỏi" tại thời điểm nộp bài, không phải bảng
    // sống — phòng trường hợp hiếm admin sửa đáp án đúng NGAY giữa lúc học viên đang làm
    // bài. revisionMap/choiceLabelMap chỉ có dữ liệu cho câu hỏi ĐÃ có revision (tạo qua
    // UI admin hoặc AI-generate); câu hỏi seed thẳng từ mock-test (đa số dữ liệu demo)
    // không có revision nào — các câu đó tự động rơi về chấm theo bảng sống như cũ.
    let revisionMap: Record<
      string,
      { revisionId: string; choicesSnapshot: any[] }
    > = {};
    let choiceLabelMap: Record<string, string> = {};
    try {
      const revisionRows = await this.dataSource.query(
        `SELECT q.id as question_id, qr.id as revision_id, qr.choices_snapshot
         FROM content_svc.questions q
         LEFT JOIN content_svc.question_revisions qr
           ON qr.question_id = q.id AND qr.version_no = q.current_version_no
         WHERE q.id = ANY($1)`,
        [questionIds],
      );
      revisionRows.forEach((row: any) => {
        if (row.revision_id && row.choices_snapshot) {
          revisionMap[row.question_id] = {
            revisionId: row.revision_id,
            choicesSnapshot: row.choices_snapshot,
          };
        }
      });

      const choiceRows = await this.dataSource.query(
        `SELECT id, label FROM content_svc.choices WHERE question_id = ANY($1)`,
        [questionIds],
      );
      choiceRows.forEach((row: any) => {
        choiceLabelMap[row.id] = row.label;
      });
    } catch (error) {
      this.logger.warn(
        `Could not resolve question revisions, chấm theo bảng sống: ${error}`,
      );
    }

    let listeningCorrect = 0;
    let readingCorrect = 0;

    const gradingsToSave: AttemptAnswerGrading[] = [];
    const answersToUpdate: AttemptAnswer[] = [];

    for (const ans of answers) {
      const correctData = correctAnswersMap[ans.questionId];
      if (!correctData) {
        continue;
      }

      const revisionInfo = revisionMap[ans.questionId];
      let isCorrect: boolean;
      if (revisionInfo && ans.selectedChoiceId) {
        const selectedLabel = choiceLabelMap[ans.selectedChoiceId];
        const snapshotChoice = selectedLabel
          ? revisionInfo.choicesSnapshot.find(
              (sc: any) => sc.label === selectedLabel,
            )
          : undefined;
        isCorrect = snapshotChoice
          ? !!snapshotChoice.isCorrect
          : ans.selectedChoiceId === correctData.choiceId;
      } else {
        isCorrect = ans.selectedChoiceId === correctData.choiceId;
      }

      ans.isCorrect = isCorrect;
      ans.questionRevisionId = revisionInfo?.revisionId;
      answersToUpdate.push(ans);

      const grading = this.attemptAnswerGradingRepository.create({
        attemptAnswer: ans,
        graderType: 'ai',
        rawScore: isCorrect ? 1 : 0,
        maxRawScore: 1,
        feedback: isCorrect ? 'Correct' : 'Incorrect',
      });
      gradingsToSave.push(grading);

      if (isCorrect) {
        if (correctData.skill === 'listening') {
          listeningCorrect++;
        } else if (correctData.skill === 'reading') {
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

      const calcFallbackScaled = (raw: number) => {
        if (raw === 0) return 5;
        let scaled = Math.round(raw * 4.95);
        if (scaled > 495) return 495;
        if (scaled % 5 !== 0) {
          scaled = Math.round(scaled / 5) * 5;
        }
        return scaled;
      };

      const listeningScaled = await this.getScaledScore(
        'listening',
        listeningCorrect,
        examId,
        calcFallbackScaled(listeningCorrect),
      );
      const readingScaled = await this.getScaledScore(
        'reading',
        readingCorrect,
        examId,
        calcFallbackScaled(readingCorrect),
      );
      const totalScaled = listeningScaled + readingScaled;

      const lScore = manager.create(AttemptScore, {
        attempt,
        skill: 'listening',
        score: listeningScaled,
        maxScore: 495,
      });
      const rScore = manager.create(AttemptScore, {
        attempt,
        skill: 'reading',
        score: readingScaled,
        maxScore: 495,
      });
      const tScore = manager.create(AttemptScore, {
        attempt,
        skill: 'total',
        score: totalScaled,
        maxScore: 990,
      });

      await manager.save(AttemptScore, [lScore, rScore, tScore]);

      return {
        listeningScaled,
        readingScaled,
        totalScaled,
      };
    });

    this.logger.log(`Scoring completed for attempt ${attemptId}: L=${listeningCorrect}, R=${readingCorrect}, Scaled=${scores.totalScaled}`);
    
    // Attach correct details to the answers array
    const detailedAnswers = answersToUpdate.map(ans => {
      const correctData = correctAnswersMap[ans.questionId];
      return {
        questionId: ans.questionId,
        selectedChoiceId: ans.selectedChoiceId,
        answerText: ans.answerText,
        isCorrect: ans.isCorrect,
        partId: correctData?.partNum,
        grammarTopicId: correctData?.grammarTopicIds?.[0],
        grammarTopicIds: correctData?.grammarTopicIds || [],
        vocabTopicId: correctData?.vocabTopicId,
        difficulty: correctData?.difficulty,
        timeSpentSeconds: ans.timeSpentSeconds,
      };
    });
    
    return {
      raw: {
        listening: listeningCorrect,
        reading: readingCorrect,
      },
      scaled: scores,
      detailedAnswers
    };
  }

  private async getScaledScore(
    skill: string,
    rawScore: number,
    examId: number | undefined,
    fallbackValue: number,
  ): Promise<number> {
    if (!examId) {
      return fallbackValue;
    }
    try {
      const conversionRow = await this.scoreConversionTableRepository
        .createQueryBuilder('c')
        .where('c.skill = :skill', { skill })
        .andWhere('c.exam_id = :examId', { examId })
        .andWhere(':rawScore >= c.raw_score_min', { rawScore })
        .andWhere(':rawScore <= c.raw_score_max', { rawScore })
        .getOne();

      if (conversionRow) {
        return conversionRow.scaledScore;
      }
    } catch (e) {
      this.logger.warn(`Could not get scaled score from table, using fallback: ${e}`);
    }
    return fallbackValue;
  }
}
