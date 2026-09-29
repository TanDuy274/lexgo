"""
E1 — kiểm chứng nguyên nhân Elo thua WMA và thử cách sửa (docs/ke_hoach_hoan_thien_A.md §3).
Dùng lại ItemBank / cách mô phỏng của backtest.py, chỉ thay cách cập nhật θ, SE và cách dự đoán điểm.
Kết quả: đưa vào production ngày 29/09 phương án Kalman với độ trôi theo BÀI LÀM (Q = 0.04 mỗi bài,
rải lên 10 câu đầu của mỗi chiều) + dự đoán meanp + khoảng tin cậy rss — dòng "production" trong bảng
(app/services/mastery.py::update_theta_se / attempt_drift, app/services/prediction.py).

    python experiments.py            # in bảng so sánh + ghi output/e1_experiments.csv

Biến thể cập nhật θ:
  base      engine trước 29/09: θ += Kθ·(y − p), Kθ = 0.4/0.25/0.15 (không giảm dưới 0.15), SE = 1/√Σp(1−p)
  se_fisher giữ θ như base, SE = 1/√Σ I với I = p'²/(p(1−p)) là thông tin Fisher đúng của mô hình có đoán mò
  kalman(q) cập nhật Bayes xấp xỉ (Elo có K giảm dần, cùng họ với Glicko):
              P ← P + q                          (năng lực có thể trôi giữa hai câu → theo dõi được tiến bộ)
              P ← 1 / (1/P + I)
              θ ← θ + P · (y − p) · p' / (p(1−p))
              SE = √P                            (SE và bước cập nhật cùng một nguồn → khoảng tin cậy nhất quán)
            q = 0 ⇒ K giảm dần về 0 (năng lực cố định); q > 0 ⇒ K dừng ở mức ≈ √(q/I).

Cách dự đoán:
  meanb     100 · p(θ, trung bình b)            (production hiện tại)
  meanp     Σ_câu p(θ, b_i) / số câu · 100      (đúng định nghĩa điểm kỳ vọng của một bài thi)

"Điểm thật" = điểm kỳ vọng của bài thi = Σ p(θ_true, b_true_i) (backtest.py cũ dùng p tại trung bình b,
lệch 5–15 điểm mỗi kỹ năng so với điểm kỳ vọng thật — bất lợi cho WMA).

Hai kịch bản:
  fixed     năng lực cố định (như backtest.py)
  growth    năng lực tăng đều +1.0 θ qua 20 bài 100 câu/kỹ năng (tiến bộ chậm)
  fast      năng lực tăng đều +1.5 θ qua 20 bài 20 câu/kỹ năng (tiến bộ nhanh, gần dữ liệu từng Part
            của persona Lan: Đọc 43% → 70% sau ~600 câu). Thêm sau khi recompute cho thấy q = 1e-4
            theo không kịp Lan — q phải chọn sao cho ổn trên cả ba kịch bản.
"""
import csv
import math
import random
import statistics as st
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import backtest as bt  # noqa: E402
from backtest import mastery, raw_to_scaled  # noqa: E402

OUTPUT_DIR = Path(__file__).resolve().parent / "output"
N_TESTS = 20
Z80 = 1.28
# kịch bản → (số câu mỗi kỹ năng mỗi bài, mức tăng θ qua N_TESTS bài)
SCENARIOS = {
    "fixed": (100, 0.0),   # năng lực cố định, full test 100 câu/kỹ năng
    "growth": (100, 1.0),  # tiến bộ chậm: +1.0 θ qua 2000 câu/kỹ năng
    "fast": (20, 1.5),     # tiến bộ nhanh: +1.5 θ qua 400 câu/kỹ năng (≈ số câu mỗi Part của persona Lan)
}


def p_prime(theta: float, b: float, c: float) -> float:
    s = mastery.sigmoid(theta - b)
    return (1 - c) * s * (1 - s)


def legacy_k_theta(n: int) -> float:
    return 0.4 if n < 20 else (0.25 if n < 60 else 0.15)


class BaseState(bt.SectionState):
    def new_attempt(self):
        pass

    """Engine trước 29/09 (chép lại công thức cũ ở đây vì production đã đổi sang Kalman):
    θ += Kθ·(y − p), Kθ = 0.4/0.25/0.15; SE = 1/√Σp(1−p)."""

    def __init__(self):
        super().__init__()
        self.sum_pq = 0.0

    def observe_item(self, y, p, theta_before, b, c):
        k = legacy_k_theta(self.n_answers)
        self.theta = max(mastery.THETA_MIN, min(mastery.THETA_MAX, self.theta + k * (y - p)))
        self.sum_pq += p * (1 - p)
        self.se = 1 / math.sqrt(self.sum_pq)
        self.n_answers += 1


