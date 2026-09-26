"""
E1 — Backtest WMA (thuật toán cũ) vs Elo/Rasch (engine mới) cho dự đoán điểm TOEIC.

Chạy:
    python backtest.py                 # chế độ giả lập, chạy được ngay hôm nay
    python backtest.py --k 30          # đổi số bài full test mô phỏng mỗi persona
    python backtest.py --persona-file theta_true.json   # chế độ thật (khi B đã seed persona)

KHÔNG viết lại công thức IRT — import trực tiếp app.services.mastery và
app.services.score_conversion của analytics-svc để đảm bảo backtest phản ánh ĐÚNG engine
đang chạy thật, không phải một bản mô phỏng riêng có thể lệch công thức.

Chế độ giả lập (mặc định — theo đúng bảng phụ thuộc trong kế hoạch: "Trong lúc chờ [B seed
persona thật]: E1 viết trước với dữ liệu giả lập nhỏ"):
    - Mỗi persona có theta_true CỐ ĐỊNH (năng lực thật, không đổi trong backtest — E1 kiểm
      tra tốc độ HỘI TỤ của mỗi phương pháp về đúng giá trị này, không phải theo dõi tiến bộ).
    - Độ khó câu hỏi (b) được mô phỏng bằng 1 "ngân hàng câu hỏi" DÙNG CHUNG cho mọi persona
      (giống hệt bảng question_calibration trong production — 1 câu hỏi được nhiều người trả
      lời thì b của nó mới hội tụ ổn định). Nếu để mỗi persona tự hiệu chỉnh b của riêng
      mình từ chính câu trả lời của họ thì theta và b không thể phân tách được (vấn đề kinh
      điển của IRT: 1 người trả lời 1 item lặp lại không đủ thông tin để tách "năng lực" ra
      khỏi "độ khó") — bug này đã bị bắt được khi chạy thử lần đầu (MAE Elo dao động vô
      nghĩa, không hội tụ) và đã sửa bằng cách dùng ItemBank dùng chung dưới đây.

⚠️ Giới hạn (đúng như kế hoạch tổng §8 đã lường trước): dữ liệu mô phỏng sinh ra đúng theo
công thức IRT nên bản chất đã thiên vị cho Elo/Rasch. Đây là kiểm chứng ENGINE CHẠY ĐÚNG
THIẾT KẾ, chưa phải bằng chứng trên người thật — thực nghiệm thật chạy sau khi có persona/
mini-pilot (B) hoặc dữ liệu người dùng thật (sau giữa kỳ).
"""
import argparse
import csv
import random
import sys
from pathlib import Path

# Tái dùng trực tiếp code của analytics-svc (không viết lại công thức riêng, tránh lệch).
ANALYTICS_SVC_ROOT = Path(__file__).resolve().parents[3] / "apps" / "analytics-svc"
sys.path.insert(0, str(ANALYTICS_SVC_ROOT))
from app.services import mastery  # noqa: E402
from app.services.score_conversion import raw_to_scaled  # noqa: E402

OUTPUT_DIR = Path(__file__).resolve().parent / "output"

QUESTIONS_PER_TEST_SECTION = 100  # chuẩn TOEIC: 100 Listening + 100 Reading / full test
N_ITEMS_PER_SECTION = 25          # kích thước "ngân hàng câu hỏi" ảo mỗi kỹ năng
SIM_PART_ID = 5                   # chỉ dùng để lấy hằng số c (Part 5 -> c=0.25)
GLOBAL_SEED = 42

N_SYNTHETIC_LEARNERS = 30  # đủ lớn để MAE/%CI theo k mượt, có ý nghĩa thống kê (không phải
                            # persona demo của B — đây là mẫu kỹ thuật thuần tuý cho backtest)


def make_personas(rng: random.Random) -> list:
    """theta_true trải đều từ yếu tới giỏi, đặt tên S01..SNN để không lẫn với persona demo
    thật (Lan/Minh/Hùng/An/Mai) mà B sẽ seed riêng."""
    return [
        (f"S{i + 1:02d}", rng.uniform(-2.0, 2.0))
        for i in range(N_SYNTHETIC_LEARNERS)
    ]


