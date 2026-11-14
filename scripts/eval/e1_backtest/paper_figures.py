"""
E1 cho bài báo SSRC 2026: số liệu và hình (docs/ssrc_2026/).

Dùng lại mô phỏng của backtest.py / experiments.py (ngân hàng câu dùng chung, engine production) và thêm
những thứ bài báo cần: baseline điểm bài gần nhất (LAST) và trung bình mọi bài (MEAN), độ rộng khoảng tin
cậy, so sánh cặp, ablation từng thay đổi, MAE / độ phủ theo k.

Quy trình đánh giá (cập nhật 14/11/2026, xem docs/danh_gia_phuong_phap_thuc_nghiem.md):
  - Dự đoán và khoảng tin cậy của mô hình đề xuất gọi ĐÚNG hàm production (app/services/prediction.py:
    raw_interval, total_prediction; cận khoảng làm tròn bội 5 như trên trang của người học). Phương pháp tham
    chiếu Elo bước cố định và các bước ablation trung gian dùng experiments.py (dự đoán tại b trung bình, cộng
    thẳng cận).
  - Tách seed: TUNE_SEEDS (42, 7, 2026) là các seed đã dùng khi chọn độ trôi Q (bảng drift_q.csv);
    mọi kết quả khác báo trên EVAL_SEEDS (5001, 5002, ...), mỗi seed là 1 lần lặp x 30 học viên.
  - Đơn vị thống kê khi so sánh hai phương pháp là lần lặp: khoảng tin cậy 95% của chênh lệch MAE và
    sign test chính xác theo lần lặp.
  - Kiểm tra độ vững (robustness.csv): dữ liệu KHÔNG sinh từ đúng mô hình của hệ thống. Độ phân biệt
    a_i ~ lognormal(0; 0,3), xác suất đoán c_i ~ U(0,15; 0,30), năng lực tăng theo đường bão hòa, phong độ
    mỗi bài N(0; 0,15), ngân hàng 200 câu mỗi kỹ năng. Hệ thống vẫn giả định a = 1, c = 0,25.
  - "Điểm thật" là điểm thực (true score) theo lý thuyết trắc nghiệm cổ điển: điểm kỳ vọng của một đề thi
    tại năng lực thật (không gồm dao động phong độ của bài đó).

    python paper_figures.py              # ghi output/paper/*.csv, *.pdf, summary.md (100 lần lặp)
    python paper_figures.py --reps 5     # chạy nhanh để thử
    python paper_figures.py --plot-only  # vẽ lại hình từ output/paper/per_k.csv
"""
import csv
import math
import os
import random
import statistics as st
import subprocess
import sys
from concurrent.futures import ProcessPoolExecutor
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import backtest as bt  # noqa: E402
import experiments as ex  # noqa: E402
from backtest import mastery, raw_to_scaled  # noqa: E402
from app.services.prediction import raw_interval, total_prediction  # noqa: E402

OUT = Path(__file__).resolve().parent / "output" / "paper"
TUNE_SEEDS = [42, 7, 2026]
EVAL_SEED0 = 5001
DEFAULT_REPS = 100
N_TESTS = ex.N_TESTS
C_SYS = mastery.c_for_part(bt.SIM_PART_ID)  # c hệ thống giả định (0,25)

# (hàm tạo state, cách dự đoán, cách gộp khoảng tin cậy)
ENGINES = {
    "legacy": (ex.BaseState, "meanb", "sum"),                     # Elo bước cố định (phương pháp tham chiếu)
    "kalman": (lambda: ex.KalmanState(0.0), "meanb", "sum"),      # + cập nhật Kalman, Q = 0
    "kalman_drift": (ex.ProductionState, "meanb", "sum"),         # + độ trôi theo bài làm
    "kalman_drift_meanp": (ex.ProductionState, "meanp", "sum"),   # + điểm kỳ vọng = trung bình p
    "proposed": (ex.ProductionState, "meanp", "rss"),             # + gộp khoảng độc lập (production)
}
ITEM_Q = {f"item_q{q:g}": (lambda q=q: ex.KalmanState(q), "meanp", "rss") for q in (1e-4, 1e-3, 1e-2)}
ATT_Q = {f"attempt_q{q:g}": (lambda q=q: ex.KalmanState(0.0, q_attempt=q), "meanp", "rss")
         for q in (0.01, 0.04, 0.08)}
