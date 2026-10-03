"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fetchApi } from "@/lib/api";
import { GROUP_PARTS, PART_CODES, PART_NAMES, type PartCode } from "@/lib/content";
import { cn } from "@/lib/utils";
import { FULL_TEST_TARGETS, type Blueprint, type TestType } from "./types";

/** Lựa chọn theo nơi học viên sẽ thấy đề (docs/pham_vi_admin.md, chốt 27/09) */
type Kind = "full" | "mini" | "listening" | "reading" | "part";
type Counts = Partial<Record<PartCode, number>>;

const LISTENING: PartCode[] = ["P1", "P2", "P3", "P4"];
const READING: PartCode[] = ["P5", "P6", "P7"];

const KINDS: Record<Kind, { title: string; where: string; type: TestType; parts: PartCode[] }> = {
  full: { title: "Đề thi thử đầy đủ", where: "Trang Full Test · 200 câu, 120 phút, khung chuẩn", type: "full_test", parts: [] },
  mini: { title: "Mini Nghe + Đọc (đề rút gọn)", where: "Trang Full Test · chọn số câu mỗi Part", type: "mini_test", parts: [...PART_CODES] },
  listening: { title: "Mini Nghe (đề luyện kỹ năng)", where: "Trang Luyện Listening · nhiều Part 1–4", type: "mini_test", parts: LISTENING },
  reading: { title: "Mini Đọc (đề luyện kỹ năng)", where: "Trang Luyện Reading · nhiều Part 5–7", type: "mini_test", parts: READING },
  part: { title: "Luyện một Part", where: "Trang Luyện Listening / Reading · mục Theo Part", type: "part_practice", parts: [] },
};

const PRESETS: Partial<Record<Kind, { label: string; counts: Counts }[]>> = {
  listening: [
    { label: "Mini Nghe ~26 câu", counts: { P1: 3, P2: 8, P3: 3, P4: 2 } },
    { label: "Nửa đề Nghe · 100 câu (quy đổi được điểm)", counts: { P1: 6, P2: 25, P3: 13, P4: 10 } },
  ],
  reading: [
    { label: "Mini Đọc ~22 câu", counts: { P5: 10, P6: 1, P7: 3 } },
    { label: "Nửa đề Đọc · 100 câu (quy đổi được điểm)", counts: { P5: 30, P6: 4, P7: 15 } },
  ],
  mini: [{ label: "Mini ~50 câu", counts: { P1: 3, P2: 8, P3: 3, P4: 2, P5: 10, P6: 1, P7: 3 } }],
};

const toTarget = (code: PartCode, n: number) => (GROUP_PARTS.includes(code) ? { groups: n } : { questions: n });

