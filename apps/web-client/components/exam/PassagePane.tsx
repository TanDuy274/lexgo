import { Sparkles } from "lucide-react";
import { QuestionGroup } from "@/types/exam";

export function PassagePane({
  g,
  isPractice,
  answers,
  isReview,
  showTranslation,
}: {
  g: QuestionGroup;
  isPractice: boolean;
  answers: Record<number, string>;
  isReview?: boolean;
  showTranslation?: boolean;
}) {
  return (
    <div className="flex-1 overflow-y-auto">
      {g.imageUrl && (
        <div className="mb-4 flex justify-center">
          <img
            src={g.imageUrl}
            alt="Question image"
            className="max-h-[65vh] w-auto max-w-full object-contain"
          />
        </div>
      )}

      {g.passageContent && (
        <div
          className="prose prose-sm sm:prose-base dark:prose-invert max-w-none mb-4 text-foreground"
          dangerouslySetInnerHTML={{ __html: g.passageContent }}
        />
      )}

      {showTranslation && g.passageTranslation && (
        <div className="mb-4 rounded-xl bg-muted/50 p-4 border border-border/50">
          <div className="text-sm font-semibold mb-2 text-primary">
            Bản dịch:
          </div>
          <div
            className="prose prose-sm sm:prose-base dark:prose-invert max-w-none text-foreground/80"
            dangerouslySetInnerHTML={{ __html: g.passageTranslation }}
          />
        </div>
      )}

      <div className="space-y-6">
        {(g.partCode === "part_5" || g.partCode === "P5") &&
          g.questions.map((qd) => {
            const revealed = isPractice && (isReview || answers[qd.n] != null);
            return (
              <div key={qd.id}>
                {/* <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Đề bài câu {qd.n}
              </div> */}
                {qd.content && (
                  <p className="text-base leading-relaxed text-foreground whitespace-pre-wrap">
                    {qd.content.split("______").map((chunk, i, arr) => (
                      <span key={i}>
                        {chunk}
                        {i < arr.length - 1 && (
                          <span className="mx-1 inline-block min-w-20 border-b-2 border-dashed border-primary/50 align-baseline text-center">
                            {answers[qd.n] && (
                              <span className="px-2 font-semibold text-primary">
                                {
                                  qd.options.find((o) => o.k === answers[qd.n])
                                    ?.t
                                }
                              </span>
                            )}
                          </span>
                        )}
                      </span>
                    ))}
                  </p>
                )}
                {showTranslation && qd.translation && (
                  <div className="mt-2 text-sm text-muted-foreground italic whitespace-pre-wrap">
                    {qd.translation}
                  </div>
                )}
                {revealed && qd.explanation && (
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
    </div>
  );
}
