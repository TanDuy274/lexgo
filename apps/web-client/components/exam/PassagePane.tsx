import { QuestionGroup } from "@/types/exam";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { Switch } from "@/components/ui/switch";
import { RichText, numberBlanks } from "./RichText";
import { groupHeading } from "@/lib/group-heading";

export function PassagePane({
  g,
  isPractice,
  answers,
  isReview,
  showTranslation,
  hideAssist,
}: {
  g: QuestionGroup;
  isPractice: boolean;
  answers: Record<number, string>;
  isReview?: boolean;
  showTranslation?: boolean;
  /** Đề thuộc mục Full test (Full / Mini): không có công tắc dịch bài đọc / transcript */
  hideAssist?: boolean;
}) {
  const [showPassageTrans, setShowPassageTrans] = useState(false);
  const [showTranscript, setShowTranscript] = useState(false);

  const heading = g.heading
    ? groupHeading(
        g.heading,
        g.questions.map((q) => q.n),
      )
    : null;
  const isGroupCompleted =
    isReview ||
    (isPractice &&
      g.questions.length > 0 &&
      g.questions.every((q) => answers[q.n] != null));
  // Ảnh Part 1 in đen trắng như đề thật (ảnh màu từ kho ảnh vẫn giữ nguyên URL, chỉ đổi cách hiển thị)
  const isPhotoPart = g.partCode === "part_1" || g.partCode === "P1";

  return (
    <div className="flex-1 overflow-y-auto flex flex-col">
      {heading && (
        <p className="mb-3 text-[15px] font-semibold text-foreground sm:text-base">
          {heading}
        </p>
      )}

      {g.imageUrl && (
        <figure className="mb-4 flex flex-col items-center gap-1">
          <img
            src={g.imageUrl}
            alt="Question image"
            className={cn(
              "max-h-[65vh] w-auto max-w-full object-contain",
              isPhotoPart && "grayscale",
            )}
          />
          {g.imageCredit && (
            <figcaption className="text-xs text-muted-foreground">
              Ảnh:{" "}
              <a
                href={g.imageCredit.profileUrl}
                target="_blank"
                rel="noreferrer"
                className="underline"
              >
                {g.imageCredit.name}
              </a>{" "}
              /{" "}
              <a
                href={g.imageCredit.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="underline"
              >
                Unsplash
              </a>
            </figcaption>
          )}
        </figure>
      )}

      {g.passageContent && (
        <RichText
          className="mb-4"
          text={numberBlanks(
            g.passageContent,
            g.questions.map((q) => q.n),
          )}
        />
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
                    {qd.content.split(/-{4,}|_{4,}/).map((chunk, i, arr) => (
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
              </div>
            );
          })}
      </div>

      {/* Toggle Switches */}
      {!hideAssist && (
        <div className="mt-8 pt-4 border-t flex flex-wrap items-center gap-6">
          {g.passageTranslation && (
            <div className="flex items-center space-x-2">
              <Switch
                id="passage-trans"
                checked={showPassageTrans}
                onCheckedChange={setShowPassageTrans}
                disabled={!isGroupCompleted}
              />
              <label
                htmlFor="passage-trans"
                className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70 cursor-pointer"
              >
                Dịch bài đọc
              </label>
            </div>
          )}

          {g.transcript && (
            <div className="flex items-center space-x-2">
              <Switch
                id="passage-transcript"
                checked={showTranscript}
                onCheckedChange={setShowTranscript}
                disabled={!isGroupCompleted}
              />
              <label
                htmlFor="passage-transcript"
                className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70 cursor-pointer"
              >
                Hiển thị transcript
              </label>
            </div>
          )}
        </div>
      )}

      {/* Toggled Contents */}
      <div className="space-y-4 mt-4">
        {(showTranslation || (showPassageTrans && isGroupCompleted)) &&
          g.passageTranslation && (
            <div className="rounded-xl bg-muted/50 p-4 border border-border/50">
              <div className="text-sm font-semibold mb-2 text-primary">
                Bản dịch:
              </div>
              <RichText
                className="text-foreground/80"
                text={g.passageTranslation}
              />
            </div>
          )}

        {showTranscript && isGroupCompleted && g.transcript && (
          <div className="rounded-xl bg-muted/50 p-4 border border-border/50">
            <div className="text-sm font-semibold mb-2 text-primary">
              Transcript:
            </div>
            {/* Part 3: mỗi lượt nói một dòng "W: …" → in đậm người nói */}
            <RichText
              className="text-foreground/80"
              text={g.transcript.replace(/^([WM]\d?):/gm, "**$1:**")}
            />
          </div>
        )}
      </div>
    </div>
  );
}
