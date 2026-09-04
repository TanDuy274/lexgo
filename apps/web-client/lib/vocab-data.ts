export interface VocabWord {
  id: string;
  word: string;
  pos: string;
  phonetic: string;
  meaning: string;
  example: string;
}

export interface VocabDeck {
  id: string;
  title: string;
  topic: string;
  description: string;
  color: string;
  words: VocabWord[];
  createdBy?: string | null;
}

const sampleWords: VocabWord[] = [
  {
    id: "w1",
    word: "Accommodate",
    pos: "v.",
    phonetic: "/əˈkɒmədeɪt/",
    meaning: "Cung cấp chỗ ở, đáp ứng",
    example: "The hotel can accommodate up to 500 guests.",
  },
  {
    id: "w2",
    word: "Implement",
    pos: "v.",
    phonetic: "/ˈɪmplɪment/",
    meaning: "Thi hành, thực hiện",
    example: "The new policy will be implemented next month.",
  },
  {
    id: "w3",
    word: "Negotiate",
    pos: "v.",
    phonetic: "/nɪˈɡəʊʃieɪt/",
    meaning: "Đàm phán, thương lượng",
    example: "We managed to negotiate a better price.",
  },
  {
    id: "w4",
    word: "Revenue",
    pos: "n.",
    phonetic: "/ˈrevənjuː/",
    meaning: "Doanh thu",
    example: "The company's revenue increased by 20% this year.",
  }
];

export const topicDecks: VocabDeck[] = [
  {
    id: "default",
    title: "Essential Business Words",
    topic: "Business",
    description: "Core vocabulary for business environments.",
    color: "from-blue-500 to-cyan-400",
    words: sampleWords,
  },
  {
    id: "office",
    title: "Office Equipment",
    topic: "Office",
    description: "Words related to typical office equipment and setup.",
    color: "from-purple-500 to-indigo-400",
    words: sampleWords,
  }
];

export const myDecks: VocabDeck[] = [
  {
    id: "my-deck-1",
    title: "My saved words",
    topic: "Personal",
    description: "Words I encountered and saved while practicing.",
    color: "from-emerald-500 to-teal-400",
    words: sampleWords,
  }
];
