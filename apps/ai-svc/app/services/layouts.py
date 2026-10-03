"""
Sơ đồ vị trí cho câu "Look at the graphic" Part 3/4 (dãy khu vực, mặt bằng phòng, bản đồ phố).

Khác bảng / biểu đồ: ai-svc BÀY SẴN bố cục (vị trí ô, mốc như thang máy, lối vào, tên đường) trước khi gọi LLM, rồi suy ra
các quan hệ vị trí đúng chắc chắn ("X is next to the stairs"). LLM chỉ đặt tên cho các ô và viết bài nghe dựa trên các
quan hệ đó, nên hình và bài nghe luôn khớp nhau (docs/phan_tich_sinh_bang_ai.md §6).
"""
from __future__ import annotations

import random
import re
from dataclasses import dataclass, field
from html import escape
from typing import Callable

LAYOUT_KINDS = ("area_row", "room_plan", "street_map")
SLOT_CODE_RE = re.compile(r"\bS\d\b")  # mã ô nội bộ trong prompt, không được lọt ra nội dung
_FONT = 'font-family="Helvetica, Arial, sans-serif"'


@dataclass
class Layout:
    kind: str
    slots: list[str]                      # mô tả vị trí từng ô cần đặt tên (S1, S2…), cho prompt
    facts: list[str]                      # quan hệ vị trí, "{0}" = tên ô S1…
    landmarks: list[str] = field(default_factory=list)
    draw: Callable[[list[str], str], str] = lambda labels, title: ""
    example: str = ""                     # ví dụ tên ô hợp kiểu sơ đồ, cho prompt

    def prompt(self) -> str:
        slots = "\n".join(f"  - S{i + 1}: {s}" for i, s in enumerate(self.slots))
        facts = "\n".join(f"  - {f.format(*[f'S{i + 1}' for i in range(len(self.slots))])}" for f in self.facts)
        return (f'HÌNH ĐÃ BÀY SẴN (graphic.kind = "{self.kind}"), KHÔNG tự nghĩ bố cục khác:\n'
                f"- Các ô cần đặt tên, theo thứ tự:\n{slots}\n"
                f"- Mốc cố định trong hình: {', '.join(self.landmarks) or '(không có)'}.\n"
                f"- Quan hệ vị trí ĐÚNG trong hình (bài nghe chỉ được dùng các quan hệ này để chỉ vị trí):\n{facts}\n"
                f'- Trả graphic = {{"kind": "{self.kind}", "title": "…", "labels": [tên S1, …, tên S{len(self.slots)}]}}: '
                f"đúng {len(self.slots)} tên THẬT, ngắn (≤ 20 ký tự), không trùng nhau, không trùng tên mốc "
                f"(vd. {self.example}); columns / rows / values để trống. Tên ô không gợi ra đáp án: không đặt tên "
                "theo đúng hoạt động mà câu hỏi hỏi tới (hỏi chỗ tiêm vắc-xin thì không có ô tên \"Vaccination Hub\").\n"
                "- S1, S2… CHỈ là mã nội bộ trong lời nhắn này: TUYỆT ĐỐI không ghi \"S1\", \"S2\"… vào labels, "
                "transcript, câu hỏi hay phương án.\n"
                "- 4 phương án câu graphic là 4 tên trong labels. Tên ô ĐÁP ÁN không bao giờ xuất hiện trong bài nghe: "
                "người nói chỉ tới nó bằng MỘT quan hệ vị trí ở trên (có thể nhắc tên các ô khác hoặc mốc). Câu hỏi hỏi "
                "nơi sẽ đến / sẽ dùng, không hỏi vị trí của một tên đã nói.\n"
                '  Mẫu: bài nghe "We\'ll set up our booth in the space right in front of the elevator." → câu hỏi '
                '"Look at the graphic. Where will the speakers set up their booth?" → đáp án là tên ô đứng trước thang máy.')

    def describe(self, labels: list[str]) -> str:
        return "Hình (sơ đồ vị trí):\n" + "\n".join(f"- {f.format(*labels)}" for f in self.facts)

    def render(self, labels: list[str], title: str) -> str:
        return self.draw(labels, title)


def plan_layout(kind: str) -> Layout:
    return {"area_row": _area_row, "room_plan": _room_plan, "street_map": _street_map}[kind]()


