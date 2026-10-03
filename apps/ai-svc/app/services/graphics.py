"""
Hình cho câu "Look at the graphic" (Part 3/4): LLM trả dữ liệu (GraphicLLM), ai-svc vẽ SVG đen trắng theo mẫu
(cùng kiểu với hình trong dữ liệu seed) rồi tải lên MinIO. Không dùng mô hình sinh ảnh: chữ trong hình phải khớp
đúng dữ liệu mà câu hỏi dựa vào (docs/phan_tich_sinh_bang_ai.md §6).
"""
import asyncio
import io
import math
import logging
import uuid
from html import escape

from app.core.config import settings
from app.schemas.generation import GraphicLLM
from app.services.tts_service import minio_client

logger = logging.getLogger(__name__)

_FONT = 'font-family="Helvetica, Arial, sans-serif"'
_CHAR_W = 10.5  # bề rộng ước tính một ký tự cỡ 20px


def _t(x: float, y: float, text: str, size: int = 20, bold: bool = False, anchor: str = "start") -> str:
    weight = ' font-weight="700"' if bold else ""
    return (f'<text x="{x:.1f}" y="{y:.1f}" font-size="{size}"{weight} text-anchor="{anchor}" fill="#000">'
            f"{escape(text)}</text>")


def _table(g: GraphicLLM) -> str:
    cols = g.columns
    widths = [max(len(c), *(len(r[i]) for r in g.rows)) * _CHAR_W + 36 for i, c in enumerate(cols)]
    top, row_h = 62.0, 44.0
    table_w = sum(widths)
    width = max(table_w + 80, _title_w(g.title))
    left = (width - table_w) / 2
    height = top + row_h * (len(g.rows) + 1) + 30
    out = [f'<rect width="{width:.0f}" height="{height:.0f}" fill="#ffffff"/>',
           _t(width / 2, 34, g.title, 24, True, "middle"),
           f'<rect x="{left}" y="{top}" width="{table_w:.1f}" height="{row_h * (len(g.rows) + 1):.1f}" '
           'fill="none" stroke="#000" stroke-width="1.5"/>']
    x = left
    for i, w in enumerate(widths):
        if i:
            out.append(f'<line x1="{x:.1f}" y1="{top}" x2="{x:.1f}" y2="{top + row_h * (len(g.rows) + 1):.1f}" '
                       'stroke="#000" stroke-width="1"/>')
        out.append(_t(x + 18, top + 29, cols[i], bold=True))
        x += w
    for r, row in enumerate(g.rows, 1):
        y = top + row_h * r
        out.append(f'<line x1="{left}" y1="{y:.1f}" x2="{left + table_w:.1f}" y2="{y:.1f}" stroke="#000" stroke-width="1"/>')
        x = left
        for i, w in enumerate(widths):
            out.append(_t(x + 18, y + 29, row[i]))
            x += w
    return _svg(width, height, out)


