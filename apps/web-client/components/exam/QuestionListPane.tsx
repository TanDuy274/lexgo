import { CheckCircle2, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { QuestionGroup, QuestionData } from "@/types/exam";

export function QuestionListPane({
  g,
  isPractice,
  answers,
  select,
  isReview,
  showTranslation,
}: {
  g: QuestionGroup;
  isPractice: boolean;
  answers: Record<number, string>;
  select: (qd: QuestionData) => (k: string) => void;
  isReview?: boolean;
  showTranslation?: boolean;
}) {
  return (
    <div className="flex-1 space-y-8 overflow-y-auto pr-2">
      {g.questions.map((qd) => {
        const revealed = isPractice && (isReview || answers[qd.n] != null);
        return (
          <div
            key={qd.id}
            className="space-y-4 border-b pb-6 last:border-0 last:pb-0"
          >
            {/* Render question content for part 3, 4, 6, 7 in the right pane */}
            {!(g.partCode === "part_5" || g.partCode === "P5") && (
              <div className="text-[15px] font-medium text-foreground whitespace-pre-wrap">
                {!(
                  g.partCode === "part_1" ||
                  g.partCode === "P1" ||
                  g.partCode === "part_2" ||
                  g.partCode === "P2"
                ) && (
                  <>
                    <span className="mr-2 font-bold text-primary">{qd.n}.</span>
                    {qd.content}
                  </>
                )}
                {showTranslation && qd.translation && (
                  <div className="mt-1 text-sm text-muted-foreground italic font-normal">
                    {qd.translation}
                  </div>
                )}
              </div>
            )}

            <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {/* Chọn đáp án {g.partCode === "part_1" || g.partCode === "P1" || g.partCode === "part_2" || g.partCode === "P2" || g.partCode === "part_5" || g.partCode === "P5" ? `câu ${qd.n}` : ""} */}
            </div>
            <div className="space-y-2.5">
              {qd.options.map((opt) => {
                const selected = answers[qd.n] === opt.k;
                const isCorrect = revealed && opt.k === qd.correct;
                const isWrong = revealed && selected && opt.k !== qd.correct;
                const isPart12 =
                  g.partCode === "part_1" ||
                  g.partCode === "P1" ||
                  g.partCode === "part_2" ||
                  g.partCode === "P2";

                return (
                  <button
                    key={opt.k}
                    disabled={revealed}
                    onClick={() => select(qd)(opt.k)}
                    className={cn(
                      "group flex w-full items-center gap-3 rounded-xl border-2 bg-card p-3.5 text-left transition-all cursor-pointer disabled:cursor-default",
                      !revealed && "hover:border-primary/40 hover:bg-primary/5",
                      selected && !revealed && "border-primary bg-primary/5",
                      isCorrect && "border-success bg-success/10",
                      isWrong && "border-destructive bg-destructive/10",
                    )}
                  >
                    <div
                      className={cn(
                        "grid h-10 w-10 shrink-0 place-items-center rounded-lg border font-display font-bold transition",
                        selected &&
                          !revealed &&
                          "border-primary bg-primary text-primary-foreground",
                        isCorrect &&
                          "border-success bg-success text-success-foreground",
                        isWrong &&
                          "border-destructive bg-destructive text-destructive-foreground",
                        !selected &&
                          !isCorrect &&
                          !isWrong &&
                          "border-border bg-muted text-muted-foreground group-hover:border-primary/40 group-hover:text-primary",
                      )}
                    >
                      {opt.k}
                    </div>
                    <div className="min-w-0 flex-1 text-sm font-medium sm:text-base">
                      {!isPart12 && opt.t}
                      {showTranslation && opt.translation && (
                        <div className="mt-0.5 text-xs text-muted-foreground italic font-normal group-hover:text-primary/70 transition">
                          {opt.translation}
                        </div>
                      )}
                    </div>
                    {isCorrect && (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* AI explanation for part 3, 4, 6, 7 in the right pane */}
            {revealed &&
              qd.explanation &&
              !(g.partCode === "part_5" || g.partCode === "P5") && (
                <div className="mt-4 rounded-xl border bg-linear-to-br from-primary/5 to-accent/5 p-4">
                  <div className="mb-2 flex items-center gap-2">
                    <div className="grid h-7 w-7 place-items-center rounded-lg bg-primary text-primary-foreground">
                      <Sparkles className="h-3.5 w-3.5" />
                    </div>
                    <div className="text-sm font-display font-semibold">
                      AI giải thích
                    </div>
                  </div>
                  <div className="text-sm leading-relaxed text-foreground/90 whitespace-pre-wrap">
                    <div className="mb-1">
                      Đáp án đúng:{" "}
                      <span className="font-semibold text-success">
                        {qd.correct}
                      </span>
                    </div>
                    {qd.explanation}
                  </div>
                </div>
              )}
          </div>
        );
      })}
    </div>
  );
}