def layout_issues(layout: Layout, kind: str, labels: list[str]) -> list[str]:
    if kind != layout.kind:
        return [f'Hình phải là kiểu "{layout.kind}" như đã bày (AI trả "{kind}").']
    names = [l.strip() for l in labels]
    if len(names) != len(layout.slots):
        return [f"Sơ đồ cần đúng {len(layout.slots)} tên ô (có {len(names)})."]
    if not all(names) or len({n.lower() for n in names}) != len(names):
        return ["Tên các ô trong sơ đồ phải có nội dung và không trùng nhau."]
    if any(len(n) > 24 for n in names):
        return ["Tên ô trong sơ đồ quá dài (tối đa 24 ký tự)."]
    if {n.lower() for n in names} & {m.lower() for m in layout.landmarks}:
        return ["Tên ô trùng tên mốc cố định."]
    if any(SLOT_CODE_RE.search(n) for n in names):
        return ["Tên ô dùng mã nội bộ S1, S2… thay cho tên thật."]
    return []


# ---------------------------------------------------------------------------
# Vẽ
# ---------------------------------------------------------------------------

def _t(x: float, y: float, text: str, size: int = 18, bold: bool = False, anchor: str = "middle",
       spacing: float = 0, fill: str = "#000") -> str:
    extra = (' font-weight="700"' if bold else "") + (f' letter-spacing="{spacing}"' if spacing else "")
    return (f'<text x="{x:.1f}" y="{y:.1f}" font-size="{size}"{extra} text-anchor="{anchor}" fill="{fill}">'
            f"{escape(text)}</text>")


def _svg(width: float, height: float, parts: list[str]) -> str:
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{width:.0f}" height="{height:.0f}" '
            f'viewBox="0 0 {width:.0f} {height:.0f}" {_FONT}><rect width="{width:.0f}" height="{height:.0f}" '
            'fill="#ffffff"/>' + "".join(parts) + "</svg>")


def _fit(text: str, width: float, size: int = 20) -> int:
    """Cỡ chữ để tên vừa ô."""
    return max(12, min(size, int(width / max(len(text), 1) / 0.58)))


def _icon(kind: str, cx: float, cy: float) -> str:
    """Biểu tượng mốc đen trắng, tâm (cx, cy), khoảng 26px."""
    if kind == "ELEVATOR":
        return (f'<path d="M{cx - 14},{cy + 4} l7,-12 l7,12 Z M{cx + 2},{cy - 8} l7,12 l7,-12 Z" fill="#000"/>')
    if kind == "STAIRS":
        return (f'<polyline points="{cx - 15},{cy + 9} {cx - 7},{cy + 9} {cx - 7},{cy + 2} {cx + 1},{cy + 2} '
                f'{cx + 1},{cy - 5} {cx + 9},{cy - 5} {cx + 9},{cy - 12} {cx + 16},{cy - 12}" fill="none" '
                'stroke="#000" stroke-width="2.5"/>')
    if kind == "RESTROOMS":
        return (f'<circle cx="{cx - 8}" cy="{cy - 9}" r="4" fill="#000"/><rect x="{cx - 12}" y="{cy - 3}" width="8" '
                f'height="13" fill="#000"/><circle cx="{cx + 8}" cy="{cy - 9}" r="4" fill="#000"/>'
                f'<path d="M{cx + 2},{cy + 10} l6,-13 l6,13 Z" fill="#000"/>')
    if kind == "OFFICE":
        return (f'<rect x="{cx - 13}" y="{cy - 9}" width="26" height="18" fill="none" stroke="#000" stroke-width="2"/>'
                f'<rect x="{cx - 5}" y="{cy - 13}" width="10" height="5" fill="none" stroke="#000" stroke-width="2"/>')
    if kind == "PARKING":
        return (f'<circle cx="{cx}" cy="{cy}" r="16" fill="none" stroke="#000" stroke-width="2.5"/>'
                + _t(cx, cy + 8, "P", 22, True))
    if kind == "PARK":
        return "".join(f'<circle cx="{cx + dx}" cy="{cy + dy}" r="8" fill="#888" stroke="#000"/>'
                       for dx, dy in ((-14, 4), (0, -6), (14, 4)))
    if kind == "TRAIN STATION":
        return (f'<rect x="{cx - 12}" y="{cy - 12}" width="24" height="20" rx="4" fill="none" stroke="#000" '
                f'stroke-width="2.5"/><circle cx="{cx - 6}" cy="{cy + 13}" r="3" fill="#000"/>'
                f'<circle cx="{cx + 6}" cy="{cy + 13}" r="3" fill="#000"/>')
    if kind == "POST OFFICE":
        return (f'<rect x="{cx - 15}" y="{cy - 10}" width="30" height="20" fill="none" stroke="#000" stroke-width="2"/>'
                f'<polyline points="{cx - 15},{cy - 10} {cx},{cy + 2} {cx + 15},{cy - 10}" fill="none" stroke="#000" '
                'stroke-width="2"/>')
    return ""