ALL_ENGINES = {**ENGINES, **ITEM_Q, **ATT_Q}

# Thế giới sinh dữ liệu: "model" = đúng mô hình của hệ thống; "misspec" = sai mô hình (kiểm tra độ vững)
WORLDS = {
    "model": {"misspec": False, "n_items": bt.N_ITEMS_PER_SECTION},
    "misspec": {"misspec": True, "n_items": 200},
}


def p_true(theta, b, a, c):
    return c + (1 - c) * mastery.sigmoid(a * (theta - b))


class TrueBank(ex.Bank):
    """Ngân hàng câu có tham số THẬT a_i, c_i (hệ thống không biết). misspec=False: a = 1, c = 0,25 và không
    rút thêm số ngẫu nhiên nào, nên chuỗi câu và câu trả lời giống hệt mô phỏng gốc."""

    def __init__(self, n, rng, misspec):
        super().__init__(n, rng)
        self.a = [math.exp(rng.gauss(0, 0.3)) if misspec else 1.0 for _ in range(n)]
        self.c = [rng.uniform(0.15, 0.30) if misspec else C_SYS for _ in range(n)]

    def answer_t(self, idx, theta_true, section, rng):
        y = 1 if rng.random() < p_true(theta_true, self.true_b[idx], self.a[idx], self.c[idx]) else 0
        b_before = self.calib_b[idx]
        p_est = mastery.prob(section.theta, b_before, C_SYS)
        self.calib_b[idx] = mastery.update_b(b_before, self.n_responses[idx], y, p_est)
        self.n_responses[idx] += 1
        section.observe_item(y, p_est, section.theta, b_before, C_SYS)
        return y

    def expected_raw_true(self, theta):
        return 100 * sum(p_true(theta, b, a, c) for b, a, c in zip(self.true_b, self.a, self.c)) / len(self.true_b)


def predict(theta, se, bs, c, how):
    """meanp: đúng hàm production (prediction.raw_interval); meanb: cách của engine cũ (experiments.py)."""
    if how == "meanp":
        return tuple(raw_to_scaled(v) for v in raw_interval(theta, se, bs, c, bt.QUESTIONS_PER_TEST_SECTION))
    return ex.predict(theta, se, bs, c, how)


def combine(lp, llo, lhi, rp, rlo, rhi, how):
    """rss: đúng hàm production (prediction.total_prediction); sum: cộng thẳng cận như engine cũ."""
    if how == "rss":
        t = total_prediction({"point": lp, "low": llo, "high": lhi}, {"point": rp, "low": rlo, "high": rhi})
        return t["low"], t["high"]
    return ex.combine(lp, llo, lhi, rp, rlo, rhi, how)


def ability(theta0, k, growth, misspec):
    x = (k - 1) / (N_TESTS - 1)
    if not misspec:
        return theta0 + growth * x                                      # tăng đều
    return theta0 + growth * (1 - math.exp(-3 * x)) / (1 - math.exp(-3))  # tăng nhanh lúc đầu rồi chậm dần


