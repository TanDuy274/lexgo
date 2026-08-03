export type Test = {
  id: string;
  title: string;
  series: string;
  year: number;
  difficulty: "Dễ" | "Trung bình" | "Khó";
  attempts: number;
  rating: number;
  bestScore?: number;
  isNew?: boolean;
  isHot?: boolean;
};
