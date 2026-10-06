"""
Điền answer_events.format_ids (dạng câu) cho câu trả lời ghi trước khi event attempt.submitted mang formatIds,
rồi (tùy chọn) tính lại năng lực để có chiều listening_format (Listening theo dạng câu, Part 1–4).

    python -m app.scripts.backfill_format_ids                       # chỉ đếm, không ghi
    python -m app.scripts.backfill_format_ids --apply               # ghi format_ids
    python -m app.scripts.backfill_format_ids --apply --recompute   # ghi rồi chạy /admin/recompute
    python -m app.scripts.backfill_format_ids --refresh --apply --recompute   # đọc lại cả dòng đã có dạng câu

Mặc định chỉ đụng các dòng format_ids rỗng; --refresh đọc lại nhãn mọi câu Part 1–4 (sau khi đổi nhãn trong ngân hàng,
vd. dạng câu Part 1/2 mới thay "detail" gắn nhầm ở Part 2). Chạy lại nhiều lần không sao. Dạng câu lấy từ content-svc
(/internal/grading).
"""
import argparse
from collections import defaultdict

from sqlalchemy import func

from app.core.config import settings
from app.core.database import SessionLocal
from app.models.mastery import AnswerEvent
from app.services.aggregates import LISTENING_FORMAT_PARTS
from app.services.content_client import question_format_ids


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true", help="ghi vào answer_events")
    ap.add_argument("--recompute", action="store_true", help="sau khi ghi, tính lại mastery (/admin/recompute)")
    ap.add_argument("--refresh", action="store_true", help="đọc lại nhãn cả các dòng Part 1–4 đã có dạng câu")
    args = ap.parse_args()

    db = SessionLocal()
    try:
        scope = (AnswerEvent.part_id.in_(LISTENING_FORMAT_PARTS) if args.refresh
                 else func.cardinality(AnswerEvent.format_ids) == 0)
        qids = [q for (q,) in db.query(AnswerEvent.question_id).filter(scope).distinct()]
        print(f"{len(qids)} câu hỏi {'Part 1–4' if args.refresh else 'có câu trả lời chưa có dạng câu'}")
        if not qids:
            return
        formats = question_format_ids(qids)
        # --refresh: cả câu nay không còn dạng câu nào (ghi mảng rỗng)
        labeled = {q: f for q, f in formats.items() if f or args.refresh}
        by_part = defaultdict(int)
        for part_id, qid in db.query(AnswerEvent.part_id, AnswerEvent.question_id).filter(
                AnswerEvent.question_id.in_(qids)).distinct():
            if formats.get(str(qid)):
                by_part[part_id] += 1
        print(f"content-svc có nhãn cho {sum(1 for f in formats.values() if f)}/{len(qids)} câu; "
              f"theo Part: {dict(sorted(by_part.items()))}"
              f" (chiều listening_format chỉ tính Part {LISTENING_FORMAT_PARTS})")
        if not args.apply:
            print("Chạy thử: thêm --apply để ghi.")
            return
        rows = 0
        for qid, fids in labeled.items():
            new = sorted(set(fids))
            rows += db.query(AnswerEvent).filter(
                AnswerEvent.question_id == qid, scope, AnswerEvent.format_ids != new,
            ).update({AnswerEvent.format_ids: new}, synchronize_session=False)
        db.commit()
        print(f"Đã ghi format_ids cho {rows} câu trả lời.")
    finally:
        db.close()

    if args.apply and args.recompute:
        from app.routers.admin import RecomputeRequest, recompute
        print("Tính lại mastery…", recompute(RecomputeRequest(), x_internal_secret=settings.internal_secret))


if __name__ == "__main__":
    main()