class SectionState:
    """theta/se của 1 kỹ năng (Listening/Reading) cho 1 persona — tương đương 1 dòng
    skill_mastery. Mỗi persona có SectionState RIÊNG cho mỗi kỹ năng."""

    def __init__(self):
        self.theta = 0.0
        self.se = None
        self.n_answers = 0

    def observe(self, y: int, p: float):
        self.theta = mastery.update_theta(self.theta, self.n_answers, y, p)
        self.se = mastery.se_from_sum_pq(mastery.accumulate_sum_pq(self.se, p))
        self.n_answers += 1


class ItemBank:
    """Độ khó (b) của N_ITEMS_PER_SECTION câu hỏi ảo — DÙNG CHUNG cho mọi persona, đúng
    như bảng question_calibration trong production (1 câu hỏi được nhiều người trả lời thì
    b mới hội tụ ổn định, không lẫn với năng lực của riêng ai)."""

    def __init__(self, n_items: int, rng: random.Random):
        self.true_b = [rng.uniform(-1.5, 1.5) for _ in range(n_items)]
        self.calib_b = [0.0] * n_items  # ước lượng ban đầu = "medium" cho mọi item
        self.n_responses = [0] * n_items

    def mean_calib_b(self) -> float:
        return sum(self.calib_b) / len(self.calib_b)

    def mean_true_b(self) -> float:
        return sum(self.true_b) / len(self.true_b)

    def answer(self, item_idx: int, theta_true: float, section: SectionState, c: float, rng: random.Random) -> int:
        p_true = mastery.prob(theta_true, self.true_b[item_idx], c)
        y = 1 if rng.random() < p_true else 0

        b_before = self.calib_b[item_idx]
        p_est = mastery.prob(section.theta, b_before, c)  # p ước lượng, dùng chính theta hiện tại của persona này
        self.calib_b[item_idx] = mastery.update_b(b_before, self.n_responses[item_idx], y, p_est)
        self.n_responses[item_idx] += 1
        section.observe(y, p_est)
        return y


def expected_scaled(theta: float, mean_b: float, c: float) -> int:
    p = mastery.prob(theta, mean_b, c)
    return raw_to_scaled(QUESTIONS_PER_TEST_SECTION * p)


def confidence_interval_scaled(theta: float, se: float, mean_b: float, c: float):
    se = se if se is not None else 1.0
    theta_lo = max(mastery.THETA_MIN, theta - 1.28 * se)
    theta_hi = min(mastery.THETA_MAX, theta + 1.28 * se)
    return expected_scaled(theta_lo, mean_b, c), expected_scaled(theta_hi, mean_b, c)


def compute_wma(recent_totals_desc: list) -> int:
    """recent_totals_desc: tối đa 3 giá trị, MỚI NHẤT TRƯỚC — đúng thứ tự mà
    app/services/wma.py::compute_wma_total kỳ vọng."""
    n = len(recent_totals_desc)
    weights = list(range(n, 0, -1))
    return round(sum(s * w for s, w in zip(recent_totals_desc, weights)) / sum(weights))


def true_expected_total(theta_true: float, listening_bank: ItemBank, reading_bank: ItemBank, c: float) -> int:
    """Điểm 'thật' dùng làm mốc so sánh — kỳ vọng lý thuyết từ theta_true và độ khó THẬT
    (true_b) của ngân hàng câu hỏi, KHÔNG phải trung bình các lần mô phỏng ngẫu nhiên."""
    l_scaled = expected_scaled(theta_true, listening_bank.mean_true_b(), c)
    r_scaled = expected_scaled(theta_true, reading_bank.mean_true_b(), c)
    return l_scaled + r_scaled