class SeFisherState(bt.SectionState):
    def new_attempt(self):
        pass

    def __init__(self):
        super().__init__()
        self.info = 0.0

    def observe_item(self, y, p, theta_before, b, c):
        k = legacy_k_theta(self.n_answers)
        self.theta = max(mastery.THETA_MIN, min(mastery.THETA_MAX, self.theta + k * (y - p)))
        self.n_answers += 1
        d = p_prime(theta_before, b, c)
        self.info += d * d / (p * (1 - p))
        self.se = 1 / math.sqrt(self.info)


class KalmanState(bt.SectionState):
    def __init__(self, q: float, p0: float = 1.0, q_attempt: float = 0.0):
        super().__init__()
        self.q = q
        self.q_attempt = q_attempt
        self.var = p0

    def new_attempt(self):
        """Năng lực đổi giữa các buổi học: cộng độ trôi 1 lần mỗi bài, không phải mỗi câu."""
        self.var += self.q_attempt

    def observe_item(self, y, p, theta_before, b, c):
        d = p_prime(theta_before, b, c)
        info = d * d / (p * (1 - p))
        self.var = 1 / (1 / (self.var + self.q) + info)
        step = self.var * (y - p) * d / (p * (1 - p))
        self.theta = max(mastery.THETA_MIN, min(mastery.THETA_MAX, self.theta + step))
        self.se = math.sqrt(self.var)
        self.n_answers += 1


class ProductionState(bt.SectionState):
    """Đúng engine production sau 29/09 (mastery.update_theta_se + mastery.attempt_drift)."""

    def new_attempt(self):
        self.in_attempt = 0

    def observe_item(self, y, p, theta_before, b, c):
        drift = mastery.attempt_drift(self.in_attempt)
        self.theta, self.se = mastery.update_theta_se(self.theta, self.se, y, b, c, drift)
        self.in_attempt += 1
        self.n_answers += 1


class Bank(bt.ItemBank):
    def answer_v(self, idx, theta_true, section, c, rng):
        y = 1 if rng.random() < mastery.prob(theta_true, self.true_b[idx], c) else 0
        b_before = self.calib_b[idx]
        p_est = mastery.prob(section.theta, b_before, c)
        self.calib_b[idx] = mastery.update_b(b_before, self.n_responses[idx], y, p_est)
        self.n_responses[idx] += 1
        section.observe_item(y, p_est, section.theta, b_before, c)
        return y


def expected_raw(theta, bs, c, how):
    if how == "meanb":
        return 100 * mastery.prob(theta, sum(bs) / len(bs), c)
    return 100 * sum(mastery.prob(theta, b, c) for b in bs) / len(bs)


def predict(theta, se, bs, c, how):
    se = se if se is not None else 1.0
    lo = max(mastery.THETA_MIN, theta - Z80 * se)
    hi = min(mastery.THETA_MAX, theta + Z80 * se)
    return tuple(raw_to_scaled(expected_raw(t, bs, c, how)) for t in (theta, lo, hi))


def combine(lp, llo, lhi, rp, rlo, rhi, how):
    """Khoảng tin cậy của điểm tổng. "sum" cộng thẳng cận (production hiện tại: coi sai số Nghe và Đọc
    luôn cùng chiều → rộng quá); "rss" gộp độc lập √(a² + b²)."""
    if how == "sum":
        return llo + rlo, lhi + rhi
    pt = lp + rp
    return (round(pt - math.hypot(lp - llo, rp - rlo)), round(pt + math.hypot(lhi - lp, rhi - rp)))


