"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ChevronRight, Headphones, Image as ImageIcon, Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { RowsSkeleton } from "@/components/lexgo/empty-state";
import { ReviewBadge } from "@/components/admin/status";
import { ItemPreview } from "@/components/admin/bank/item-preview";
import { fetchApi } from "@/lib/api";
import {
  DIFFICULTY_LABELS,
  GROUP_PARTS,
  PART_NAMES,
  groupHeading,
  markdownImages,
  plainText,
  type BankGroup,
  type BankQuestion,
  type Paginated,
  type PartCode,
} from "@/lib/content";
import { cn } from "@/lib/utils";

type Candidate = {
  key: string;
  code: string | null;
  title: string;
  size: number;
  usage: number;
  difficulty: string | null;
  hasAudio: boolean;
  hasImage: boolean;
  status: BankGroup["reviewStatus"];
  questionIds: string[];
  group?: BankGroup;
  question?: BankQuestion;
};

function toCandidate(item: BankGroup | BankQuestion, isGroup: boolean): Candidate {
  if (isGroup) {
    const g = item as BankGroup;
    const diffs = [...new Set(g.questions.map((q) => q.difficulty).filter(Boolean))];
    return {
      key: g.passage.id,
      code: g.passage.code,
      title:
        g.passage.type?.labelEn ??
        groupHeading(g.passage.content).title ??
        plainText(g.passage.content).slice(0, 80),
      size: g.questions.length,
      usage: g.usage,
      difficulty: diffs.length === 1 ? diffs[0]! : diffs.length ? "mixed" : null,
      hasAudio: !!g.passage.audioUrl,
      hasImage: !!g.passage.imageUrl || markdownImages(g.passage.content).length > 0,
      status: g.reviewStatus,
      questionIds: g.questions.map((q) => q.id),
      group: g,
    };
  }
  const q = item as BankQuestion;
  return {
    key: q.id,
    code: q.code,
    title: plainText(q.content) || "Chỉ có ảnh và audio",
    size: 1,
    usage: q.usage,
    difficulty: q.difficulty ?? null,
    hasAudio: !!q.audioUrl,
    hasImage: !!q.imageUrl || markdownImages(q.content).length > 0,
    status: q.reviewStatus,
    questionIds: [q.id],
    question: q,
  };
}

