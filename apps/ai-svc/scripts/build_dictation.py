"""
Dựng bài nghe chép (Luyện Listening → Nghe chép) cho câu lẻ Part 1/2 và passage Part 3/4.

Audio mỗi câu hỏi / đoạn là một file liền, không có mốc từng câu. Script:
1. Lấy nguồn từ content-svc (GET /internal/dictation/sources): câu lẻ / passage trong đề đã xuất bản.
2. Tách lời thành từng câu: Part 1 = 4 phương án, Part 2 = câu hỏi + 3 phương án, Part 3/4 = từng
   câu của transcript (giữ người nói).
3. Dò khoảng lặng (pydub, cần ffmpeg) ra các đoạn có tiếng, rồi khớp câu ↔ đoạn bằng quy hoạch động
   theo độ dài câu: được bỏ qua đoạn đầu / cuối (lời dẫn "Number 1…", câu hỏi đọc sau hội thoại) và
   đoạn ngắn ở giữa (nhãn "(A)", "(B)"…); nhiều câu nói liền không nghỉ thì chia một đoạn theo số ký tự.
4. Bản dịch: dùng bản dịch có sẵn (câu hỏi, phương án, passage) khi khớp được từng câu; còn thiếu thì
   gom nhiều câu dịch một lượt bằng LLM (key Gemini free ít lượt/ngày). Hết lượt thì vẫn lưu, chạy lại
   sau sẽ chỉ dịch phần còn thiếu, không tách lại audio.
5. Ghi về content-svc (PUT /internal/dictation/tracks) kèm dạng sóng (biên độ mỗi 100ms).

Chạy lại được bất cứ lúc nào: bài đã dựng với đúng audio và đủ bản dịch thì bỏ qua.

    docker compose exec ai-consumer python scripts/build_dictation.py --dry-run --limit 3
    docker compose exec ai-consumer python scripts/build_dictation.py
    docker compose exec ai-consumer python scripts/build_dictation.py --force --part 3
"""
import argparse
import io
import json
import math
import os
import re
import sys
import time

import httpx
from pydub import AudioSegment
from pydub.silence import detect_nonsilent

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from app.core.config import settings  # noqa: E402
from app.core.llm_client import _is_daily_quota, llm_client  # noqa: E402

CONTENT = os.getenv("CONTENT_SVC_URL", "http://content-svc:3002")
HEADERS = {"X-Internal-Secret": settings.internal_secret}

# Tốc độ nói (ký tự / giây): ước lượng thô để cắt đuôi, và dải tốc độ thử khi khớp câu
DEFAULT_RATE = 15.0
RATES = [9.0 + 1.5 * i for i in range(10)]  # 9 → 22.5
# Khoảng lặng dài hơn mức này sau phần lời chính = bắt đầu phần đọc câu hỏi (Part 3/4 đề thật)
TAIL_GAP = 3.5

# ──────────────────────────────────────────────
# Tách câu
# ──────────────────────────────────────────────

_ABBR = re.compile(r"\b(?:Mr|Mrs|Ms|Dr|St|Jr|Sr|Inc|Co|Ltd|No|vs|etc|Ave|Corp|Dept|[A-Z])\.$")
_SENT_SPLIT = re.compile(r"(?:(?<=[.!?])|(?<=[.!?][\"”’]))\s+(?=[\"“‘(]?[A-Z0-9])")
# Người nói ở đầu dòng transcript: "W:", "M-Au:", "Woman:", "Man 2:"…
_SPEAKER = re.compile(r"^((?:W|M|Woman|Man|Speaker|Narrator)(?:[\s-]?\w{1,3})?)\s*:\s*")
# Người nói ở đầu dòng bản dịch: "Nữ:", "Người đàn ông:", "Nam 1:"…
_VI_SPEAKER = re.compile(r"^[^:.!?]{1,24}:\s*")


