import { apiFetch } from "./api";
import { VocabDeck, VocabWord } from "./vocab-data";

const GRADIENTS = [
  "from-blue-500 to-cyan-400",
  "from-purple-500 to-indigo-400",
  "from-emerald-500 to-teal-400",
  "from-amber-500 to-orange-400",
  "from-pink-500 to-rose-400",
  "from-violet-500 to-fuchsia-400",
];

// Hàm hash đơn giản để lấy màu cố định dựa trên ID
function getGradientFromId(id: string): string {
  if (!id) return GRADIENTS[0];
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = id.charCodeAt(i) + ((hash << 5) - hash);
  }
  const index = Math.abs(hash) % GRADIENTS.length;
  return GRADIENTS[index];
}

// Interfaces từ API trả về
interface ApiVocabulary {
  id: string;
  word: string;
  partOfSpeech: string;
  pronunciation: string;
  audioUrl?: string;
  meaningVi: string;
  meaningEn?: string;
  exampleSentence?: string;
  topic?: { id: string; name: string };
  difficulty?: string;
}

interface ApiVocabularySet {
  id: string;
  name: string;
  description: string;
  createdBy: string | null;
  vocabularies?: ApiVocabulary[];
  wordCount?: number;
}

export async function fetchVocabularySets(creatorMode: "me" | "all"): Promise<VocabDeck[]> {
  const res = await apiFetch(`/api/content-svc/vocabulary-sets?creatorMode=${creatorMode}`);
  if (!res.ok) {
    throw new Error("Failed to fetch vocabulary sets");
  }
  const data: ApiVocabularySet[] = await res.json();
  
  return data.map((set) => ({
    id: set.id,
    title: set.name,
    description: set.description || "Chưa có mô tả",
    topic: "Chủ đề chung", // API list hiện không trả về topic chung của set
    color: getGradientFromId(set.id),
    words: new Array(set.wordCount || 0).fill(null), // Dùng wordCount để hiển thị số lượng
    createdBy: set.createdBy,
  }));
}

export async function fetchVocabularySetById(id: string): Promise<VocabDeck> {
  const res = await apiFetch(`/api/content-svc/vocabulary-sets/${id}`);
  if (!res.ok) {
    throw new Error("Failed to fetch vocabulary set details");
  }
  const set: ApiVocabularySet = await res.json();
  
  const words: VocabWord[] = (set.vocabularies || []).map((v) => ({
    id: v.id,
    word: v.word,
    pos: v.partOfSpeech || "n/a",
    phonetic: v.pronunciation || "",
    meaning: v.meaningVi,
    example: v.exampleSentence || "",
  }));
  
  // Lấy topic từ từ vựng đầu tiên nếu có
  let topic = "Chủ đề chung";
  if (set.vocabularies && set.vocabularies.length > 0 && set.vocabularies[0].topic) {
    topic = set.vocabularies[0].topic.name;
  }

  return {
    id: set.id,
    title: set.name,
    description: set.description || "Chưa có mô tả",
    topic,
    color: getGradientFromId(set.id),
    words,
  };
}