# ---------------------------------------------------------------------------
# 1. Dãy khu vực: các ô nằm giữa tòa nhà và con đường, mốc ở mép tòa nhà (thang máy, cầu thang, lối vào…)
# ---------------------------------------------------------------------------

_ROW_LANDMARKS = ["ELEVATOR", "STAIRS", "ENTRANCE", "RESTROOMS", "OFFICE"]
_ROADS = ["SERVICE ROAD", "PARKING LOT", "MAIN STREET"]


def _area_row() -> Layout:
    n = random.choice([4, 4, 5])  # câu graphic cần 4 phương án lấy từ tên các ô
    names = random.sample(_ROW_LANDMARKS, random.choice([2, 3]))
    # Vị trí mốc: ("over", i) nằm ngay trên ô i, ("between", i) nằm giữa ô i và i+1. Tính theo nửa ô (over i = 2i + 1,
    # between i = 2i + 2); hai mốc cách nhau ít nhất 1 ô để hình vẽ không chồng nhau
    spots: list[tuple[str, int]] = []
    candidates = [("over", i) for i in range(n)] + [("between", i) for i in range(n - 1)]
    random.shuffle(candidates)
    half = lambda sp: 2 * sp[1] + (1 if sp[0] == "over" else 2)
    for sp in candidates:
        if len(spots) < len(names) and all(abs(half(sp) - half(o)) >= 2 for o in spots):
            spots.append(sp)
    marks = list(zip(names, spots))
    road = random.choice(_ROADS)

    facts = ["{0} is on the far left.", "{%d} is on the far right." % (n - 1)]
    for name, (where, i) in marks:
        lm = name.lower()
        if where == "over":
            facts.append("{%d} is directly in front of the %s." % (i, lm))
        else:
            facts.append("The %s is between {%d} and {%d}." % (lm, i, i + 1))
    slots = [f"ô thứ {i + 1} từ trái sang trong dãy {n} ô" for i in range(n)]

    def draw(labels: list[str], title: str) -> str:
        cell_w = max(140.0, max(len(l) for l in labels) * 11.0 + 30)
        width = max(n * cell_w + 80, 640.0)
        cell_w = (width - 80) / n
        left, wall_y, area_h = 40.0, 160.0, 120.0
        out = [_t(width / 2, 40, title, 24, True),
               f'<rect x="20" y="62" width="{width - 40:.0f}" height="{wall_y - 62 + area_h + 70:.0f}" rx="10" '
               'fill="none" stroke="#000" stroke-width="2"/>',
               f'<rect x="21" y="63" width="{width - 42:.0f}" height="{wall_y - 63:.0f}" rx="9" fill="#e6e6e6"/>',
               _t(width / 2, 86, "BUILDING", 14, True, spacing=3, fill="#444")]
        gaps = []
        for name, (where, i) in marks:
            cx = left + cell_w * (i + 0.5 if where == "over" else i + 1)
            if name == "ENTRANCE":
                gaps.append((cx - 36, cx + 36))
                out.append(f'<path d="M{cx - 36},{wall_y} A36,36 0 0 1 {cx},{wall_y - 36}" fill="none" stroke="#000" '
                           'stroke-dasharray="4 3" stroke-width="1.5"/>'
                           f'<path d="M{cx + 36},{wall_y} A36,36 0 0 0 {cx},{wall_y - 36}" fill="none" stroke="#000" '
                           'stroke-dasharray="4 3" stroke-width="1.5"/>')
                out.append(_t(cx, wall_y - 44, "ENTRANCE", 14, True))
            else:
                out.append(f'<rect x="{cx - 48}" y="{wall_y - 62}" width="96" height="62" fill="#fff" stroke="#000" '
                           'stroke-width="1.5"/>' + _icon(name, cx, wall_y - 40) + _t(cx, wall_y - 9, name, 12, True))
        x = 21.0
        for a, b in sorted(gaps) + [(width - 21, width - 21)]:
            out.append(f'<line x1="{x:.1f}" y1="{wall_y}" x2="{a:.1f}" y2="{wall_y}" stroke="#000" stroke-width="4"/>')
            x = b
        for i, label in enumerate(labels):
            x0 = left + cell_w * i
            out.append(f'<rect x="{x0:.1f}" y="{wall_y}" width="{cell_w:.1f}" height="{area_h}" fill="#fff" '
                       'stroke="#000" stroke-width="1.5"/>')
            out.append(_t(x0 + cell_w / 2, wall_y + area_h / 2 + 7, label, _fit(label, cell_w - 16), True))
        road_y = wall_y + area_h + 20
        out.append(f'<rect x="21" y="{road_y}" width="{width - 42:.0f}" height="49" fill="#d6d6d6"/>')
        out.append(_t(width / 2, road_y + 30, road, 14, True, spacing=3, fill="#444"))
        return _svg(width, road_y + 70, out)

    return Layout("area_row", slots, facts, [m for m, _ in marks] + [road], draw,
                  '"Area 1", "Area 2"… hoặc "Loading Dock A", "Booth 3"')