def split_sentences(text: str) -> list[str]:
    text = re.sub(r"\s+", " ", text or "").strip()
    if not text:
        return []
    out: list[str] = []
    for piece in _SENT_SPLIT.split(text):
        if out and _ABBR.search(out[-1]):
            out[-1] = f"{out[-1]} {piece}"  # "Mr. Kim" không phải hết câu
        else:
            out.append(piece)
    return [s for s in out if s]


def lines_of(text: str) -> list[str]:
    return [ln.strip() for ln in (text or "").splitlines() if ln.strip()]


def passage_units(src: dict) -> list[dict]:
    """Câu của transcript Part 3/4, kèm bản dịch có sẵn khi khớp được từng câu."""
    units: list[dict] = []
    per_line: list[list[dict]] = []
    for line in lines_of(src["transcript"]):
        m = _SPEAKER.match(line)
        speaker = m.group(1) if m else None
        body = line[m.end():] if m else line
        row = [{"text": s, "speaker": speaker, "label": None, "translation": None}
               for s in split_sentences(body)]
        per_line.append(row)
        units.extend(row)

    tr_lines = [_VI_SPEAKER.sub("", ln) for ln in lines_of(src.get("translation") or "")]
    if not tr_lines:
        return units
    if len(tr_lines) == len(per_line):
        # Dịch theo từng lượt lời: khớp câu trong lượt, lượt một câu thì lấy nguyên dòng
        for row, tr in zip(per_line, tr_lines):
            vi = split_sentences(tr)
            if len(vi) == len(row):
                for u, v in zip(row, vi):
                    u["translation"] = v
            elif len(row) == 1:
                row[0]["translation"] = tr
    else:
        vi = [s for tr in tr_lines for s in split_sentences(tr)]
        if len(vi) == len(units):
            for u, v in zip(units, vi):
                u["translation"] = v
    return units


def question_units(src: dict) -> list[dict]:
    """Part 1: 4 phương án. Part 2: câu hỏi + 3 phương án."""
    units: list[dict] = []
    if src["partId"] == 2 and (src.get("content") or "").strip():
        units.append({"text": src["content"].strip(), "speaker": None, "label": "Q",
                      "translation": src.get("translation")})
    for c in src.get("choices") or []:
        if (c.get("content") or "").strip():
            units.append({"text": c["content"].strip(), "speaker": None, "label": c["label"],
                          "translation": c.get("translation")})
    return units


# ──────────────────────────────────────────────
# Audio: đoạn có tiếng + dạng sóng
# ──────────────────────────────────────────────

def internal_url(url: str) -> str:
    """URL MinIO công khai (localhost:9000) → địa chỉ trong mạng Docker."""
    return url.replace(
        settings.minio_public_base_url, f"http://{settings.minio_endpoint}:{settings.minio_port}"
    ).replace("localhost", "minio")


def load_audio(url: str) -> AudioSegment:
    r = httpx.get(internal_url(url), timeout=60)
    r.raise_for_status()
    return AudioSegment.from_file(io.BytesIO(r.content))


def speech_regions(audio: AudioSegment) -> list[tuple[float, float]]:
    """Các đoạn có tiếng (giây). Ngưỡng lặng tương đối theo độ to trung bình của file."""
    ranges = detect_nonsilent(
        audio, min_silence_len=250, silence_thresh=audio.dBFS - 16, seek_step=10
    )
    return [(s / 1000, e / 1000) for s, e in ranges if e - s >= 120]


def waveform(audio: AudioSegment, step_ms: int = 100) -> list[float]:
    """RMS mỗi `step_ms`, chuẩn hoá theo phân vị 95 để vài đỉnh lớn không đè phần còn lại."""
    rms = [audio[i:i + step_ms].rms for i in range(0, len(audio), step_ms)]
    if not rms:
        return []
    ref = sorted(rms)[int(len(rms) * 0.95)] or 1
    return [round(min(1.0, v / ref), 3) for v in rms]


