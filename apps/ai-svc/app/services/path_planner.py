"""
Bộ lập lộ trình thích ứng (docs/ke_hoach_hoan_thien_truoc_demo.md §3, hợp đồng docs/api-contracts/adaptive-path.md).

Nguyên tắc: THUẬT TOÁN quyết định học gì, mức nào, khi nào xong (từ learning-profile C1);
LLM chỉ đặt tên và viết mô tả chặng. LLM lỗi / hết lượt → template, lộ trình vẫn đúng.

Dùng chung cho: consumer `exam_goal.created`, C5 `/roadmaps/internal/replan`, C6 `/roadmaps/replan`.
"""
import asyncio
import json
import logging
import time
from datetime import date

import httpx

from app.core.config import settings
from app.core.llm_client import llm_client
from app.services.notifier import notify

logger = logging.getLogger(__name__)

MAX_STAGES = 3
TARGET_GAIN = 10  # target = min(90, baseline + 10)
TARGET_CAP = 90
DEFAULT_WEEKS = 4
DIFF_LADDER = ["easy", "medium", "hard"]
DIFF_LABEL = {"easy": "Dễ", "medium": "Vừa", "hard": "Khó"}
MINUTES_PER_QUESTION = 1.5
# Task nghe chép mở đầu chặng nghe (Part 1–4): ~3 bài Part 1/2 (4 câu / bài) hoặc ~1 đoạn Part 3 (~11 câu)
DICTATION_SENTENCES = 12
MIN_DICTATION_LEFT = 4  # bài còn ít hơn số câu này chưa làm thì chọn đề khác
MINUTES_PER_SENTENCE = 0.75
# Tên chặng chỉ là phần trình bày: quá thời gian này thì dùng template (web chờ lộ trình mới tối đa 30 giây)
NAMING_TIMEOUT_SECONDS = 20


# ─── Chọn nội dung (thuần, không I/O) ───────────────────────────────────────