def run(engine, scenario, seed, world):
    """Một lần lặp; trả về các dòng (seed, learner, k, truth, dự đoán của mọi phương pháp)."""
    make_state, how, ci = engine
    misspec, n_items = world["misspec"], world["n_items"]
    rng = random.Random(seed)
    L, R = TrueBank(n_items, rng, misspec), TrueBank(n_items, rng, misspec)
    people = bt.make_personas(rng)
    state = {n: {"L": make_state(), "R": make_state(), "totals": []} for n, _ in people}
    n_q, growth = ex.SCENARIOS[scenario]

    rows = []
    for k in range(1, N_TESTS + 1):
        for name, theta0 in people:
            theta_true = ability(theta0, k, growth, misspec)
            theta_day = theta_true + (rng.gauss(0, 0.15) if misspec else 0.0)  # phong độ trong bài này
            s = state[name]
            s["L"].new_attempt()
            s["R"].new_attempt()
            l_ok = sum(L.answer_t(rng.randrange(n_items), theta_day, s["L"], rng) for _ in range(n_q))
            r_ok = sum(R.answer_t(rng.randrange(n_items), theta_day, s["R"], rng) for _ in range(n_q))
            # bài ngắn: quy về thang 100 câu để các baseline so được với điểm thật
            s["totals"].append(raw_to_scaled(l_ok * 100 / n_q) + raw_to_scaled(r_ok * 100 / n_q))

            lp, llo, lhi = predict(s["L"].theta, s["L"].se, L.calib_b, C_SYS, how)
            rp, rlo, rhi = predict(s["R"].theta, s["R"].se, R.calib_b, C_SYS, how)
            lo, hi = combine(lp, llo, lhi, rp, rlo, rhi, ci)
            truth = raw_to_scaled(L.expected_raw_true(theta_true)) + raw_to_scaled(R.expected_raw_true(theta_true))
            rows.append({
                "seed": seed, "learner": name, "k": k, "truth": truth,
                "engine": lp + rp, "lo": lo, "hi": hi,
                "wma": bt.compute_wma(list(reversed(s["totals"][-3:]))),
                "last": s["totals"][-1],
                "mean": round(st.mean(s["totals"])),
            })
    return rows


def _task(args):
    engine_name, scenario, seed, world = args
    return run(ALL_ENGINES[engine_name], scenario, seed, WORLDS[world])


def run_all(pool, engine_name, scenario, seeds, world="model"):
    out = []
    for rows in pool.map(_task, [(engine_name, scenario, s, world) for s in seeds]):
        out.extend(rows)
    return out


def by_k(rows, f):
    acc = {}
    for r in rows:
        acc.setdefault(r["k"], []).append(f(r))
    return [st.mean(acc[k]) for k in sorted(acc)]


def ci95(values):
    """Nửa độ rộng khoảng tin cậy 95% của trung bình (xấp xỉ chuẩn)."""
    return 1.96 * st.stdev(values) / math.sqrt(len(values)) if len(values) > 1 else float("nan")


def metrics(rows, col):
    err = by_k(rows, lambda r: abs(r[col] - r["truth"]))
    per_rep = {}
    for r in rows:
        per_rep.setdefault(r["seed"], []).append(abs(r[col] - r["truth"]))
    return {"mae": st.mean(err), "mae_ci95": ci95([st.mean(v) for v in per_rep.values()]),
            "mae_k10_20": st.mean(err[9:]), "bias": st.mean(by_k(rows, lambda r: r[col] - r["truth"])),
            "per_k": err}


def interval_metrics(rows):
    cov = by_k(rows, lambda r: r["lo"] <= r["truth"] <= r["hi"])
    width = by_k(rows, lambda r: r["hi"] - r["lo"])
    return {"coverage": st.mean(cov), "coverage_min": min(cov), "coverage_k20": cov[-1],
            "coverage_k10_20": st.mean(cov[9:]), "width": st.mean(width), "width_k10_20": st.mean(width[9:]),
            "cov_per_k": cov}


def sign_test(wins, n):
    """Sign test hai phía, chính xác (nhị thức p = 0,5)."""
    if n == 0:
        return 1.0
    k = min(wins, n - wins)
    return min(1.0, 2 * sum(math.comb(n, i) for i in range(k + 1)) / 2 ** n)


