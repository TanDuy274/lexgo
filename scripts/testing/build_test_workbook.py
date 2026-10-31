"""
Điền test case vào CHÍNH file template của môn Đảm bảo chất lượng & Kiểm thử phần mềm
(docs/testing/Template_UnitTestCase.xls), giữ nguyên định dạng gốc: Guidleline, Cover,
FunctionList, Test Report; mỗi chức năng là một bản sao của sheet "UT Lab 1" (ma trận UTCID
Condition / Confirm / Result), thêm hàng / cột bằng cách chèn để kế thừa định dạng của template.

Đặc tả: scripts/testing/specs/functions.json (thông tin chung + danh sách chức năng) và F<n>.json (test case).
Ca có trường `same_as` (test có sẵn kiểm cùng ý) thì cột “Test tự động” ghi kèm tên test đó.
Kết quả chạy (P/F, ngày, Defect ID): scripts/testing/results/F<n>.json nếu có, sinh bằng
scripts/testing/collect_results.py (chạy được trên mọi máy, không cần Excel).

Cần Windows + Microsoft Excel (điều khiển qua COM, mở một phiên Excel riêng nên không ảnh hưởng
file đang mở):
    pip install pywin32
    python scripts/testing/build_test_workbook.py      # → docs/testing/Lexgo_TestCase.xlsx
"""
import json
import math
import shutil
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SPECS = ROOT / "scripts" / "testing" / "specs"
RESULTS = ROOT / "scripts" / "testing" / "results"
TEMPLATE = ROOT / "docs" / "testing" / "Template_UnitTestCase.xls"
OUT = ROOT / "docs" / "testing" / "Lexgo_TestCase.xlsx"

XL_CENTER, XL_LEFT, XL_TOP = -4108, -4131, -4160
XL_XLSX = 51
NAVY = 0x800000  # BGR của #000080, màu tiêu đề của template
WHITE = 0xFFFFFF

# Vị trí trong sheet "UT Lab 1" của template
UT_FIRST_COL = 6      # F: UTCID01
UT_COLS = 15          # F–T
UT_COND = (10, 12)    # hàng đầu, số hàng của khối Condition (Input1 + 4, Input2 + 6)
UT_CONF_ROWS = 8      # Return + 2, Exception + 1, Log message + 2
MIN_COLS = 9          # giữ tới cột N: L7 / M7 / N7 là ô đếm N / A / B


def col(n):
    s = ""
    while n:
        n, r = divmod(n - 1, 26)
        s = chr(65 + r) + s
    return s


CHARS_PER_WIDTH = 1.7  # Tahoma 8: số ký tự vừa một đơn vị độ rộng cột
LINE_HEIGHT = 11.5     # chiều cao một dòng chữ Tahoma 8 (point)


def lines_needed(text, width):
    """Số dòng khi chữ xuống dòng trong ô rộng `width` (ước lượng theo số ký tự)."""
    return sum(max(1, math.ceil(len(p) / max(width * CHARS_PER_WIDTH * 0.8, 1))) for p in text.split("\n"))


def as_number(v):
    try:
        return int(v)
    except (TypeError, ValueError):
        return v


def validate(spec):
    """Mỗi giá trị trong ca phải có trong danh sách giá trị của điều kiện / kết quả (tránh gõ lệch → mất dấu O)."""
    errors = []
    for key, items in (("in", spec["conditions"]), ("out", spec["confirms"])):
        allowed = {i["label"]: set(i["values"]) for i in items}
        for case in spec["cases"]:
            for label in allowed:
                v = case[key].get(label)
                if v is None:
                    errors.append(f"{case['id']}: thiếu “{label}”")
                elif v not in allowed[label]:
                    errors.append(f"{case['id']}: “{label}” = {v!r} không có trong values")
            for label in case[key]:
                if label not in allowed:
                    errors.append(f"{case['id']}: “{label}” không phải điều kiện / kết quả của {spec['code']}")
    if errors:
        raise SystemExit(f"{spec['code']}.json lỗi:\n  " + "\n  ".join(errors))


def resize_block(ws, top, have, need):
    """Đổi số hàng của một khối (bắt đầu ở `top`, đang có `have` hàng) thành `need` hàng.
    Chèn sau hàng giá trị đầu tiên để hàng mới kế thừa định dạng của hàng giá trị trong template."""
    if need > have:
        ws.Rows(f"{top + 2}:{top + 1 + need - have}").Insert()
    elif need < have:
        ws.Rows(f"{top + 1}:{top + have - need}").Delete()


def plain(cell, bold=False):
    cell.Font.Bold = bold
    cell.Font.Italic = False