def run(make_state, how, scenario, seed=bt.GLOBAL_SEED, ci="sum"):
    rng = random.Random(seed)
    c = mastery.c_for_part(bt.SIM_PART_ID)
    L = Bank(bt.N_ITEMS_PER_SECTION, rng)
    R = Bank(bt.N_ITEMS_PER_SECTION, rng)
    people = bt.make_personas(rng)
    st_ = {n: {"L": make_state(), "R": make_state(), "totals": []} for n, _ in people}

    rows = []
    n_q, growth = SCENARIOS[scenario]
    for k in range(1, N_TESTS + 1):
        for name, theta0 in people:
            theta_true = theta0 + growth * (k - 1) / (N_TESTS - 1)
            s = st_[name]
            s["L"].new_attempt()
            s["R"].new_attempt()
            l_ok = sum(L.answer_v(rng.randrange(len(L.true_b)), theta_true, s["L"], c, rng) for _ in range(n_q))
            r_ok = sum(R.answer_v(rng.randrange(len(R.true_b)), theta_true, s["R"], c, rng) for _ in range(n_q))
            # bài ngắn: quy về thang 100 câu để WMA so được với điểm thật
            s["totals"].append(raw_to_scaled(l_ok * 100 / n_q) + raw_to_scaled(r_ok * 100 / n_q))
            wma = bt.compute_wma(list(reversed(s["totals"][-3:])))

            lp, llo, lhi = predict(s["L"].theta, s["L"].se, L.calib_b, c, how)
            rp, rlo, rhi = predict(s["R"].theta, s["R"].se, R.calib_b, c, how)
            truth = raw_to_scaled(expected_raw(theta_true, L.true_b, c, "meanp")) + raw_to_scaled(
                expected_raw(theta_true, R.true_b, c, "meanp"))
            lo, hi = combine(lp, llo, lhi, rp, rlo, rhi, ci)
            rows.append({"k": k, "err_wma": abs(wma - truth), "err_elo": abs(lp + rp - truth),
                         "in_ci": lo <= truth <= hi})
    return rows


def summarize(rows):
    by_k = {}
    for r in rows:
        by_k.setdefault(r["k"], []).append(r)
    ks = sorted(by_k)
    mae_w = [st.mean(x["err_wma"] for x in by_k[k]) for k in ks]
    mae_e = [st.mean(x["err_elo"] for x in by_k[k]) for k in ks]
    cov = [st.mean(x["in_ci"] for x in by_k[k]) for k in ks]
    return {
        "mae_wma": round(st.mean(mae_w), 1),
        "mae_elo": round(st.mean(mae_e), 1),
        "mae_elo_k10_20": round(st.mean(mae_e[9:]), 1),
        "mae_wma_k10_20": round(st.mean(mae_w[9:]), 1),
        "elo_le_wma_from_k3": sum(e <= w for e, w in zip(mae_e[2:], mae_w[2:])),
        "coverage_mean": round(st.mean(cov), 2),
        "coverage_min": round(min(cov), 2),
        "coverage_k10_20": round(st.mean(cov[9:]), 2),
    }


VARIANTS = [
    ("base", BaseState),
    ("se_fisher", SeFisherState),
    ("kalman_q0", lambda: KalmanState(0.0)),
    ("kalman_q1e-4", lambda: KalmanState(1e-4)),
    ("kalman_q3e-4", lambda: KalmanState(3e-4)),
    ("kalman_q1e-3", lambda: KalmanState(1e-3)),
    ("kalman_q3e-3", lambda: KalmanState(3e-3)),
    ("kalman_q1e-2", lambda: KalmanState(1e-2)),
    ("kalman_att0.01", lambda: KalmanState(0.0, q_attempt=0.01)),
    ("kalman_att0.02", lambda: KalmanState(0.0, q_attempt=0.02)),
    ("kalman_att0.04", lambda: KalmanState(0.0, q_attempt=0.04)),
    ("kalman_att0.08", lambda: KalmanState(0.0, q_attempt=0.08)),
    ("production", ProductionState),
]
SEEDS = [42, 7, 2026]


def main():
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    out = []
    for scenario in SCENARIOS:
        for how, ci in (("meanb", "sum"), ("meanp", "sum"), ("meanp", "rss")):
            for name, make in VARIANTS:
                runs = [summarize(run(make, how, scenario, seed, ci)) for seed in SEEDS]
                agg = {k: round(st.mean(r[k] for r in runs), 2) for k in runs[0]}
                out.append({"scenario": scenario, "predict": how, "ci": ci, "variant": name, **agg})

    cols = list(out[0].keys())
    with open(OUTPUT_DIR / "e1_experiments.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=cols)
        w.writeheader()
        w.writerows(out)
    print(f"(trung bình {len(SEEDS)} seed, {bt.N_SYNTHETIC_LEARNERS} learner, k=1..{N_TESTS}; "
          f"elo_le_wma_from_k3 = số mốc k≥3 mà MAE Elo ≤ WMA, tối đa {N_TESTS - 2})")
    print(" | ".join(f"{c:>14}" for c in cols))
    for r in out:
        print(" | ".join(f"{str(r[c]):>14}" for c in cols))


if __name__ == "__main__":
    main()