def paired(rows, a, b):
    """Chênh lệch MAE (a - b), k = 3..20 (bỏ 2 bài đầu: WMA chưa đủ 3 bài). Đơn vị = lần lặp (seed);
    kèm số học viên mà a tốt hơn để tham khảo."""
    per_rep, per_learner = {}, {}
    for r in rows:
        if r["k"] < 3:
            continue
        d = abs(r[a] - r["truth"]) - abs(r[b] - r["truth"])
        per_rep.setdefault(r["seed"], []).append(d)
        per_learner.setdefault((r["seed"], r["learner"]), []).append(d)
    reps = [st.mean(v) for v in per_rep.values()]
    learners = [st.mean(v) for v in per_learner.values()]
    m, h = st.mean(reps), ci95(reps)
    wins = sum(d < 0 for d in reps)
    return {"diff": m, "ci_lo": m - h, "ci_hi": m + h, "wins_rep": wins, "n_rep": len(reps),
            "sign_p": sign_test(wins, sum(d != 0 for d in reps)),
            "wins_learner": sum(d < 0 for d in learners), "n_learner": len(learners)}


def method_rows(prop, leg, label):
    """Bảng 5 phương pháp; các baseline dùng chung lượt mô phỏng của "proposed" (cùng câu trả lời)."""
    out = []
    for name, rows, col in (("WMA-3", prop, "wma"), ("Last score", prop, "last"),
                            ("Running mean", prop, "mean"), ("Fixed-step Elo", leg, "engine"),
                            ("Lexgo", prop, "engine")):
        m = metrics(rows, col)
        row = {"world": label, "method": name, "mae": round(m["mae"], 1), "mae_ci95": round(m["mae_ci95"], 2),
               "mae_k10_20": round(m["mae_k10_20"], 1), "bias": round(m["bias"], 1)}
        if col == "engine":
            im = interval_metrics(rows)
            row.update({k: round(v, 3 if k.startswith("coverage") else 1) for k, v in im.items()
                        if not k.endswith("per_k")})
        out.append(row)
    return out


def write_csv(path, rows):
    with open(path, "w", newline="", encoding="utf-8") as f:
        cols = list(dict.fromkeys(k for r in rows for k in r))
        w = csv.DictWriter(f, fieldnames=cols, restval="")
        w.writeheader()
        w.writerows(rows)


def plot(curves, path):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    # DejaVu Serif có đủ dấu tiếng Việt
    plt.rcParams.update({"font.family": "DejaVu Serif", "font.size": 8})
    titles = {"fixed": "(a) Năng lực cố định", "growth": "(b) Tiến bộ chậm", "fast": "(c) Tiến bộ nhanh"}
    styles = {"WMA-3": ("tab:orange", "o"), "Điểm bài gần nhất": ("tab:gray", "s"),
              "Elo bước cố định": ("tab:red", "^"), "Mô hình đề xuất": ("tab:blue", "D")}
    fig, axes = plt.subplots(2, 3, figsize=(7.16, 3.6), sharex=True)
    ks = list(range(1, N_TESTS + 1))
    for j, sc in enumerate(titles):
        ax = axes[0][j]
        for label, ys in curves[sc]["mae"].items():
            color, m = styles[label]
            ax.plot(ks, ys, color=color, marker=m, markersize=2.5, linewidth=1, label=label)
        ax.set_title(titles[sc])
        ax.grid(alpha=0.3)
        if j == 0:
            ax.set_ylabel("MAE (điểm TOEIC)")
        ax = axes[1][j]
        for label, ys in curves[sc]["cov"].items():
            color, m = styles[label]
            ax.plot(ks, ys, color=color, marker=m, markersize=2.5, linewidth=1, label=label)
        ax.axhline(0.8, color="black", linestyle="--", linewidth=0.8)
        ax.set_ylim(0, 1.02)
        ax.set_xlabel("Số bài đã làm (k)")
        ax.grid(alpha=0.3)
        if j == 0:
            ax.set_ylabel("Độ phủ khoảng 80%")
    handles, labels = axes[0][0].get_legend_handles_labels()
    fig.legend(handles, labels, loc="upper center", ncol=4, frameon=False, bbox_to_anchor=(0.5, 1.03))
    fig.tight_layout(rect=(0, 0, 1, 0.95))
    fig.savefig(path, bbox_inches="tight")
    fig.savefig(path.with_suffix(".png"), dpi=200, bbox_inches="tight")
    plt.close(fig)