# ─── Sheet của một chức năng ─────────────────────────────────────────────────

def block_rows(items, key_of_label=lambda i: i["label"]):
    """Mỗi mục: 1 hàng tiêu đề (đậm, như "Input1") + 1 hàng cho mỗi giá trị."""
    rows = []
    for item in items:
        rows.append(("label", key_of_label(item), item, None))
        rows.extend(("value", v, item, v) for v in item["values"])
    return rows


def fill_function_sheet(wb, spec, result):
    src = wb.Worksheets("UT Lab 1")
    # Copy(Before, After) theo vị trí: pywin32 hiểu từ khóa After= thành Before
    src.Copy(None, wb.Worksheets(wb.Worksheets.Count))
    ws = wb.ActiveSheet
    ws.Name = spec["sheet"]
    cases = spec["cases"]
    n = len(cases)
    res = (result or {}).get("cases", {})

    # Cột UTCID: bớt cột thừa (giữ tối thiểu tới N) hoặc chèn thêm trước cột T (kế thừa định dạng)
    keep = max(n, MIN_COLS)
    last_tpl = UT_FIRST_COL + UT_COLS - 1
    if keep < UT_COLS:
        ws.Range(f"{col(UT_FIRST_COL + keep)}:{col(last_tpl)}").EntireColumn.Delete()
    elif keep > UT_COLS:
        for _ in range(keep - UT_COLS):
            ws.Columns(col(last_tpl)).Insert()
    last = UT_FIRST_COL + keep - 1

    # Khối Condition
    ws.Range("D16:E16").UnMerge()  # ô gộp lạc trong template
    cond = block_rows(spec["conditions"],
                      lambda i: ("Precondition - " if i.get("precondition") else "") + i["label"])
    top = UT_COND[0]
    resize_block(ws, top, UT_COND[1], len(cond))
    # Khối Confirm: nhóm Return / Exception, cuối cùng là Log message như template
    conf = []
    groups = []
    for item in spec["confirms"]:
        g = item.get("group", "Return")
        if not groups or groups[-1][0] != g:
            groups.append((g, []))
        groups[-1][1].append(item)
    for g, items in groups:
        for item in items:
            conf.append(("label", f"{g} - {item['label']}" if len(items) > 1 else g, item, None))
            conf.extend(("value", v, item, v) for v in item["values"])
    conf.append(("label", "Log message", None, None))
    conf.append(("value", "", None, None))
    conf_top = top + len(cond)
    resize_block(ws, conf_top, UT_CONF_ROWS, len(conf))
    res_top = conf_top + len(conf)

    ws.Range(f"B{top}:{col(last)}{res_top - 1}").ClearContents()
    bd_width = sum(ws.Columns(c).ColumnWidth for c in (2, 3, 4))
    for i, (kind, text, item, value) in enumerate(cond + conf):
        r = top + i
        b = ws.Range(f"B{r}")
        if kind == "label":
            b.Value = text
            plain(b, bold=True)
        else:
            d = ws.Range(f"D{r}")
            d.Value = as_number(text)  # template: giá trị ở cột D, căn phải, tràn sang B:C
            plain(d)
            # Dài hơn khung B:D thì chữ căn phải tràn đè lên cột A → gộp B:D, xuống dòng, căn trái
            n_lines = lines_needed(str(text), bd_width)
            if n_lines > 1 or len(str(text)) > bd_width * CHARS_PER_WIDTH * 0.9:
                bd = ws.Range(f"B{r}:D{r}")
                bd.Merge()
                bd.HorizontalAlignment = XL_LEFT
                bd.WrapText = True
                ws.Rows(r).RowHeight = max(ws.Rows(r).RowHeight, LINE_HEIGHT * n_lines + 2)
            key = "in" if i < len(cond) else "out"
            for j, case in enumerate(cases):
                if item is not None and case[key].get(item["label"]) == value:
                    ws.Cells(r, UT_FIRST_COL + j).Value = "O"
    ws.Range(f"A{top}").Value = "Condition"
    ws.Range(f"A{conf_top}").Value = "Confirm"

    # Tiêu đề UTCID + kết quả
    for j in range(keep):
        c = UT_FIRST_COL + j
        ws.Cells(9, c).Value = cases[j]["id"] if j < n else None
        if j < n:
            case = cases[j]
            r = res.get(case["id"], {})
            ws.Cells(res_top, c).Value = case["type"]
            ws.Cells(res_top + 1, c).Value = r.get("status")
            ws.Cells(res_top + 2, c).Value = r.get("date")
            ws.Cells(res_top + 3, c).Value = r.get("defect")
        else:
            for k in range(4):
                ws.Cells(res_top + k, c).Value = None
    if any(r.get("date") for r in res.values()):
        ws.Range(f"F{res_top + 2}:{col(last)}{res_top + 2}").Orientation = 90
        ws.Rows(res_top + 2).RowHeight = 52

    # Vùng thông tin (hàng 2–5)
    for ref, v in (("C2", spec["code"]), ("L2", spec["name"]), ("C3", spec["created_by"]),
                   ("L3", (result or {}).get("executed_by", spec.get("executed_by", ""))), ("C4", spec["loc"])):
        ws.Range(ref).Value = v
        plain(ws.Range(ref))
    # Template gộp "Executed By" chỉ L:N (3 cột hẹp) → tên người chạy bị cắt; gộp tới cột UTCID cuối như L2
    ws.Range("L3:N3").UnMerge()
    ws.Range(f"L3:{col(last)}3").Merge()
    l2 = ws.Range("L2")
    l2.WrapText = True
    l2.VerticalAlignment = XL_CENTER
    name_width = sum(ws.Columns(c).ColumnWidth for c in range(12, last + 1))
    if len(spec["name"]) > name_width * 1.6:
        ws.Rows(2).RowHeight = 23
        ws.Range("A2:K2").VerticalAlignment = XL_CENTER
    ws.Range("O6").WrapText = False  # cột UTCID ít hơn template → ô gộp hẹp hơn, co chữ cho vừa
    ws.Range("O6").ShrinkToFit = True
    ws.Range("A5").VerticalAlignment = XL_CENTER
    req = f"{spec['requirement']}\nTiền điều kiện: {spec['precondition']}"
    c5 = ws.Range("C5")
    c5.Value = req
    plain(c5)
    c5.WrapText = True
    c5.VerticalAlignment = XL_TOP
    width = sum(ws.Columns(c).ColumnWidth for c in range(3, last + 1))
    lines = sum(math.ceil(len(p) / max(width * 1.7, 1)) for p in req.split("\n"))  # Tahoma 8 ≈ 1,7 ký tự / đơn vị rộng
    ws.Rows(5).RowHeight = 11.5 * lines + 3

    # Bên phải (như sheet "Bai mau"): bảng phân tích VP / IP / VB / IB + bảng thiết kế ca
    right = last + 3
    widths = (28, 48, 60, 30, 22)
    for k, w in enumerate(widths):
        ws.Columns(right + k).ColumnWidth = w

    def table(r0, header, rows, merge_last=False):
        hdr = ws.Range(ws.Cells(r0, right), ws.Cells(r0, right + len(header) - 1))
        hdr.Value = header
        hdr.Font.Bold = True
        hdr.Font.Color = WHITE
        hdr.Interior.Color = NAVY
        hdr.HorizontalAlignment = XL_CENTER
        hdr.WrapText = True
        for k, row in enumerate(rows, start=1):
            rng = ws.Range(ws.Cells(r0 + k, right), ws.Cells(r0 + k, right + len(row) - 1))
            rng.Value = row
            rng.Font.Bold = False
            rng.Font.Italic = False
            if merge_last:
                ws.Range(ws.Cells(r0 + k, right + len(row) - 1), ws.Cells(r0 + k, right + 4)).Merge()
        whole = ws.Range(ws.Cells(r0, right), ws.Cells(r0 + len(rows), right + 4))
        whole.Font.Name = "Tahoma"
        whole.Font.Size = 8
        whole.Borders.LineStyle = 1
        whole.Borders.Weight = 2
        whole.VerticalAlignment = XL_CENTER
        whole.WrapText = True
        ws.Range(ws.Cells(r0 + 1, right), ws.Cells(r0 + len(rows), right)).Font.Bold = not merge_last
        # Chữ dài xuống dòng; ô gộp không tự giãn nên tính chiều cao theo ô cần nhiều dòng nhất
        for k, row in enumerate(rows, start=1):
            col_widths = list(widths[:len(row)])
            if merge_last:
                col_widths[-1] = sum(widths[len(row) - 1:])
            n_lines = max(lines_needed(str(v), w) for v, w in zip(row, col_widths))
            h = ws.Rows(r0 + k).RowHeight
            ws.Rows(r0 + k).RowHeight = max(h, LINE_HEIGHT * n_lines + 2)

    # Hàng 9 chỉ dành cho UTCID: O7 = COUNTA(E9:HR9) của template đếm mọi ô có chữ trên hàng này
    table(10, ["Điều kiện", "VP (phân vùng hợp lệ)", "IP (phân vùng không hợp lệ)", "VB (biên hợp lệ)",
              "IB (biên không hợp lệ)"], spec["analysis"])
    hide = set(spec.get("hide_in_summary", []))
    test_name = Path(spec["test_file"]).name
    design = [[f"{c['id']} ({c['cls']}, {c['type']})", c["desc"],
               "; ".join(f"{k}: {v}" for k, v in c["out"].items() if k not in hide),
               f"{test_name}: {c['id']}" + (f"; trùng ý {c['same_as']}" if c.get("same_as") else "")]
              for c in cases]
    d0 = 10 + len(spec["analysis"]) + 2
    table(d0, ["UTCID (Lớp, Type)", "Mô tả ca kiểm thử", "Kết quả mong đợi", "Test tự động", ""], design,
          merge_last=True)
    ws.Range(ws.Cells(d0, right + 3), ws.Cells(d0, right + 4)).Merge()
    ws.Range(ws.Cells(d0 + 1, right), ws.Cells(d0 + n, right)).HorizontalAlignment = XL_CENTER
    ws.Activate()
    ws.Range("A1").Select()


