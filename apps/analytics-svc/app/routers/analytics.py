import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.auth import get_current_user
from app.core.database import get_db
from app.models.analytics import UserSkillStat, UserFormatStat, ScorePrediction
from app.schemas.analytics import UserSkillStatOut, UserFormatStatOut, ScorePredictionOut
from app.services.wma import compute_wma_total

router = APIRouter()


def require_staff(user: dict = Depends(get_current_user)) -> dict:
    """Chỉ admin / content manager xem số liệu toàn hệ thống."""
    if not {"admin", "content_manager"} & set(user.get("roles") or []):
        raise HTTPException(status_code=403, detail="Chỉ admin được xem số liệu toàn hệ thống")
    return user


@router.get("/platform/summary")
def get_platform_summary(
    db: Session = Depends(get_db),
    payload: dict = Depends(get_current_user),
):
    """
    Chỉ admin mới xem được số liệu toàn nền tảng — trước đây endpoint này không có bất kỳ
    kiểm tra quyền nào (lộ qua cả gateway lẫn Traefik public), ai cũng gọi được.
    Platform-wide analytics summary for admin dashboard.
    """
    if "admin" not in (payload.get("roles") or []):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Chỉ admin mới được xem số liệu toàn nền tảng",
        )

    import datetime
    from sqlalchemy import func, text

    total_students = db.query(func.count(func.distinct(UserSkillStat.user_id))).scalar() or 0
    total_attempts = db.query(func.sum(UserSkillStat.total_attempts)).scalar() or 0

    scores = db.query(ScorePrediction).all()
    avg_score = 0
    if scores:
        totals = [s.predicted_scores.get('total', 0) for s in scores if isinstance(s.predicted_scores, dict)]
        if totals:
            avg_score = round(sum(totals) / len(totals))

    today = datetime.datetime.utcnow().date()
    days_map = {0: "T2", 1: "T3", 2: "T4", 3: "T5", 4: "T6", 5: "T7", 6: "CN"}
    daily_trend = []

    for i in range(6, -1, -1):
        target_date = today - datetime.timedelta(days=i)
        day_str = days_map.get(target_date.weekday(), "N/A")
        preds_count = db.query(func.count(ScorePrediction.id)).filter(
            func.date(ScorePrediction.predicted_at) == target_date
        ).scalar() or 0

        daily_trend.append({
            "date": target_date.strftime("%d/%m"),
            "day": day_str,
            "attempts": preds_count
        })

    dist = {"0-200": 0, "201-400": 0, "401-600": 0, "601-800": 0, "801-990": 0}
    for s in scores:
        if isinstance(s.predicted_scores, dict):
            t = s.predicted_scores.get('total', 0)
            if t <= 200:
                dist["0-200"] += 1
            elif t <= 400:
                dist["201-400"] += 1
            elif t <= 600:
                dist["401-600"] += 1
            elif t <= 800:
                dist["601-800"] += 1
            else:
                dist["801-990"] += 1

    score_distribution = [
        {"range": k, "count": v} for k, v in dist.items()
    ]

    part_stats_raw = (
        db.query(
            UserSkillStat.part_id,
            func.avg(UserSkillStat.accuracy).label("avg_acc"),
            func.sum(UserSkillStat.total_attempts).label("total_att")
        )
        .filter(UserSkillStat.grammar_topic_id.is_(None), UserSkillStat.vocab_topic_id.is_(None))
        .group_by(UserSkillStat.part_id)
        .order_by(text("avg_acc ASC"))
        .all()
    )

    part_names = {
        1: "Part 1: Photographs",
        2: "Part 2: Question-Response",
        3: "Part 3: Conversations",
        4: "Part 4: Talks",
        5: "Part 5: Incomplete Sentences",
        6: "Part 6: Text Completion",
        7: "Part 7: Reading Comprehension"
    }

    weakest_parts = []
    for r in part_stats_raw:
        pid = r[0]
        acc = round(float(r[1] or 0), 1)
        att = int(r[2] or 0)
        weakest_parts.append({
            "partId": pid,
            "name": part_names.get(pid, f"Part {pid}"),
            "avgAccuracy": acc,
            "totalAttempts": att
        })

    return {
        "totalStudents": total_students,
        "totalAttempts": total_attempts,
        "averageScore": avg_score,
        "dailyTrend": daily_trend,
        "scoreDistribution": score_distribution,
        "weakestParts": weakest_parts
    }