def plot_from_csv():
    """Vẽ lại hình từ output/paper/per_k.csv (không chạy lại mô phỏng)."""
    with open(OUT / "per_k.csv", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    curves = {}
    for sc in ex.SCENARIOS:
        rs = sorted((r for r in rows if r["scenario"] == sc), key=lambda r: int(r["k"]))
        col = lambda name: [float(r[name]) for r in rs]  # noqa: E731
        curves[sc] = {
            "mae": {"WMA-3": col("mae_wma"), "Điểm bài gần nhất": col("mae_last"),
                    "Elo bước cố định": col("mae_legacy"), "Mô hình đề xuất": col("mae_proposed")},
            "cov": {"Elo bước cố định": col("cov_legacy"), "Mô hình đề xuất": col("cov_proposed")},
        }
    plot(curves, OUT / "fig_mae_coverage.pdf")


def git_commit():
    try:
        return subprocess.run(["git", "rev-parse", "--short", "HEAD"], capture_output=True, text=True,
                              cwd=Path(__file__).resolve().parent, check=True).stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        return "?"


def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")  # console Windows (cp1252) không in được tiếng Việt
    if "--plot-only" in sys.argv:
        plot_from_csv()
        return
    reps = int(sys.argv[sys.argv.index("--reps") + 1]) if "--reps" in sys.argv else DEFAULT_REPS
    eval_seeds = list(range(EVAL_SEED0, EVAL_SEED0 + reps))
    OUT.mkdir(parents=True, exist_ok=True)
    main_rows, ablation_rows, q_rows, stat_rows, k_rows, robust_rows = [], [], [], [], [], []
    curves = {}

    with ProcessPoolExecutor(max_workers=os.cpu_count()) as pool:
        for sc in ex.SCENARIOS:
            print(f"[{datetime.now():%H:%M:%S}] kịch bản {sc}", flush=True)
            runs = {name: run_all(pool, name, sc, eval_seeds) for name in ENGINES}
            prop, leg = runs["proposed"], runs["legacy"]

            main_rows += [{"scenario": sc, **r} for r in method_rows(prop, leg, "model")]

            for name, rows in runs.items():
                m, im = metrics(rows, "engine"), interval_metrics(rows)
                ablation_rows.append({"scenario": sc, "variant": name, "mae": round(m["mae"], 1),
                                      "mae_k10_20": round(m["mae_k10_20"], 1),
                                      "coverage": round(im["coverage"], 3), "width": round(im["width"], 1)})

            for other in ("wma", "last", "mean"):
                s = paired(prop, "engine", other)
                stat_rows.append({"world": "model", "scenario": sc, "vs": other,
                                  **{k: round(v, 4) if isinstance(v, float) else v for k, v in s.items()}})

            mp, ml = metrics(prop, "engine"), metrics(leg, "engine")
            mw, mlast = metrics(prop, "wma"), metrics(prop, "last")
            cp, cl = interval_metrics(prop), interval_metrics(leg)
            curves[sc] = {
                "mae": {"WMA-3": mw["per_k"], "Điểm bài gần nhất": mlast["per_k"],
                        "Elo bước cố định": ml["per_k"], "Mô hình đề xuất": mp["per_k"]},
                "cov": {"Elo bước cố định": cl["cov_per_k"], "Mô hình đề xuất": cp["cov_per_k"]},
            }
            for i in range(N_TESTS):
                k_rows.append({"scenario": sc, "k": i + 1, "mae_wma": round(mw["per_k"][i], 2),
                               "mae_last": round(mlast["per_k"][i], 2), "mae_legacy": round(ml["per_k"][i], 2),
                               "mae_proposed": round(mp["per_k"][i], 2), "cov_legacy": round(cl["cov_per_k"][i], 3),
                               "cov_proposed": round(cp["cov_per_k"][i], 3)})
            del runs, prop, leg

            # Độ vững: dữ liệu sinh từ mô hình khác giả định của hệ thống
            prop = run_all(pool, "proposed", sc, eval_seeds, "misspec")
            leg = run_all(pool, "legacy", sc, eval_seeds, "misspec")
            robust_rows += [{"scenario": sc, **r} for r in method_rows(prop, leg, "misspec")]
            for other in ("wma", "last", "mean"):
                s = paired(prop, "engine", other)
                stat_rows.append({"world": "misspec", "scenario": sc, "vs": other,
                                  **{k: round(v, 4) if isinstance(v, float) else v for k, v in s.items()}})
            del prop, leg

            # Chọn Q (độ trôi theo câu / theo bài): chạy trên các seed đã dùng khi chọn Q
            for name in {**ITEM_Q, **ATT_Q}:
                rows = run_all(pool, name, sc, TUNE_SEEDS)
                m, im = metrics(rows, "engine"), interval_metrics(rows)
                q_rows.append({"scenario": sc, "variant": name, "mae": round(m["mae"], 1),
                               "coverage": round(im["coverage"], 3), "coverage_min": round(im["coverage_min"], 3),
                               "width": round(im["width"], 1)})

    write_csv(OUT / "main_results.csv", main_rows)
    write_csv(OUT / "ablation.csv", ablation_rows)
    write_csv(OUT / "drift_q.csv", q_rows)
    write_csv(OUT / "paired_stats.csv", stat_rows)
    write_csv(OUT / "per_k.csv", k_rows)
    write_csv(OUT / "robustness.csv", robust_rows)
    try:
        plot(curves, OUT / "fig_mae_coverage.pdf")
    except ImportError:
        print("(chưa cài matplotlib: bỏ qua hình; pip install -r requirements.txt)")

    lines = [f"# E1 cho bài báo: {reps} lần lặp x {bt.N_SYNTHETIC_LEARNERS} học viên x {N_TESTS} bài\n",
             f"- Chạy lúc {datetime.now():%d/%m/%Y %H:%M}, commit {git_commit()}, Python {sys.version.split()[0]}.",
             f"- Seed đánh giá {eval_seeds[0]}..{eval_seeds[-1]}; seed chọn Q (chỉ bảng độ trôi): {TUNE_SEEDS}.",
             "- Mô hình đề xuất dùng hàm production (raw_interval, total_prediction).",
             "- mae_ci95: nửa độ rộng khoảng tin cậy 95% của MAE theo lần lặp."]
    for title, rows in (("Kết quả chính (dữ liệu sinh đúng mô hình)", main_rows), ("Ablation", ablation_rows),
                        ("Độ vững: dữ liệu sinh từ mô hình khác giả định", robust_rows),
                        ("So sánh cặp (engine - baseline), đơn vị = lần lặp", stat_rows),
                        ("Độ trôi Q theo câu / theo bài (seed chọn Q)", q_rows)):
        lines.append(f"\n## {title}\n")
        cols = list(dict.fromkeys(k for r in rows for k in r))
        lines.append("| " + " | ".join(cols) + " |")
        lines.append("|" + "---|" * len(cols))
        for r in rows:
            lines.append("| " + " | ".join(str(r.get(c, "")) for c in cols) + " |")
    (OUT / "summary.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
