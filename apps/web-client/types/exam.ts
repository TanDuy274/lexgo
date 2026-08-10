export type QuestionData = {
  id: string;
  n: number;
  content: string;
  options: { id?: string; k: string; t: string }[];
  correct: string;
  explanation?: string;
};

export type QuestionGroup = {
  id: string;
  part: string;
  partCode: string;
  section: "L" | "R";
  passageContent?: string;
  imageUrl?: string;
  audioUrl?: string;
  topic: string;
  directionText?: string;
  directionAudioUrl?: string;
  questions: QuestionData[];
};
