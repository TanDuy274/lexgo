export type Test = {
  id: string;
  title: string;
  series: string;
  year: number;
  totalQuestions?: number;
  durationMinutes?: number;
  difficulty?: "easy" | "medium" | "hard" | "Dễ" | "Trung bình" | "Khó" | string;
  attempts: number;
  rating: number;
  bestScore?: number;
  isNew?: boolean;
  isHot?: boolean;
  type?: string;
};
