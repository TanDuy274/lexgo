"""
Chạy test tự động của từng chức năng (F1, F2, …) và ghi kết quả vào scripts/testing/results/F<n>.json
(Status P/F, ngày chạy, Defect ID) để build_test_workbook.py điền vào hàng Result của sheet.

Mỗi spec (specs/F<n>.json) có `test_file` = apps/<service>/<đường dẫn>; script chạy file đó trong apps/<service>:
- NestJS (.ts): npx jest <file> --json --outputFile=…
- Python (.py): <python> -m pytest <file> --junitxml=…
Tên test chứa mã UTCIDxx (không phân biệt hoa thường) được gán cho ca đó; một ca có nhiều test thì chỉ P khi
tất cả đều pass (test đánh dấu xfail / it.failing tính là F). Ca trong spec không có test nào → báo lỗi và
không ghi file kết quả nào.
Ca F giữ Defect ID đã ghi trong results/F<n>.json lần trước (điền tay sau khi chạy); thiếu thì nhắc.

Chạy được trên macOS / Linux / Windows (không cần Excel):
    python scripts/testing/collect_results.py                    # mọi chức năng có spec
    python scripts/testing/collect_results.py F2 F3 \\
        --python analytics-svc=/đường/dẫn/venv/bin/python        # interpreter riêng cho một service Python
    python scripts/testing/collect_results.py --executed-by "Phan Tấn Duy"
Mặc định dùng chính interpreter đang chạy script cho mọi service Python; interpreter đó cần đủ thư viện
mà test import (xem bước cài thư viện của job Python trong .github/workflows/ci.yml).
"""
import argparse
import json
import re
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_test_workbook import RESULTS, ROOT, SPECS, validate  # noqa: E402

UTCID_RE = re.compile(r"UTCID\d+", re.I)


def split_test_file(test_file: str) -> tuple[Path, str]:
    """apps/<service>/<file> → (thư mục service, đường dẫn file tính từ service)."""
    parts = Path(test_file).parts
    if len(parts) < 3 or parts[0] != "apps":
        raise SystemExit(f"test_file phải có dạng apps/<service>/…: {test_file}")
    return ROOT / parts[0] / parts[1], Path(*parts[2:]).as_posix()


def run_jest(cwd: Path, rel: str, out: Path) -> list[tuple[str, bool]]:
    npx = "npx.cmd" if sys.platform == "win32" else "npx"
    subprocess.run([npx, "jest", rel, "--json", f"--outputFile={out}"], cwd=cwd,
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    if not out.exists():
        raise SystemExit(f"jest không tạo được kết quả cho {rel} (chạy tay `npx jest {rel}` trong {cwd} để xem lỗi)")
    report = json.loads(out.read_text(encoding="utf-8"))
    # it.failing (ca có Defect ID) "pass" khi code vẫn sai → tính F, như xfail của pytest
    return [(a["fullName"], a["status"] == "passed" and not a.get("failing"))
            for r in report["testResults"] for a in r["assertionResults"]]


def run_pytest(cwd: Path, rel: str, out: Path, python: str) -> list[tuple[str, bool]]:
    subprocess.run([python, "-m", "pytest", rel, "-q", f"--junitxml={out}"], cwd=cwd,
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    if not out.exists():
        raise SystemExit(f"pytest không tạo được kết quả cho {rel} (chạy tay `{python} -m pytest {rel}` trong {cwd})")
    tests = []
    for tc in ET.parse(out).getroot().iter("testcase"):
        failed = any(tc.find(tag) is not None for tag in ("failure", "error", "skipped"))
        tests.append((tc.get("name", ""), not failed))
    if not tests:
        raise SystemExit(f"pytest không thu được test nào trong {rel} (lỗi import?)")
    return tests


def collect(spec: dict, pythons: dict[str, str], executed_by: str, today: str) -> dict:
    cwd, rel = split_test_file(spec["test_file"])
    with tempfile.TemporaryDirectory() as tmp:
        if rel.endswith(".ts"):
            tests = run_jest(cwd, rel, Path(tmp) / "jest.json")
        elif rel.endswith(".py"):
            tests = run_pytest(cwd, rel, Path(tmp) / "junit.xml", pythons.get(cwd.name, sys.executable))
        else:
            raise SystemExit(f"{spec['code']}: không biết chạy test_file {rel}")

    by_case: dict[str, list[bool]] = {}
    for name, passed in tests:
        for cid in {m.upper() for m in UTCID_RE.findall(name)}:
            by_case.setdefault(cid, []).append(passed)

    ids = [c["id"] for c in spec["cases"]]
    missing = [cid for cid in ids if cid not in by_case]
    if missing:
        raise SystemExit(f"{spec['code']}: không có test cho {', '.join(missing)} trong {spec['test_file']}")
    extra = sorted(set(by_case) - set(ids))
    if extra:
        print(f"  ! {spec['code']}: test có mã không nằm trong spec: {', '.join(extra)}")

    old_path = RESULTS / f"{spec['code']}.json"
    old = json.loads(old_path.read_text(encoding="utf-8")).get("cases", {}) if old_path.exists() else {}
    cases = {}
    for cid in ids:
        status = "P" if all(by_case[cid]) else "F"
        defect = old.get(cid, {}).get("defect", "") if status == "F" else ""
        if status == "F" and not defect:
            print(f"  ! {spec['code']} {cid}: F — điền Defect ID vào results/{spec['code']}.json rồi dựng lại Excel")
        cases[cid] = {"status": status, "date": today, "defect": defect}
    return {"executed_by": executed_by, "test_file": spec["test_file"], "cases": cases}


def main():
    meta = json.loads((SPECS / "functions.json").read_text(encoding="utf-8"))
    ap = argparse.ArgumentParser(description="Chạy test các chức năng và ghi scripts/testing/results/F<n>.json")
    ap.add_argument("codes", nargs="*", help="Mã chức năng (mặc định: mọi chức năng có spec)")
    ap.add_argument("--python", action="append", default=[], metavar="SERVICE=PATH",
                    help="Interpreter cho một service Python, vd. analytics-svc=.venv/bin/python")
    ap.add_argument("--executed-by", default=meta["reviewer"], help="Người chạy test (mặc định: reviewer)")
    args = ap.parse_args()
    pythons = dict(p.split("=", 1) for p in args.python)

    specs = []
    for f in meta["functions"]:
        p = SPECS / f"{f['code']}.json"
        if p.exists() and (not args.codes or f["code"] in args.codes):
            spec = json.loads(p.read_text(encoding="utf-8"))
            validate(spec)
            specs.append(spec)
    if not specs:
        raise SystemExit("Không có spec nào để chạy.")

    today = date.today().strftime("%d/%m/%Y")
    results = {}
    for spec in specs:  # chạy hết rồi mới ghi: một chức năng lỗi thì không ghi dở dang
        print(f"{spec['code']}: {spec['test_file']}")
        results[spec["code"]] = collect(spec, pythons, args.executed_by, today)

    RESULTS.mkdir(parents=True, exist_ok=True)
    for code, res in results.items():
        (RESULTS / f"{code}.json").write_text(json.dumps(res, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        n_pass = sum(c["status"] == "P" for c in res["cases"].values())
        print(f"  {code}: {n_pass}/{len(res['cases'])} P → {(RESULTS / f'{code}.json').relative_to(ROOT)}")


if __name__ == "__main__":
    main()