# ---------------------------------------------------------------------------
# 2. Mặt bằng phòng: 4 vị trí trong phòng, cửa ra vào ở tường trái, có thể có cửa sổ ở tường phải
# ---------------------------------------------------------------------------

_ROW_WORD = ["top", "middle", "bottom"]
_COL_WORD = ["left", "center", "right"]


def _room_plan() -> Layout:
    door_row = random.choice([0, 1, 2])
    windows = random.random() < 0.5
    # Ô ngay cửa (sát tường trái, cùng hàng cửa) bỏ trống để không đè cung mở cửa
    cells = random.sample([(r, c) for r in range(3) for c in range(3) if (r, c) != (door_row, 0)], 4)

    def where(r: int, c: int) -> str:
        if (r, c) == (1, 1):
            return "in the middle of the room"
        if r != 1 and c != 1:
            return f"in the {_ROW_WORD[r]} {_COL_WORD[c]} corner of the room"
        if r == 1:
            return f"along the {_COL_WORD[c]} wall"
        return f"along the {_ROW_WORD[r]} wall"

    facts = ["{%d} is %s." % (k, where(r, c)) for k, (r, c) in enumerate(cells)]
    dist = [abs(r - door_row) + c for r, c in cells]
    closest = [k for k, d in enumerate(dist) if d == min(dist)]
    if len(closest) == 1:
        facts.append("{%d} is the closest to the entrance." % closest[0])
    for k, (r, c) in enumerate(cells):
        if (r, c) == (door_row, 2):
            facts.append("{%d} is directly across the room from the entrance." % k)
        if windows and c == 2:
            facts.append("{%d} is next to the windows." % k)
    slots = [f"vị trí {where(r, c)}" for r, c in cells]

    def draw(labels: list[str], title: str) -> str:
        x0, y0, w, h = 150.0, 70.0, 480.0, 300.0
        width, height = x0 + w + 40, y0 + h + 30
        door_y = y0 + h * (door_row * 2 + 1) / 6
        out = [_t(width / 2, 40, title, 24, True),
               f'<rect x="{x0}" y="{y0}" width="{w}" height="{h}" fill="#fff" stroke="#000" stroke-width="4"/>',
               f'<line x1="{x0}" y1="{door_y - 28:.1f}" x2="{x0}" y2="{door_y + 28:.1f}" stroke="#fff" stroke-width="6"/>',
               f'<path d="M{x0},{door_y - 28:.1f} A56,56 0 0 1 {x0 + 56},{door_y + 28:.1f} L{x0},{door_y + 28:.1f}" '
               'fill="none" stroke="#000" stroke-width="1.5"/>',
               _t(x0 - 70, door_y + 6, "Entrance", 18, True)]
        if windows:
            for k in range(2):
                wy = y0 + 40 + k * 140
                out.append(f'<rect x="{x0 + w - 5}" y="{wy:.1f}" width="10" height="80" fill="#fff" stroke="#000" '
                           'stroke-width="1.5"/>')
            out.append(f'<text x="{x0 + w + 26}" y="{y0 + h / 2:.1f}" font-size="14" text-anchor="middle" '
                       f'transform="rotate(90 {x0 + w + 26} {y0 + h / 2:.1f})" fill="#000">Windows</text>')
        for label, (r, c) in zip(labels, cells):
            cx, cy = x0 + w * (c * 2 + 1) / 6, y0 + h * (r * 2 + 1) / 6
            out.append(f'<rect x="{cx - 70:.1f}" y="{cy - 30:.1f}" width="140" height="60" fill="#e6e6e6" '
                       'stroke="#000" stroke-width="1.5"/>')
            out.append(_t(cx, cy + 6, label, _fit(label, 128, 18), True))
        return _svg(width, height, out)

    landmarks = ["Entrance"] + (["Windows"] if windows else [])
    return Layout("room_plan", slots, facts, landmarks, draw, '"Front Counter", "Work Table", "Display Case"')