# ──────────────────────────────────────────────
# Khớp câu ↔ đoạn có tiếng
# ──────────────────────────────────────────────

# Lời dẫn đầu bài Part 3/4 đề thật, chỉ dùng để ước lượng độ dài (đưa vào khớp như một câu rồi bỏ)
INTRO_TEXT = {
    3: "Questions 32 through 34 refer to the following conversation.",
    4: "Questions 71 through 73 refer to the following talk.",
}


def exam_frame(regions: list[tuple[float, float]], expected: float):
    """Đề thật đọc câu hỏi sau phần lời, mỗi câu kèm khoảng lặng dài để làm bài. Cắt ở khoảng lặng
    dài đầu tiên (khi đã đủ nửa lượng lời), bỏ luôn "Number N. <câu hỏi>" đọc ngay trước nó.
    Trả (các đoạn còn lại, có phải khung đề thật không)."""
    covered = 0.0
    for i in range(len(regions) - 1):
        covered += regions[i][1] - regions[i][0]
        if regions[i + 1][0] - regions[i][1] >= TAIL_GAP and covered >= 0.5 * expected:
            cut = i + 1
            if i >= 2 and regions[i - 1][1] - regions[i - 1][0] < 1.3 \
                    and regions[i - 1][0] - regions[i - 2][1] >= 0.8:
                cut = i - 1  # regions[i-1] = "Number 32", regions[i] = câu hỏi
            return regions[:cut], True
    return regions, False


def _solve(regions, chars, rate, solo_first=False):
    """Quy hoạch động: mỗi khối 1–3 câu liên tiếp nhận một dãy đoạn liên tiếp; đoạn thừa được bỏ."""
    n, m = len(chars), len(regions)
    INF = float("inf")
    f = [[INF] * (m + 1) for _ in range(n + 1)]
    back: list[list[tuple | None]] = [[None] * (m + 1) for _ in range(n + 1)]
    f[0][0] = 0.0
    for i in range(n + 1):
        for j in range(m + 1):
            cur = f[i][j]
            if cur == INF:
                continue
            if j < m:  # bỏ đoạn j
                d = regions[j][1] - regions[j][0]
                if i == 0:
                    skip = 0.05 + 0.02 * d  # lời dẫn đầu bài ("Number 1. Look at the picture…")
                else:
                    # Nhãn "(B)" thì rẻ, bỏ lời thật thì đắt. Phần đọc câu hỏi cuối bài đã bị
                    # exam_frame cắt trước, nên đoạn thừa ở cuối cũng tính như ở giữa.
                    skip = 0.03 if d < 0.6 else 0.5 + 0.5 * d
                if cur + skip < f[i][j + 1]:
                    f[i][j + 1] = cur + skip
                    back[i][j + 1] = ("skip", i, j)
            for k in range(1, 4):  # k câu nói liền dùng chung các đoạn
                if i + k > n or (k > 1 and solo_first and i == 0):
                    break  # lời dẫn đầu bài luôn đứng riêng
                expected = 0.3 * k + sum(chars[i:i + k]) / rate
                # Câu mở đầu bằng một tiếng rất ngắn rồi ngừng: nhiều khả năng là nhãn "(A)" bị dính vào
                lead = j + 1 < m and regions[j][1] - regions[j][0] < 0.6 \
                    and regions[j + 1][0] - regions[j][1] >= 0.5
                gaps = 0.0
                for l in range(j + 1, min(m, j + 14) + 1):
                    if l > j + 1:
                        gap = regions[l - 1][0] - regions[l - 2][1]
                        gaps += max(0.0, gap - 1.0)
                    dur = regions[l - 1][1] - regions[j][0]
                    cost = cur + 2.0 * abs(math.log(dur / expected)) + 0.6 * (k - 1) + gaps
                    if lead and l > j + 1:
                        cost += 0.6
                    # …hoặc kết thúc bằng nhãn của câu sau
                    if l > j + 1 and regions[l - 1][1] - regions[l - 1][0] < 0.6 \
                            and regions[l - 1][0] - regions[l - 2][1] >= 0.5:
                        cost += 0.6
                    if cost < f[i + k][l]:
                        f[i + k][l] = cost
                        back[i + k][l] = ("take", i, j)
    if f[n][m] == INF:
        return INF, []  # ít đoạn hơn số câu quá nhiều
    # truy vết
    spans: list[tuple[int, int, int, int]] = []  # (câu đầu, câu cuối+1, đoạn đầu, đoạn cuối+1)
    i, j = n, m
    while i > 0 or j > 0:
        kind, pi, pj = back[i][j]
        if kind == "take":
            spans.append((pi, i, pj, j))
        i, j = pi, pj
    spans.reverse()
    return f[n][m], spans