# ─── Cover / FunctionList / Test Report: điền vào ô có sẵn của template ─────

def fill_cover(wb, meta):
    ws = wb.Worksheets("Cover")
    for ref, v in (("B4", meta["project_name"]), ("F4", meta["creator"]), ("B5", meta["project_code"]),
                   ("F5", meta["reviewer"]), ("B6", f"{meta['project_code']}_UTC_v{meta['version']}"),
                   ("F6", meta["issue_date"]), ("F7", meta["version"])):
        ws.Range(ref).Value = v
        plain(ws.Range(ref))
    ws.Range("B4").WrapText = True
    ws.Range("A4:F4").VerticalAlignment = XL_CENTER
    ws.Rows(4).RowHeight = 30
    changes = meta["changes"]
    if len(changes) > 1:
        ws.Rows(f"13:{11 + len(changes)}").Insert()
    for k, row in enumerate(changes):
        rng = ws.Range(f"A{12 + k}:F{12 + k}")
        rng.Value = row
        rng.Font.Italic = False
        rng.WrapText = True


def fill_function_list(wb, meta, sheets):
    ws = wb.Worksheets("FunctionList")
    for ref, v in (("E4", meta["project_name"]), ("E5", meta["project_code"]), ("E7", meta["environment"])):
        ws.Range(ref).Value = v
        plain(ws.Range(ref))
    ws.Range("E7").WrapText = True
    ws.Rows(7).RowHeight = 56
    funcs = meta["functions"]
    while ws.Hyperlinks.Count:
        ws.Hyperlinks(1).Delete()
    if len(funcs) > 3:
        ws.Rows(f"13:{12 + len(funcs) - 3}").Insert()
    for c, w in zip("BCDEFGH", (30, 32, 26, 9, 14, 38, 30)):
        ws.Columns(c).ColumnWidth = w
    for k, f in enumerate(funcs):
        r = 11 + k
        sheet = sheets.get(f["code"])
        rng = ws.Range(f"A{r}:H{r}")
        rng.Value = [k + 1, f"{f['name']} ({f['uc']})", f["class"], f["function"], f["code"],
                     sheet or "(chưa thiết kế)", f["desc"], f["pre"]]
        rng.WrapText = True
        rng.VerticalAlignment = XL_CENTER
        rng.Font.Italic = False
        if sheet:
            # Add(Anchor, Address, SubAddress, ScreenTip, TextToDisplay) theo vị trí (pywin32 hiểu sai từ khóa)
            ws.Hyperlinks.Add(ws.Range(f"F{r}"), "", f"'{sheet}'!A1", "", sheet)
        else:
            ws.Range(f"F{r}").Font.Color = 0
            ws.Range(f"F{r}").Font.Underline = -4142
        for c in "ABCDEGH":  # template để sẵn kiểu chữ link ở vài cột → đưa về chữ thường
            ws.Range(f"{c}{r}").Font.Color = 0
            ws.Range(f"{c}{r}").Font.Underline = -4142
        ws.Rows(r).AutoFit()