# ---------------------------------------------------------------------------
# 3. Bản đồ phố: 2 × 3 dãy nhà, 1 phố ngang, 2 phố dọc; 2 dãy là mốc (bãi đỗ xe, công viên…), 4 dãy cần đặt tên
# ---------------------------------------------------------------------------

_STREETS_H = ["Main Street", "Market Street", "River Road", "Harbor Street"]
_STREETS_V = ["Oak Avenue", "Maple Avenue", "Pine Street", "Elm Street", "Cedar Lane", "Park Avenue"]
_MAP_LANDMARKS = ["PARKING", "PARK", "TRAIN STATION", "POST OFFICE"]
_SPOKEN = {"PARKING": "parking lot", "PARK": "park", "TRAIN STATION": "train station", "POST OFFICE": "post office"}


def _street_map() -> Layout:
    h = random.choice(_STREETS_H)
    v1, v2 = random.sample(_STREETS_V, 2)
    blocks = [(r, c) for r in range(2) for c in range(3)]
    landmark_blocks = dict(zip(random.sample(blocks, 2), random.sample(_MAP_LANDMARKS, 2)))
    named = [b for b in blocks if b not in landmark_blocks]
    vert = {0: v1, 2: v2}

    def ref(b) -> str:
        return "the " + _SPOKEN[landmark_blocks[b]] if b in landmark_blocks else "{%d}" % named.index(b)

    facts = []
    for b in named:
        r, c = b
        s = ref(b)
        facts.append(f"{s} is on the corner of {h} and {vert[c]}." if c != 1 else f"{s} is on {h} between {v1} and {v2}.")
        facts.append(f"{s} is across {h} from {ref((1 - r, c))}.")
        for nc in (c - 1, c + 1):
            if 0 <= nc < 3:
                street = v1 if min(c, nc) == 0 else v2
                facts.append(f"{s} is across {street} from {ref((r, nc))}.")
    facts = [f[0].upper() + f[1:] for f in dict.fromkeys(facts)]
    side = ["phía trên", "phía dưới"]
    slots = [f"dãy nhà {side[r]} phố ngang, cột {c + 1}/3 từ trái" for r, c in named]

    def draw(labels: list[str], title: str) -> str:
        bw, bh, gap = 180.0, 110.0, 44.0
        x0, y0 = 30.0, 70.0
        width = x0 * 2 + bw * 3 + gap * 2
        height = y0 + bh * 2 + gap + 30
        out = [_t(width / 2, 40, title, 24, True),
               f'<rect x="{x0 - 10}" y="{y0 - 10}" width="{width - 2 * x0 + 20}" height="{bh * 2 + gap + 20}" '
               'fill="#d6d6d6"/>']
        for r, c in blocks:
            bx, by = x0 + c * (bw + gap), y0 + r * (bh + gap)
            if (r, c) in landmark_blocks:
                name = landmark_blocks[(r, c)]
                out.append(f'<rect x="{bx}" y="{by}" width="{bw}" height="{bh}" rx="6" fill="#f2f2f2" stroke="#000" '
                           'stroke-width="1.5"/>' + _icon(name, bx + bw / 2, by + 38) + _t(bx + bw / 2, by + 88, name, 14, True))
            else:
                label = labels[named.index((r, c))]
                out.append(f'<rect x="{bx}" y="{by}" width="{bw}" height="{bh}" rx="6" fill="#fff" stroke="#000" '
                           'stroke-width="1.5"/>' + _t(bx + bw / 2, by + bh / 2 + 7, label, _fit(label, bw - 16, 19), True))
        hy = y0 + bh + gap / 2 + 6
        for c in range(3):
            out.append(_t(x0 + c * (bw + gap) + bw / 2, hy, h, 15, fill="#222"))
        for k, name in enumerate((v1, v2)):
            vx = x0 + bw * (k + 1) + gap * k + gap / 2 + 5
            for r in range(2):
                vy = y0 + r * (bh + gap) + bh / 2
                out.append(f'<text x="{vx:.1f}" y="{vy:.1f}" font-size="14" text-anchor="middle" fill="#222" '
                           f'transform="rotate(-90 {vx:.1f} {vy:.1f})">{escape(name)}</text>')
        return _svg(width, height, out)

    return Layout("street_map", slots, facts, [h, v1, v2] + list(landmark_blocks.values()), draw,
                  '"Rossi\'s Cafe", "City Library", "Bayview Hotel"')
