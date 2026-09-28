"""
E2: giải thích có RAG so với LLM thuần (docs/ke_hoach_demo_giua_ky.md).

Mỗi câu sinh 2 bản giải thích bằng CÙNG một model (ghim, không xoay vòng), cùng prompt và cùng thông tin
câu hỏi; chỉ khác phần "Kiến thức tham khảo" (use_rag). Người chấm nhận phiếu đã trộn, không biết bản nào
có RAG; khóa đáp án để riêng.

Chạy trong container ai-svc (dùng chung code + cấu hình LLM):
    docker compose run --rm --no-deps -v ./scripts/eval/e2_rag:/e2 ai-svc \\
        python /e2/e2_rag.py generate [--n 30] [--model gemini-3.6-flash]
    docker compose run --rm --no-deps -v ./scripts/eval/e2_rag:/e2 ai-svc \\
        python /e2/e2_rag.py sheets
    python scripts/eval/e2_rag/e2_rag.py summarize output/phieu_A.csv output/phieu_B.csv   # trên máy host

generate chạy tiếp được: câu đã sinh (output/raw.jsonl) được bỏ qua, hết lượt LLM thì dừng, chạy lại sau.

Sinh bằng nhà cung cấp khác (API tương thích OpenAI, vd. Groq free) để khỏi tốn lượt Gemini: thêm
E2_API_KEY=... vào .env rồi chạy
    ... python /e2/e2_rag.py generate --base-url https://api.groq.com/openai/v1 --model openai/gpt-oss-120b
Chỉ phần VIẾT giải thích đổi nhà cung cấp; tra kho tri thức vẫn embed bằng Gemini (vector trong kho là của
model đó, hạn mức embedding rộng).
"""
import argparse
import csv
import json
import os
import random
import statistics
import sys
import time
from pathlib import Path

OUT = Path(__file__).parent / "output"
RAW = OUT / "raw.jsonl"
SEED = 2026
# Phân bổ 30 câu theo Part (Part 5/6/7 là nơi quy tắc ngữ pháp / chiến thuật có tác dụng)
PLAN = {"P5": 12, "P6": 8, "P7": 10}
CRITERIA = ["dung", "co_can_cu", "huu_ich"]
CRITERIA_LABEL = {
    "dung": "Đúng (giải thích chính xác, khớp đáp án)",
    "co_can_cu": "Có căn cứ (nêu quy tắc / chiến thuật cụ thể, không bịa)",
    "huu_ich": "Hữu ích (người học hiểu vì sao đúng / sai)",
}


# ─── Chọn câu ────────────────────────────────────────────────

def pick_questions(n_total: int) -> list[dict]:
    import httpx
    from app.core.config import settings

    base = os.getenv("CONTENT_SVC_URL", "http://content-svc:3002")
    tests = httpx.get(f"{base}/tests", params={"limit": 100}, timeout=20).json()["data"]
    full = next(t for t in tests if t["type"] == "full_test")
    ids = [q["id"] for q in httpx.get(f"{base}/tests/{full['id']}", timeout=30).json()["questions"]]
    rows = []
    for i in range(0, len(ids), 100):
        rows += httpx.get(f"{base}/questions/internal/for-tagging", params={"ids": ",".join(ids[i:i + 100])},
                          headers={"X-Internal-Secret": settings.internal_secret}, timeout=30).json()
    codes = {t["id"]: t["code"] for t in httpx.get(f"{base}/taxonomy/grammar-topics", timeout=20).json()}
    rng = random.Random(SEED)
    scale = n_total / sum(PLAN.values())
    chosen = []
    for part, k in PLAN.items():
        pool = sorted([r for r in rows if r["partCode"] == part], key=lambda r: r["id"])
        rng.shuffle(pool)
        for r in pool[: max(1, round(k * scale))]:
            chosen.append({
                "id": r["id"], "code": f"{r['code']}.{r['groupOrder']}" if r.get("groupOrder") else r["code"],
                "part": part, "content": r["content"] or "", "passage": r.get("passage"),
                "group_order": r.get("groupOrder"),
                "choices": r["choices"], "topics": [codes[g] for g in r["grammarTopicIds"] if g in codes],
            })
    return chosen


# ─── Sinh giải thích ─────────────────────────────────────────

def pick_model(llm_client) -> str:
    """Model mạnh đầu tiên còn lượt hôm nay (thử 1 câu rất ngắn; bỏ bản lite để kết quả có ý nghĩa)."""
    for m in [m for m in llm_client._models if "lite" not in m]:
        try:
            llm_client.chat(model=m, messages=[{"role": "user", "content": "ok"}], max_tokens=5)
            return m
        except Exception as e:
            print(f"  bỏ qua {m}: {str(e)[:80]}")
    sys.exit("Không còn model nào còn lượt hôm nay, chạy lại sau.")


