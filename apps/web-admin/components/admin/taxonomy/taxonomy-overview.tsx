"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Tags } from "lucide-react";
import { fetchApi } from "@/lib/api";
import { PART_NAMES, type PartCode } from "@/lib/content";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState } from "@/components/lexgo/empty-state";
import { StatItem } from "@/components/admin/stat-item";
import { MissingChip } from "@/components/admin/status";

type Part = { id: number; code: PartCode; name: string; skill: string; standardQuestionCount: number | null };
type GrammarTopic = { id: number; code: string; name: string };
type QuestionFormat = { id: number; code: string; name: string; description: string | null; part: { code: PartCode } | null };
type PassageType = { id: number; code: string; name: string; labelEn: string | null; applicableParts: number[] | null };

/** GET /taxonomy/usage */
type Usage = {
  parts: { partId: number; exam: number; practice: number; missingLabels: number; missingFormat: number }[];
  grammarTopics: { topicId: number; questions: number }[];
  formats: { formatId: number; questions: number; byPart: Record<string, number> }[];
  passageTypes: { typeId: number; passages: number }[];
};

type Data = {
  parts: Part[];
  grammar: GrammarTopic[];
  formats: QuestionFormat[];
  passageTypes: PassageType[];
  usage: Usage;
};

const SKILL_LABEL: Record<string, string> = { listening: "Nghe", reading: "Đọc" };
const bankHref = (part: PartCode, missing?: string) =>
  `/dashboard/content/questions?part=${part}${missing ? `&missing=${missing}` : ""}`;
const num = (n: number | undefined) => (n ? n.toLocaleString("vi-VN") : "—");