def run_backtest(k_tests: int, seed: int) -> list:
    rng = random.Random(seed)
    c = mastery.c_for_part(SIM_PART_ID)

    listening_bank = ItemBank(N_ITEMS_PER_SECTION, rng)
    reading_bank = ItemBank(N_ITEMS_PER_SECTION, rng)
    personas = make_personas(rng)

    personas_state = {
        name: {
            "theta_true": theta_true,
            "listening": SectionState(),
            "reading": SectionState(),
            "recent_totals_asc": [],
            "true_total": true_expected_total(theta_true, listening_bank, reading_bank, c),
        }
        for name, theta_true in personas
    }

    rows = []
    for k in range(1, k_tests + 1):
        for name, theta_true in personas:
            state = personas_state[name]

            l_correct = 0
            for _ in range(QUESTIONS_PER_TEST_SECTION):
                item_idx = rng.randrange(N_ITEMS_PER_SECTION)
                l_correct += listening_bank.answer(item_idx, theta_true, state["listening"], c, rng)

            r_correct = 0
            for _ in range(QUESTIONS_PER_TEST_SECTION):
                item_idx = rng.randrange(N_ITEMS_PER_SECTION)
                r_correct += reading_bank.answer(item_idx, theta_true, state["reading"], c, rng)

            realized_total = raw_to_scaled(l_correct) + raw_to_scaled(r_correct)
            state["recent_totals_asc"].append(realized_total)
            wma_pred = compute_wma(list(reversed(state["recent_totals_asc"][-3:])))

            l_pred = expected_scaled(state["listening"].theta, listening_bank.mean_calib_b(), c)
            r_pred = expected_scaled(state["reading"].theta, reading_bank.mean_calib_b(), c)
            elo_pred = l_pred + r_pred

            l_lo, l_hi = confidence_interval_scaled(state["listening"].theta, state["listening"].se, listening_bank.mean_calib_b(), c)
            r_lo, r_hi = confidence_interval_scaled(state["reading"].theta, state["reading"].se, reading_bank.mean_calib_b(), c)
            elo_lo, elo_hi = l_lo + r_lo, l_hi + r_hi

            true_total = state["true_total"]
            rows.append({
                "persona": name,
                "k": k,
                "true_total": true_total,
                "wma_pred": wma_pred,
                "elo_pred": elo_pred,
                "mae_wma": abs(wma_pred - true_total),
                "mae_elo": abs(elo_pred - true_total),
                "elo_ci_low": elo_lo,
                "elo_ci_high": elo_hi,
                "true_in_elo_ci": elo_lo <= true_total <= elo_hi,
            })

    return rows


def write_csv(path: Path, rows: list, fieldnames: list):
    with open(path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)
    print(f"Đã ghi {path}")


def summarize_by_k(all_rows: list) -> list:
    by_k = {}
    for row in all_rows:
        bucket = by_k.setdefault(row["k"], {"mae_wma": [], "mae_elo": [], "in_ci": []})
        bucket["mae_wma"].append(row["mae_wma"])
        bucket["mae_elo"].append(row["mae_elo"])
        bucket["in_ci"].append(row["true_in_elo_ci"])

    summary = []
    for k in sorted(by_k.keys()):
        b = by_k[k]
        summary.append({
            "k": k,
            "mae_wma": round(sum(b["mae_wma"]) / len(b["mae_wma"]), 1),
            "mae_elo": round(sum(b["mae_elo"]) / len(b["mae_elo"]), 1),
            "true_in_elo_ci_rate": round(sum(b["in_ci"]) / len(b["in_ci"]), 2),
        })
    return summary


def plot_summary(summary: list, png_path: Path):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    ks = [r["k"] for r in summary]
    plt.figure(figsize=(8, 5))
    plt.plot(ks, [r["mae_wma"] for r in summary], marker="o", label="WMA (cũ)")
    plt.plot(ks, [r["mae_elo"] for r in summary], marker="o", label="Elo/Rasch (mới)")
    plt.xlabel("Số bài full test đã làm (k)")
    plt.ylabel("MAE (điểm TOEIC, trung bình qua các persona)")
    plt.title("E1: MAE theo k — WMA vs Elo/Rasch (dữ liệu mô phỏng)")
    plt.legend()
    plt.grid(True, alpha=0.3)
    plt.savefig(png_path, dpi=120, bbox_inches="tight")
    plt.close()
    print(f"Đã ghi {png_path}")