def label_align(regions, units):
    """Part 1/2: audio đọc "Number N. [câu hỏi] (A) … (B) …". Nhãn "(A)" là một tiếng ngắn có khoảng
    lặng hai bên → tìm đủ nhãn thì câu của phương án = các đoạn giữa hai nhãn, câu hỏi Part 2 = các
    đoạn trước nhãn đầu (bỏ "Number N"). Không thấy đúng số nhãn thì trả None để khớp theo độ dài."""
    choices = [i for i, u in enumerate(units) if u["label"] in ("A", "B", "C", "D")]
    labels: list[int] = []
    for j in range(1, len(regions)):
        if labels and j == labels[-1] + 1:
            continue  # ngay sau nhãn luôn là lời (câu trả lời ngắn như "Twice a week." cũng ngắn)
        if (regions[j][1] - regions[j][0] < 0.6
                and regions[j][0] - regions[j - 1][1] >= 0.5
                and (j + 1 == len(regions) or regions[j + 1][0] - regions[j][1] >= 0.5)):
            labels.append(j)
    if len(labels) != len(choices):
        return None
    spans: dict[int, tuple[float, float]] = {}
    bounds = labels + [len(regions)]
    for c, (a, b) in zip(choices, zip(bounds, bounds[1:])):
        if b - a < 2:
            return None  # nhãn không có lời theo sau
        spans[c] = (regions[a + 1][0], regions[b - 1][1])
    q = [i for i, u in enumerate(units) if u["label"] == "Q"]
    if q:
        before = regions[: labels[0]]
        # Bỏ "Number N" (tiếng ngắn đầu file) nếu còn lời sau nó
        if len(before) > 1 and before[0][1] - before[0][0] < 1.0 and before[1][0] - before[0][1] >= 0.4:
            before = before[1:]
        if not before:
            return None
        spans[q[0]] = (before[0][0], before[-1][1])
    return [spans[i] for i in range(len(units))] if len(spans) == len(units) else None


def align(regions, units, duration, part):
    """Mốc (start, end) cho từng câu."""
    chars = [max(4, len(u["text"])) for u in units]
    n = len(units)

    def proportional():
        # Không dò / khớp được → chia đều cả file theo số ký tự
        own = chars[-n:]
        total, t, out = sum(own), 0.0, []
        for c in own:
            out.append((round(t, 2), round(t + duration * c / total, 2)))
            t += duration * c / total
        return out, None

    if not regions:
        return proportional()
    regions, is_exam = exam_frame(regions, sum(chars) / DEFAULT_RATE)
    raw = label_align(regions, units) if any(u["label"] for u in units) else None
    if raw is not None:
        return pad(raw, duration), 0.0
    # Đề thật Part 3/4 mở đầu bằng lời dẫn: khớp nó như một câu rồi bỏ
    intro = is_exam and part in INTRO_TEXT
    if intro:
        chars = [len(INTRO_TEXT[part])] + chars

    # Tốc độ nói khác nhau giữa các file (đề thật nhanh hơn TTS) → thử dải tốc độ, lấy phương án lệch ít nhất
    cost, spans = min(
        (_solve(regions, chars, rate, intro) for rate in RATES), key=lambda r: r[0]
    )
    if not spans:
        return proportional()

    raw = []
    for u0, u1, r0, r1 in spans:
        s, e = regions[r0][0], regions[r1 - 1][1]
        if u1 - u0 == 1:
            raw.append((s, e))
            continue
        total, t = sum(chars[u0:u1]), s
        for c in chars[u0:u1]:  # chia đoạn theo số ký tự
            raw.append((t, t + (e - s) * c / total))
            t += (e - s) * c / total
    if intro:
        raw = raw[1:]

    return pad(raw, duration), cost / max(1, n)