@router.get("/{user_id}/skill-stats", response_model=list[UserSkillStatOut])
def get_skill_stats(user_id: uuid.UUID, db: Session = Depends(get_db)):
    return db.query(UserSkillStat).filter(UserSkillStat.user_id == user_id).all()


@router.get("/{user_id}/format-stats", response_model=list[UserFormatStatOut])
def get_format_stats(user_id: uuid.UUID, db: Session = Depends(get_db)):
    return db.query(UserFormatStat).filter(UserFormatStat.user_id == user_id).all()


@router.get("/{user_id}/score-predictions", response_model=list[ScorePredictionOut])
def get_score_predictions(user_id: uuid.UUID, db: Session = Depends(get_db)):
    return (
        db.query(ScorePrediction)
        .filter(ScorePrediction.user_id == user_id)
        .order_by(ScorePrediction.predicted_at.desc())
        .all()
    )


@router.get("/{user_id}/dashboard-analytics")
def get_dashboard_analytics(user_id: uuid.UUID, db: Session = Depends(get_db)):
    """
    Returns analytics data expected by practice-svc and ai-svc.
    Format: { current_score, predicted_score, strengths, weaknesses }
    """
    # Lấy 3 lần dự đoán gần nhất để tính Moving Average
    recent_preds = (
        db.query(ScorePrediction)
        .filter(ScorePrediction.user_id == user_id)
        .order_by(ScorePrediction.predicted_at.desc())
        .limit(3)
        .all()
    )

    current_score = 0
    predicted_score = 0
    if len(recent_preds) > 0:
        current_score = recent_preds[0].predicted_scores.get('total', 0)
        # WMA (Weighted Moving Average) — recent_preds sort desc, bài mới nhất trọng số cao nhất.
        # Cùng hàm với /me/prediction (app/services/wma.py) để 2 nơi luôn khớp nhau.
        predicted_score = compute_wma_total(recent_preds) or 0

    # Lấy dữ liệu cho biểu đồ 7 ngày gần nhất
    import datetime
    seven_days_ago = datetime.datetime.utcnow() - datetime.timedelta(days=7)
    progress_preds = (
        db.query(ScorePrediction)
        .filter(ScorePrediction.user_id == user_id, ScorePrediction.predicted_at >= seven_days_ago)
        .order_by(ScorePrediction.predicted_at.asc())
        .all()
    )

    progress_data = []
    # Khởi tạo dữ liệu cơ bản cho biểu đồ nếu không có
    if not progress_preds:
        progress_data = [
            {"d": "T2", "score": 0},
            {"d": "T3", "score": 0},
            {"d": "T4", "score": 0},
            {"d": "T5", "score": 0},
            {"d": "T6", "score": 0},
            {"d": "T7", "score": 0},
            {"d": "CN", "score": 0}
        ]
    else:
        # Group theo ngày và lấy điểm cao nhất hoặc mới nhất của ngày đó
        from collections import defaultdict
        daily_scores = defaultdict(int)
        for p in progress_preds:
            # Lấy thứ trong tuần (0=Monday, 6=Sunday)
            day_idx = p.predicted_at.weekday()
            days_map = {0: "T2", 1: "T3", 2: "T4", 3: "T5", 4: "T6", 5: "T7", 6: "CN"}
            day_str = days_map.get(day_idx, "N/A")
            score = p.predicted_scores.get('total', 0)
            # Lấy điểm cao nhất trong ngày thay vì điểm bị ghi đè bởi lần nộp cuối
            if day_str not in daily_scores or score > daily_scores[day_str]:
                daily_scores[day_str] = score
            
        # Sắp xếp lại theo đúng thứ tự 7 ngày qua
        for i in range(6, -1, -1):
            date = datetime.datetime.utcnow() - datetime.timedelta(days=i)
            day_idx = date.weekday()
            days_map = {0: "T2", 1: "T3", 2: "T4", 3: "T5", 4: "T6", 5: "T7", 6: "CN"}
            day_str = days_map.get(day_idx, "N/A")
            # Nếu ngày đó có điểm thì lấy, không thì kế thừa điểm ngày gần nhất trước đó
            score = daily_scores.get(day_str)
            if score is None:
                # Tìm điểm gần nhất
                score = 0
                if progress_data:
                    score = progress_data[-1]["score"]
            progress_data.append({"d": day_str, "score": score})


    # Lấy toàn bộ UserSkillStat của user
    user_stats = (
        db.query(UserSkillStat)
        .filter(UserSkillStat.user_id == user_id)
        .order_by(UserSkillStat.accuracy.desc())
        .all()
    )

    strengths = []
    weaknesses = []
    pacing_weaknesses = []
    time_management_data = []
    
    # Phân tách part stats, grammar stats, và difficulty stats
    part_stats = [s for s in user_stats if s.grammar_topic_id is None and s.vocab_topic_id is None and s.difficulty is None]
    grammar_stats = [s for s in user_stats if s.grammar_topic_id is not None]
    difficulty_stats_raw = [s for s in user_stats if s.difficulty is not None]

    # Insight dictionaries
    PART_INSIGHTS = {
        1: "Lỗi nghe hiểu: Dễ sập bẫy hình ảnh tương đồng và từ đồng âm. Cần tập trung nghe động từ (V) và danh từ (N).",
        2: "Lỗi nghe hiểu: Dễ sập bẫy đồng âm và câu trả lời gián tiếp. Cần tập trung nghe từ để hỏi (Wh-words).",
        3: "Lỗi nghe hiểu: Không theo kịp hội thoại. Cần rèn luyện kỹ năng đọc trước câu hỏi (skimming).",
        4: "Lỗi nghe hiểu: Mất tập trung khi nghe bài dài. Cần rèn kỹ năng bắt từ khóa (keywords).",
        5: "Lỗi ngữ pháp & từ vựng: Hổng kiến thức cấu trúc câu và từ vựng ngữ cảnh. Cần luyện dịch nhanh.",
        6: "Lỗi đọc hiểu: Thiếu khả năng liên kết câu và đoạn văn. Cần chú ý các từ nối (transitions).",
        7: "Lỗi đọc hiểu & tốc độ: Đọc chậm hoặc quét sai thông tin. Cần rèn kỹ năng Scan & Skim."
    }

    GRAMMAR_INSIGHTS = {
        "Từ loại": "Hay nhầm lẫn vị trí Danh/Động/Tính/Trạng từ. Chú ý cấu trúc câu cơ bản.",
        "Thì (Tenses)": "Hay nhầm lẫn các mốc thời gian. Chú ý dấu hiệu nhận biết (yesterday, since...).",
        "Mệnh đề quan hệ": "Hổng kiến thức đại từ quan hệ (who/whom/which) và lược bỏ mệnh đề.",
        "Liên từ (Conjunctions)": "Chưa nắm rõ từ nối chỉ nguyên nhân, nhượng bộ, kết quả.",
        "Câu điều kiện": "Chưa nhớ rõ cấu trúc câu điều kiện loại 1, 2, 3 và hỗn hợp.",
        "Đại từ": "Nhầm lẫn giữa đại từ nhân xưng, tính từ sở hữu và đại từ phản thân.",
        "Giới từ": "Chưa nắm vững các giới từ đi kèm với từ chỉ thời gian, nơi chốn hoặc động từ.",
        "Phân từ": "Lúng túng giữa V-ing (chủ động) và V-ed (bị động) khi làm tính từ.",
        "Câu bị động": "Hổng kiến thức phân biệt dạng chủ động và bị động của động từ.",
        "Động từ nguyên thể / V-ing": "Chưa thuộc bảng động từ đi kèm To V hoặc V-ing."
    }

    strengths = []
    weaknesses = []
    
    if len(part_stats) > 0:
        # Lọc những part có làm ít nhất 5 câu để đánh giá chính xác hơn
        valid_stats = [s for s in part_stats if s.total_attempts >= 5]
        if len(valid_stats) == 0:
            valid_stats = part_stats # fallback nếu chưa làm đủ
            
        # Tính Pacing Weaknesses và Time Management Data
        for s in valid_stats:
            avg_time = (s.total_time_spent or 0) / s.total_attempts if s.total_attempts > 0 else 0
            
            # Chỉ hiển thị Time Management cho Reading (Part 5,6,7) vì Listening phụ thuộc audio
            if s.part_id in [5, 6, 7]:
                recommended = 30 if s.part_id in [5, 6] else 60
                time_management_data.append({
                    "part": f"Part {s.part_id}",
                    "avgTime": round(avg_time, 1),
                    "recommended": recommended
                })

            # Ngưỡng thời gian chuẩn (tham khảo) để log weakness
            # Part 1-4: Listening (không tính pacing vì theo audio)
            if s.part_id in [5, 6]:
                if avg_time > 30: # Chuẩn Part 5, 6 là ~30s/câu
                    pacing_weaknesses.append(f"Part {s.part_id} (Chậm: {avg_time:.1f}s/câu)")
            elif s.part_id == 7:
                if avg_time > 60: # Chuẩn Part 7 là ~54s/câu, cho mốc 60s
                    pacing_weaknesses.append(f"Part 7 (Chậm: {avg_time:.1f}s/câu)")

        # Sắp xếp time_management_data theo Part
        time_management_data.sort(key=lambda x: x["part"])

        # Top 2 cao nhất
        strengths = [{"id": s.part_id, "name": f"Part {s.part_id}", "accuracy": float(s.accuracy or 0), "count": s.total_attempts} for s in valid_stats[:2]]

        # Top 2 thấp nhất (đảo ngược mảng)
        if len(valid_stats) > 2:
            weaknesses = [{"id": s.part_id, "name": f"Part {s.part_id}", "accuracy": float(s.accuracy or 0), "count": s.total_attempts, "insight": PART_INSIGHTS.get(s.part_id, "Cần ôn tập thêm phần này.")} for s in reversed(valid_stats[-2:])]
        else:
            weaknesses = [{"id": s.part_id, "name": f"Part {s.part_id}", "accuracy": float(s.accuracy or 0), "count": s.total_attempts, "insight": PART_INSIGHTS.get(s.part_id, "Cần ôn tập thêm phần này.")} for s in reversed(valid_stats)]
            # Nếu chỉ có 1-2 part, thì weaknesses = strengths, filter out
            weak_ids = [w["id"] for w in weaknesses]
            str_ids = [s["id"] for s in strengths]
            weaknesses = [w for w in weaknesses if w["id"] not in str_ids]

    # --- Lấy Top 2 Grammar Weaknesses ---
    grammar_weaknesses = []
    if len(grammar_stats) > 0:
        # Sắp xếp grammar theo accuracy (thấp nhất lên đầu)
        sorted_grammar = sorted(grammar_stats, key=lambda x: (x.accuracy or 0, -x.total_attempts))
        top_weak_grammar = sorted_grammar[:2]
        
        # Fetch tên ngữ pháp từ content_svc
        try:
            from sqlalchemy import text
            topic_ids = [s.grammar_topic_id for s in top_weak_grammar]
            if topic_ids:
                topic_ids_str = ",".join(map(str, topic_ids))
                res = db.execute(text(f"SELECT id, name FROM content_svc.grammar_topics WHERE id IN ({topic_ids_str})")).fetchall()
                names_map = {row[0]: row[1] for row in res}
                
                for s in top_weak_grammar:
                    name = names_map.get(s.grammar_topic_id, f"Topic {s.grammar_topic_id}")
                    # Find insight based on name containing key
                    insight = "Cần củng cố lại lý thuyết và làm bài tập áp dụng thực tế nhiều hơn."
                    for key, val in GRAMMAR_INSIGHTS.items():
                        if key.lower() in name.lower() or name.lower() in key.lower():
                            insight = val
                            break
                    grammar_weaknesses.append({"id": s.grammar_topic_id, "name": name, "accuracy": float(s.accuracy or 0), "count": s.total_attempts, "insight": insight})

        except Exception as e:
            print("Error fetching grammar topic names:", e)
            pass

    # --- Lấy Difficulty Stats ---
    difficulty_stats = {}
    for ds in difficulty_stats_raw:
        diff_str = str(ds.difficulty).lower()
        if diff_str not in difficulty_stats:
            difficulty_stats[diff_str] = {'total_attempts': 0, 'total_correct': 0}
        difficulty_stats[diff_str]['total_attempts'] += ds.total_attempts
        difficulty_stats[diff_str]['total_correct'] += ds.total_correct
        
    for k, v in difficulty_stats.items():
        v['accuracy'] = round((v['total_correct'] / v['total_attempts'] * 100), 2) if v['total_attempts'] > 0 else 0

    return {
        "current_score": current_score,
        "predicted_score": predicted_score,
        "strengths": strengths,
        "weaknesses": weaknesses,
        "grammar_weaknesses": grammar_weaknesses,
        "pacing_weaknesses": pacing_weaknesses,
        "progress_data": progress_data,
        "difficulty_stats": difficulty_stats,
        "time_management_data": time_management_data
    }