def fill_test_report(wb, meta, specs):
    ws = wb.Worksheets("Test Report")
    for ref, v in (("B4", meta["project_name"]), ("F4", meta["creator"]), ("B5", meta["project_code"]),
                   ("F5", meta["reviewer"]), ("B6", f"{meta['project_code']}_Test Report_v{meta['version']}"),
                   ("F6", meta["issue_date"]),
                   ("B7", f"Các chức năng chính của hệ thống ({meta['functions'][0]['code']}-{meta['functions'][-1]['code']}), "
                         "ánh xạ tới use case trong báo cáo KLTN")):
        ws.Range(ref).Value = v
        plain(ws.Range(ref))
    ws.Range("B4").WrapText = True
    ws.Range("A4:I4").VerticalAlignment = XL_CENTER
    ws.Rows(4).RowHeight = 30
    while ws.Hyperlinks.Count:
        ws.Hyperlinks(1).Delete()
    if len(specs) > 4:  # template có 4 hàng (12–15), Sub total dùng SUM(C10:C16) tự giãn khi chèn
        ws.Rows(f"15:{14 + len(specs) - 4}").Insert()
    ws.Columns("B").ColumnWidth = 40
    for k in range(max(len(specs), 4)):
        r = 12 + k
        if k < len(specs):
            s = f"'{specs[k]['sheet']}'"
            ws.Range(f"A{r}").Value = k + 1
            ws.Hyperlinks.Add(ws.Range(f"B{r}"), "", f"{s}!A1", "", f"{specs[k]['code']} - {specs[k]['name']}")
            for c, ref in zip("CDEFGHI", ("A7", "C7", "F7", "L7", "M7", "N7", "O7")):
                ws.Range(f"{c}{r}").Formula = f"={s}!{ref}"
        else:
            ws.Range(f"A{r}:I{r}").ClearContents()
    # Biểu đồ "Test Type" của template có chú thích cỡ 7, bị bóp hẹp → N / A / B đè nhau; đưa về như "Passed Percent"
    for co in ws.ChartObjects():
        legend = co.Chart.Legend
        legend.Font.Size = 9
        legend.Position = -4152  # xlLegendPositionRight: Excel tự tính lại kích thước khung chú thích
    tot = 17 + max(len(specs) - 4, 0)
    # Template chia cho I17 = 0 khi chưa có ca → #DIV/0!; bọc IFERROR, giữ nguyên công thức gốc
    for k, (expr) in enumerate((f"(C{tot}+D{tot})*100/(I{tot})", f"C{tot}*100/(I{tot})", f"F{tot}*100/I{tot}",
                                f"G{tot}*100/I{tot}", f"H{tot}*100/I{tot}")):
        ws.Range(f"D{tot + 2 + k}").Formula = f"=IFERROR(ROUND({expr},2),0)"


