"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  FileText,
  Clock,
  Filter,
  Play,
  Sparkles,
  Headphones,
  BookOpen,
  Target,
  CheckCircle2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import type { Test } from "@/types/practice";

const listeningParts = [
  { id: "part1", name: "Part 1", desc: "Photographs", count: 6 },
  { id: "part2", name: "Part 2", desc: "Question-Response", count: 25 },
  { id: "part3", name: "Part 3", desc: "Conversations", count: 39 },
  { id: "part4", name: "Part 4", desc: "Short Talks", count: 30 },
];
const readingParts = [
  { id: "part5", name: "Part 5", desc: "Incomplete Sentences", count: 30 },
  { id: "part6", name: "Part 6", desc: "Text Completion", count: 16 },
  { id: "part7", name: "Part 7", desc: "Reading Comprehension", count: 54 },
];

type Mode = "exam" | "practice";
type ExamScope = "full" | "listening" | "reading" | "part";
type PracticeScope = "all" | "part";

export function StartTestDialog({ test, onClose }: { test: Test | null; onClose: () => void }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("exam");
  const [examScope, setExamScope] = useState<ExamScope>("full");
  const [practiceScope, setPracticeScope] = useState<PracticeScope>("all");
  const [selectedParts, setSelectedParts] = useState<string[]>([]);

  const togglePart = (id: string) =>
    setSelectedParts((prev) =>
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]
    );

  const canStart =
    mode === "exam"
      ? examScope !== "part" || selectedParts.length > 0
      : practiceScope === "all" || selectedParts.length > 0;

  const handleStart = () => {
    if (!test) return;
    const scope =
      mode === "exam"
        ? examScope === "part"
          ? `parts-${selectedParts.join("_")}`
          : examScope
        : practiceScope === "all"
          ? "all"
          : `parts-${selectedParts.join("_")}`;
    router.push(`/exam/${test.id}?mode=${mode}&scope=${scope}`);
  };

  const meta = () => {
    if (mode === "exam") {
      if (examScope === "full") return "200 câu · 120 phút · Bấm giờ, không giải thích";
      if (examScope === "listening") return "100 câu · 45 phút · Chỉ nghe";
      if (examScope === "reading") return "100 câu · 75 phút · Chỉ đọc";
      return `${selectedParts.length} part đã chọn · Bấm giờ theo chuẩn`;
    }
    if (practiceScope === "all") return "Không bấm giờ · Có AI giải thích từng câu";
    return `${selectedParts.length} part đã chọn · Có AI giải thích`;
  };

  return (
    <Dialog open={!!test} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-display text-xl">
            {test?.title}
          </DialogTitle>
          <DialogDescription>
            Chọn chế độ và phạm vi bài làm trước khi bắt đầu.
          </DialogDescription>
        </DialogHeader>

        <Tabs value={mode} onValueChange={(v) => { setMode(v as Mode); setSelectedParts([]); }}>
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="exam" className="gap-1.5">
              <Target className="h-3.5 w-3.5" /> Luyện thi
            </TabsTrigger>
            <TabsTrigger value="practice" className="gap-1.5">
              <Sparkles className="h-3.5 w-3.5" /> Luyện tập
            </TabsTrigger>
          </TabsList>

          {/* EXAM MODE */}
          <TabsContent value="exam" className="mt-4 space-y-3">
            <div className="grid gap-2 sm:grid-cols-2">
              <ScopeCard
                active={examScope === "full"}
                icon={<FileText className="h-4 w-4" />}
                title="Full test"
                desc="200 câu · 120 phút"
                onClick={() => setExamScope("full")}
              />
              <ScopeCard
                active={examScope === "listening"}
                icon={<Headphones className="h-4 w-4" />}
                title="Listening test"
                desc="100 câu · 45 phút"
                onClick={() => setExamScope("listening")}
              />
              <ScopeCard
                active={examScope === "reading"}
                icon={<BookOpen className="h-4 w-4" />}
                title="Reading test"
                desc="100 câu · 75 phút"
                onClick={() => setExamScope("reading")}
              />
              <ScopeCard
                active={examScope === "part"}
                icon={<Filter className="h-4 w-4" />}
                title="Theo part"
                desc="Chọn part cụ thể"
                onClick={() => setExamScope("part")}
              />
            </div>
            {examScope === "part" && (
              <PartPicker
                selected={selectedParts}
                onToggle={togglePart}
              />
            )}
          </TabsContent>

          {/* PRACTICE MODE */}
          <TabsContent value="practice" className="mt-4 space-y-3">
            <div className="grid gap-2 sm:grid-cols-2">
              <ScopeCard
                active={practiceScope === "all"}
                icon={<Sparkles className="h-4 w-4" />}
                title="Toàn bộ đề"
                desc="Làm tất cả 200 câu, có giải thích"
                onClick={() => setPracticeScope("all")}
              />
              <ScopeCard
                active={practiceScope === "part"}
                icon={<Filter className="h-4 w-4" />}
                title="Theo part"
                desc="Chọn 1 hoặc nhiều part"
                onClick={() => setPracticeScope("part")}
              />
            </div>
            {practiceScope === "part" && (
              <PartPicker
                selected={selectedParts}
                onToggle={togglePart}
              />
            )}
            <div className="rounded-xl border bg-accent/5 p-3 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">Chế độ luyện tập</span> — không
              bấm giờ, hiển thị đáp án đúng và AI giải thích ngay sau mỗi câu.
            </div>
          </TabsContent>
        </Tabs>

        <div className="rounded-xl border bg-muted/40 p-3 text-xs">
          <div className="flex items-center gap-2">
            <Clock className="h-3.5 w-3.5 text-primary" />
            <span className="font-medium">{meta()}</span>
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Hủy
          </Button>
          <Button onClick={handleStart} disabled={!canStart}>
            <Play className="mr-1.5 h-4 w-4" /> Bắt đầu
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ScopeCard({
  active,
  icon,
  title,
  desc,
  onClick,
}: {
  active: boolean;
  icon: React.ReactNode;
  title: string;
  desc: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex items-start gap-3 rounded-xl border-2 p-3 text-left transition",
        active
          ? "border-primary bg-primary/5"
          : "border-border bg-card hover:border-primary/40"
      )}
    >
      <div
        className={cn(
          "grid h-9 w-9 shrink-0 place-items-center rounded-lg transition",
          active ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
        )}
      >
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold">{title}</div>
        <div className="text-xs text-muted-foreground">{desc}</div>
      </div>
      {active && <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />}
    </button>
  );
}

