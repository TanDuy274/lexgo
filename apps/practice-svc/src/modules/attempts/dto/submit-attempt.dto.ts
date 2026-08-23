export class SubmitAttemptDto {
  examId!: string;
  mode!: string;
  scope!: string;
  answers!: { questionId: string; selectedChoiceId?: string; answerText?: string; timeSpent?: number }[];
  totalTimeSpent?: number;
  submittedAt!: string;
}