def weeks_left(target_date: str | None, today: date | None = None) -> int:
    if not target_date:
        return DEFAULT_WEEKS
    try:
        days = (date.fromisoformat(target_date[:10]) - (today or date.today())).days
    except ValueError:
        return DEFAULT_WEEKS
    return max(1, -(-days // 7))


def tasks_per_stage(daily_minutes: int | None) -> int:
    return 2 if daily_minutes is not None and daily_minutes < 30 else 3


def _targeted_task(dim: dict, difficulty: str, n: int, baseline: float, target: float) -> dict:
    return {
        "task_type": "targeted_practice",
        "dimension_type": dim["dimension_type"],
        "dimension_id": dim["dimension_id"],
        "dimension_name": dim["name"],
        "difficulty": difficulty,
        "n_questions": n,
        "baseline_mastery_pct": round(baseline, 1),
        "target_mastery_pct": round(target, 1),
        "estimated_duration_minutes": max(5, round(n * MINUTES_PER_QUESTION)),
    }


def select_stages(profile: dict, daily_minutes: int | None) -> list[dict]:
    """Chặng = 1 chiều năng lực yếu (top next-actions) + 1 chặng "Giữ phong độ" nếu có điểm mạnh.

    Mỗi chặng yếu có 2–3 task cùng chiều: task đầu ở mức gợi ý, sau đó cao hơn một bậc; mục tiêu mastery
    tăng dần tới min(90, baseline + 10), nên chặng không xong chỉ sau một bài.
    Không có next-action lẫn điểm mạnh (người mới) → trả [] (bên gọi thêm chặng chẩn đoán)."""
    k = tasks_per_stage(daily_minutes)
    stages = []
    for a in (profile.get("next_actions") or {}).get("actions", [])[:MAX_STAGES]:
        baseline = float(a["mastery_pct"])
        final = min(TARGET_CAP, baseline + TARGET_GAIN)
        n = int(a.get("suggested", {}).get("n_questions") or 10)
        start = DIFF_LADDER.index(a.get("suggested", {}).get("difficulty", "medium"))
        tasks = []
        for i in range(k):
            # Task đầu ở mức gợi ý, các task sau cao hơn tối đa một bậc (không đẩy người 38% lên mức Khó)
            diff = DIFF_LADDER[min(len(DIFF_LADDER) - 1, start + (1 if i else 0))]
            target = baseline + (final - baseline) * (i + 1) / k
            tasks.append(_targeted_task(a, diff, n, baseline, target))
        stages.append({
            "kind": "weak", "dim": a, "tasks": tasks,
            "facts": {"name": a["name"], "mastery_pct": round(baseline), "target_pct": round(final),
                      "reasons": a.get("reasons", []), "difficulty": tasks[0]["difficulty"]},
        })

    strengths = (profile.get("strengths") or {}).get("strengths", [])
    taken = {(s["dim"]["dimension_type"], s["dim"]["dimension_id"]) for s in stages}
    keep = next((s for s in strengths if (s["dimension_type"], s["dimension_id"]) not in taken), None)
    # Không có phần yếu nhưng có điểm mạnh → vẫn có chặng "Giữ phong độ" (không coi là người mới)
    if keep:
        baseline = float(keep["mastery_pct"])
        target = min(TARGET_CAP, baseline + TARGET_GAIN)
        stages.append({
            "kind": "keep", "dim": keep,
            "tasks": [_targeted_task(keep, "hard", 10, baseline, max(target, baseline))],
            "facts": {"name": keep["name"], "mastery_pct": round(baseline), "target_pct": round(target),
                      "reasons": [f"Đúng {round(baseline)}% ({keep.get('n_answers', 0)} câu)"], "difficulty": "hard"},
        })
    return stages


def plan_reason(reason: str, target_score: int, detail: str | None) -> str:
    if reason == "module_completed":
        return f"Hoàn thành chặng {detail}" if detail else "Hoàn thành một chặng"
    if reason == "goal_changed":
        return f"Đổi mục tiêu {target_score}"
    if reason == "manual":
        return "Bạn yêu cầu cập nhật lộ trình"
    return f"Lập lộ trình cho mục tiêu {target_score}"


# ─── Đặt tên chặng: LLM, lỗi thì template ───────────────────────────────────

def template_texts(stage: dict) -> dict:
    f = stage["facts"]
    if stage["kind"] == "keep":
        return {"title": f"Giữ phong độ {f['name']}",
                "description": f"Bạn đang đúng {f['mastery_pct']}% ở phần này. Luyện mức Khó để giữ vững và nâng thêm."}
    if stage["kind"] == "diagnostic":
        return {"title": "Làm bài chẩn đoán",
                "description": "Làm một Mini Test để hệ thống đo năng lực theo từng Part và chủ đề, rồi dựng lộ trình."}
    why = ". ".join(f["reasons"]) or f"Đúng {f['mastery_pct']}%"
    warmup = f" Mở đầu bằng nghe chép {f['dictation_sentences']} câu để quen giọng đọc." if f.get("dictation_sentences") else ""
    return {"title": f"Củng cố {f['name']}",
            "description": f"{why}. Mục tiêu {f['target_pct']}% qua các lượt luyện, bắt đầu từ mức {DIFF_LABEL[f['difficulty']]}.{warmup}"}


NAMING_PROMPT = """Bạn đặt tên và viết mô tả cho các chặng trong lộ trình luyện TOEIC của một học viên.
Nội dung mỗi chặng ĐÃ được thuật toán chọn; bạn KHÔNG được đổi chủ đề, số liệu hay thêm chặng.
Mỗi chặng: "title" ≤ 60 ký tự, tiếng Việt, cụ thể; "description" 1–2 câu, dựa đúng số liệu được cho, giọng khích lệ, không hứa điểm.
Trả JSON: {"stages": [{"title": "...", "description": "..."}]} theo đúng thứ tự và đúng số chặng."""


def name_stages(stages: list[dict], goal: dict) -> tuple[list[dict], str]:
    """Trả (texts, model); model = "template" khi dùng template."""
    templates = [template_texts(s) for s in stages]
    facts = [{"loai": s["kind"], **s["facts"]} for s in stages if s["kind"] != "diagnostic"]
    if not facts:
        return templates, "template"
    try:
        raw = llm_client.generate_json(
            NAMING_PROMPT,
            json.dumps({"muc_tieu": goal.get("target_score"), "chang": facts}, ensure_ascii=False),
        )
        named = json.loads(raw).get("stages", [])
        it = iter(named)
        out = []
        for s, t in zip(stages, templates):
            if s["kind"] == "diagnostic":
                out.append(t)
                continue
            n = next(it)
            title, desc = str(n.get("title", "")).strip(), str(n.get("description", "")).strip()
            if not title or not desc:
                raise ValueError("thiếu title/description")
            out.append({"title": title[:120], "description": desc[:500]})
        if len(named) != len(facts):
            raise ValueError(f"LLM trả {len(named)} chặng, cần {len(facts)}")
        return out, llm_client.last_model
    except Exception as e:
        logger.warning("Đặt tên chặng bằng LLM lỗi, dùng template: %s", e)
        return templates, "template"


# ─── Giới hạn lập lại thủ công (nút "Cập nhật lộ trình" C6 và AI Coach dùng chung) ──

REPLAN_COOLDOWN_SECONDS = 60
_last_manual_replan: dict[str, float] = {}


def claim_manual_replan(user_id: str) -> bool:
    """True nếu được lập lại ngay (và ghi nhận lần này); False nếu vừa lập lại trong 60 giây."""
    now = time.monotonic()
    if now - _last_manual_replan.get(user_id, -REPLAN_COOLDOWN_SECONDS) < REPLAN_COOLDOWN_SECONDS:
        return False
    _last_manual_replan[user_id] = now
    return True


# ─── I/O ─────────────────────────────────────────────────────────────────────

HEADERS = {"X-Internal-Secret": settings.internal_secret}


async def _learning_profile(client: httpx.AsyncClient, user_id: str, target: int | None) -> dict:
    params = {"target": target} if target else None
    r = await client.get(f"{settings.analytics_svc_url}/internal/users/{user_id}/learning-profile",
                         params=params, headers=HEADERS, timeout=10)
    r.raise_for_status()
    return r.json()


async def _diagnostic_test_id(client: httpx.AsyncClient) -> str | None:
    """Mini test đã publish, ưu tiên bài đủ Nghe + Đọc (skill = mixed)."""
    try:
        r = await client.get(f"{settings.content_svc_url}/tests",
                             params={"type": "mini_test", "status": "published", "limit": 50}, timeout=10)
        r.raise_for_status()
        tests = r.json().get("data", [])
    except Exception as e:
        logger.warning("Không lấy được mini test cho chặng chẩn đoán: %s", e)
        return None
    best = next((t for t in tests if t.get("skill") == "mixed"), tests[0] if tests else None)
    return best["id"] if best else None


def pick_dictation(catalog: list[dict], part_id: int) -> dict | None:
    """Đề × Part có bài nghe chép mà học viên làm ít nhất (ưu tiên chưa làm câu nào), còn ≥ MIN_DICTATION_LEFT câu.
    catalog = content-svc /internal/dictation/catalog (đã theo thứ tự đề đầy đủ → rút gọn → bài luyện Part)."""
    best = None
    for i, test in enumerate(catalog):
        for p in test.get("parts", []):
            if p.get("partId") != part_id:
                continue
            done = (p.get("progress") or {}).get("done", 0)
            if p.get("sentences", 0) - done < MIN_DICTATION_LEFT:
                continue
            key = (done > 0, done / max(1, p["sentences"]), i)
            if best is None or key < best[0]:
                best = (key, test, p, done)
    if not best:
        return None
    _, test, p, done = best
    return {"test_id": test["id"], "done": done, "sentences": p["sentences"]}


def add_dictation_tasks(stages: list[dict], catalog: list[dict]) -> None:
    """Chặng yếu ở Part nghe (1–4): thêm task nghe chép đầu chặng, làm trước các lượt trắc nghiệm.
    n_questions = MỐC số câu (tiến độ hiện có + DICTATION_SENTENCES, tối đa cả Part), vì content-svc báo tổng số câu
    đã làm của Part trong đề (practice-svc C4b). Không có bài phù hợp thì chặng giữ nguyên."""
    for s in stages:
        part = _listening_part(s)
        if s["kind"] != "weak" or part is None:
            continue
        dim = s["dim"]
        pick = pick_dictation(catalog, part)
        if not pick:
            continue
        target = min(pick["sentences"], pick["done"] + DICTATION_SENTENCES)
        s["tasks"].insert(0, {
            "task_type": "dictation",
            "reference_id": pick["test_id"],
            "dimension_type": "part",
            "dimension_id": part,
            "dimension_name": f"Part {part}" if dim.get("dimension_type") != "part" else dim["name"],
            "n_questions": target,
            "estimated_duration_minutes": max(5, round((target - pick["done"]) * MINUTES_PER_SENTENCE)),
        })
        s["facts"]["dictation_sentences"] = target - pick["done"]


def _listening_part(stage: dict) -> int | None:
    """Part nghe của chặng: Part 1–4, hoặc Part chiếm đa số của dạng câu Nghe (next-actions part_id)."""
    dim = stage.get("dim") or {}
    if dim.get("dimension_type") == "part" and dim.get("dimension_id") in (1, 2, 3, 4):
        return dim["dimension_id"]
    if dim.get("dimension_type") == "listening_format" and dim.get("part_id") in (1, 2, 3, 4):
        return dim["part_id"]
    return None


async def _dictation_catalog(client: httpx.AsyncClient, user_id: str) -> list[dict]:
    """Lỗi thì trả [] (chặng nghe vẫn có các lượt trắc nghiệm, chỉ thiếu nghe chép)."""
    try:
        r = await client.get(f"{settings.content_svc_url}/internal/dictation/catalog",
                             params={"userId": user_id}, headers=HEADERS, timeout=10)
        r.raise_for_status()
        return r.json()
    except Exception as e:
        logger.warning("Không lấy được danh mục nghe chép cho %s: %s", user_id, e)
        return []


async def _notify_plan(user_id: str, reason: str, detail: str | None, stages: int, target: int | None) -> None:
    """Báo học viên lộ trình đã sẵn sàng / được cập nhật. Bỏ qua "manual": họ đang chờ ngay trên màn hình."""
    if reason == "manual":
        return
    if reason == "module_completed":
        title = "Lộ trình đã cập nhật theo kết quả mới"
        body = f"Bạn vừa hoàn thành chặng {detail}. Lộ trình mới có {stages} chặng." if detail else \
            f"Lộ trình mới của bạn có {stages} chặng."
    elif reason == "goal_changed":
        title = "Lộ trình đã được lập lại theo mục tiêu mới"
        body = f"{stages} chặng cho mục tiêu {target} điểm." if target else f"{stages} chặng."
    else:
        title = "Lộ trình học của bạn đã sẵn sàng"
        body = f"{stages} chặng cho mục tiêu {target} điểm. Bắt đầu chặng đầu tiên nhé!" if target else \
            f"{stages} chặng. Bắt đầu chặng đầu tiên nhé!"
    await notify(user_id, "roadmap_ready", title, body, "/journey")


async def build_and_save_plan(user_id: str, goal_id: str, goal: dict, reason: str = "created",
                              reason_detail: str | None = None) -> dict | None:
    """goal = {target_score, target_date, daily_minutes}. Trả path đã lưu, hoặc None nếu không lập được
    (lỗi C1 → giữ nguyên lộ trình cũ, không tạo lộ trình rỗng)."""
    target = int(goal["target_score"]) if goal.get("target_score") else None
    daily = int(goal["daily_minutes"]) if goal.get("daily_minutes") else None
    async with httpx.AsyncClient() as client:
        try:
            profile = await _learning_profile(client, user_id, target)
        except Exception as e:
            logger.error("Lập lộ trình %s: lỗi learning-profile, giữ lộ trình cũ: %s", user_id, e)
            return None

        stages = select_stages(profile, daily)
        if any(_listening_part(s) for s in stages):
            add_dictation_tasks(stages, await _dictation_catalog(client, user_id))
        if not stages:
            test_id = await _diagnostic_test_id(client)
            if not test_id:
                logger.warning("Lập lộ trình %s: người mới nhưng không có mini test đã publish, bỏ qua", user_id)
                return None
            stages = [{"kind": "diagnostic", "facts": {}, "tasks": [
                {"task_type": "mini_test", "reference_id": test_id, "estimated_duration_minutes": 60}]}]

        try:
            texts, model = await asyncio.wait_for(asyncio.to_thread(name_stages, stages, goal),
                                                  timeout=NAMING_TIMEOUT_SECONDS)
        except asyncio.TimeoutError:
            # Model quá tải thì client thử lần lượt từng model (có thể cả phút) → không bắt người học chờ
            logger.warning("Đặt tên chặng quá %ss, dùng template", NAMING_TIMEOUT_SECONDS)
            texts, model = [template_texts(s) for s in stages], "template"
        payload = {
            "userId": user_id,
            "goalId": goal_id,
            "ai_model_version": model,
            "replace_active": True,
            "plan_reason": plan_reason(reason, target or 0, reason_detail),
            "plan_meta": {
                "target_score": target,
                "target_date": goal.get("target_date"),
                "daily_minutes": daily,
                "weeks_left": weeks_left(goal.get("target_date")),
            },
            "modules": [
                {**t, "focus_tags": [f"{s['dim']['dimension_type']}:{s['dim']['dimension_id']}"] if "dim" in s else [],
                 "tasks": s["tasks"]}
                for s, t in zip(stages, texts)
            ],
        }
        try:
            r = await client.post(f"{settings.practice_svc_url}/learning-paths/internal", json=payload,
                                  headers=HEADERS, timeout=15)
            r.raise_for_status()
        except Exception as e:
            body = getattr(getattr(e, "response", None), "text", "")
            logger.error("Lập lộ trình %s: practice-svc từ chối: %s %s", user_id, e, body[:300])
            return None
        logger.info("Lập lộ trình %s (%s): %d chặng, model=%s", user_id, reason, len(stages), model)
        await _notify_plan(user_id, reason, reason_detail, len(stages), target)
        return r.json()
