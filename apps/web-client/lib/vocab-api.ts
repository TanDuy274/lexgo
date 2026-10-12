import { apiFetch } from "./api";
import type {
  SrsQuality,
  StudyMode,
  StudySession,
  VocabDeck,
  VocabDeckDetail,
  VocabStats,
  VocabWord,
} from "./vocab-data";

const BASE = "/api/content-svc";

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
  return GRADIENTS[Math.abs(hash) % GRADIENTS.length];
}

// Interfaces từ API trả về
interface ApiVocabulary {
  id: string;
  word: string;
  partOfSpeech: string | null;
  pronunciation: string | null;
  pronunciationVariants?: Record<string, string> | null;
  audioUrl?: string | null;
  audioVariants?: Record<string, string> | null;
  meaningVi: string | null;
  meaningEn?: string | null;
  exampleSentence?: string | null;
  exampleTranslation?: string | null;
  wordFamily?: VocabWord["family"];
  synonyms?: VocabWord["synonyms"];
  antonyms?: VocabWord["antonyms"];
  collocations?: VocabWord["collocations"];
  topic?: { id: number; name: string } | null;
  difficulty?: string | null;
  isPersonal?: boolean;
  progress?: VocabWord["progress"];
  previews?: VocabWord["previews"];
}

interface ApiVocabularySet {
  id: string;
  name: string;
  description: string | null;
  createdBy: string | null;
  wordCount?: number;
  locked?: boolean;
  sourceTestId?: string | null;
  sourceTestTitle?: string | null;
  learnedCount?: number;
  masteredCount?: number;
  dueCount?: number;
  canManage?: boolean;
  vocabularies?: ApiVocabulary[];
}

/** Lỗi có message tiếng Việt từ backend (vd. "Chỉ thêm được từ đã duyệt") */
async function readJson<T>(res: Response, fallback: string): Promise<T> {
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = Array.isArray(data?.message) ? data.message.join(", ") : data?.message;
    throw new Error(msg || fallback);
  }
  return data as T;
}

function jsonInit(method: string, body?: unknown): RequestInit {
  return { method, body: body === undefined ? undefined : JSON.stringify(body) };
}

export function toWord(v: ApiVocabulary): VocabWord {
  return {
    id: v.id,
    word: v.word,
    pos: v.partOfSpeech || "",
    phonetic: v.pronunciation || "",
    phoneticVariants: v.pronunciationVariants ?? {},
    meaning: v.meaningVi || "",
    meaningEn: v.meaningEn || "",
    example: v.exampleSentence || "",
    exampleVi: v.exampleTranslation || "",
    family: v.wordFamily ?? [],
    synonyms: v.synonyms ?? [],
    antonyms: v.antonyms ?? [],
    collocations: v.collocations ?? [],
    audioUrl: v.audioUrl || null,
    audioVariants: v.audioVariants ?? {},
    difficulty: v.difficulty || null,
    topic: v.topic?.name || null,
    isPersonal: !!v.isPersonal,
    progress: v.progress ?? null,
    previews: v.previews,
  };
}

function toDeck(set: ApiVocabularySet): VocabDeck {
  return {
    id: set.id,
    title: set.name,
    description: set.description || "",
    color: getGradientFromId(set.id),
    createdBy: set.createdBy,
    wordCount: set.wordCount ?? set.vocabularies?.length ?? 0,
    locked: !!set.locked,
    sourceTestId: set.sourceTestId ?? null,
    sourceTestTitle: set.sourceTestTitle ?? null,
    learnedCount: set.learnedCount ?? 0,
    masteredCount: set.masteredCount ?? 0,
    dueCount: set.dueCount ?? 0,
  };
}

// ── Bộ từ ──

/** Bộ hệ thống + bộ của tôi, kèm tiến độ của tôi trong từng bộ */
export async function fetchVocabularySets(): Promise<VocabDeck[]> {
  const res = await apiFetch(`${BASE}/vocabulary-sets`);
  const data = await readJson<ApiVocabularySet[]>(res, "Không tải được danh sách bộ từ");
  return data.map(toDeck);
}