/** Chọn câu / nhóm câu từ ngân hàng để lấp ô trống của một Part (bỏ sẵn các mục đã có trong đề). */
export function ItemPicker({
  open,
  onOpenChange,
  testId,
  part,
  partId,
  remaining,
  onAdded,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  testId: string;
  part: PartCode;
  partId?: number;
  /** Số mục còn trống (gợi ý, không giới hạn cứng) */
  remaining: number | null;
  onAdded: () => void;
}) {
  const isGroup = GROUP_PARTS.includes(part);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [onlyApproved, setOnlyApproved] = useState(true);
  const [onlyUnused, setOnlyUnused] = useState(false);
  const [difficulty, setDifficulty] = useState("");
  const [result, setResult] = useState<{ key: string; items: Candidate[]; total: number } | null>(null);
  const [picked, setPicked] = useState<Map<string, Candidate>>(new Map());
  const [expanded, setExpanded] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setQuery(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  const params = new URLSearchParams({
    partId: String(partId ?? ""),
    excludeTestId: testId,
    limit: "50",
    sort: "oldest",
  });
  if (onlyApproved) params.set("reviewStatus", "approved");
  if (onlyUnused) params.set("unused", "true");
  if (difficulty) params.set("difficulty", difficulty);
  if (query) params.set("search", query);
  const url = `/content-svc/questions${isGroup ? "/groups" : ""}?${params}`;

  useEffect(() => {
    if (!open || !partId) return;
    let cancelled = false;
    fetchApi(url)
      .then((res: Paginated<BankGroup | BankQuestion>) => {
        if (!cancelled)
          setResult({ key: url, items: res.data.map((x) => toCandidate(x, isGroup)), total: res.meta.total });
      })
      .catch(() => !cancelled && setResult({ key: url, items: [], total: 0 }));
    return () => {
      cancelled = true;
    };
  }, [open, partId, url, isGroup]);

  const loading = result?.key !== url;
  const toggle = (c: Candidate, on: boolean) =>
    setPicked((m) => {
      const n = new Map(m);
      if (on) n.set(c.key, c);
      else n.delete(c.key);
      return n;
    });

  const add = async () => {
    setSaving(true);
    try {
      await fetchApi(`/content-svc/tests/${testId}/questions`, {
        method: "POST",
        body: JSON.stringify({ questionIds: [...picked.values()].flatMap((c) => c.questionIds) }),
      });
      toast.success(`Đã thêm ${picked.size} ${isGroup ? "nhóm" : "câu"} vào ${part.replace("P", "Part ")}`);
      setPicked(new Map());
      onAdded();
      onOpenChange(false);
    } catch {
      // fetchApi đã báo lỗi
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-2xl">
        <SheetHeader className="border-b">
          <SheetTitle>
            Chọn từ ngân hàng · Part {part.slice(1)} {PART_NAMES[part]}
          </SheetTitle>
          <SheetDescription>
            {remaining != null && remaining > 0 ? `Còn trống ${remaining} ${isGroup ? "nhóm" : "câu"}. ` : ""}
            Chỉ hiện {isGroup ? "nhóm" : "câu"} chưa có trong đề này. Bấm vào một dòng để xem nội dung.
          </SheetDescription>
        </SheetHeader>
        <div className="flex flex-wrap items-center gap-3 border-b px-4 py-2.5">
          <div className="relative min-w-48 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Tìm nội dung hoặc mã…" className="h-8 pl-8" />
          </div>
          <select
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value)}
            aria-label="Độ khó"
            className="h-8 rounded-lg border bg-card px-2 text-sm"
          >
            <option value="">Mọi độ khó</option>
            {Object.entries(DIFFICULTY_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <label className="flex cursor-pointer items-center gap-2 text-sm whitespace-nowrap">
            <Checkbox checked={onlyApproved} onCheckedChange={(v) => setOnlyApproved(!!v)} />
            Đã duyệt
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-sm whitespace-nowrap">
            <Checkbox checked={onlyUnused} onCheckedChange={(v) => setOnlyUnused(!!v)} />
            Chưa dùng trong đề nào
          </label>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {loading ? (
            <div className="p-4">
              <RowsSkeleton rows={6} />
            </div>
          ) : result!.items.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted-foreground">
              Không còn {isGroup ? "nhóm" : "câu"} phù hợp trong ngân hàng.
            </p>
          ) : (
            result!.items.map((c) => {
              const open = expanded === c.key;
              return (
                <div key={c.key} className={cn("border-b", open && "bg-muted/40")}>
                  <div className="flex items-center gap-3 px-4 py-2.5 text-sm">
                    <Checkbox
                      aria-label={`Chọn ${c.code ?? ""}`}
                      checked={picked.has(c.key)}
                      onCheckedChange={(v) => toggle(c, !!v)}
                    />
                    <button
                      type="button"
                      onClick={() => setExpanded(open ? null : c.key)}
                      className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
                    >
                      <ChevronRight className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-90")} />
                      <span className="w-20 shrink-0 font-mono text-[13px] font-semibold">{c.code ?? "—"}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate first-letter:uppercase">{c.title}</span>
                        <span className="flex items-center gap-2 text-[11px] text-muted-foreground">
                          {isGroup && <span>{c.size} câu</span>}
                          {c.difficulty && (
                            <span>{c.difficulty === "mixed" ? "nhiều độ khó" : DIFFICULTY_LABELS[c.difficulty]}</span>
                          )}
                          <span>{c.usage ? `dùng trong ${c.usage} đề` : "chưa dùng"}</span>
                          {c.hasAudio && <Headphones className="size-3" aria-label="Có audio" />}
                          {c.hasImage && <ImageIcon className="size-3" aria-label="Có ảnh" />}
                        </span>
                      </span>
                    </button>
                    <ReviewBadge status={c.status} className="shrink-0" />
                  </div>
                  {open && (
                    <ItemPreview
                      className="px-4 pb-3"
                      group={c.group?.passage}
                      questions={c.group ? c.group.questions : [c.question!]}
                    />
                  )}
                </div>
              );
            })
          )}
        </div>
        <SheetFooter className="flex-row items-center border-t">
          <span className="text-sm text-muted-foreground">
            {result && !loading ? `${result.items.length}/${result.total} ${isGroup ? "nhóm" : "câu"}` : ""}
          </span>
          <Button className="ml-auto" disabled={picked.size === 0 || saving} onClick={add}>
            Thêm {picked.size || ""} {isGroup ? "nhóm" : "câu"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
