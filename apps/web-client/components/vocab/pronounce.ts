"use client";

/** Audio chưa phát được sau ngần này thì đọc bằng trình duyệt (link từ điển ngoài có khi treo rất lâu) */
const START_TIMEOUT_MS = 1500;

let current: HTMLAudioElement | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
// Mỗi lần bấm tăng 1; callback của lần bấm cũ (lỗi / hết giờ đến muộn) thấy lệch số thì bỏ qua
let seq = 0;
// Link đã hỏng / quá chậm trong phiên này: lần sau đọc bằng trình duyệt luôn
const badUrls = new Set<string>();

/** Giọng (accent) → tên hiển thị + giọng đọc dự phòng của trình duyệt */
export const ACCENTS: Record<string, { label: string; lang: string }> = {
  us: { label: "Mỹ", lang: "en-US" },
  uk: { label: "Anh", lang: "en-GB" },
  cn: { label: "Phổ thông", lang: "zh-CN" },
  jp: { label: "Nhật", lang: "ja-JP" },
};

const ACCENT_KEY = "lexgo.vocab.accent";
/** Giọng học viên bấm gần nhất (nhớ trong trình duyệt); không đọc được thì giọng chính */
export function preferredAccent(): string | null {
  try {
    return localStorage.getItem(ACCENT_KEY);
  } catch {
    return null;
  }
}
export function setPreferredAccent(accent: string) {
  try {
    localStorage.setItem(ACCENT_KEY, accent);
  } catch {
    // trình duyệt chặn lưu: chỉ không nhớ lựa chọn
  }
}

/** Audio theo giọng: giọng chỉ định → giọng ưa thích → giọng chính */
export function audioFor(w: { audioUrl: string | null; audioVariants?: Record<string, string> }, accent?: string) {
  const v = w.audioVariants ?? {};
  const pick = accent ?? preferredAccent();
  return (pick && v[pick]) || w.audioUrl;
}

function speak(text: string, lang = "en-US") {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang;
  u.rate = 0.9;
  window.speechSynthesis.speak(u);
}

/** Dừng mọi âm thanh đang phát / đang tải của lần bấm trước */
function stopAll() {
  if (timer) clearTimeout(timer);
  timer = null;
  if (current) {
    current.pause();
    current.removeAttribute("src");
    current.load(); // hủy tải tiếp file cũ
    current = null;
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

/** Phát âm một từ: ưu tiên file audio của từ (TTS / từ điển), lỗi hoặc quá chậm thì đọc bằng trình duyệt. */
export function pronounce(word: string, audioUrl?: string | null, accent?: string) {
  stopAll();
  const id = ++seq;
  const lang = ACCENTS[accent ?? preferredAccent() ?? "us"]?.lang ?? "en-US";

  if (!audioUrl || badUrls.has(audioUrl)) {
    speak(word, lang);
    return;
  }

  const audio = new Audio(audioUrl);
  current = audio;
  let started = false;
  let fellBack = false;

  // Gọi từ nhiều nguồn (error, play() bị từ chối, hết giờ); hủy audio cũng bắn error → chỉ chạy 1 lần
  const fallback = () => {
    if (id !== seq || started || fellBack) return; // đã bấm từ khác, audio đã phát, hoặc đã đọc rồi
    fellBack = true;
    badUrls.add(audioUrl);
    stopAll();
    speak(word, lang);
  };

  audio.addEventListener("playing", () => {
    started = true;
    if (timer) clearTimeout(timer);
  });
  audio.addEventListener("error", fallback);
  timer = setTimeout(fallback, START_TIMEOUT_MS);
  audio.play().catch(fallback);
}