export async function fetchVocabularySetById(id: string): Promise<VocabDeckDetail> {
  const res = await apiFetch(`${BASE}/vocabulary-sets/${id}`);
  const set = await readJson<ApiVocabularySet>(res, "Không tải được bộ từ");
  const words = (set.vocabularies || []).map(toWord);
  const now = Date.now();

  // Chủ đề chung của bộ = chủ đề xuất hiện nhiều nhất trong các từ
  const counts = new Map<string, number>();
  words.forEach((w) => w.topic && counts.set(w.topic, (counts.get(w.topic) ?? 0) + 1));
  const topic = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";

  return {
    ...toDeck(set),
    wordCount: words.length,
    learnedCount: words.filter((w) => w.progress).length,
    masteredCount: words.filter((w) => w.progress?.masteryLevel === "mastered").length,
    dueCount: words.filter(
      (w) => w.progress?.nextReviewAt && new Date(w.progress.nextReviewAt).getTime() <= now,
    ).length,
    topic,
    canManage: !!set.canManage,
    words,
  };
}

export async function createVocabularySet(name: string, description?: string) {
  const res = await apiFetch(`${BASE}/vocabulary-sets`, jsonInit("POST", { name, description }));
  return toDeck(await readJson<ApiVocabularySet>(res, "Không tạo được bộ từ"));
}

export async function updateVocabularySet(id: string, name: string, description?: string) {
  const res = await apiFetch(
    `${BASE}/vocabulary-sets/${id}`,
    jsonInit("PATCH", { name, description }),
  );
  await readJson(res, "Không lưu được bộ từ");
}

export async function deleteVocabularySet(id: string) {
  const res = await apiFetch(`${BASE}/vocabulary-sets/${id}`, { method: "DELETE" });
  await readJson(res, "Không xóa được bộ từ");
}

export async function addWordsToSet(setId: string, vocabularyIds: string[]) {
  const res = await apiFetch(
    `${BASE}/vocabulary-sets/${setId}/words`,
    jsonInit("POST", { vocabularyIds }),
  );
  return readJson<{ added: number; message: string }>(res, "Không thêm được từ");
}

export async function removeWordFromSet(setId: string, vocabularyId: string) {
  const res = await apiFetch(`${BASE}/vocabulary-sets/${setId}/words/${vocabularyId}`, {
    method: "DELETE",
  });
  await readJson(res, "Không xóa được từ khỏi bộ");
}

// ── Kho từ (đã duyệt) ──

export async function searchVocabulary(search: string, limit = 20): Promise<VocabWord[]> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (search.trim()) params.set("search", search.trim());
  const res = await apiFetch(`${BASE}/vocabulary?${params}`);
  const data = await readJson<{ data: ApiVocabulary[] }>(res, "Không tìm được từ vựng");
  return data.data.map(toWord);
}

/** Từ trong kho chung khớp đúng `word` (để gợi ý nghĩa khi lưu nhanh) */
export async function lookupWord(word: string): Promise<VocabWord | null> {
  const lower = word.trim().toLowerCase();
  if (!lower) return null;
  const list = await searchVocabulary(lower, 10).catch(() => []);
  return list.find((w) => w.word.toLowerCase() === lower) ?? null;
}

/** Thẻ từ AI điền sẵn (ai-svc POST /vocab/lookup, snake_case) */
interface AiWordCard {
  word: string;
  meaning_vi: string;
  meaning_en: string;
  part_of_speech: string;
  pronunciation: string;
  pronunciation_variants?: Record<string, string>;
  example_sentence: string;
  example_translation: string;
  difficulty: string;
  word_family: { word: string; part_of_speech?: string | null; meaning_vi?: string }[];
  synonyms: { word: string; part_of_speech?: string | null; meaning_vi?: string }[];
  antonyms: { word: string; part_of_speech?: string | null; meaning_vi?: string }[];
  collocations: { phrase: string; meaning_vi?: string }[];
}

