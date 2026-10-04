"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  CheckCircle2,
  Database,
  Loader2,
  Plus,
  RefreshCw,
  Search,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
type Tab = "list" | "try" | "coverage";

/**
 * Kho tri thức RAG, tách theo việc cần làm: Danh sách (soạn / sửa), Thử AI tra cứu (xem AI lấy mục
 * nào cho một câu hỏi), Độ phủ (chủ đề / dạng câu / Part còn thiếu tài liệu).
 */
export function KnowledgeBase() {
  const [tab, setTab] = useState<Tab>("list");
  const [rows, setRows] = useState<KbEntry[] | null>(null);
  const [topics, setTopics] = useState<Option[]>([]);
  const [formats, setFormats] = useState<Option[]>([]);
  const [editing, setEditing] = useState<KbEntry | null | undefined>(undefined);

  const reload = useCallback(() => {
    fetchApi(KB_BASE)
      .then(setRows)
      .catch(() => setRows([]));
  }, []);

  useEffect(() => {
    reload();
    fetchApi("/content-svc/taxonomy/grammar-topics")
      .then(setTopics)
      .catch(() => {});
    fetchApi("/content-svc/taxonomy/question-formats")
      .then(setFormats)
      .catch(() => {});
  }, [reload]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-2xl font-bold">Kho tri thức</h1>
          <p className="text-sm text-muted-foreground">
            Tài liệu AI tham khảo khi giải thích câu hỏi và khi AI Coach trả
            lời.
          </p>
        </div>
        <Button onClick={() => setEditing(null)}>
          <Plus />
          Thêm mục
        </Button>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
        <TabsList>
          <TabsTrigger value="list">
            Danh sách{rows ? ` (${rows.length})` : ""}
          </TabsTrigger>
          <TabsTrigger value="try">Thử AI tra cứu</TabsTrigger>
          <TabsTrigger value="coverage">Độ phủ</TabsTrigger>
        </TabsList>
      </Tabs>

      {tab === "list" && <EntryList rows={rows} onOpen={setEditing} />}
      {tab === "try" && <TryQuery topics={topics} />}
      {tab === "coverage" && <Coverage onReembedded={reload} />}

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

// ---------- Danh sách ----------

function EntryList({
  rows,
  onOpen,
}: {
  rows: KbEntry[] | null;
  onOpen: (e: KbEntry) => void;
}) {
  const [kind, setKind] = useState("");
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const shown = (rows ?? []).filter(
    (r) =>
      (!kind || r.kind === kind) &&
      (!needle ||
        r.title.toLowerCase().includes(needle) ||
        r.content.toLowerCase().includes(needle) ||
        (r.keywords ?? "").toLowerCase().includes(needle)),
  );

  return (
    <div className="flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card">
      <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
        <div className="relative w-64">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Tìm tiêu đề, nội dung…"
            className="h-8 pl-8"
          />
        </div>
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value)}
          className="h-8 rounded-lg border bg-card px-2 text-sm"
          aria-label="Lọc theo loại"
        >
          <option value="">Mọi loại</option>
          {Object.entries(KB_KIND_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <span className="ml-auto text-xs text-muted-foreground tabular-nums">
          {rows ? `${shown.length} mục` : ""}
        </span>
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
        <table className="w-full text-sm">
          <thead>
            <tr className="h-9 border-b bg-muted/60 text-left text-xs font-semibold text-muted-foreground">
              <th className="px-4">Tiêu đề</th>
              <th className="w-28 px-2">Loại</th>
              <th className="w-28 px-4">Part</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr
                key={r.id}
                className="h-11 cursor-pointer border-b last:border-0 hover:bg-muted/40"
                onClick={() => onOpen(r)}
              >
                <td className="px-4 py-2 font-medium">
                  {r.title}
                  {r.status === "draft" && (
                    <Badge variant="outline" className="ml-2">
                      Nháp
                    </Badge>
                  )}
                  {!r.embeddingModel && (
                    <Badge variant="outline" className="ml-2 border-warning text-warning-foreground" title="AI chưa dùng mục này để trả lời">
                      Chưa có vector
                    </Badge>
                  )}
                </td>
                <td className="px-2 text-muted-foreground">
                  {KB_KIND_LABEL[r.kind] ?? r.kind}
                </td>
                <td className="px-4 text-muted-foreground tabular-nums">
                  {r.parts?.length ? r.parts.join(", ") : "Chung"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

// ---------- Thử AI tra cứu ----------

function TryQuery({ topics }: { topics: Option[] }) {
  const [query, setQuery] = useState("");
  const [part, setPart] = useState("");
  const [topic, setTopic] = useState("");
  const [res, setRes] = useState<{
    maxDistance: number;
    results: KbHit[];
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async () => {
    if (!query.trim()) return;
    setBusy(true);
    try {
      setRes(
        await fetchApi(`${KB_BASE}/search-text`, {
          method: "POST",
          body: JSON.stringify({
            query,
            parts: part ? [Number(part)] : undefined,
            topicCodes: topic ? [topic] : undefined,
          }),
        }),
      );
    } catch {
      // đã báo lỗi
    } finally {
      setBusy(false);
    }
  };
  const used = res?.results.filter((h) => h.used) ?? [];
  const others = res?.results.filter((h) => !h.used) ?? [];

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Dán câu hỏi <b>kèm đủ các đáp án</b> (điểm ngữ pháp thường nằm ở đáp
        án), chọn Part và chủ đề như khi gắn nhãn câu, để xem AI lấy tài liệu
        nào làm tham chiếu, giống hệt lúc giải thích câu thật.
      </p>
      <textarea
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        rows={4}
        placeholder="The manager asked that all staff ------- the meeting. (A) attend (B) attends (C) attending (D) attended"
        className="rounded-lg border bg-card px-3 py-2 text-sm leading-6 outline-none focus:ring-3 focus:ring-ring/30"
      />
      <div className="flex gap-2">
        <select
          value={part}
          onChange={(e) => setPart(e.target.value)}
          className="h-9 rounded-lg border bg-card px-2 text-sm"
          aria-label="Part của câu hỏi"
        >
          <option value="">Mọi Part</option>
          {[1, 2, 3, 4, 5, 6, 7].map((p) => (
            <option key={p} value={p}>
              Part {p}
            </option>
          ))}
        </select>
        <select
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          className="h-9 rounded-lg border bg-card px-2 text-sm"
          aria-label="Chủ đề ngữ pháp đã gắn cho câu"
        >
          <option value="">Chưa gắn chủ đề</option>
          {topics.map((t) => (
            <option key={t.code} value={t.code}>
              {t.name}
            </option>
          ))}
        </select>
        <Button disabled={busy || !query.trim()} onClick={run}>
          {busy ? <Loader2 className="animate-spin" /> : <Search />}
          Tra cứu
        </Button>
      </div>

      {res && (
        <div className="flex flex-col gap-3">
          {used.length === 0 ? (
            <p className="rounded-lg border bg-card px-4 py-3 text-sm">
              Không có tài liệu nào đủ sát. AI sẽ trả lời mà không dùng tham
              chiếu.
            </p>
          ) : (
            <div className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3">
              <span className="flex items-center gap-1.5 text-sm font-semibold">
                <CheckCircle2 className="size-4 text-success" />
                AI sẽ dùng
              </span>
              {used.map((h) => (
                <Hit key={h.id} h={h} />
              ))}
            </div>
          )}
          {others.length > 0 && (
            <div className="flex flex-col gap-1 px-4 text-muted-foreground">
              <span className="text-xs font-semibold">
                Gần nhưng không đủ sát
              </span>
              {others.map((h) => (
                <Hit key={h.id} h={h} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Hit({ h }: { h: KbHit }) {
  return (
    <div className="flex items-baseline gap-3 text-sm">
      <span className="min-w-0 flex-1">{h.title}</span>
      {h.used && (
        <span className="shrink-0 text-xs text-muted-foreground">
          {h.matchedBy === "topic" ? "cùng chủ đề" : "nội dung giống"}
        </span>
      )}
      <span
        className="w-8 shrink-0 text-right text-xs text-muted-foreground"
        title="Khoảng cách: càng nhỏ càng sát"
      >
        {h.distance.toFixed(2)}
      </span>
    </div>
  );
}

// ---------- Độ phủ ----------

function Coverage({ onReembedded }: { onReembedded: () => void }) {
  const [data, setData] = useState<KbCoverage | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetchApi(`${KB_BASE}/coverage`)
      .then(setData)
      .catch(() => {});
  }, []);

  if (!data) return <RowsSkeleton rows={4} />;
  const models = data.embeddingModels.filter((m) => m.n > 0);
  const groups = [
    {
      title: "Chủ đề ngữ pháp",
      missing: data.byTopic.filter((t) => t.published === 0).map((t) => t.name),
      total: data.byTopic.length,
    },
    {
      title: "Dạng câu",
      missing: data.byFormat
        .filter((f) => f.published === 0)
        .map((f) => f.name),
      total: data.byFormat.length,
    },
    {
      title: "Part",
      missing: data.byPart
        .filter((p) => p.published === 0)
        .map((p) => `Part ${p.part}`),
      total: 7,
    },
  ];

  const missing = data.embeddingModels.find((m) => !m.model)?.n ?? 0;
  const reembed = async (onlyMissing = false) => {
    setBusy(true);
    try {
      const r = await fetchApi(`${KB_BASE}/reembed${onlyMissing ? "?missing=true" : ""}`, { method: "POST" });
      toast.success(`Đã tạo lại vector cho ${r.count} mục`);
      onReembedded();
    } catch {
      // đã báo lỗi
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex max-w-3xl flex-col gap-3">
      {groups.map((g) => (
        <div
          key={g.title}
          className="flex flex-col gap-1 rounded-lg border bg-card px-4 py-3 text-sm"
        >
          <span className="font-semibold">
            {g.title}: {g.total - g.missing.length}/{g.total} đã có tài liệu
          </span>
          {g.missing.length === 0 ? (
            <span className="text-success">Đủ cả.</span>
          ) : (
            <span className="text-muted-foreground">
              Còn thiếu: {g.missing.join(", ")}
            </span>
          )}
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-3 px-1 pt-2 text-xs text-muted-foreground">
        <span className={cn(models.length > 1 && "text-warning-foreground")}>
          Vector tạo bằng{" "}
          {models
            .map((m) => `${m.model ?? "chưa có vector"} (${m.n} mục)`)
            .join(", ") || "—"}
          {models.length > 1 && ", không đồng nhất nên tạo lại"}
        </span>
        {missing > 0 && (
          <Button size="sm" disabled={busy} onClick={() => reembed(true)}>
            {busy ? <Loader2 className="animate-spin" /> : <RefreshCw />}
            Tạo vector cho {missing} mục còn thiếu
          </Button>
        )}
        <Button variant="outline" size="sm" disabled={busy} onClick={() => reembed()}>
          {busy ? <Loader2 className="animate-spin" /> : <RefreshCw />}
          Tạo lại vector
        </Button>
      </div>
    </div>
  );
}
