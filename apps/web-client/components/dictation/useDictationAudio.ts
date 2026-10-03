import { useCallback, useEffect, useRef, useState } from "react";

// Nghỉ giữa hai lần lặp một câu (Tự lặp)
const LOOP_GAP_MS = 700;

type Range = { start: number; end: number; loop: boolean };

/**
 * Điều khiển một thẻ <audio> cho nghe chép: phát đúng một câu [start, end] (dừng bằng
 * requestAnimationFrame cho chính xác, có thể tự lặp) hoặc phát liền từ một mốc (Nghe full).
 * Lệnh phát gọi khi audio chưa nạp xong metadata (vừa đổi bài) sẽ chạy ngay khi nạp xong.
 * `onEnded` chỉ gọi khi phát liền tới hết file.
 */
export function useDictationAudio(onEnded?: () => void) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  // Thẻ <audio> chỉ có sau khi tải xong bài → gắn listener theo phần tử thật (callback ref)
  const [el, setEl] = useState<HTMLAudioElement | null>(null);
  const attach = useCallback((node: HTMLAudioElement | null) => {
    audioRef.current = node;
    setEl(node);
  }, []);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [rate, setRateState] = useState(1);
  const range = useRef<Range | null>(null);
  const loopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onEndedRef = useRef(onEnded);
  useEffect(() => {
    onEndedRef.current = onEnded;
  }, [onEnded]);

  const clearLoop = () => {
    if (loopTimer.current) clearTimeout(loopTimer.current);
    loopTimer.current = null;
  };

  useEffect(() => {
    const a = el;
    if (!a) return;
    let raf: number | null = null;
    const stop = () => {
      if (raf !== null) cancelAnimationFrame(raf);
      raf = null;
    };
    const tick = () => {
      setTime(a.currentTime);
      const r = range.current;
      if (r && a.currentTime >= r.end) {
        a.pause();
        if (r.loop) {
          loopTimer.current = setTimeout(() => {
            if (range.current !== r) return;
            a.currentTime = r.start;
            void a.play();
          }, LOOP_GAP_MS);
        }
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    const onPlay = () => {
      setPlaying(true);
      stop();
      raf = requestAnimationFrame(tick);
    };
    const onPause = () => {
      setPlaying(false);
      stop();
      setTime(a.currentTime);
    };
    const onEnd = () => {
      setPlaying(false);
      stop();
      if (!range.current) onEndedRef.current?.();
    };
    // Đổi bài (src mới): bỏ câu đang phát / đang chờ lặp
    const onEmptied = () => {
      clearLoop();
      range.current = null;
      setPlaying(false);
      setTime(0);
    };
    a.addEventListener("play", onPlay);
    a.addEventListener("pause", onPause);
    a.addEventListener("ended", onEnd);
    a.addEventListener("emptied", onEmptied);
    return () => {
      a.removeEventListener("play", onPlay);
      a.removeEventListener("pause", onPause);
      a.removeEventListener("ended", onEnd);
      a.removeEventListener("emptied", onEmptied);
      stop();
      clearLoop();
    };
  }, [el]);

  const start = useCallback(
    (from: number, r: Range | null) => {
      clearLoop();
      const a = audioRef.current;
      if (!a) return;
      const go = () => {
        range.current = r;
        a.currentTime = from;
        a.playbackRate = rate;
        void a.play().catch(() => {}); // trình duyệt chặn tự phát khi chưa có thao tác
      };
      if (a.readyState >= 1) go();
      else a.addEventListener("loadedmetadata", go, { once: true });
    },
    [rate],
  );

  /** Phát câu [s, e]; `loop` thì phát lại sau mỗi lần hết câu */
  const playRange = useCallback(
    (s: number, e: number, loop = false) => start(s, { start: s, end: e, loop }),
    [start],
  );

  /** Phát liền từ mốc `from` tới hết file */
  const playFrom = useCallback((from: number) => start(from, null), [start]);

  /** Đổi sang audio khác ngay (trước khi React render lại thẻ <audio>), để lệnh phát ngay sau đó chờ đúng file */
  const load = useCallback((src: string) => {
    const a = audioRef.current;
    if (a && a.getAttribute("src") !== src) a.src = src;
  }, []);

  const pause = useCallback(() => {
    clearLoop();
    audioRef.current?.pause();
  }, []);

  /** Bật / tắt lặp cho câu đang phát mà không phát lại từ đầu */
  const setLoop = useCallback((loop: boolean) => {
    if (range.current) range.current = { ...range.current, loop };
    if (!loop) clearLoop();
  }, []);

  const setRate = useCallback((r: number) => {
    setRateState(r);
    if (audioRef.current) audioRef.current.playbackRate = r;
  }, []);

  return { audioRef: attach, playing, time, rate, setRate, load, playRange, playFrom, pause, setLoop };
}