const related = (l: AiWordCard["synonyms"]) =>
  l.map((r) => ({ word: r.word, partOfSpeech: r.part_of_speech, meaningVi: r.meaning_vi }));

/** Từ chưa có trong kho: AI điền sẵn thẻ (nghĩa theo câu đang đọc). Chỉ là bản nháp, chưa lưu đâu cả. */
export async function aiLookupWord(word: string, sentence?: string): Promise<VocabWord> {
  const res = await apiFetch("/api/ai-svc/vocab/lookup", jsonInit("POST", { word, sentence }));
  const c = await readJson<AiWordCard>(res, "AI chưa tra được từ này");
  return {
    id: "",
    word: c.word || word,
    pos: c.part_of_speech || "",
    phonetic: c.pronunciation || "",
    phoneticVariants: c.pronunciation_variants ?? {},
    meaning: c.meaning_vi || "",
    meaningEn: c.meaning_en || "",
    example: c.example_sentence || "",
    exampleVi: c.example_translation || "",
    family: related(c.word_family ?? []),
    synonyms: related(c.synonyms ?? []),
    antonyms: related(c.antonyms ?? []),
    collocations: (c.collocations ?? []).map((x) => ({ phrase: x.phrase, meaningVi: x.meaning_vi })),
    audioUrl: null,
    audioVariants: {},
    difficulty: c.difficulty || null,
    topic: null,
    isPersonal: true,
    progress: null,
  };
}

export async function quickSaveWord(input: {
  word: string;
  meaningVi?: string;
  exampleSentence?: string;
  partOfSpeech?: string;
  pronunciation?: string;
  pronunciationVariants?: Record<string, string>;
  /** Phần AI điền sẵn: chỉ dùng khi từ chưa có trong kho (tạo từ cá nhân) */
  meaningEn?: string;
  exampleTranslation?: string;
  difficulty?: string;
  wordFamily?: VocabWord["family"];
  synonyms?: VocabWord["synonyms"];
  antonyms?: VocabWord["antonyms"];
  collocations?: VocabWord["collocations"];
}) {
  const res = await apiFetch(`${BASE}/vocabulary-sets/quick-save`, jsonInit("POST", input));
  return readJson<{ alreadySaved: boolean; source: "bank" | "personal"; setId: string }>(
    res,
    "Không lưu được từ",
  );
}

export async function updatePersonalWord(
  id: string,
  input: { meaningVi?: string; exampleSentence?: string; partOfSpeech?: string },
) {
  const res = await apiFetch(`${BASE}/vocabulary/personal/${id}`, jsonInit("PATCH", input));
  await readJson(res, "Không lưu được từ");
}

// ── Học & ôn tập ──

export async function fetchStudySession(setId: string, newLimit = 20): Promise<StudySession> {
  const res = await apiFetch(`${BASE}/vocabulary/study?setId=${setId}&newLimit=${newLimit}`);
  const data = await readJson<Omit<StudySession, "cards"> & { cards: ApiVocabulary[] }>(
    res,
    "Không tải được phiên học",
  );
  return { ...data, cards: data.cards.map(toWord) };
}

/** Ôn tập hôm nay: từ đến hạn trên mọi bộ */
export async function fetchDueWords(): Promise<VocabWord[]> {
  const res = await apiFetch(`${BASE}/vocabulary/due`);
  return (await readJson<ApiVocabulary[]>(res, "Không tải được từ cần ôn")).map(toWord);
}

export async function fetchVocabStats(): Promise<VocabStats> {
  const res = await apiFetch(`${BASE}/vocabulary/my-stats`);
  return readJson<VocabStats>(res, "Không tải được thống kê từ vựng");
}

export async function evaluateWord(
  vocabularyId: string,
  quality: SrsQuality,
  mode: StudyMode = "flashcard",
) {
  const res = await apiFetch(
    `${BASE}/vocabulary/evaluate`,
    jsonInit("POST", { vocabularyId, quality, mode }),
  );
  await readJson(res, "Không lưu được tiến độ");
}
