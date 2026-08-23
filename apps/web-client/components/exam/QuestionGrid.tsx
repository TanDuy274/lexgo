import { useMemo } from "react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { Flag } from "lucide-react";
import { QuestionGroup } from "@/types/exam";

export function QuestionGrid({
  current,
  answers,
  flagged,
  onJump,
  groups,
}: {
  current: number;
  answers: Record<number, string>;
  flagged: Set<number>;
  onJump: (i: number) => void;
  groups: QuestionGroup[];
}) {
  const { flatQuestions, groupedQuestions } = useMemo(() => {
    const flatQs = groups.flatMap((g, gIndex) =>
      g.questions.map((q) => ({ ...q, gIndex, partCode: g.partCode })),
    );

    const groupedQs = flatQs.reduce(
      (acc, q) => {
        const code = q.partCode || "part_1";
        if (!acc[code]) acc[code] = [];
        acc[code].push(q);
        return acc;
      },
      {} as Record<string, typeof flatQs>,
    );

    return { flatQuestions: flatQs, groupedQuestions: groupedQs };
  }, [groups]);

  const total = flatQuestions.length;

  return (
    <div>
      <div className="mb-4 flex items-center justify-between pr-8">
        <div className="text-sm font-semibold">Bảng câu hỏi</div>
        <Badge variant="outline" className="text-[10px]">
          {Object.keys(answers).length}/{total}
        </Badge>
      </div>

      <div className="space-y-6">
        {Object.entries(groupedQuestions).map(([code, qs]) => {
          const partLabel = code.replace("part_", "Part ").replace(/_/g, " ");
          return (
            <div key={code}>
              <div className="mb-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                {partLabel}
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {qs.map((q) => {
                  const isCurrent = q.gIndex === current;
                  const answered = answers[q.n] != null;
                  const isFlagged = flagged.has(q.n);
                  return (
                    <button
                      type="button"
                      key={q.n}
                      onClick={() => onJump(q.gIndex)}
                      className={cn(
                        "relative aspect-square rounded-lg border text-xs font-semibold transition cursor-pointer",
                        isCurrent &&
                          "border-primary bg-primary text-primary-foreground shadow-md",
                        !isCurrent &&
                          answered &&
                          "border-primary/40 bg-primary/10 text-primary",
                        !isCurrent &&
                          !answered &&
                          "border-border bg-muted/40 text-muted-foreground hover:bg-muted",
                      )}
                    >
                      {q.n}
                      {isFlagged && (
                        <Flag className="absolute -right-1 -top-1 h-3 w-3 fill-warning text-warning" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-4 space-y-1.5 border-t pt-3 text-[11px] text-muted-foreground">
        <div className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-primary" /> Đã trả lời
        </div>
        <div className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-muted-foreground/40" /> Chưa
          làm
        </div>
        <div className="flex items-center gap-1.5">
          <Flag className="h-2.5 w-2.5 fill-warning text-warning" /> Đã đánh dấu
        </div>
      </div>
    </div>
  );
}