def use_provider(llm_client, base_url: str, model: str):
    """Chuyển phần sinh chữ sang nhà cung cấp khác; embed (RAG) vẫn qua client Gemini gốc."""
    from openai import OpenAI

    key = os.getenv("E2_API_KEY")
    if not key:
        sys.exit("Thiếu E2_API_KEY trong .env (key của nhà cung cấp ở --base-url).")
    client = OpenAI(api_key=key, base_url=base_url, max_retries=0)

    def generate(system_prompt: str, user_prompt: str) -> str:
        res = client.chat.completions.create(model=model, messages=[
            {"role": "system", "content": system_prompt}, {"role": "user", "content": user_prompt}])
        llm_client._last_model = model
        return res.choices[0].message.content

    llm_client.generate = generate
    llm_client._models = [model]


def generate(n: int, model: str | None, base_url: str | None = None):
    """Sinh từng CẶP (có RAG + không RAG) bằng cùng một model; cặp chỉ được ghi khi đủ cả hai. Model hết
    lượt ngày thì chuyển sang model khác còn lượt và làm lại cặp đang dở (model ghi trong khóa đáp án)."""
    from app.core.llm_client import llm_client
    from app.routers.explain import explain_question
    from app.schemas.ai import ExplainQuestionRequest

    if base_url:
        if not model:
            sys.exit("Dùng --base-url thì phải chỉ rõ --model.")
        use_provider(llm_client, base_url, model)

    OUT.mkdir(parents=True, exist_ok=True)
    rows = [json.loads(line) for line in RAW.read_text(encoding="utf-8").splitlines()] if RAW.exists() else []
    halves: dict[str, set] = {}
    for r in rows:
        halves.setdefault(r["id"], set()).add(r["use_rag"])
    # Bỏ nửa cặp còn sót từ lần chạy cũ
    rows = [r for r in rows if halves[r["id"]] == {True, False}]
    RAW.write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows), encoding="utf-8")
    done = {r["id"] for r in rows}
    all_models = [m for m in llm_client._models if "lite" not in m]
    tried: set[str] = set()
    current = model or pick_model(llm_client)
    if base_url:
        all_models = [model]
    questions = pick_questions(n)
    print(f"{len(questions)} câu, đã có {len(done)} cặp, bắt đầu với {current}")

    def explain(req):
        for wait in (10, 30, 60, None):
            try:
                res = explain_question(req)
                if req.use_rag and not res.sources:
                    # Embed lỗi thì explain_question lặng lẽ bỏ RAG → bản "có RAG" thành LLM thuần
                    print("    cảnh báo: bản có RAG không lấy được mục kho tri thức nào")
                return res
            except Exception as e:
                msg = str(e)
                # 503 quá tải; 429 theo phút (không phải hết lượt ngày) → chờ rồi thử lại
                if wait and ("503" in msg or ("429" in msg and not any(k in msg for k in ("PerDay", "per day", "(TPD)", "(RPD)")))):
                    print(f"    model quá tải / giới hạn theo phút, chờ {wait}s…")
                    time.sleep(wait)
                    continue
                raise

    with RAW.open("a", encoding="utf-8") as f:
        for i, q in enumerate(questions, 1):
            if q["id"] in done:
                continue
            while True:
                llm_client.use_model(current)
                try:
                    pair = []
                    for use_rag in (True, False):
                        res = explain(ExplainQuestionRequest(
                            question_content=q["content"], choices=q["choices"], part_code=q["part"],
                            grammar_topic_codes=q["topics"], passage_content=q["passage"],
                            group_order=q.get("group_order"), use_rag=use_rag))
                        pair.append({**q, "use_rag": use_rag, "model": current,
                                     "explanation": res.ai_explanation,
                                     "sources": [s.title for s in res.sources]})
                    break
                except Exception as e:
                    print(f"    {current} lỗi: {str(e)[:400]}")
                    tried.add(current)
                    rest = [m for m in all_models if m not in tried]
                    if not rest:
                        sys.exit(f"Hết model còn lượt ở câu {i} ({q['code']}); đã có {len(done)} cặp, chạy lại sau.")
                    current = rest[0]
                    print(f"    chuyển sang {current}, làm lại câu {q['code']}")
            for r in pair:
                f.write(json.dumps(r, ensure_ascii=False) + "\n")
            f.flush()
            done.add(q["id"])
            print(f"  [{i}/{len(questions)}] {q['code']} ({current})")
    print(f"Xong {len(done)} cặp → {RAW}")


# ─── Phiếu chấm mù ───────────────────────────────────────────

