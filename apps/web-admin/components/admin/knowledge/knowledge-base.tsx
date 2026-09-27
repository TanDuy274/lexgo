"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Database, Loader2, Plus, RefreshCw, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState, RowsSkeleton } from "@/components/lexgo/empty-state";
import { fetchApi } from "@/lib/api";
import { cn } from "@/lib/utils";
import { KbEditor } from "./kb-editor";
import {
  KB_BASE,
  KB_KIND_LABEL,
  type KbCoverage,
  type KbEntry,
  type KbHit,
} from "./types";

type Option = { code: string; name: string };

/**
 * Kho tri thức RAG: danh sách có lọc, độ phủ theo danh mục (chủ đề nào chưa có tài liệu), thử truy
 * vấn xem AI sẽ lấy mục nào (khoảng cách + có vào prompt không), tạo lại vector khi đổi model.
 */
export function KnowledgeBase() {
  const [rows, setRows] = useState<KbEntry[] | null>(null);
  const [coverage, setCoverage] = useState<KbCoverage | null>(null);
  const [topics, setTopics] = useState<Option[]>([]);
  const [formats, setFormats] = useState<Option[]>([]);
  const [kind, setKind] = useState("");
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<KbEntry | null | undefined>(undefined);

  const reload = useCallback(() => {
    fetchApi(KB_BASE)
      .then(setRows)
      .catch(() => setRows([]));
    fetchApi(`${KB_BASE}/coverage`)
      .then(setCoverage)
      .catch(() => {});
  }, []);

  useEffect(() => {
    reload();
    fetchApi("/content-svc/taxonomy/grammar-topics").then(setTopics).catch(() => {});
    fetchApi("/content-svc/taxonomy/question-formats").then(setFormats).catch(() => {});
  }, [reload]);

  const topicName = new Map(topics.map((t) => [t.code, t.name]));
  const formatName = new Map(formats.map((f) => [f.code, f.name]));
  const needle = q.trim().toLowerCase();
  const shown = (rows ?? []).filter(
    (r) =>
      (!kind || r.kind === kind) &&
      (!status || r.status === status) &&
      (!needle ||
        r.title.toLowerCase().includes(needle) ||
        r.content.toLowerCase().includes(needle) ||
        (r.keywords ?? "").toLowerCase().includes(needle)),
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-2xl font-bold">Kho tri thức</h1>
          <p className="text-sm text-muted-foreground">
            Quy tắc ngữ pháp, chiến thuật làm bài và mẹo mà AI dùng làm tham chiếu khi giải thích câu hỏi và
            khi AI Coach trả lời. Chỉ mục đã duyệt được dùng.
          </p>
        </div>
        <Button onClick={() => setEditing(null)}>
          <Plus />
          Thêm mục
        </Button>
      </div>

      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        {/* Danh sách */}
        <div className="flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card">
          <div className="flex flex-wrap items-center gap-1 border-b px-3 py-2">
            <Seg
              value={kind}
              onChange={setKind}
              options={[["", "Tất cả"], ...(Object.entries(KB_KIND_LABEL) as [string, string][])]}
            />
            <span className="mx-2 h-5 w-px bg-border" />
            <Seg
              value={status}
              onChange={setStatus}
              options={[
                ["", "Mọi trạng thái"],
                ["published", "Đã duyệt"],
                ["draft", "Nháp"],
              ]}
            />
            <div className="relative ml-auto w-52">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm tiêu đề, nội dung…" className="h-8 pl-8" />
            </div>
            <span className="text-xs text-muted-foreground tabular-nums">{rows ? `${shown.length} mục` : ""}</span>
          </div>
          {rows === null ? (
            <div className="p-4">
              <RowsSkeleton rows={8} />
            </div>
          ) : shown.length === 0 ? (
            <div className="p-6">
              <EmptyState icon={Database} message="Chưa có mục nào khớp bộ lọc." />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="h-9 border-b bg-muted/60 text-left text-xs font-semibold text-muted-foreground">
                    <th className="px-4">Tiêu đề</th>
                    <th className="w-24 px-2">Loại</th>
                    <th className="w-24 px-2">Part</th>
                    <th className="w-40 px-2">Chủ đề / dạng câu</th>
                    <th className="w-28 px-4">Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => (
                    <tr
                      key={r.id}
                      className="cursor-pointer border-b align-top last:border-0 hover:bg-muted/40"
                      onClick={() => setEditing(r)}
                    >
                      <td className="px-4 py-2.5">
                        <div className="font-medium">{r.title}</div>
                        <div className="line-clamp-1 text-xs text-muted-foreground">{r.content}</div>
                      </td>
                      <td className="px-2 py-2.5 text-muted-foreground">{KB_KIND_LABEL[r.kind] ?? r.kind}</td>
                      <td className="px-2 py-2.5 text-muted-foreground tabular-nums">
                        {r.parts?.length ? r.parts.join(", ") : "Chung"}
                      </td>
                      <td className="px-2 py-2.5 text-muted-foreground">
                        {[
                          r.grammarTopicCode && (topicName.get(r.grammarTopicCode) ?? r.grammarTopicCode),
                          r.formatCode && (formatName.get(r.formatCode) ?? r.formatCode),
                        ]
                          .filter(Boolean)
                          .join(" · ") || "—"}
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="inline-flex items-center gap-1.5 text-[13px] font-medium whitespace-nowrap">
                          <span
                            className={cn(
                              "size-2 rounded-full",
                              r.status === "published" ? "bg-success" : "bg-muted-foreground/50",
                            )}
                          />
                          {r.status === "published" ? "Đã duyệt" : "Nháp"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Cột phải */}
        <aside className="flex flex-col gap-4 lg:sticky lg:top-4">
          <TryQuery />
          <CoveragePanel coverage={coverage} onReembedded={reload} />
        </aside>
      </div>

      {editing !== undefined && (
        <KbEditor
          key={editing?.id ?? "new"}
          open
          entry={editing}
          topics={topics}
          formats={formats}
          onClose={() => setEditing(undefined)}
          onSaved={() => {
            setEditing(undefined);
            reload();
          }}
        />
      )}
    </div>
  );
}

// ---------- Thử truy vấn ----------

function TryQuery() {
  const [query, setQuery] = useState("");
  const [part, setPart] = useState("");
  const [res, setRes] = useState<{ maxDistance: number; results: KbHit[] } | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async () => {
    if (!query.trim()) return;
    setBusy(true);
    try {
      setRes(
        await fetchApi(`${KB_BASE}/search-text`, {
          method: "POST",
          body: JSON.stringify({ query, parts: part ? [Number(part)] : undefined }),
        }),
      );
    } catch {
      // đã báo lỗi
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="flex flex-col gap-3 rounded-xl border bg-card p-4">
      <div>
        <h2 className="text-sm font-bold">Thử truy vấn</h2>
        <p className="text-xs text-muted-foreground">
          Dán một câu hỏi để xem AI sẽ lấy mục nào. Khoảng cách càng nhỏ càng sát.
        </p>
      </div>
      <textarea
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        rows={3}
        placeholder="The manager asked that all staff ------- the meeting."
        className="rounded-lg border bg-card px-3 py-2 text-sm outline-none focus:ring-3 focus:ring-ring/30"
      />
      <div className="flex gap-2">
        <select
          value={part}
          onChange={(e) => setPart(e.target.value)}
          className="h-8 flex-1 rounded-lg border bg-card px-2 text-sm"
          aria-label="Lọc theo Part"
        >
          <option value="">Mọi Part</option>
          {[1, 2, 3, 4, 5, 6, 7].map((p) => (
            <option key={p} value={p}>
              Part {p}
            </option>
          ))}
        </select>
        <Button size="sm" disabled={busy || !query.trim()} onClick={run}>
          {busy ? <Loader2 className="animate-spin" /> : <Search />}
          Thử
        </Button>
      </div>
      {res &&
        (res.results.length === 0 ? (
          <p className="text-xs text-muted-foreground">Không có mục nào (đã duyệt) khớp bộ lọc.</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {res.results.map((h) => (
              <li
                key={h.id}
                className={cn(
                  "flex items-baseline gap-2 rounded-md px-2 py-1 text-[13px]",
                  h.used ? "bg-success/10" : "text-muted-foreground",
                )}
              >
                <span className="w-10 shrink-0 font-mono text-xs tabular-nums">{h.distance.toFixed(2)}</span>
                <span className="min-w-0 flex-1">{h.title}</span>
                {h.used && <span className="shrink-0 text-xs font-semibold text-success">vào prompt</span>}
              </li>
            ))}
            <li className="px-2 pt-1 text-xs text-muted-foreground">
              Ngưỡng hiện tại: ≤ {res.maxDistance} và gần ngang mục tốt nhất. Không mục nào đạt thì AI trả lời không
              dùng tham chiếu.
            </li>
          </ul>
        ))}
    </section>
  );
}

// ---------- Độ phủ ----------

function CoveragePanel({ coverage, onReembedded }: { coverage: KbCoverage | null; onReembedded: () => void }) {
  const [busy, setBusy] = useState(false);
  if (!coverage) return null;
  const models = coverage.embeddingModels.filter((m) => m.n > 0);
  const mixed = models.length > 1 || models.some((m) => !m.model);

  const reembed = async () => {
    setBusy(true);
    try {
      const r = await fetchApi(`${KB_BASE}/reembed`, { method: "POST" });
      toast.success(`Đã tạo lại vector cho ${r.count} mục (${r.model})`);
      onReembedded();
    } catch {
      // đã báo lỗi
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="flex flex-col gap-4 rounded-xl border bg-card p-4 text-[13px]">
      <h2 className="text-sm font-bold">Độ phủ (mục đã duyệt)</h2>
      <CoverageList
        title="Chủ đề ngữ pháp"
        rows={coverage.byTopic.map((t) => ({ key: t.code, label: t.name, n: t.published, draft: t.draft }))}
      />
      <CoverageList
        title="Dạng câu"
        rows={coverage.byFormat.map((f) => ({ key: f.code, label: f.name, n: f.published, draft: f.draft }))}
      />
      <CoverageList
        title="Part"
        rows={coverage.byPart.map((p) => ({ key: String(p.part), label: `Part ${p.part}`, n: p.published, draft: p.draft }))}
      />
      <div className="flex flex-col gap-2 border-t pt-3">
        <p className="text-xs text-muted-foreground">
          Model vector:{" "}
          {models.map((m) => `${m.model ?? "chưa rõ"} (${m.n})`).join(", ") || "—"}
          {mixed && <span className="text-warning-foreground"> · không đồng nhất, nên tạo lại</span>}
        </p>
        <Button variant="outline" size="sm" disabled={busy} onClick={reembed} className="self-start">
          {busy ? <Loader2 className="animate-spin" /> : <RefreshCw />}
          Tạo lại vector cả kho
        </Button>
      </div>
    </section>
  );
}

function CoverageList({
  title,
  rows,
}: {
  title: string;
  rows: { key: string; label: string; n: number; draft: number }[];
}) {
  const missing = rows.filter((r) => r.n === 0).length;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
        {title}
        {missing > 0 && <span className="text-warning-foreground">{missing} chưa có</span>}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {rows.map((r) => (
          <span
            key={r.key}
            title={r.draft ? `${r.draft} mục nháp` : undefined}
            className={cn(
              "rounded-md border px-1.5 py-0.5 text-xs",
              r.n === 0 ? "border-dashed border-warning text-warning-foreground" : "bg-muted/50",
            )}
          >
            {r.label} <b className="tabular-nums">{r.n}</b>
          </span>
        ))}
      </div>
    </div>
  );
}

function Seg({ value, options, onChange }: { value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <div className="flex gap-1">
      {options.map(([k, label]) => (
        <button
          key={k || "all"}
          onClick={() => onChange(k)}
          aria-pressed={value === k}
          className={cn(
            "h-7 cursor-pointer rounded-md px-2.5 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted",
            value === k && "bg-primary/10 text-primary",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

