import React from "react";
import { X, Volume2, CheckCircle2, Sparkles, ListTree } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface PreviewModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  data: any | null;
  type: "question" | "passage" | null;
}

export function QuestionPreviewModal({
  open,
  onOpenChange,
  data,
  type,
}: PreviewModalProps) {
  if (!data) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="sm:max-w-3xl p-0 overflow-hidden bg-slate-50 flex flex-col max-h-[90vh]"
      >
        <DialogHeader className="px-6 py-4 bg-white border-b border-slate-100 flex flex-row items-center justify-between shrink-0">
          <div>
            <DialogTitle className="text-lg font-bold text-slate-800">
              {type === "passage" ? "Chi tiết Passage" : "Chi tiết Câu hỏi"}
            </DialogTitle>
            <p className="text-sm text-slate-500 mt-0.5">
              ID:{" "}
              <span className="font-mono">
                {type === "passage" ? data.passage?.id || data.id : data.id}
              </span>
            </p>
          </div>
          <button
            onClick={() => onOpenChange(false)}
            className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-full transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </DialogHeader>

        <div className="p-6 flex-1 overflow-y-auto space-y-6">
          {type === "passage" && (
            <PassagePreview
              passage={data.passage || data}
              questions={data.questions || []}
            />
          )}
          {type === "question" && <QuestionPreview q={data} />}
        </div>
      </DialogContent>
    </Dialog>
  );
}

const parseMarkdown = (text: string) => {
  if (!text) return "";
  return text
    .replace(/&nbsp;/g, " ") // Fix for rich text editor non-breaking spaces
    .replace(
      /!\[([^\]]*)\]\(([^)]+)\)/g,
      '<img src="$2" alt="$1" style="max-height: 250px; width: auto; object-fit: contain; margin: 10px 0; border-radius: 6px;" />',
    )
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\n/g, "<br />");
};

function formatExplanationHTML(text: string | null | undefined): string {
  if (!text) return "";
  let html = text;
  // Parse bold markdown
  html = html.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  html = html.replace(
    /([^\n>])\s*([•*])\s+/g,
    '$1<br/><br/><span class="text-[#8B5CF6] font-bold mr-1">•</span> ',
  );
  html = html.replace(
    /^([•*])\s+/g,
    '<span class="text-[#8B5CF6] font-bold mr-1">•</span> ',
  );
  html = html.replace(/\((A|B|C|D)\)/g, "<strong>($1)</strong>");
  return html;
}