/** Danh mục nhãn gắn cho câu hỏi (do seed:taxonomy tạo) và mức đang dùng của từng nhãn. */
export function TaxonomyOverview() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const get = (p: string) => fetchApi(`/content-svc/taxonomy/${p}`, { silent: true });
    Promise.all([get("parts"), get("grammar-topics"), get("question-formats"), get("passage-types"), get("usage")])
      .then(([parts, grammar, formats, passageTypes, usage]) =>
        setData({
          // Chỉ TOEIC có Part; TOEFL / IELTS chưa có nội dung
          parts: (parts as (Part & { exam?: { code: string } })[]).filter((p) => !p.exam || p.exam.code === "TOEIC"),
          grammar,
          formats,
          passageTypes,
          usage,
        }),
      )
      .catch((e: Error) => setError(e.message));
  }, []);

  const missingFormat = data?.usage.parts.reduce((s, p) => s + p.missingFormat, 0);
  const missingLabels = data?.usage.parts.reduce((s, p) => s + p.missingLabels, 0);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-2xl font-bold">Phân loại</h1>
        <p className="text-sm text-muted-foreground">
          Nhãn gắn cho câu hỏi; phân tích năng lực và gợi ý luyện tính theo các nhãn này nên danh mục do hệ thống quy định.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border bg-card px-4 py-2.5 text-sm">
        <StatItem value={data?.parts.length} label="Part" />
        <StatItem value={data?.grammar.length} label="chủ đề ngữ pháp" />
        <StatItem value={data?.formats.length} label="dạng câu" />
        <StatItem value={data?.passageTypes.length} label="loại đoạn văn" />
        <span className="ml-auto flex flex-wrap items-center gap-x-6 gap-y-2">
          <StatItem value={missingLabels} label="câu thiếu nhãn" warn />
          <StatItem value={missingFormat} label="câu chưa gắn dạng" warn />
        </span>
      </div>

      {error ? (
        <p className="rounded-xl border bg-card px-4 py-6 text-sm text-destructive">Không tải được danh mục: {error}</p>
      ) : !data ? (
        <div className="flex flex-col gap-2 rounded-xl border bg-card p-3">
          {Array.from({ length: 7 }, (_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : (
        <Tabs defaultValue="parts" className="gap-4">
          <TabsList>
            <TabsTrigger value="parts">Part</TabsTrigger>
            <TabsTrigger value="grammar">Chủ đề ngữ pháp</TabsTrigger>
            <TabsTrigger value="formats">Dạng câu</TabsTrigger>
            <TabsTrigger value="passages">Loại đoạn văn</TabsTrigger>
          </TabsList>
          <TabsContent value="parts">
            <PartsTab data={data} />
          </TabsContent>
          <TabsContent value="grammar">
            <GrammarTab data={data} />
          </TabsContent>
          <TabsContent value="formats">
            <FormatsTab data={data} />
          </TabsContent>
          <TabsContent value="passages">
            <PassageTypesTab data={data} />
          </TabsContent>
        </Tabs>
      )}

      <p className="text-xs text-muted-foreground">
        Chủ đề từ vựng (gắn cho câu Part 5/6 và cho từ vựng) quản lý ở{" "}
        <Link href="/dashboard/content/vocabulary" className="text-primary hover:underline">
          Từ vựng → Chủ đề
        </Link>
        .
      </p>
    </div>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return <div className="flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card">{children}</div>;
}

function PartsTab({ data }: { data: Data }) {
  const usage = new Map(data.usage.parts.map((u) => [u.partId, u]));
  return (
    <Card>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Part</TableHead>
            <TableHead className="w-24">Kỹ năng</TableHead>
            <TableHead className="w-32 text-right">Số câu trong đề</TableHead>
            <TableHead className="w-28 text-right">Kho đề thi</TableHead>
            <TableHead className="w-28 text-right">Kho luyện tập</TableHead>
            <TableHead className="w-56">Còn thiếu</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.parts.map((p) => {
            const u = usage.get(p.id);
            return (
              <TableRow key={p.id}>
                <TableCell>
                  <Link href={bankHref(p.code)} className="font-semibold hover:text-primary hover:underline">
                    {p.code} · {PART_NAMES[p.code] ?? p.name}
                  </Link>
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">{SKILL_LABEL[p.skill] ?? p.skill}</TableCell>
                <TableCell className="text-right tabular-nums">{p.standardQuestionCount ?? "—"}</TableCell>
                <TableCell className="text-right tabular-nums">{num(u?.exam)}</TableCell>
                <TableCell className="text-right tabular-nums">{num(u?.practice)}</TableCell>
                <TableCell>
                  <div className="flex flex-wrap gap-1.5">
                    {!!u?.missingLabels && (
                      <Link href={bankHref(p.code, "labels")} title="Mở Ngân hàng, lọc câu thiếu nhãn">
                        <MissingChip>{u.missingLabels} câu thiếu nhãn</MissingChip>
                      </Link>
                    )}
                    {!!u?.missingFormat && (
                      <MissingChip title="Câu chưa có dạng câu nào: phân tích theo dạng câu bỏ qua các câu này">
                        {u.missingFormat} câu chưa gắn dạng
                      </MissingChip>
                    )}
                    {!u?.missingLabels && !u?.missingFormat && <span className="text-xs text-muted-foreground">Đủ nhãn</span>}
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </Card>
  );
}

function GrammarTab({ data }: { data: Data }) {
  const usage = new Map(data.usage.grammarTopics.map((u) => [u.topicId, u.questions]));
  const rows = [...data.grammar].sort((a, b) => (usage.get(b.id) ?? 0) - (usage.get(a.id) ?? 0));
  if (!rows.length) return <Empty message="Chưa có chủ đề ngữ pháp. Chạy seed:taxonomy để tạo danh mục." />;
  return (
    <Card>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Chủ đề</TableHead>
            <TableHead className="w-56">Mã</TableHead>
            <TableHead className="w-32 text-right">Số câu</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((t) => (
            <TableRow key={t.id}>
              <TableCell className="font-semibold">{t.name}</TableCell>
              <TableCell className="font-mono text-xs text-muted-foreground">{t.code}</TableCell>
              <TableCell className="text-right tabular-nums">{num(usage.get(t.id))}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <p className="border-t px-4 py-2 text-xs text-muted-foreground">
        Gắn cho câu Part 5/6 (một câu có thể nhiều chủ đề). Câu Part 5/6 không có cả chủ đề ngữ pháp lẫn từ vựng tính là thiếu
        nhãn.
      </p>
    </Card>
  );
}

function FormatsTab({ data }: { data: Data }) {
  const usage = new Map(data.usage.formats.map((u) => [u.formatId, u]));
  // Nhóm: dạng riêng của một Part (Part 1 theo ảnh, Part 2 theo cách hỏi) rồi dạng dùng chung
  const groups = [
    ...(["P1", "P2"] as PartCode[]).map((code) => ({
      title: `Riêng ${code} · ${PART_NAMES[code]}`,
      rows: data.formats.filter((f) => f.part?.code === code),
    })),
    { title: "Dùng chung nhiều Part", rows: data.formats.filter((f) => !f.part) },
  ].filter((g) => g.rows.length);
  if (!groups.length) return <Empty message="Chưa có dạng câu. Chạy seed:taxonomy để tạo danh mục." />;

  return (
    <Card>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Dạng câu</TableHead>
            <TableHead className="w-64">Đang dùng ở</TableHead>
            <TableHead className="w-28 text-right">Số câu</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {groups.map((g) => (
            <FormatGroup key={g.title} title={g.title} rows={g.rows} usage={usage} />
          ))}
        </TableBody>
      </Table>
    </Card>
  );
}

function FormatGroup({
  title,
  rows,
  usage,
}: {
  title: string;
  rows: QuestionFormat[];
  usage: Map<number, Usage["formats"][number]>;
}) {
  return (
    <>
      <TableRow className="bg-muted/40 hover:bg-muted/40">
        <TableCell colSpan={3} className="py-1.5 text-xs font-semibold text-muted-foreground">
          {title}
        </TableCell>
      </TableRow>
      {rows.map((f) => {
        const u = usage.get(f.id);
        const parts = Object.entries(u?.byPart ?? {}).sort(([a], [b]) => a.localeCompare(b));
        return (
          <TableRow key={f.id}>
            <TableCell className="whitespace-normal">
              <div className="font-semibold">{f.name}</div>
              {f.description && <div className="text-xs text-muted-foreground">{f.description}</div>}
            </TableCell>
            <TableCell className="text-xs text-muted-foreground">
              {parts.length ? parts.map(([code, n]) => `${code} (${n})`).join(" · ") : "Chưa câu nào"}
            </TableCell>
            <TableCell className="text-right tabular-nums">{num(u?.questions)}</TableCell>
          </TableRow>
        );
      })}
    </>
  );
}

function PassageTypesTab({ data }: { data: Data }) {
  const usage = new Map(data.usage.passageTypes.map((u) => [u.typeId, u.passages]));
  const rows = [...data.passageTypes].sort((a, b) => (usage.get(b.id) ?? 0) - (usage.get(a.id) ?? 0));
  if (!rows.length) return <Empty message="Chưa có loại đoạn văn. Chạy seed:taxonomy để tạo danh mục." />;
  return (
    <Card>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Loại đoạn văn</TableHead>
            <TableHead className="w-56">Tên tiếng Anh</TableHead>
            <TableHead className="w-40">Part</TableHead>
            <TableHead className="w-28 text-right">Số đoạn</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((t) => (
            <TableRow key={t.id}>
              <TableCell className="font-semibold">
                {/* Seed cũ gán 'text' cho mọi đoạn; còn đoạn dùng thì chưa xoá được */}
                {t.code === "text" ? <span className="text-muted-foreground">Chưa phân loại (loại cũ)</span> : t.name}
              </TableCell>
              <TableCell className="text-sm text-muted-foreground">{t.code === "text" ? "—" : (t.labelEn ?? "—")}</TableCell>
              <TableCell className="text-xs text-muted-foreground">
                {t.applicableParts?.length ? t.applicableParts.map((n) => `P${n}`).join(" · ") : "—"}
              </TableCell>
              <TableCell className="text-right tabular-nums">{num(usage.get(t.id))}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <p className="border-t px-4 py-2 text-xs text-muted-foreground">
        Gắn cho đoạn văn / bài nghe của Part 3, 4, 6, 7; trình soạn câu chỉ gợi ý loại hợp với Part đang soạn.
      </p>
    </Card>
  );
}

function Empty({ message }: { message: string }) {
  return (
    <Card>
      <div className="p-6">
        <EmptyState icon={Tags} message={message} />
      </div>
    </Card>
  );
}