def pad(raw, duration):
    """Nới mép cho khỏi mất âm đầu / cuối, không chồng lên câu kế tiếp."""
    out = []
    for idx, (s, e) in enumerate(raw):
        start = max(0.0, s - 0.15)
        end = min(duration, e + 0.25)
        if idx > 0 and start < out[-1][1]:
            mid = (raw[idx - 1][1] + s) / 2
            out[-1] = (out[-1][0], mid)
            start = mid
        out.append((start, end))
    return [(round(s, 2), round(e, 2)) for s, e in out]


# ──────────────────────────────────────────────
# Dịch
# ──────────────────────────────────────────────

TRANSLATE_SYSTEM = """Bạn dịch lời thoại / bài nói trong đề TOEIC Listening sang tiếng Việt cho người học.
Dịch tự nhiên, sát nghĩa, giữ nguyên tên riêng, số, giờ giấc. Mỗi mục là một câu độc lập.
Trả JSON đúng dạng: {"items": [{"id": "<id>", "vi": "<bản dịch>"}]} — đủ mọi id được đưa."""


def translate(pending: list[dict], chunk: int, sleep: float) -> None:
    """Điền `translation` cho các câu thiếu, gom `chunk` câu mỗi lượt gọi."""
    for start in range(0, len(pending), chunk):
        batch = pending[start:start + chunk]
        payload = [{"id": str(i), "text": u["text"]} for i, u in enumerate(batch)]
        for attempt in range(3):
            try:
                raw = llm_client.generate_json(
                    TRANSLATE_SYSTEM, json.dumps({"items": payload}, ensure_ascii=False)
                )
                got = {str(it["id"]): it.get("vi") for it in json.loads(raw).get("items", [])}
                for i, u in enumerate(batch):
                    if got.get(str(i)):
                        u["translation"] = got[str(i)].strip()
                print(f"  dịch {start + len(batch)}/{len(pending)} câu")
                break
            except Exception as e:  # 429 / hết hạn mức / JSON hỏng
                if _is_daily_quota(e):
                    print(f"  hết hạn mức LLM hôm nay, dừng dịch ({e.__class__.__name__})")
                    return
                wait = 30 * (attempt + 1)
                print(f"  lỗi dịch ({e.__class__.__name__}: {str(e)[:120]}), chờ {wait}s")
                time.sleep(wait)
        if start + chunk < len(pending):
            time.sleep(sleep)


# ──────────────────────────────────────────────