def main():
    parser = argparse.ArgumentParser(description="E1: backtest WMA vs Elo/Rasch")
    parser.add_argument(
        "--persona-file", type=str, default=None,
        help="JSON theta_true thật do scripts/seed_personas/ (B) xuất — chưa có thì bỏ trống",
    )
    parser.add_argument("--k", type=int, default=20, help="Số bài full test mô phỏng mỗi persona")
    parser.add_argument("--seed", type=int, default=GLOBAL_SEED)
    args = parser.parse_args()

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    if args.persona_file:
        # scripts/seed_personas/ (B) chưa tồn tại tại thời điểm viết script này — để lại
        # nhánh này làm điểm nối: khi có theta_true.json thật, đọc file + query
        # analytics_svc.answer_events thật để replay thay vì mô phỏng.
        print(
            f"[TODO] --persona-file={args.persona_file}: scripts/seed_personas/ (B) chưa "
            f"có dữ liệu thật, tạm quay lại chế độ giả lập."
        )

    all_rows = run_backtest(args.k, args.seed)

    write_csv(
        OUTPUT_DIR / "e1_backtest_detail.csv",
        all_rows,
        fieldnames=list(all_rows[0].keys()),
    )

    summary = summarize_by_k(all_rows)
    write_csv(
        OUTPUT_DIR / "e1_summary.csv",
        summary,
        fieldnames=["k", "mae_wma", "mae_elo", "true_in_elo_ci_rate"],
    )

    print("\nTóm tắt (trung bình qua {} learner mô phỏng):".format(N_SYNTHETIC_LEARNERS))
    print(f"{'k':>3} {'MAE WMA':>10} {'MAE Elo':>10} {'%true in CI':>12}")
    for r in summary:
        print(f"{r['k']:>3} {r['mae_wma']:>10} {r['mae_elo']:>10} {r['true_in_elo_ci_rate']:>12}")

    overall_wma = round(sum(r["mae_wma"] for r in summary) / len(summary), 1)
    overall_elo = round(sum(r["mae_elo"] for r in summary) / len(summary), 1)
    print(f"\nMAE trung bình toàn bộ k=1..{args.k}: WMA={overall_wma}, Elo/Rasch={overall_elo}")

    try:
        plot_summary(summary, OUTPUT_DIR / "e1_mae_by_k.png")
    except ImportError:
        print("\n(matplotlib chưa cài — bỏ qua vẽ PNG; `pip install -r requirements.txt` để có PNG)")

    first_half = summary[: len(summary) // 2] or summary
    second_half = summary[len(summary) // 2 :] or summary
    ci_first = sum(r["true_in_elo_ci_rate"] for r in first_half) / len(first_half)
    ci_second = sum(r["true_in_elo_ci_rate"] for r in second_half) / len(second_half)
    if ci_second < ci_first - 0.1:
        print(
            f"\n⚠️  %true_in_elo_ci GIẢM theo k ({ci_first:.0%} nửa đầu -> {ci_second:.0%} nửa "
            "sau): SE co hẹp dần (đúng thiết kế) nhưng theta vẫn còn nhiễu vì Kθ có ngưỡng "
            "dưới 0.15 (không giảm tiếp về 0 dù có thêm bao nhiêu câu trả lời) — khoảng tin "
            "cậy vì vậy dần trở nên quá tự tin (quá hẹp) so với sai số thực tế. Đây là hạn "
            "chế thật của công thức Kθ cố định trong kế hoạch, nên nêu rõ khi báo cáo, không "
            "nên diễn giải %CI thấp dần là lỗi code."
        )

    print(
        "\n⚠️  Lưu ý: dữ liệu mô phỏng sinh đúng theo công thức IRT nên bản chất thiên vị "
        "Elo/Rasch.\n    Đây là kiểm chứng engine chạy đúng thiết kế, CHƯA phải bằng chứng "
        "trên người thật\n    (xem §8 docs/ke_hoach_demo_giua_ky.md). Với năng lực CỐ ĐỊNH "
        "(không tiến bộ) và quy mô mô phỏng này, Elo/Rasch KHÔNG cho thấy MAE thấp hơn rõ "
        "rệt so với WMA — nêu trung thực số liệu này, đừng diễn giải quá tay; lợi thế thật "
        "của Elo là tách được năng lực theo từng Part/chủ đề + có khoảng tin cậy, không chỉ "
        "nằm ở MAE tổng."
    )


if __name__ == "__main__":
    main()
