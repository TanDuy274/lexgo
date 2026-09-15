export type QuestionData = {
  id: string;
  n: number;
  content: string;
  translation?: string;
  options: { id?: string; k: string; t: string; translation?: string }[];
  correct: string;
  explanation?: string;
  aiExplanation?: string;
};

export type QuestionGroup = {
  id: string;
  part: string;
  partCode: string;
  section: "L" | "R";
  passageContent?: string;
  passageTranslation?: string;
  imageUrl?: string;
  audioUrl?: string;
  topic: string;
  directionText?: string;
  directionAudioUrl?: string;
  exampleImageUrl?: string;
  exampleExplanation?: string;
  questions: QuestionData[];
};
