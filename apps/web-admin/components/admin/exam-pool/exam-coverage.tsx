"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { RefreshCw, Sparkles, TriangleAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { PART_NAMES, type PartCode } from "@/lib/content";

/** content-svc GET /tests/exam-coverage */
export type CoverageCount = { perTest: number; available: number; pending: number; missingForNext: number };
export type PartCoverage = CoverageCount & {
  code: PartCode;
  unit: "question" | "group";
  fullTests: number;
  graphic?: CoverageCount;
  p7?: { single: CoverageCount; double: CoverageCount; triple: CoverageCount; unknownMulti: number };
};
export type ExamCoverageData = { fullTests: number; parts: PartCoverage[] };

/** Tham số điền sẵn form sinh (đọc ở ExamPool từ URL) */
export type GenerateLink = { part: PartCode; count?: number; graphic?: boolean; p7?: "single" | "double" | "triple" };

const MAX_UNITS = 20; // khớp giới hạn của form sinh

const unitWord = (p: PartCoverage) => (p.unit === "group" ? "nhóm" : "câu");

/**
 * Độ phủ kho đề theo khung Full test (docs/phan_tich_sinh_bang_ai.md §7): còn ráp được bao nhiêu đề đo không trùng câu
 * với đề đo đã có, mỗi Part thiếu gì để ráp thêm một đề. Nút "Sinh" điền sẵn form bên dưới (đổi tham số trên URL).
 */
export function ExamCoverage({
  data,
  onReload,
  linkFor,
}: {
  data: ExamCoverageData | null | undefined;
  onReload: () => void;
  linkFor: (l: GenerateLink) => string;
}) {
  if (data === undefined) return <Skeleton className="h-72 w-full" />;
  if (data === null)
    return (
      <Card>
        <CardContent className="flex items-center gap-2 text-sm text-destructive">
          <TriangleAlert className="size-4" /> Không tải được độ phủ kho đề (content-svc /tests/exam-coverage).
          <Button variant="ghost" size="sm" onClick={onReload}>
            <RefreshCw /> Thử lại
          </Button>
        </CardContent>
      </Card>
    );

  const next = data.fullTests + 1;
  const pending = data.parts.reduce((s, p) => s + p.pending, 0);
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Độ phủ theo khung Full test</h2>
          <p className="text-xs text-muted-foreground">
            Chỉ tính câu kho đề đã duyệt và chưa nằm trong đề đo nào (đề đã lưu trữ không tính), để các đề đo không
            trùng câu nhau.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <p className="text-sm">
            Ráp được <b className="text-2xl tabular-nums">{data.fullTests}</b> Full test
          </p>
          {pending > 0 && (
            <Button
              variant="outline"
              size="sm"
              render={<Link href="/dashboard/content/questions?pool=exam&status=pending" />}
              nativeButton={false}
            >
              Duyệt câu chờ ({pending})
            </Button>
          )}
        </div>
      </div>
      <Card className="py-0">
        <CardContent className="px-0">
          <div className="hidden grid-cols-[minmax(0,13rem)_minmax(0,1fr)_minmax(0,15rem)_7rem] gap-3 border-b px-4 py-2 text-xs font-semibold text-muted-foreground md:grid">
            <span>Part</span>
            <span>Sẵn sàng / cần cho {next} đề</span>
            <span>Thiếu để ráp đề thứ {next}</span>
            <span />
          </div>
          <ul>
            {data.parts.map((p) => (
              <CoverageRow key={p.code} p={p} next={next} linkFor={linkFor} />
            ))}
          </ul>
        </CardContent>
      </Card>
    </section>
  );
}

type GenerateOption = { label: string; missing: number; link: GenerateLink };

/** Các lựa chọn sinh của một Part, mỗi lựa chọn kèm số còn thiếu */
function optionsOf(p: PartCoverage): GenerateOption[] {
  if (p.p7) {
    const p7 = p.p7;
    return (
      [
        ["bài đơn", "single"],
        ["bộ đôi", "double"],
        ["bộ ba", "triple"],
      ] as const
    )
      .map(([label, kind]): GenerateOption => ({ label, missing: p7[kind].missingForNext, link: { part: "P7", p7: kind } }))
      .filter((o) => o.missing > 0);
  }
  const graphic = p.graphic?.missingForNext ?? 0;
  const word = unitWord(p);
  return [
    { label: graphic ? `${word} thường` : word, missing: p.missingForNext - graphic, link: { part: p.code } },
    { label: `${word} có hình`, missing: graphic, link: { part: p.code, graphic: true } },
  ].filter((o) => o.missing > 0);
}

function CoverageRow({
  p,
  next,
  linkFor,
}: {
  p: PartCoverage;
  next: number;
  linkFor: (l: GenerateLink) => string;
}) {
  const router = useRouter();
  const goal = p.perTest * next;
  const word = unitWord(p);
  const options = optionsOf(p);
  const href = (o: GenerateOption) => linkFor({ ...o.link, count: Math.min(MAX_UNITS, o.missing) });
  const graphic = p.graphic?.missingForNext ?? 0;
  const shortage = p.p7
    ? options.map((o) => `${o.missing} ${o.label}`).join(" · ")
    : `${p.missingForNext} ${word}${graphic ? ` (${graphic} có hình)` : ""}`;

  return (
    <li className="grid grid-cols-1 items-center gap-2 border-b px-4 py-3 text-sm last:border-b-0 md:grid-cols-[minmax(0,13rem)_minmax(0,1fr)_minmax(0,15rem)_7rem] md:gap-3">
      <span className="flex min-w-0 flex-col">
        <b className="truncate">
          Part {p.code.slice(1)} · {PART_NAMES[p.code]}
        </b>
        <span className="text-xs text-muted-foreground">
          {p.perTest} {word} mỗi đề{p.fullTests > 0 ? ` · đủ cho ${p.fullTests} đề` : ""}
        </span>
      </span>
      <span className="flex flex-col gap-1">
        <Progress value={Math.min(100, (p.available / goal) * 100)} aria-label={`Part ${p.code.slice(1)} sẵn sàng`} />
        <span className="text-xs text-muted-foreground tabular-nums">
          {p.available}/{goal} {word} sẵn sàng{p.pending ? ` · ${p.pending} chờ duyệt` : ""}
        </span>
      </span>
      <span className="text-xs">
        {p.missingForNext === 0 ? (
          <span className="text-success">Đủ</span>
        ) : (
          <span className="font-semibold text-warning-foreground">Thiếu {shortage}</span>
        )}
        {p.p7 && p.p7.unknownMulti > 0 && (
          <span className="block text-muted-foreground">{p.p7.unknownMulti} bộ 5 câu chưa rõ số văn bản</span>
        )}
      </span>
      <span className="flex md:justify-end">
        {options.length === 1 ? (
          <Button variant="outline" size="sm" render={<Link href={href(options[0])} scroll={false} />} nativeButton={false}>
            <Sparkles /> Sinh {Math.min(MAX_UNITS, options[0].missing)} {options[0].label}
          </Button>
        ) : options.length > 1 ? (
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
              <Sparkles /> Sinh…
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuGroup>
                <DropdownMenuLabel>Part {p.code.slice(1)}: sinh loại nào?</DropdownMenuLabel>
                {options.map((o) => (
                  <DropdownMenuItem key={o.label} onClick={() => router.push(href(o), { scroll: false })}>
                    {Math.min(MAX_UNITS, o.missing)} {o.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </span>
    </li>
  );
}