function PartPicker({
  selected,
  onToggle,
}: {
  selected: string[];
  onToggle: (id: string) => void;
}) {
  return (
    <div className="space-y-3 rounded-xl border bg-muted/30 p-3">
      <PartGroup
        label="Listening"
        icon={<Headphones className="h-3.5 w-3.5" />}
        parts={listeningParts}
        selected={selected}
        onToggle={onToggle}
      />
      <PartGroup
        label="Reading"
        icon={<BookOpen className="h-3.5 w-3.5" />}
        parts={readingParts}
        selected={selected}
        onToggle={onToggle}
      />
    </div>
  );
}

function PartGroup({
  label,
  icon,
  parts,
  selected,
  onToggle,
}: {
  label: string;
  icon: React.ReactNode;
  parts: { id: string; name: string; desc: string; count: number }[];
  selected: string[];
  onToggle: (id: string) => void;
}) {
  return (
    <div>
      <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        {icon} {label}
      </div>
      <div className="grid gap-1.5 sm:grid-cols-2">
        {parts.map((p) => {
          const active = selected.includes(p.id);
          return (
            <button
              key={p.id}
              onClick={() => onToggle(p.id)}
              className={cn(
                "flex items-center gap-2 rounded-lg border p-2 text-left text-xs transition",
                active
                  ? "border-primary bg-primary/5"
                  : "border-border bg-background hover:border-primary/40"
              )}
            >
              <div
                className={cn(
                  "grid h-4 w-4 shrink-0 place-items-center rounded border",
                  active ? "border-primary bg-primary text-primary-foreground" : "border-border"
                )}
              >
                {active && <CheckCircle2 className="h-3 w-3" />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{p.name}</div>
                <div className="truncate text-[10px] text-muted-foreground">
                  {p.desc} · {p.count} câu
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
