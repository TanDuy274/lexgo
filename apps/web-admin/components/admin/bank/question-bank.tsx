"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Headphones,
  Image as ImageIcon,
  Library,
  MoreHorizontal,
  Plus,
  Search,
  Tags,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState, RowsSkeleton } from "@/components/lexgo/empty-state";
import { CraneIcon } from "@/components/lexgo/crane-icon";
import { ConfirmModal } from "@/components/admin/content/shared/confirm-modal";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { MissingChip, ReviewBadge } from "@/components/admin/status";
import { ApiError, fetchApi } from "@/lib/api";
import { useCurrentUser } from "@/lib/current-user";
import {
  DIFFICULTY_LABELS,
  GROUP_PARTS,
  PART_CODES,
  PART_NAMES,
  POOL_LABELS,
  SOURCE_LABELS,
  groupHeading,
  markdownImages,
  plainText,
  splitIssues,
  type BankGroup,
  type BankQuestion,
  type ContentSource,
  type Paginated,
  type Part,
  type PartCode,
  type QuestionPool,
  type Topic,
} from "@/lib/content";
import { cn } from "@/lib/utils";

type Stats = {
  total: number;
  missingLabels: number;
  missingExplanation: number;
  pending: number;
  byPart: { code: PartCode; questions: number; groups: number }[];
};

const PAGE_SIZE = 20;

