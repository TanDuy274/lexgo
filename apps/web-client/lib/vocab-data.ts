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