def _value_axis(g: GraphicLLM, slot: float):
    """Khung chung của biểu đồ cột / đường: tiêu đề, trục giá trị có vạch chia, nhãn đơn vị.
    Trả (phần SVG, width, height, left, base, plot_h, axis_max)."""
    left, top, plot_h = 90.0, 70.0, 220.0
    width = max(left + len(g.labels) * slot + 30, _title_w(g.title))
    height = top + plot_h + 70
    peak = max(g.values) or 1
    step = _nice_step(peak)
    axis_max = step * (int(peak // step) + 1)
    out = [f'<rect width="{width:.0f}" height="{height:.0f}" fill="#ffffff"/>',
           _t(width / 2, 34, g.title, 24, True, "middle")]
    base = top + plot_h
    tick = 0.0
    while tick <= axis_max + 1e-9:
        y = base - plot_h * tick / axis_max
        out.append(f'<line x1="{left - 6}" y1="{y:.1f}" x2="{width - 20:.1f}" y2="{y:.1f}" stroke="#bbb" stroke-width="1"/>')
        out.append(_t(left - 12, y + 6, _fmt(tick), 16, anchor="end"))
        tick += step
    out.append(f'<line x1="{left}" y1="{top}" x2="{left}" y2="{base}" stroke="#000" stroke-width="1.5"/>')
    out.append(f'<line x1="{left}" y1="{base}" x2="{width - 20:.1f}" y2="{base}" stroke="#000" stroke-width="1.5"/>')
    if g.unit:
        out.append(f'<text x="22" y="{top + plot_h / 2:.1f}" font-size="16" text-anchor="middle" fill="#000" '
                   f'transform="rotate(-90 22 {top + plot_h / 2:.1f})">{escape(g.unit)}</text>')
    return out, width, height, left, base, plot_h, axis_max


def _slot(g: GraphicLLM, minimum: float) -> float:
    """Bề rộng mỗi nhãn trên trục ngang: nhãn dài không chồng nhau."""
    return max(minimum, max(len(l) for l in g.labels) * 9.0 + 16)


def _bar_chart(g: GraphicLLM) -> str:
    bar_w = 70.0
    slot = _slot(g, bar_w + 40)
    out, width, height, left, base, plot_h, axis_max = _value_axis(g, slot)
    for i, (label, value) in enumerate(zip(g.labels, g.values)):
        x = left + (slot - bar_w) / 2 + i * slot
        h = plot_h * value / axis_max
        out.append(f'<rect x="{x:.1f}" y="{base - h:.1f}" width="{bar_w}" height="{h:.1f}" fill="#444" stroke="#000"/>')
        out.append(_t(x + bar_w / 2, base + 26, label, 16, anchor="middle"))
    return _svg(width, height, out)


def _line_chart(g: GraphicLLM) -> str:
    slot = _slot(g, 90.0)
    out, width, height, left, base, plot_h, axis_max = _value_axis(g, slot)
    points = [(left + slot / 2 + i * slot, base - plot_h * v / axis_max) for i, v in enumerate(g.values)]
    out.append('<polyline fill="none" stroke="#000" stroke-width="2.5" points="'
               + " ".join(f"{x:.1f},{y:.1f}" for x, y in points) + '"/>')
    for (x, y), label in zip(points, g.labels):
        out.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="5" fill="#000"/>')
        out.append(_t(x, base + 26, label, 16, anchor="middle"))
    return _svg(width, height, out)


# Tô các lát biểu đồ tròn bằng các mức xám (đề in đen trắng); chữ trên lát đậm dùng màu trắng
_GRAYS = ["#222222", "#555555", "#888888", "#b4b4b4", "#d6d6d6", "#f0f0f0"]


def _pie_chart(g: GraphicLLM) -> str:
    cx, cy, r = 190.0, 210.0, 140.0
    legend_x = cx + r + 50
    legend_w = max(len(f"{l} ({_fmt(v)}%)") for l, v in zip(g.labels, g.values)) * 10.0 + 40
    width = max(legend_x + legend_w, _title_w(g.title))
    height = cy + r + 40
    out = [f'<rect width="{width:.0f}" height="{height:.0f}" fill="#ffffff"/>',
           _t(width / 2, 34, g.title, 24, True, "middle")]
    total = sum(g.values) or 1
    angle = -math.pi / 2
    for i, (label, value) in enumerate(zip(g.labels, g.values)):
        sweep = 2 * math.pi * value / total
        x1, y1 = cx + r * math.cos(angle), cy + r * math.sin(angle)
        x2, y2 = cx + r * math.cos(angle + sweep), cy + r * math.sin(angle + sweep)
        large = 1 if sweep > math.pi else 0
        fill = _GRAYS[i % len(_GRAYS)]
        out.append(f'<path d="M{cx},{cy} L{x1:.1f},{y1:.1f} A{r},{r} 0 {large} 1 {x2:.1f},{y2:.1f} Z" '
                   f'fill="{fill}" stroke="#000" stroke-width="1.5"/>')
        mid = angle + sweep / 2
        tx, ty = cx + r * 0.62 * math.cos(mid), cy + r * 0.62 * math.sin(mid)
        text_fill = "#fff" if i % len(_GRAYS) < 2 else "#000"
        out.append(f'<text x="{tx:.1f}" y="{ty + 6:.1f}" font-size="17" font-weight="700" text-anchor="middle" '
                   f'fill="{text_fill}">{_fmt(value)}%</text>')
        ly = 90 + i * 34
        out.append(f'<rect x="{legend_x:.1f}" y="{ly - 16}" width="20" height="20" fill="{fill}" stroke="#000"/>')
        out.append(_t(legend_x + 30, ly, label, 18))
        angle += sweep
    return _svg(width, height, out)


def _title_w(title: str) -> float:
    return len(title) * 13.5 + 60


def _nice_step(peak: float) -> float:
    raw = peak / 4
    mag = 10 ** (len(str(int(raw))) - 1) if raw >= 1 else 1
    return next(m * mag for m in (1, 2, 5, 10) if m * mag >= raw)


def _fmt(v: float) -> str:
    return str(int(v)) if float(v).is_integer() else f"{v:g}"


def _svg(width: float, height: float, parts: list[str]) -> str:
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{width:.0f}" height="{height:.0f}" '
            f'viewBox="0 0 {width:.0f} {height:.0f}" {_FONT}>' + "".join(parts) + "</svg>")


_RENDER = {"table": _table, "bar_chart": _bar_chart, "line_chart": _line_chart, "pie_chart": _pie_chart}


def render_svg(g: GraphicLLM) -> str:
    return _RENDER[g.kind](g)


def graphic_text(g: GraphicLLM) -> str:
    """Hình dạng chữ, để đưa vào ngữ cảnh khi viết giải thích."""
    if g.kind in ("bar_chart", "line_chart", "pie_chart"):
        pct = "%" if g.kind == "pie_chart" else ""
        body = "; ".join(f"{l}: {_fmt(v)}{pct}" for l, v in zip(g.labels, g.values))
        return f"Hình ({g.kind}, {g.title}{', ' + g.unit if g.unit else ''}): {body}"
    rows = "\n".join(" | ".join(r) for r in g.rows)
    return f"Hình ({g.title}):\n{' | '.join(g.columns)}\n{rows}"


def graphic_cells(g: GraphicLLM) -> set[str]:
    """Các chữ / số xuất hiện trong hình (để kiểm phương án câu graphic lấy từ hình)."""
    cells = set(g.columns) | {c for r in g.rows for c in r} | set(g.labels) | {_fmt(v) for v in g.values}
    if g.kind == "pie_chart":
        cells |= {f"{_fmt(v)}%" for v in g.values}
    return {c.strip().lower() for c in cells if c and c.strip()}


def graphic_issues(g: GraphicLLM) -> list[str]:
    """Dữ liệu đủ để vẽ đúng hình."""
    if g.kind == "table":
        if not 2 <= len(g.columns) <= 4 or not 3 <= len(g.rows) <= 6:
            return ["Bảng cần 2–4 cột, 3–6 dòng."]
        if any(len(r) != len(g.columns) or not all(c.strip() for c in r) for r in g.rows):
            return ["Có dòng của bảng thiếu ô."]
        return []
    n = len(g.labels)
    limits = {"pie_chart": (3, 6), "bar_chart": (3, 6), "line_chart": (3, 8)}[g.kind]
    if not limits[0] <= n <= limits[1] or n != len(g.values) or any(v < 0 for v in g.values):
        return [f"Biểu đồ cần {limits[0]}–{limits[1]} nhãn, mỗi nhãn một giá trị không âm."]
    if g.kind == "pie_chart" and abs(sum(g.values) - 100) > 1:
        return [f"Biểu đồ tròn: tổng phần trăm là {_fmt(sum(g.values))}, cần 100."]
    return []


async def upload_svg(svg: str) -> str:
    """Tải hình SVG (bảng, biểu đồ, sơ đồ vị trí) lên MinIO; trả URL công khai."""
    data = svg.encode("utf-8")
    key = f"graphics/{uuid.uuid4()}.svg"

    def _put():
        if not minio_client.bucket_exists(settings.minio_bucket):
            minio_client.make_bucket(settings.minio_bucket)
        minio_client.put_object(settings.minio_bucket, key, io.BytesIO(data), len(data), content_type="image/svg+xml")

    await asyncio.to_thread(_put)
    return f"{settings.minio_public_base_url}/{settings.minio_bucket}/{key}"