export function QuestionBank() {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const user = useCurrentUser();
  const isAdmin = !!user?.roles.includes("admin");

  // Bộ lọc nằm trên URL để Tổng quan dẫn thẳng tới danh sách đã lọc
  const part = (PART_CODES.includes(sp.get("part") as PartCode) ? sp.get("part") : "P1") as PartCode;
  const status = sp.get("status") ?? "";
  const missing = sp.get("missing") ?? "";
  const difficulty = sp.get("difficulty") ?? "";
  const source = sp.get("source") ?? "";
  const pool = sp.get("pool") ?? "";
  // Duyệt theo lô: câu do một lô AI sinh ra (Lô gần đây → "Duyệt lô này")
  const sourceRef = sp.get("sourceRef") ?? "";
  const q = sp.get("q") ?? "";
  const page = Math.max(1, Number(sp.get("page")) || 1);
  const isGroup = GROUP_PARTS.includes(part);

  const setParams = useCallback(
    (patch: Record<string, string | null>) => {
      const next = new URLSearchParams(sp);
      for (const [k, v] of Object.entries(patch)) {
        if (v) next.set(k, v);
        else next.delete(k);
      }
      if (!("page" in patch)) next.delete("page");
      router.replace(`${pathname}?${next.toString()}`, { scroll: false });
    },
    [sp, router, pathname],
  );

  const [parts, setParts] = useState<Part[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [grammarTopics, setGrammarTopics] = useState<Topic[]>([]);
  const [vocabTopics, setVocabTopics] = useState<Topic[]>([]);
  // Kết quả gắn với khóa request; đang tải = khóa hiện tại chưa có kết quả
  const [result, setResult] = useState<{
    key: string;
    isGroup: boolean;
    data: Paginated<BankQuestion | BankGroup> | null;
  } | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  // Trả lại bắt buộc ghi lý do (người soạn thấy trong trình soạn)
  const [rejecting, setRejecting] = useState<{ ids: string[]; reason: string } | null>(null);
  const [search, setSearch] = useState(q);
  const [reloadKey, setReloadKey] = useState(0);

  // Số câu từng Part đếm theo cùng bộ lọc với danh sách (bấm "chờ duyệt" thì số trên tab Part đổi theo)
  const statsQuery = [
    status && `reviewStatus=${status}`,
    missing && `missing=${missing}`,
    difficulty && `difficulty=${difficulty}`,
    source && `source=${source}`,
    pool && `pool=${pool}`,
    sourceRef && `sourceRef=${sourceRef}`,
    q && `search=${encodeURIComponent(q)}`,
  ]
    .filter(Boolean)
    .join("&");
  const loadStats = useCallback(() => {
    fetchApi(`/content-svc/questions/stats${statsQuery ? `?${statsQuery}` : ""}`)
      .then(setStats)
      .catch(() => setStats(null));
  }, [statsQuery]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  useEffect(() => {
    Promise.all([
      fetchApi("/content-svc/taxonomy/parts"),
      fetchApi("/content-svc/taxonomy/grammar-topics"),
      fetchApi("/content-svc/taxonomy/vocab-topics"),
    ])
      .then(([p, g, v]) => {
        setParts(p);
        setGrammarTopics(g);
        setVocabTopics(v);
      })
      .catch(() => {});
  }, []);

  // Gõ tìm kiếm: chờ 300ms rồi mới đổi URL
  useEffect(() => {
    if (search === q) return;
    const t = setTimeout(() => setParams({ q: search || null }), 300);
    return () => clearTimeout(t);
  }, [search, q, setParams]);

  const partId = parts.find((p) => p.code === part)?.id;
  const params = new URLSearchParams({
    partId: String(partId ?? ""),
    page: String(page),
    limit: String(PAGE_SIZE),
    sort: "oldest",
  });
  if (status) params.set("reviewStatus", status);
  if (missing) params.set("missing", missing);
  if (difficulty) params.set("difficulty", difficulty);
  if (source) params.set("source", source);
  if (pool) params.set("pool", pool);
  if (sourceRef) params.set("sourceRef", sourceRef);
  if (q) params.set("search", q);
  const url = `/content-svc/questions${isGroup ? "/groups" : ""}?${params}`;
  const requestKey = `${url}#${reloadKey}`;

  useEffect(() => {
    if (!partId) return;
    let cancelled = false;
    fetchApi(url)
      .then((res) => !cancelled && setResult({ key: requestKey, isGroup, data: res }))
      .catch(() => !cancelled && setResult({ key: requestKey, isGroup, data: null }))
      .finally(() => !cancelled && setSelected(new Set()));
    return () => {
      cancelled = true;
    };
  }, [partId, url, requestKey, isGroup]);

  // Khi đổi tab giữa câu lẻ và nhóm câu, dữ liệu cũ khác kiểu → bỏ, hiện skeleton tới khi có dữ liệu mới
  const data = result && result.isGroup === isGroup ? result.data : null;
  const loading = result?.key !== requestKey;

  const reload = () => {
    setReloadKey((k) => k + 1);
    loadStats();
  };

  const questions = isGroup
    ? ((data?.data ?? []) as BankGroup[]).flatMap((g) => g.questions)
    : ((data?.data ?? []) as BankQuestion[]);
  const byId = new Map(questions.map((x) => [x.id, x]));

  const toggle = (ids: string[], on: boolean) =>
    setSelected((s) => {
      const n = new Set(s);
      ids.forEach((id) => (on ? n.add(id) : n.delete(id)));
      return n;
    });

  /** Chạy một thao tác cho từng câu đã chọn, gom lỗi thành một thông báo. */
  const runBulk = async (label: string, ids: string[], fn: (q: BankQuestion) => Promise<unknown>) => {
    setBusy(true);
    const failed: { q: BankQuestion; issues: string[]; message: string }[] = [];
    for (const id of ids) {
      const item = byId.get(id);
      if (!item) continue;
      try {
        await fn(item);
      } catch (e) {
        const err = e as ApiError;
        failed.push({ q: item, issues: err.issues ?? [], message: err.message });
      }
    }
    setBusy(false);
    const ok = ids.length - failed.length;
    if (ok) toast.success(`${label}: ${ok} câu`);
    if (failed.length) {
      const reasons = [...new Set(failed.flatMap((f) => (f.issues.length ? f.issues : [f.message])))];
      toast.error(`${failed.length} câu chưa ${label.toLowerCase()} được`, {
        description: reasons.slice(0, 4).join(" "),
      });
    }
    reload();
  };

  const approve = (ids: string[]) =>
    runBulk("Duyệt", ids, (x) =>
      fetchApi(`/content-svc/questions/${x.id}/review`, {
        method: "PATCH",
        body: JSON.stringify({ status: "approved" }),
        silent: true,
      }),
    );
  /** Câu AI thuộc kho đề: duyệt kèm độ khó người duyệt chốt (docs/phan_tich_sinh_bang_ai.md §2.4) */
  const approveAs = (ids: string[], d: string) =>
    runBulk("Duyệt", ids, (x) =>
      fetchApi(`/content-svc/questions/${x.id}/review`, {
        method: "PATCH",
        body: JSON.stringify({ status: "approved", difficulty: d, difficultyConfirmed: true }),
        silent: true,
      }),
    );
  const reject = (ids: string[]) => setRejecting({ ids, reason: "" });
  const confirmReject = async () => {
    if (!rejecting?.reason.trim()) return;
    const { ids, reason } = rejecting;
    setRejecting(null);
    await runBulk("Trả lại", ids, (x) =>
      fetchApi(`/content-svc/questions/${x.id}/review`, {
        method: "PATCH",
        body: JSON.stringify({ status: "rejected", reason: reason.trim() }),
        silent: true,
      }),
    );
  };
  const setDifficulty = (ids: string[], d: string) =>
    runBulk("Gán độ khó", ids, (x) =>
      fetchApi(`/content-svc/questions/${x.id}`, {
        method: "PATCH",
        body: JSON.stringify({ difficulty: d }),
        silent: true,
      }),
    );
  const addTopic = (ids: string[], kind: "grammar" | "vocab", topic: Topic) =>
    runBulk("Gán chủ đề", ids, (x) => {
      const current = (kind === "grammar" ? x.grammarTopics : x.vocabTopics).map((t) => t.id);
      if (current.includes(topic.id)) return Promise.resolve();
      return fetchApi(`/content-svc/questions/${x.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          [kind === "grammar" ? "grammarTopicIds" : "vocabTopicIds"]: [...current, topic.id],
        }),
        silent: true,
      });
    });

  /** Chuyển kho: một request cho cả lô, backend chuyển cả nhóm và chặn câu đang nằm trong đề sai kho. */
  const changePool = async (ids: string[], target: QuestionPool) => {
    setBusy(true);
    try {
      const res: { updated: number } = await fetchApi("/content-svc/questions/pool", {
        method: "PATCH",
        body: JSON.stringify({ questionIds: ids, pool: target }),
        silent: true,
      });
      toast.success(`Đã chuyển ${res.updated} câu sang ${POOL_LABELS[target].toLowerCase()}`);
    } catch (e) {
      toast.error("Chưa chuyển kho được", { description: (e as ApiError).message });
    } finally {
      setBusy(false);
      reload();
    }
  };

  const executeDelete = async () => {
    if (!deleting) return;
    try {
      await fetchApi(`/content-svc/questions/${deleting}`, { method: "DELETE" });
      toast.success("Đã xóa câu hỏi");
      reload();
    } catch {
      // fetchApi đã báo lỗi (vd. câu đang nằm trong đề đã publish)
    } finally {
      setDeleting(null);
    }
  };

  const partStat = stats?.byPart.find((b) => b.code === part);
  const total = data?.meta.total ?? 0;
  const selectedIds = [...selected];
  const allIds = questions.map((x) => x.id);
  const allOn = allIds.length > 0 && allIds.every((id) => selected.has(id));
  const someOn = allIds.some((id) => selected.has(id));
  const filtersOn = !!(status || missing || difficulty || source || pool || q || sourceRef);
  const newHref = `/dashboard/content/questions/new?part=${part}`;

  return (
    <div className="flex flex-col gap-4">
      {/* Tiêu đề */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-2xl font-bold">Ngân hàng câu hỏi</h1>
          <p className="text-sm text-muted-foreground">
            Câu lẻ (Part 1, 2, 5) và nhóm câu theo đoạn văn / bài nghe (Part 3, 4, 6, 7). Chỉ câu
            đã duyệt mới đến tay học viên.
          </p>
        </div>
        <div className="flex gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" />}>
              <CraneIcon className="text-secondary" />
              Sinh bằng AI
              <ChevronDown />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuGroup>
                <DropdownMenuLabel>Sinh câu cho</DropdownMenuLabel>
                <DropdownMenuItem onClick={() => router.push("/dashboard/content/practice-pool")}>
                  Câu luyện tập · bài luyện, lộ trình
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => router.push(`/dashboard/content/exam-pool?part=${part}&from=bank`)}>
                  Câu cho đề thi · đề đo năng lực
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button render={<Link href={newHref} />} nativeButton={false}>
            <Plus />
            {isGroup ? "Thêm nhóm câu" : "Thêm câu hỏi"}
          </Button>
        </div>
      </div>

      {/* Dải số liệu: bấm để lọc */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border bg-card px-4 py-2.5 text-sm">
        <StatItem value={stats?.total} label="câu" />
        <StatItem
          value={stats?.missingLabels}
          label="thiếu nhãn"
          warn
          active={missing === "labels"}
          onClick={() => setParams({ missing: missing === "labels" ? null : "labels" })}
        />
        <StatItem
          value={stats?.missingExplanation}
          label="thiếu giải thích"
          warn
          active={missing === "explanation"}
          onClick={() => setParams({ missing: missing === "explanation" ? null : "explanation" })}
        />
        <StatItem
          value={stats?.pending}
          label="chờ duyệt"
          warn
          active={status === "pending"}
          onClick={() => setParams({ status: status === "pending" ? null : "pending" })}
        />
      </div>

      <div className="flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card">
        {/* Tab Part: vạch ngăn giữa Nghe (1–4) và Đọc (5–7) */}
        <div role="tablist" aria-label="Part" className="flex items-end gap-1 overflow-x-auto border-b px-3 pt-1">
          {PART_CODES.map((code) => {
            const s = stats?.byPart.find((b) => b.code === code);
            const grp = GROUP_PARTS.includes(code);
            const count = grp ? s?.groups : s?.questions;
            const active = code === part;
            return (
              <Fragment key={code}>
                {code === "P5" && <span aria-hidden className="mx-1 mb-3 h-4 w-px self-end bg-border" />}
                <button
                  role="tab"
                  aria-selected={active}
                  title={`${PART_NAMES[code]}${s ? ` · ${grp ? `${s.groups} nhóm, ${s.questions} câu` : `${s.questions} câu`}` : ""}`}
                  onClick={() => {
                    setExpanded(new Set());
                    setParams({ part: code });
                  }}
                  className={cn(
                    "relative flex h-10 shrink-0 cursor-pointer items-center gap-1.5 px-3 text-sm font-medium transition-colors",
                    active
                      ? "text-foreground after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full after:bg-primary"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  Part {code.slice(1)}
                  {count != null && (
                    <span className="min-w-[18px] rounded-md bg-foreground/[0.07] px-1.5 text-center text-[11px] leading-[18px] font-semibold tabular-nums text-muted-foreground">
                      {count}
                    </span>
                  )}
                </button>
              </Fragment>
            );
          })}
        </div>

        {/* Tìm và lọc */}
        <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
          <div className="relative w-64">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Tìm nội dung hoặc mã (P${part.slice(1)}-0012)…`}
              className="h-8 pl-8"
            />
          </div>
          <FilterMenu
            label="Trạng thái"
            value={status}
            options={[
              ["draft", "Nháp"],
              ["pending", "Chờ duyệt"],
              ["approved", "Đã duyệt"],
              ["rejected", "Trả lại"],
            ]}
            onChange={(v) => setParams({ status: v })}
          />
          <FilterMenu
            label="Còn thiếu"
            value={missing}
            options={[
              ["labels", "Thiếu nhãn"],
              ["explanation", "Thiếu giải thích"],
            ]}
            onChange={(v) => setParams({ missing: v })}
          />
          <FilterMenu
            label="Độ khó"
            value={difficulty}
            options={Object.entries(DIFFICULTY_LABELS)}
            onChange={(v) => setParams({ difficulty: v })}
          />
          <FilterMenu
            label="Nguồn"
            value={source}
            options={Object.entries(SOURCE_LABELS)}
            onChange={(v) => setParams({ source: v })}
          />
          <FilterMenu
            label="Kho"
            value={pool}
            options={Object.entries(POOL_LABELS)}
            onChange={(v) => setParams({ pool: v })}
          />
          {filtersOn && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setSearch("");
                setParams({ status: null, missing: null, difficulty: null, source: null, pool: null, q: null, sourceRef: null });
              }}
            >
              <X />
              Xóa lọc
            </Button>
          )}
          <span className="ml-auto text-xs text-muted-foreground tabular-nums">
            {isGroup
              ? `${total} nhóm${partStat && !filtersOn ? ` · ${partStat.questions} câu` : ""}`
              : `${total} câu`}
          </span>
        </div>

        {sourceRef && (
          <div className="flex flex-wrap items-center gap-2 border-b bg-secondary/10 px-3 py-2 text-sm">
            <CraneIcon className="size-4 text-secondary" />
            <span>
              Đang xem câu của một lô AI <span className="font-mono text-xs text-muted-foreground">#{sourceRef.slice(0, 8)}</span>
            </span>
            <Button variant="ghost" size="xs" onClick={() => setParams({ sourceRef: null })}>
              <X /> Bỏ lọc lô
            </Button>
          </div>
        )}

        {/* Thao tác hàng loạt */}
        {selected.size > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b bg-primary/5 px-3 py-2">
            <span className="text-sm font-semibold">{selected.size} câu đã chọn</span>
            <span className="mx-1 h-5 w-px bg-border" />
            {isAdmin && (
              <Button variant="outline" size="sm" disabled={busy} onClick={() => approve(selectedIds)}>
                <Check />
                Duyệt
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="outline" size="sm" disabled={busy} />}>
                Gán độ khó
                <ChevronDown />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                {Object.entries(DIFFICULTY_LABELS).map(([k, v]) => (
                  <DropdownMenuItem key={k} onClick={() => setDifficulty(selectedIds, k)}>
                    {v}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="outline" size="sm" disabled={busy} />}>
                Chuyển kho
                <ChevronDown />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                {(Object.entries(POOL_LABELS) as [QuestionPool, string][]).map(([k, v]) => (
                  <DropdownMenuItem key={k} onClick={() => changePool(selectedIds, k)}>
                    {v}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <TopicMenu
              disabled={busy}
              grammar={grammarTopics}
              vocab={vocabTopics}
              onPick={(kind, t) => addTopic(selectedIds, kind, t)}
            />
            <Button variant="ghost" size="sm" className="ml-auto" onClick={() => setSelected(new Set())}>
              Bỏ chọn
            </Button>
          </div>
        )}

        {/* Danh sách */}
        {loading && !data ? (
          <div className="p-4">
            <RowsSkeleton rows={8} />
          </div>
        ) : total === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Library}
              message={
                filtersOn
                  ? "Không có câu nào khớp bộ lọc."
                  : `Part ${part.slice(1)} chưa có ${isGroup ? "nhóm câu" : "câu hỏi"} nào.`
              }
              action={
                filtersOn ? (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setSearch("");
                      setParams({ status: null, missing: null, difficulty: null, source: null, pool: null, q: null, sourceRef: null });
                    }}
                  >
                    Xóa lọc
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <div className={cn("overflow-x-auto transition-opacity", loading && "opacity-60")}>
            <table className="w-full text-sm">
              <thead>
                <tr className="h-9 border-b bg-muted/60 text-left text-xs font-semibold text-muted-foreground">
                  <th className="w-10 pl-3">
                    <Checkbox
                      aria-label="Chọn tất cả"
                      checked={allOn}
                      indeterminate={!allOn && someOn}
                      onCheckedChange={(v) => toggle(allIds, !!v)}
                    />
                  </th>
                  {isGroup && <th className="w-6" />}
                  <th className="px-2">{isGroup ? "Nhóm câu" : "Câu hỏi"}</th>
                  <th className="w-56 px-2">Nhãn</th>
                  <th className="w-28 px-2">Giải thích</th>
                  <th className="w-28 px-2">Trạng thái</th>
                  <th className="w-24 px-2">Dùng trong</th>
                  <th className="w-10" />
                </tr>
              </thead>
              <tbody>
                {isGroup
                  ? (data!.data as BankGroup[]).map((g) => (
                      <GroupRow
                        key={g.passage.id}
                        group={g}
                        open={expanded.has(g.passage.id)}
                        onToggleOpen={() =>
                          setExpanded((s) => {
                            const n = new Set(s);
                            if (n.has(g.passage.id)) n.delete(g.passage.id);
                            else n.add(g.passage.id);
                            return n;
                          })
                        }
                        selected={selected}
                        onSelect={toggle}
                        isAdmin={isAdmin}
                        onApprove={approve}
                        onReject={reject}
                      />
                    ))
                  : (data!.data as BankQuestion[]).map((x) => (
                      <QuestionRow
                        key={x.id}
                        q={x}
                        checked={selected.has(x.id)}
                        onCheck={(v) => toggle([x.id], v)}
                        isAdmin={isAdmin}
                        onApprove={() => approve([x.id])}
                        onApproveAs={(d) => approveAs([x.id], d)}
                        onReject={() => reject([x.id])}
                        onDelete={() => setDeleting(x.id)}
                      />
                    ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Phân trang */}
        {data && data.meta.totalPages > 1 && (
          <div className="flex items-center gap-2 border-t px-3 py-2 text-xs text-muted-foreground">
            <span className="tabular-nums">
              {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} / {total}{" "}
              {isGroup ? "nhóm" : "câu"}
            </span>
            <Button
              variant="outline"
              size="icon-sm"
              className="ml-auto"
              aria-label="Trang trước"
              disabled={page <= 1}
              onClick={() => setParams({ page: String(page - 1) })}
            >
              <ChevronLeft />
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              aria-label="Trang sau"
              disabled={page >= data.meta.totalPages}
              onClick={() => setParams({ page: String(page + 1) })}
            >
              <ChevronRight />
            </Button>
          </div>
        )}
      </div>

      <ConfirmModal
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Xóa câu hỏi?"
        description="Câu hỏi bị xóa sẽ không còn trong ngân hàng. Câu đang nằm trong đề đã publish thì không xóa được."
        confirmText="Xóa"
        variant="destructive"
        onConfirm={executeDelete}
      />

      <Dialog open={rejecting !== null} onOpenChange={(o) => !o && setRejecting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Trả lại {rejecting && rejecting.ids.length > 1 ? `${rejecting.ids.length} câu` : "câu hỏi"} cho người soạn
            </DialogTitle>
            <DialogDescription>Ghi rõ cần sửa gì; người soạn thấy lý do ngay trong trình soạn.</DialogDescription>
          </DialogHeader>
          <textarea
            value={rejecting?.reason ?? ""}
            onChange={(e) => setRejecting((r) => (r ? { ...r, reason: e.target.value } : r))}
            rows={4}
            className="rounded-lg border bg-card px-3 py-2 text-sm outline-none focus:ring-3 focus:ring-ring/30"
            placeholder="Vd. Đáp án B và C đều đúng, sửa lại phương án nhiễu."
          />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRejecting(null)}>
              Hủy
            </Button>
            <Button disabled={!rejecting?.reason.trim() || busy} onClick={confirmReject}>
              Trả lại
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function StatItem({
  value,
  label,
  warn,
  active,
  onClick,
}: {
  value?: number;
  label: string;
  warn?: boolean;
  active?: boolean;
  onClick?: () => void;
}) {
  const content = (
    <>
      <b className="font-semibold text-foreground tabular-nums">{value ?? "–"}</b>
      <span className="text-muted-foreground">{label}</span>
      {warn && !!value && <span className="size-1.5 -translate-y-0.5 rounded-full bg-warning" />}
    </>
  );
  if (!onClick) return <span className="flex items-baseline gap-1.5">{content}</span>;
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "flex cursor-pointer items-baseline gap-1.5 rounded-md px-1.5 py-0.5 transition-colors hover:bg-muted",
        active && "bg-primary/10",
      )}
    >
      {content}
    </button>
  );
}

function FilterMenu({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: [string, string][];
  onChange: (v: string | null) => void;
}) {
  const current = options.find(([k]) => k === value)?.[1];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="outline"
            size="sm"
            className={cn(current && "border-primary/40 bg-primary/5 text-primary")}
          />
        }
      >
        {current ?? label}
        <ChevronDown />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuItem onClick={() => onChange(null)}>Tất cả</DropdownMenuItem>
        <DropdownMenuSeparator />
        {options.map(([k, v]) => (
          <DropdownMenuItem key={k} onClick={() => onChange(k)}>
            {v}
            {k === value && <Check className="ml-auto" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function TopicMenu({
  grammar,
  vocab,
  disabled,
  onPick,
}: {
  grammar: Topic[];
  vocab: Topic[];
  disabled?: boolean;
  onPick: (kind: "grammar" | "vocab", t: Topic) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" size="sm" disabled={disabled} />}>
        <Tags />
        Gán chủ đề
        <ChevronDown />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 w-60 overflow-y-auto">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Chủ đề ngữ pháp</DropdownMenuLabel>
          {grammar.map((t) => (
            <DropdownMenuItem key={`g${t.id}`} onClick={() => onPick("grammar", t)}>
              {t.name}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>Chủ đề từ vựng</DropdownMenuLabel>
          {vocab.map((t) => (
            <DropdownMenuItem key={`v${t.id}`} onClick={() => onPick("vocab", t)}>
              {t.name}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Kho luyện tập mới gắn nhãn; kho đề thi là mặc định nên không hiện để dòng không rối. */
function PoolTag({ pool }: { pool?: QuestionPool }) {
  if (pool !== "practice") return null;
  return (
    <span
      className="rounded bg-primary/10 px-1 text-[10px] font-semibold text-primary uppercase"
      title="Chỉ dùng cho đề luyện và bài luyện điểm yếu, không đưa vào Full test / Mini test tổng hợp"
    >
      {POOL_LABELS.practice}
    </span>
  );
}

/** Nguồn nội dung: chỉ hiện khi khác "soạn tay" để dòng không rối. */
function SourceTag({ source }: { source: ContentSource }) {
  if (source === "manual") return null;
  if (source === "ai")
    return (
      <span className="inline-flex items-center gap-1 text-secondary">
        <CraneIcon className="size-3" /> {SOURCE_LABELS.ai}
      </span>
    );
  return (
    <span
      className="rounded bg-muted px-1 text-[10px] font-semibold text-muted-foreground uppercase"
      title={source === "mock" ? "Dữ liệu mẫu ban đầu, chỉ dùng để chạy thử" : undefined}
    >
      {SOURCE_LABELS[source]}
    </span>
  );
}

/** Nhãn đã có (chủ đề + độ khó) và ô "thiếu" theo issues từ backend. */
function Labels({ q }: { q: BankQuestion }) {
  const { labels, confirmDifficulty } = splitIssues(q.issues);
  const topics = [...q.grammarTopics, ...q.vocabTopics];
  return (
    <div className="flex flex-wrap gap-1">
      {topics.slice(0, 2).map((t) => (
        <Badge key={`${t.id}-${t.name}`} variant="outline" className="font-normal">
          {t.name}
        </Badge>
      ))}
      {topics.length > 2 && (
        <Badge variant="outline" className="font-normal" title={topics.map((t) => t.name).join(", ")}>
          +{topics.length - 2}
        </Badge>
      )}
      {q.difficulty && (
        <Badge
          variant={confirmDifficulty ? "warning" : "outline"}
          className="font-normal"
          title={confirmDifficulty ? "AI gán; câu kho đề cần người duyệt chốt độ khó khi duyệt" : undefined}
        >
          {DIFFICULTY_LABELS[q.difficulty]}
          {confirmDifficulty && " · chưa chốt"}
        </Badge>
      )}
      {labels.map((l) => (
        <MissingChip key={l}>{l}</MissingChip>
      ))}
      {!topics.length && !q.difficulty && !labels.length && (
        <span className="text-muted-foreground">—</span>
      )}
    </div>
  );
}

/** Câu AI thuộc kho đề chưa được người duyệt xác nhận độ khó (bắt buộc trước khi duyệt) */
function needsDifficultyConfirm(q: BankQuestion) {
  return q.source === "ai" && q.pool === "exam" && !q.difficultyConfirmedAt;
}

function RowMenu({ children }: { children: React.ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Thao tác" />}>
        <MoreHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function QuestionRow({
  q,
  checked,
  onCheck,
  isAdmin,
  onApprove,
  onApproveAs,
  onReject,
  onDelete,
}: {
  q: BankQuestion;
  checked: boolean;
  onCheck: (v: boolean) => void;
  isAdmin: boolean;
  onApprove: () => void;
  /** Duyệt kèm chốt độ khó (câu AI thuộc kho đề) */
  onApproveAs: (difficulty: string) => void;
  onReject: () => void;
  onDelete: () => void;
}) {
  const router = useRouter();
  const { explanation, structure } = splitIssues(q.issues);
  const text = plainText(q.content);
  const image = q.imageUrl || markdownImages(q.content)[0];
  const editHref = `/dashboard/content/questions/${q.id}`;
  return (
    <tr
      className={cn(
        "h-12 cursor-pointer border-b last:border-0 hover:bg-muted/40",
        checked && "bg-primary/5 hover:bg-primary/10",
      )}
      onClick={() => router.push(editHref)}
    >
      <td className="pl-3" onClick={(e) => e.stopPropagation()}>
        <Checkbox aria-label="Chọn câu" checked={checked} onCheckedChange={(v) => onCheck(!!v)} />
      </td>
      <td className="max-w-0 px-2 py-2">
        <div className="flex items-center gap-2.5">
          {image && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={image} alt="" className="size-9 shrink-0 rounded-md border object-cover grayscale" />
          )}
          <div className="min-w-0">
            <div className="truncate">
              {text || <span className="text-muted-foreground">Chỉ có ảnh và audio</span>}
            </div>
            <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
              <span className="font-mono font-semibold text-foreground/70">{q.code ?? `#${q.id.slice(0, 6)}`}</span>
              <SourceTag source={q.source} />
              <PoolTag pool={q.pool} />
              {q.audioUrl && <Headphones className="size-3" aria-label="Có audio" />}
              {image && <ImageIcon className="size-3" aria-label="Có ảnh" />}
              {structure.length > 0 && (
                <span className="inline-flex items-center gap-1 text-warning-foreground" title={structure.join("\n")}>
                  <AlertTriangle className="size-3 text-warning" />
                  {structure[0]}
                </span>
              )}
            </div>
          </div>
        </div>
      </td>
      <td className="px-2">
        <Labels q={q} />
      </td>
      <td className="px-2">{explanation ? <MissingChip>Thiếu</MissingChip> : "Có"}</td>
      <td className="px-2">
        <ReviewBadge status={q.reviewStatus} />
      </td>
      <td className="px-2 text-muted-foreground tabular-nums">{q.usage ? `${q.usage} đề` : "—"}</td>
      <td className="pr-2 text-right" onClick={(e) => e.stopPropagation()}>
        <RowMenu>
          <DropdownMenuItem onClick={() => router.push(editHref)}>Sửa</DropdownMenuItem>
          {isAdmin && q.reviewStatus !== "approved" && needsDifficultyConfirm(q) ? (
            <DropdownMenuGroup>
              <DropdownMenuLabel>Duyệt, chốt độ khó</DropdownMenuLabel>
              {Object.entries(DIFFICULTY_LABELS).map(([k, v]) => (
                <DropdownMenuItem key={k} onClick={() => onApproveAs(k)}>
                  Duyệt · {v}
                  {q.difficulty === k && <span className="ml-auto text-xs text-muted-foreground">AI gán</span>}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          ) : (
            isAdmin &&
            q.reviewStatus !== "approved" && <DropdownMenuItem onClick={onApprove}>Duyệt</DropdownMenuItem>
          )}
          {isAdmin && q.reviewStatus !== "rejected" && (
            <DropdownMenuItem onClick={onReject}>Trả lại</DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={onDelete}>
            Xóa
          </DropdownMenuItem>
        </RowMenu>
      </td>
    </tr>
  );
}

function GroupRow({
  group,
  open,
  onToggleOpen,
  selected,
  onSelect,
  isAdmin,
  onApprove,
  onReject,
}: {
  group: BankGroup;
  open: boolean;
  onToggleOpen: () => void;
  selected: Set<string>;
  onSelect: (ids: string[], on: boolean) => void;
  isAdmin: boolean;
  onApprove: (ids: string[]) => void;
  onReject: (ids: string[]) => void;
}) {
  const router = useRouter();
  const ids = group.questions.map((q) => q.id);
  const allOn = ids.every((id) => selected.has(id));
  const someOn = ids.some((id) => selected.has(id));
  const { range, title } = groupHeading(group.passage.content);
  const labelGaps = group.questions.filter((q) => splitIssues(q.issues).labels.length).length;
  const explGaps = group.questions.filter((q) => splitIssues(q.issues).explanation).length;
  const editHref = `/dashboard/content/questions/group/${group.passage.id}`;
  const n = group.questions.length;
  const docCount = group.passage.documents?.length ?? 1;
  const passageImages = [group.passage.imageUrl, ...markdownImages(group.passage.content)].filter(
    Boolean,
  ) as string[];

  return (
    <>
      <tr
        className={cn(
          "h-12 cursor-pointer border-b hover:bg-muted/40",
          open && "bg-muted/40",
          allOn && "bg-primary/5",
        )}
        onClick={onToggleOpen}
      >
        <td className="pl-3" onClick={(e) => e.stopPropagation()}>
          <Checkbox
            aria-label="Chọn cả nhóm"
            checked={allOn}
            indeterminate={!allOn && someOn}
            onCheckedChange={(v) => onSelect(ids, !!v)}
          />
        </td>
        <td>
          <ChevronRight className={cn("size-4 text-muted-foreground transition-transform", open && "rotate-90")} />
        </td>
        <td className="max-w-0 px-2 py-2">
          <div className="flex items-center gap-3">
            <span className="w-20 shrink-0 font-mono text-[13px] font-semibold whitespace-nowrap">
              {group.passage.code ?? "—"}
            </span>
            <div className="min-w-0">
              <div className="truncate first-letter:uppercase">
                {group.passage.type?.labelEn ?? title}
                {docCount > 1 && <span className="text-muted-foreground"> · {docCount} văn bản</span>}
                {group.passage.speakerCount === 3 && <span className="text-muted-foreground"> · 3 người nói</span>}
              </div>
              <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                <span>{n} câu</span>
                <SourceTag source={group.passage.source} />
                <PoolTag pool={group.questions[0]?.pool} />
                {range && group.passage.source === "mock" && <span title="Số câu ghi trong nội dung mẫu">đề gốc câu {range}</span>}
                {group.passage.audioUrl && <Headphones className="size-3" aria-label="Có audio" />}
                {passageImages.length > 0 && <ImageIcon className="size-3" aria-label="Có ảnh" />}
              </div>
            </div>
          </div>
        </td>
        <td className="px-2">
          {labelGaps ? (
            <MissingChip title="Số câu trong nhóm còn thiếu độ khó hoặc chủ đề">
              {labelGaps}/{n} câu thiếu
            </MissingChip>
          ) : (
            "Đủ"
          )}
        </td>
        <td className="px-2">{explGaps ? <MissingChip>{explGaps}/{n} thiếu</MissingChip> : "Có"}</td>
        <td className="px-2">
          <ReviewBadge status={group.reviewStatus} />
        </td>
        <td className="px-2 text-muted-foreground tabular-nums">{group.usage ? `${group.usage} đề` : "—"}</td>
        <td className="pr-2 text-right" onClick={(e) => e.stopPropagation()}>
          <RowMenu>
            <DropdownMenuItem onClick={() => router.push(editHref)}>Sửa nhóm câu</DropdownMenuItem>
            {isAdmin && group.reviewStatus !== "approved" && (
              <DropdownMenuItem onClick={() => onApprove(ids)}>Duyệt cả nhóm</DropdownMenuItem>
            )}
            {isAdmin && group.reviewStatus !== "rejected" && (
              <DropdownMenuItem onClick={() => onReject(ids)}>Trả lại cả nhóm</DropdownMenuItem>
            )}
          </RowMenu>
        </td>
      </tr>
      {open && (
        <tr className="border-b bg-muted/40">
          <td colSpan={8} className="px-12 pt-1 pb-4">
            <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr]">
              {/* Màn rộng: ô đoạn văn / bài nghe cao bằng cột câu hỏi (tối thiểu h-72), cả ô (audio, hình, chữ) cuộn chung */}
              <div className="relative lg:min-h-72">
                <div className="flex flex-col gap-2 rounded-lg border bg-card p-3 text-[13px] leading-5 lg:absolute lg:inset-0 lg:overflow-y-auto">
                  <span className="text-xs font-bold text-muted-foreground">
                    {group.passage.audioUrl ? "Bài nghe" : "Đoạn văn"}
                    {group.passage.type?.name && group.passage.type.name !== "text"
                      ? ` · ${group.passage.type.name}`
                      : ""}
                  </span>
                  {group.passage.audioUrl && (
                    <audio controls preload="none" src={group.passage.audioUrl} className="h-9 w-full" />
                  )}
                  {passageImages.map((src) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={src} src={src} alt="" className="max-h-56 w-fit rounded-md border object-contain" />
                  ))}
                  <p className="m-0 max-h-72 overflow-y-auto whitespace-pre-line lg:max-h-none lg:overflow-visible">
                    {plainText(group.passage.content || group.passage.transcript) || (
                      <span className="text-muted-foreground">Chưa có nội dung đoạn văn / transcript.</span>
                    )}
                  </p>
                </div>
              </div>
              <div className="flex flex-col gap-2">
                {group.questions.map((q, i) => {
                  const right = q.choices.find((c) => c.isCorrect);
                  return (
                    <div key={q.id} className="flex flex-col gap-1.5 rounded-lg border bg-card p-3 text-[13px]">
                      <div className="flex gap-2">
                        <b className="tabular-nums">{i + 1}.</b>
                        <span className="min-w-0 flex-1">{plainText(q.content)}</span>
                      </div>
                      {right && (
                        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                          <Check className="size-3.5 text-success" />
                          {right.label} · {plainText(right.content)}
                        </span>
                      )}
                      <Labels q={q} />
                    </div>
                  );
                })}
                <Button variant="outline" size="sm" className="self-start" onClick={() => router.push(editHref)}>
                  Sửa nhóm câu
                </Button>
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