def sheets():
    if not RAW.exists():
        sys.exit("Chưa có output/raw.jsonl, chạy generate trước.")
    rows = [json.loads(line) for line in RAW.read_text(encoding="utf-8").splitlines()]
    by_q: dict[str, dict] = {}
    for r in rows:
        by_q.setdefault(r["id"], {})[r["use_rag"]] = r
    pairs = [v for v in by_q.values() if True in v and False in v]
    if not pairs:
        sys.exit("Chưa có cặp giải thích nào đủ 2 điều kiện.")
    rng = random.Random(SEED)
    items = [r for v in pairs for r in (v[True], v[False])]
    rng.shuffle(items)
    key, sheet = [], []
    for i, r in enumerate(items, 1):
        pid = f"E{i:02d}"
        right = next((c for c in r["choices"] if c["isCorrect"]), None)
        choices = " | ".join(f"({c['label']}) {c['content']}" for c in r["choices"])
        # Mã câu không lộ điều kiện (2 bản của một câu chung mã) → người chấm tra đoạn văn đầy đủ được
        sheet.append({"ma": pid, "ma_cau": r["code"], "part": r["part"], "cau_hoi": r["content"][:300], "phuong_an": choices,
                      "dap_an_dung": right["label"] if right else "", "giai_thich": r["explanation"],
                      **{c: "" for c in CRITERIA}, "ghi_chu": ""})
        key.append({"ma": pid, "ma_cau": r["code"], "dieu_kien": "RAG" if r["use_rag"] else "LLM", "model": r["model"],
                    "nguon": "; ".join(r["sources"])})
    OUT.mkdir(parents=True, exist_ok=True)
    for name, data in (("phieu_cham.csv", sheet), ("khoa_dap_an.csv", key)):
        with (OUT / name).open("w", encoding="utf-8-sig", newline="") as f:
            w = csv.DictWriter(f, fieldnames=list(data[0].keys()))
            w.writeheader()
            w.writerows(data)
    guide = "\n".join(f"- {c}: {CRITERIA_LABEL[c]}, điểm 1–5" for c in CRITERIA)
    (OUT / "huong_dan_cham.txt").write_text(
        "Chấm độc lập, không trao đổi. Mỗi dòng là một lời giải thích (thứ tự đã trộn).\n"
        f"{guide}\nCâu Part 6/7 có đoạn văn dài: xem nội dung đầy đủ ở ngân hàng câu hỏi theo mã câu nếu cần.\n"
        "Không mở khoa_dap_an.csv trước khi chấm xong.\n", encoding="utf-8")
    print(f"{len(pairs)} cặp → {OUT / 'phieu_cham.csv'} (gửi người chấm), khóa: {OUT / 'khoa_dap_an.csv'}")


# ─── Tổng hợp ────────────────────────────────────────────────

def summarize(files: list[str]):
    key = {r["ma"]: r for r in csv.DictReader((OUT / "khoa_dap_an.csv").open(encoding="utf-8-sig"))}
    scores: dict[str, dict[str, list[float]]] = {"RAG": {c: [] for c in CRITERIA}, "LLM": {c: [] for c in CRITERIA}}
    per_rater = []
    for path in files:
        rows = list(csv.DictReader(open(path, encoding="utf-8-sig")))
        per_rater.append({r["ma"]: r for r in rows})
        for r in rows:
            cond = key[r["ma"]]["dieu_kien"]
            for c in CRITERIA:
                if r.get(c, "").strip():
                    scores[cond][c].append(float(r[c]))
    print(f"{len(files)} người chấm, {len(key)} lời giải thích\n")
    print(f"{'Tiêu chí':<12}{'RAG':>10}{'LLM thuần':>12}{'Chênh':>9}")
    for c in CRITERIA:
        a, b = scores["RAG"][c], scores["LLM"][c]
        if a and b:
            print(f"{c:<12}{statistics.mean(a):>10.2f}{statistics.mean(b):>12.2f}{statistics.mean(a) - statistics.mean(b):>+9.2f}")
    if len(per_rater) >= 2:
        # Mức đồng thuận: tỉ lệ cặp điểm lệch nhau ≤ 1
        close = total = 0
        for m in key:
            for c in CRITERIA:
                v = [pr[m][c] for pr in per_rater[:2] if m in pr and pr[m].get(c, "").strip()]
                if len(v) == 2:
                    total += 1
                    close += abs(float(v[0]) - float(v[1])) <= 1
        print(f"\nĐồng thuận giữa 2 người chấm (lệch ≤ 1 điểm): {close}/{total}")
    print("\nLưu ý báo cáo: 30 cặp, 2 người chấm, cùng model; cỡ mẫu nhỏ, chỉ mang tính tham khảo.")


if __name__ == "__main__":
    sys.path.insert(0, "/app")
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    g = sub.add_parser("generate")
    g.add_argument("--n", type=int, default=30)
    g.add_argument("--model")
    g.add_argument("--base-url", help="API tương thích OpenAI khác Gemini (key trong E2_API_KEY)")
    sub.add_parser("sheets")
    s = sub.add_parser("summarize")
    s.add_argument("files", nargs="+")
    args = ap.parse_args()
    if args.cmd == "generate":
        generate(args.n, args.model, args.base_url)
    elif args.cmd == "sheets":
        sheets()
    else:
        summarize(args.files)
