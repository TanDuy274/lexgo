export class SubmitAttemptDto {
  examId!: string;
  mode!: string;
  scope!: string;
  answers!: {
    questionId: string;
    selectedChoiceId?: string;
    answerText?: string;
    timeSpent?: number;
  }[];
  totalTimeSpent?: number;
  submittedAt!: string;
  /** Bài mở từ gợi ý của AI Coach (link có rec=<id>): báo ai-svc là gợi ý đã được làm xong (FR-20) */
  recommendationId?: string;
}