/** Tạo đề: chọn nơi học viên sẽ thấy + khung, rồi chuyển sang trình tạo đề để lấp các ô. */
export function NewTestForm() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<Kind>("listening");
  const [counts, setCounts] = useState<Counts>({});
  const [practicePart, setPracticePart] = useState<PartCode>("P5");
  const [practiceCount, setPracticeCount] = useState("");
  const [examId, setExamId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchApi("/content-svc/taxonomy/exams")
      .then((list: { id: number }[]) => setExamId(list[0]?.id ?? null))
      .catch(() => {});
  }, []);

  const cfg = KINDS[kind];
  const chosen = cfg.parts.filter((c) => (counts[c] ?? 0) > 0);
  const blueprint = (): Blueprint | undefined => {
    if (kind === "full") return undefined;
    if (kind === "part") {
      const n = Number(practiceCount);
      return { parts: { [practicePart]: n > 0 ? toTarget(practicePart, n) : {} } };
    }
    return { parts: Object.fromEntries(chosen.map((c) => [c, toTarget(c, counts[c]!)])) };
  };
  const needsParts = cfg.type === "mini_test" && chosen.length === 0;

  const create = async () => {
    if (!examId) return;
    setSaving(true);
    try {
      const res = await fetchApi("/content-svc/tests", {
        method: "POST",
        body: JSON.stringify({ title: title.trim(), examId, type: cfg.type, blueprint: blueprint() }),
      });
      toast.success("Đã tạo đề nháp, giờ lấp các ô trong khung");
      router.push(`/dashboard/content/tests/${res.id}`);
    } catch {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-2xl font-bold">Tạo đề thi</h1>
        <p className="text-sm text-muted-foreground">
          Chọn nơi học viên sẽ thấy đề và khung. Sau khi tạo, trình tạo đề hiện các ô trống để chọn câu từ ngân hàng
          hoặc bấm <b>Tự lấp khung</b>.
        </p>
      </div>

      <section className="flex flex-col gap-4 rounded-xl border bg-card p-5">
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Tên đề
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Vd. Lexgo Mini Nghe 01" />
        </label>

        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold">Loại đề</span>
          <div className="grid gap-2 sm:grid-cols-2">
            {(Object.keys(KINDS) as Kind[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setKind(k);
                  setCounts({});
                }}
                aria-pressed={kind === k}
                className={cn(
                  "flex cursor-pointer flex-col gap-0.5 rounded-lg border p-3 text-left transition-colors hover:bg-muted/40",
                  kind === k && "border-primary bg-primary/5",
                )}
              >
                <span className="text-sm font-semibold">{KINDS[k].title}</span>
                <span className="text-xs leading-4 text-muted-foreground">{KINDS[k].where}</span>
              </button>
            ))}
          </div>
        </div>

        {cfg.type === "mini_test" && (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold">Khung</span>
              <span className="text-xs text-muted-foreground">
                số câu (Part 1, 2, 5) / số nhóm (Part 3, 4, 6, 7); để trống = không dùng Part đó
              </span>
            </div>
            {PRESETS[kind] && (
              <div className="flex flex-wrap gap-2">
                {PRESETS[kind]!.map((p) => (
                  <Button key={p.label} type="button" size="sm" variant="outline" onClick={() => setCounts(p.counts)}>
                    {p.label}
                  </Button>
                ))}
              </div>
            )}
            <div className="grid gap-2 sm:grid-cols-2">
              {cfg.parts.map((code) => {
                const grp = GROUP_PARTS.includes(code);
                const full = FULL_TEST_TARGETS[code];
                return (
                  <label key={code} className="flex items-center gap-3 rounded-lg border px-3 py-2 text-sm">
                    <span className="w-14 font-semibold">Part {code.slice(1)}</span>
                    <span className="min-w-0 flex-1 truncate text-muted-foreground">{PART_NAMES[code]}</span>
                    <Input
                      type="number"
                      min={0}
                      max={grp ? full.groups : full.questions}
                      value={counts[code] ?? ""}
                      onChange={(e) => setCounts({ ...counts, [code]: Number(e.target.value) || undefined })}
                      placeholder="0"
                      className="h-8 w-16 text-right"
                    />
                    <span className="w-10 text-xs text-muted-foreground">{grp ? "nhóm" : "câu"}</span>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        {kind === "part" && (
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1.5 text-sm font-semibold">
              Part
              <select
                value={practicePart}
                onChange={(e) => setPracticePart(e.target.value as PartCode)}
                className="h-9 rounded-lg border bg-card px-3 text-sm font-normal"
              >
                {PART_CODES.map((c) => (
                  <option key={c} value={c}>
                    Part {c.slice(1)} · {PART_NAMES[c]}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-semibold">
              Số {GROUP_PARTS.includes(practicePart) ? "nhóm" : "câu"} (để trống = tùy ý)
              <Input
                type="number"
                min={1}
                value={practiceCount}
                onChange={(e) => setPracticeCount(e.target.value)}
                className="w-40"
              />
            </label>
          </div>
        )}

        <div className="flex items-center gap-2 border-t pt-4">
          <span className="text-xs text-muted-foreground">
            Thời lượng tự tính theo số câu (Full test 120 phút), sửa được sau. Đề đủ 100 câu một kỹ năng mới quy đổi
            được điểm 5–495.
          </span>
          <Button variant="ghost" className="ml-auto" onClick={() => router.back()}>
            Hủy
          </Button>
          <Button disabled={!title.trim() || !examId || needsParts || saving} onClick={create}>
            Tạo đề nháp
          </Button>
        </div>
      </section>
    </div>
  );
}
