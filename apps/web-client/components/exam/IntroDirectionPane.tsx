import { Headphones, BookOpen, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { QuestionGroup } from "@/types/exam";
import { PART_DIRECTIONS } from "@/constants/exam";
import { AudioPlayerUI } from "./AudioPlayerUI";

export function IntroDirectionPane({
  phase,
  g,
  examInfo,
  playing,
  togglePlay,
  durationStr,
  timeRef,
  progressRef,
  currentAudioSrc,
  mode,
  onAudioEnded,
}: {
  phase: "main_intro" | "part_direction";
  g: QuestionGroup;
  examInfo?: any;
  playing: boolean;
  togglePlay: () => void;
  durationStr: string;
  timeRef: React.RefObject<HTMLSpanElement | null>;
  progressRef: React.RefObject<HTMLDivElement | null>;
  currentAudioSrc?: string;
  mode: string;
  onAudioEnded: () => void;
}) {
  const isIntro = phase === "main_intro";
  const title = isIntro
    ? "General Directions"
    : PART_DIRECTIONS[g.partCode]?.title || `${g.part} Directions`;
  const description = isIntro
    ? examInfo?.introText ||
      "This is the listening test. In the listening test, you will be asked to demonstrate how well you understand spoken English."
    : g.directionText || PART_DIRECTIONS[g.partCode]?.text;
  const Icon = isIntro ? Headphones : BookOpen;

  const audioTitle = isIntro ? "General Instructions" : `${g.part} Directions`;

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-1 items-center justify-center p-4">
      <div className="w-full rounded-2xl border bg-card p-8 text-center shadow-(--shadow-card)">
        {/* <div className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-full bg-primary/10">
          <Icon className="h-10 w-10 text-primary/80" />
        </div> */}
        <h2 className="mb-4 font-display text-2xl font-bold">{title}</h2>
        <p className="mx-auto mb-8 max-w-2xl text-muted-foreground leading-relaxed">
          {description}
        </p>

        {!isIntro && g.exampleImageUrl && (
          <div className="mx-auto mb-8 flex flex-col items-center">
            <img 
              src={g.exampleImageUrl} 
              alt="Example" 
              className="max-h-80 rounded-xl border shadow-sm object-contain"
            />
            {g.exampleExplanation && (
              <div className="mt-4 max-w-2xl w-full text-sm text-muted-foreground bg-muted/50 p-4 rounded-lg border border-border/50 text-left">
                {/* <span className="font-semibold text-primary block mb-1">Ví dụ:</span> */}
                <span dangerouslySetInnerHTML={{ __html: g.exampleExplanation }} />
              </div>
            )}
          </div>
        )}

        {currentAudioSrc && mode !== "exam" && (
          <div className="mx-auto mb-8 max-w-md text-left">
            <AudioPlayerUI
              playing={playing}
              togglePlay={togglePlay}
              title={audioTitle}
              durationStr={durationStr}
              timeRef={timeRef}
              progressRef={progressRef}
              onAudioEnded={onAudioEnded}
              showSkipButton={false}
            />
          </div>
        )}

        <Button size="lg" onClick={onAudioEnded} className="w-full sm:w-auto">
          Bỏ qua hướng dẫn <ChevronRight className="ml-2 h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