function PassagePreview({
  passage,
  questions,
}: {
  passage: any;
  questions?: any[];
}) {
  return (
    <div className="space-y-4">
      {passage.title && (
        <h3 className="text-[15px] font-bold text-slate-800">
          {passage.title}
        </h3>
      )}

      {passage.imageUrl && (
        <div className="bg-white p-2 border border-slate-200 rounded-lg inline-block">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={passage.imageUrl}
            alt="Passage context"
            className="max-w-full max-h-[300px] object-contain rounded"
          />
        </div>
      )}

      {passage.audioUrl && (
        <div className="bg-white border border-slate-200 rounded-lg p-4 flex items-center gap-4">
          <div className="w-10 h-10 rounded-full bg-indigo-50 flex items-center justify-center shrink-0">
            <Volume2 className="w-5 h-5 text-indigo-600" />
          </div>
          <audio controls className="w-full h-10">
            <source src={passage.audioUrl} />
          </audio>
        </div>
      )}

      {passage.content && (
        <div
          className="prose prose-sm max-w-none text-slate-700 bg-white p-5 border border-slate-200 rounded-lg shadow-sm break-words break-all"
          dangerouslySetInnerHTML={{ __html: parseMarkdown(passage.content) }}
        />
      )}

      {passage.script && (
        <div className="bg-amber-50/50 border border-amber-100 p-4 rounded-lg">
          <h4 className="text-xs font-bold uppercase text-amber-800 mb-2">
            Transcript / Script
          </h4>
          <div
            className="prose prose-sm max-w-none text-slate-700 break-words break-all"
            dangerouslySetInnerHTML={{ __html: passage.script }}
          />
        </div>
      )}

      {questions && questions.length > 0 && (
        <div className="mt-8 pt-8 border-t border-slate-200">
          <h3 className="text-sm font-bold text-slate-800 uppercase mb-6 flex items-center gap-2">
            <span className="bg-indigo-100 text-indigo-700 px-2 py-1 rounded">
              Danh sách câu hỏi
            </span>
            <span className="text-slate-400 font-medium">
              ({questions.length} câu)
            </span>
          </h3>
          <div className="space-y-8">
            {questions.map((q: any, idx: number) => (
              <div key={q.id} className="relative">
                <div className="absolute -left-3 top-0 bottom-0 w-1 bg-slate-100 rounded-full" />
                <div className="pl-4">
                  <h4 className="text-xs font-bold text-slate-500 mb-4">
                    CÂU HỎI {idx + 1}
                  </h4>
                  <QuestionPreview q={q} hidePassage={true} />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function QuestionPreview({
  q,
  hidePassage = false,
}: {
  q: any;
  hidePassage?: boolean;
}) {
  return (
    <div className="space-y-6">
      {/* If question has its own passage (e.g. we previewed a child question directly) */}
      {!hidePassage && q.passage && (
        <div className="mb-6 opacity-80">
          <div className="flex items-center gap-2 mb-3">
            <div className="h-px flex-1 bg-slate-200" />
            <span className="text-[11px] uppercase font-bold text-slate-400 tracking-wider">
              Context (Passage)
            </span>
            <div className="h-px flex-1 bg-slate-200" />
          </div>
          <PassagePreview passage={q.passage} />
          <div className="h-px w-full bg-slate-200 mt-6" />
        </div>
      )}

      {/* Audio / Image specifically for the question */}
      {q.imageUrl && q.imageUrl !== q.passage?.imageUrl && (
        <div className="bg-white p-2 border border-slate-200 rounded-lg inline-block">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={q.imageUrl}
            alt="Question context"
            className="max-w-full max-h-[300px] object-contain rounded"
          />
        </div>
      )}

      {q.audioUrl && q.audioUrl !== q.passage?.audioUrl && (
        <div className="bg-white border border-slate-200 rounded-lg p-4 flex items-center gap-4">
          <div className="w-10 h-10 rounded-full bg-indigo-50 flex items-center justify-center shrink-0">
            <Volume2 className="w-5 h-5 text-indigo-600" />
          </div>
          <audio controls className="w-full h-10">
            <source src={q.audioUrl} />
          </audio>
        </div>
      )}

      {/* Question Stem/Content */}
      <div>
        <h4 className="text-[11px] font-bold uppercase text-slate-500 mb-2 tracking-wider">
          Câu hỏi
        </h4>
        <div
          className="text-[15px] font-medium text-slate-900 bg-white p-4 border border-slate-200 rounded-lg shadow-sm break-words break-all"
          dangerouslySetInnerHTML={{
            __html: parseMarkdown(
              q.content || q.stem || "(Không có nội dung text)",
            ),
          }}
        />
      </div>

      {q.translation && (
        <div className="mt-3 bg-[#F0FDF4] border border-[#BBF7D0] rounded-xl p-4">
          <p className="text-[13px] font-bold text-[#16A34A] mb-3 flex items-center gap-1.5">
            <ListTree className="h-4 w-4" />
            Dịch nghĩa
          </p>
          <div
            className="prose prose-sm max-w-full overflow-hidden text-[#166534] text-[13px] leading-relaxed whitespace-pre-line break-words [&>p]:mb-0"
            dangerouslySetInnerHTML={{
              __html: formatExplanationHTML(parseMarkdown(q.translation)),
            }}
          />
        </div>
      )}

      {/* Choices */}
      {q.choices && q.choices.length > 0 && (
        <div>
          <h4 className="text-[11px] font-bold uppercase text-slate-500 mb-2 tracking-wider">
            Đáp án
          </h4>
          <div className="grid gap-2.5">
            {q.choices.map((c: any) => {
              const isCorrect = c.isCorrect === true; // explicitly checking true in case undefined
              return (
                <div
                  key={c.id}
                  className={`flex items-start gap-3 p-3 rounded-lg border ${
                    isCorrect
                      ? "bg-emerald-50 border-emerald-200 shadow-sm"
                      : "bg-white border-slate-200"
                  }`}
                >
                  <div
                    className={`w-6 h-6 shrink-0 rounded-full flex items-center justify-center text-[12px] font-bold mt-0.5 ${
                      isCorrect
                        ? "bg-emerald-500 text-white"
                        : "bg-slate-100 text-slate-500"
                    }`}
                  >
                    {c.label}
                  </div>
                  <div className="flex-1 pt-0.5">
                    <div
                      className={`text-[14px] ${isCorrect ? "text-emerald-900 font-medium" : "text-slate-700"} break-words break-all`}
                      dangerouslySetInnerHTML={{
                        __html: parseMarkdown(c.content),
                      }}
                    />
                  </div>
                  {isCorrect && (
                    <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Explanation */}
      {q.explanation && (
        <div className="mt-4 bg-[#F8F5FF] border border-[#E9D5FF] rounded-xl p-4">
          <p className="text-[13px] font-bold text-[#8B5CF6] mb-3 flex items-center gap-1.5">
            <Sparkles className="h-4 w-4" />
            Giải thích chi tiết
          </p>
          <div
            className="prose prose-sm max-w-full overflow-hidden text-[#4C1D95] text-[13px] leading-relaxed break-words whitespace-pre-line [&>p]:mb-0"
            dangerouslySetInnerHTML={{
              __html: formatExplanationHTML(parseMarkdown(q.explanation)),
            }}
          />
        </div>
      )}
    </div>
  );
}
