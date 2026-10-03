"use client";

/** Audio chưa phát được sau ngần này thì đọc bằng trình duyệt (link từ điển ngoài có khi treo rất lâu) */
const START_TIMEOUT_MS = 1500;

let current: HTMLAudioElement | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
// Mỗi lần bấm tăng 1; callback của lần bấm cũ (lỗi / hết giờ đến muộn) thấy lệch số thì bỏ qua
let seq = 0;
// Link đã hỏng / quá chậm trong phiên này: lần sau đọc bằng trình duyệt luôn
const badUrls = new Set<string>();

function speak(text: string) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "en-US";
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
export function pronounce(word: string, audioUrl?: string | null) {
  stopAll();
  const id = ++seq;

  if (!audioUrl || badUrls.has(audioUrl)) {
    speak(word);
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
    speak(word);
  };

  audio.addEventListener("playing", () => {
    started = true;
    if (timer) clearTimeout(timer);
  });
  audio.addEventListener("error", fallback);
  timer = setTimeout(fallback, START_TIMEOUT_MS);
  audio.play().catch(fallback);
}