def main():
    import win32com.client as win32  # chỉ có trên Windows; import ở đây để validate() dùng được ở nơi khác (collect_results.py)

    meta = json.loads((SPECS / "functions.json").read_text(encoding="utf-8"))
    specs = []
    for f in meta["functions"]:
        p = SPECS / f"{f['code']}.json"
        if p.exists():
            spec = json.loads(p.read_text(encoding="utf-8"))
            validate(spec)
            specs.append(spec)

    OUT.parent.mkdir(parents=True, exist_ok=True)
    try:  # kiểm tra file đích không bị khóa trước khi mất công dựng
        if OUT.exists():
            OUT.open("r+b").close()
    except PermissionError:
        raise SystemExit(f"Không ghi được {OUT.name}: file đang mở trong Excel, đóng file rồi chạy lại.")

    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp) / "template.xls"
        shutil.copyfile(TEMPLATE, work)
        xl = win32.DispatchEx("Excel.Application")  # phiên riêng, không đụng các file người dùng đang mở
        xl.Visible = False
        xl.DisplayAlerts = False
        try:
            wb = xl.Workbooks.Open(str(work))
            fill_cover(wb, meta)
            fill_function_list(wb, meta, {s["code"]: s["sheet"] for s in specs})
            for spec in specs:
                rp = RESULTS / f"{spec['code']}.json"
                fill_function_sheet(wb, spec, json.loads(rp.read_text(encoding="utf-8")) if rp.exists() else None)
            fill_test_report(wb, meta, specs)
            names = [s.Name for s in wb.Worksheets]
            for name in ("UT Lab 1", "UT Lab 2", "Bai mau"):
                if name not in names:
                    raise SystemExit(f"Không thấy sheet {name!r}, các sheet hiện có: {names}")
                wb.Worksheets(name).Delete()
            wb.Worksheets("Cover").Activate()
            if OUT.exists():
                OUT.unlink()
            wb.SaveAs(str(OUT), FileFormat=XL_XLSX)
            wb.Close(False)
        finally:
            xl.Quit()
    print(f"Đã ghi {OUT.relative_to(ROOT)} ({len(specs)} chức năng, "
          f"{sum(len(s['cases']) for s in specs)} test case)")


if __name__ == "__main__":
    main()