def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dry-run", action="store_true", help="In kết quả khớp câu, không ghi, không dịch")
    ap.add_argument("--force", action="store_true", help="Tách lại audio cả bài đã dựng")
    ap.add_argument("--part", type=int, choices=[1, 2, 3, 4], help="Chỉ dựng một Part")
    ap.add_argument("--limit", type=int, help="Tối đa số bài")
    ap.add_argument("--no-translate", action="store_true", help="Không gọi LLM dịch câu thiếu")
    ap.add_argument("--chunk", type=int, default=120, help="Số câu mỗi lượt gọi dịch")
    ap.add_argument("--sleep", type=float, default=15.0, help="Giây nghỉ giữa hai lượt gọi dịch")
    args = ap.parse_args()

    r = httpx.get(f"{CONTENT}/internal/dictation/sources", headers=HEADERS, timeout=60)
    r.raise_for_status()
    data = r.json()
    sources = [{**q, "kind": "question"} for q in data["questions"]] + [
        {**p, "kind": "passage"} for p in data["passages"]
    ]
    if args.part:
        sources = [s for s in sources if s["partId"] == args.part]
    if args.limit:
        sources = sources[: args.limit]

    jobs: list[dict] = []  # bài cần ghi: {src, duration, peaks, units}
    for src in sources:
        units = question_units(src) if src["kind"] == "question" else passage_units(src)
        if not units:
            continue
        track = src.get("track")
        same = (
            track and not args.force and track["audioUrl"] == src["audioUrl"]
            and [s["text"] for s in track["segments"]] == [u["text"] for u in units]
        )
        if same:
            # Đã dựng đúng audio này: giữ mốc, chỉ bổ sung bản dịch còn thiếu
            segs = track["segments"]
            for u, s in zip(units, segs):
                u.update(start=s["start"], end=s["end"])
                u["translation"] = s.get("translation") or u["translation"]
            if all(u["translation"] for u in units):
                continue
            jobs.append({"src": src, "duration": track["duration"], "peaks": track["peaks"],
                         "units": units})
            continue

        try:
            audio = load_audio(src["audioUrl"])
        except Exception as e:
            print(f"! {src['kind']} {src['id']}: không tải được audio ({e})")
            continue
        duration = len(audio) / 1000
        regions = speech_regions(audio)
        spans, cost = align(regions, units, duration, src["partId"])
        for u, (s, e) in zip(units, spans):
            u.update(start=s, end=e)
        how = ("chia đều ⚠" if cost is None else "theo nhãn" if cost == 0.0
               else f"theo độ dài, lệch {cost:.2f}" + (" ⚠" if cost > 0.6 else ""))
        print(f"P{src['partId']} {src['kind']} {src['id'][:8]}  {duration:.1f}s  "
              f"{len(regions)} đoạn → {len(units)} câu  ({how})")
        if args.dry_run:
            print("    đoạn:", " ".join(f"{a:.2f}-{b:.2f}" for a, b in regions))
            for u in units:
                print(f"    {u['start']:6.2f}–{u['end']:6.2f}  {u.get('label') or u.get('speaker') or ''} {u['text'][:70]}")
        jobs.append({"src": src, "duration": duration, "peaks": waveform(audio), "units": units})

    if args.dry_run:
        print(f"\n{len(jobs)} bài sẽ ghi (dry-run, không ghi)")
        return

    pending = [u for j in jobs for u in j["units"] if not u["translation"]]
    if pending and not args.no_translate:
        print(f"Dịch {len(pending)} câu còn thiếu…")
        translate(pending, args.chunk, args.sleep)

    ok = 0
    for j in jobs:
        src = j["src"]
        body = {
            "questionId" if src["kind"] == "question" else "passageId": src["id"],
            "partId": src["partId"],
            "audioUrl": src["audioUrl"],
            "duration": j["duration"],
            "peaks": j["peaks"],
            "segments": [
                {k: u.get(k) for k in ("start", "end", "text", "translation", "speaker", "label")}
                for u in j["units"]
            ],
        }
        resp = httpx.put(f"{CONTENT}/internal/dictation/tracks", json=body, headers=HEADERS, timeout=30)
        if resp.is_success:
            ok += 1
        else:
            print(f"! ghi {src['id']} lỗi {resp.status_code}: {resp.text[:200]}")
    missing = sum(1 for j in jobs for u in j["units"] if not u["translation"])
    print(f"\nĐã ghi {ok}/{len(jobs)} bài nghe chép" + (f", còn {missing} câu chưa dịch" if missing else ""))


if __name__ == "__main__":
    main()
