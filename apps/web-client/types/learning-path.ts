export interface LearningPathTask {
  id: string;
  moduleId: string;
  orderIndex: number;
  taskType: "lesson" | "mini_test" | "full_test" | "vocab_practice";
  referenceId: string;
  status: "pending" | "in_progress" | "completed";
  isLocked: boolean;
  estimatedDurationMinutes: number;
}

export interface LearningPathModule {
  id: string;
  pathId: string;
  orderIndex: number;
  title: string;
  description: string;
  focusTags: string[];
  status: "locked" | "in_progress" | "completed";
  tasks: LearningPathTask[];
}

export interface LearningPath {
  id: string;
  userId: string;
  goalId: string;
  status: "active" | "completed" | "abandoned";
  aiPromptReference?: string;
  aiModelVersion?: string;
  modules: LearningPathModule[];
}
