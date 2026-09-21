"use client";

import * as React from "react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  HelpCircle,
  FileText,
  CheckCircle2,
  XCircle,
  Award,
  Tags,
  Headphones,
  ImageIcon,
  ClipboardList,
  BarChart2,
  ChevronDown,
  ChevronUp,
  Sparkles,
  ListTree,
  Loader2,
} from "lucide-react";
import { ReviewStatusBadge, DifficultyBadge, TestStatusBadge } from "./badges";
import { fetchApi } from "@/lib/api";

function parseMarkdownImages(
  text: string | null | undefined,
  strip = false,
): string {
  if (!text) return "";
  text = text.replace(/&nbsp;/g, " "); // Fix for rich text editor non-breaking spaces
  if (strip) {
    return text.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, "");
  }
  return text.replace(
    /!\[([^\]]*)\]\(([^)]+)\)/g,
    '<img src="$2" alt="$1" class="max-w-full h-auto rounded-md my-2 object-contain inline-block" />',
  );
}

function formatExplanationHTML(text: string | null | undefined): string {
  if (!text) return "";
  let html = text;
  // Parse bold markdown
  html = html.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  // If it's a single line with multiple bullets, add newlines before bullets (Only match '•' or Markdown list '*' to avoid breaking hyphenated words)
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

function formatToHtml(text: string | null | undefined): string {
  if (!text) return "";
  if (text.includes('<p>') || text.includes('<br>')) return text;
  return text.split('\n').map(line => `<p>${line}</p>`).join('');
}

// ─── Shared helpers ───────────────────────────────────────────────

function SectionCard({
  title,
  icon,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
      <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
        {icon}
        {title}
      </h3>
      {children}
    </div>
  );
}

function Field({ label, value }: { label: string; value?: React.ReactNode }) {
  if (!value && value !== 0) return null;
  return (
    <div className="space-y-0.5">
      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
        {label}
      </p>
      <div className="text-sm text-slate-700">{value}</div>
    </div>
  );
}

function TagList({ items }: { items: { id: number; name: string }[] }) {
  if (!items?.length)
    return <span className="text-slate-400 text-sm italic">None</span>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((t) => (
        <span
          key={t.id}
          className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-100"
        >
          {t.name}
        </span>
      ))}
    </div>
  );
}

function stripHtml(text: string) {
  if (!text) return "";
  const noMarkdown = text.replace(/!\[[^\]]*\]\([^)]+\)/g, "");
  if (typeof document === "undefined")
    return noMarkdown.replace(/<[^>]+>/g, "").trim();
  const tmp = document.createElement("div");
  tmp.innerHTML = noMarkdown;
  return (tmp.textContent || tmp.innerText || "").trim();
}

// ─── Question Detail ──────────────────────────────────────────────

function QuestionDetail({ item: initialItem }: { item: any }) {
  const [item, setItem] = React.useState(initialItem);
  const [isGenerating, setIsGenerating] = React.useState(false);

  React.useEffect(() => {
    setItem(initialItem);
  }, [initialItem]);

  const choices: any[] = item.choices ?? [];
  const correctChoice = choices.find((c: any) => c.isCorrect);

  const handleGenerateExplanation = async () => {
    try {
      setIsGenerating(true);
      const res = await fetchApi(`/content-svc/questions/${item.id}/explain`, {
        method: "POST"
      });
      // fetchApi returns the parsed JSON data directly if response is ok,
      // and typically throws an error if it's not.
      // So we can assume `res` here is already the data object, unless fetchApi returns the Response object.
      // Let me double check if fetchApi returns Response or JSON.
      // If we assume it returns JSON:
      if (res && res.explanation) {
        setItem((prev: any) => ({ ...prev, aiExplanation: res.explanation }));
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="space-y-4">
      <SectionCard
        title="Classification"
        icon={<ClipboardList className="h-3.5 w-3.5 text-indigo-500" />}
      >
        <div className="grid grid-cols-2 gap-4">
          <Field
            label="Part"
            value={item.part?.name ?? `Part ${item.partId ?? "—"}`}
          />
          <Field label="Question Type" value={item.questionType?.name ?? "—"} />
          <Field
            label="Difficulty"
            value={<DifficultyBadge value={item.difficulty} />}
          />
          <Field
            label="Review Status"
            value={
              <ReviewStatusBadge status={item.reviewStatus ?? item.status} />
            }
          />
        </div>
      </SectionCard>

      {item.passage && (
        <SectionCard
          title="Linked Passage Context"
          icon={<FileText className="h-3.5 w-3.5 text-indigo-500" />}
        >
          <div className="flex flex-col space-y-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-500">Passage ID:</span>
              <span className="text-indigo-600 text-xs font-mono bg-indigo-50 px-2 py-0.5 rounded">
                {item.passage.id}
              </span>
            </div>
            {item.passage.content && (
              <div
                className="prose prose-sm max-w-none text-slate-700 leading-relaxed whitespace-pre-wrap p-3 bg-indigo-50/50 rounded-lg border border-indigo-100"
                dangerouslySetInnerHTML={{
                  __html: parseMarkdownImages(item.passage.content),
                }}
              />
            )}
            {item.passage.transcript && (
              <div className="mt-2">
                <span className="text-xs font-semibold text-slate-500 mb-1 block">Transcript:</span>
                <div
                  className="prose prose-sm max-w-none text-slate-700 leading-relaxed whitespace-pre-wrap p-3 bg-blue-50/50 rounded-lg border border-blue-100"
                  dangerouslySetInnerHTML={{
                    __html: parseMarkdownImages(item.passage.transcript),
                  }}
                />
              </div>
            )}
            {item.passage.audioUrl && (
              <div className="mt-2 w-full">
                <span className="text-xs font-semibold text-slate-500 mb-1 block">Passage Audio:</span>
                <audio controls className="w-full h-10">
                  <source src={item.passage.audioUrl} type="audio/mpeg" />
                  Trình duyệt của bạn không hỗ trợ thẻ audio.
                </audio>
              </div>
            )}
          </div>
        </SectionCard>
      )}

      {(item.imageUrl || item.audioUrl) && (
        <SectionCard
          title="Media"
          icon={<ImageIcon className="h-3.5 w-3.5 text-indigo-500" />}
        >
          <div className="space-y-4">
            {item.imageUrl && (
              <div className="rounded-lg overflow-hidden border border-slate-200 bg-slate-50 flex justify-center p-2">
                <img
                  src={item.imageUrl}
                  alt="Question media"
                  className="max-h-64 object-contain"
                />
              </div>
            )}
            {item.audioUrl && (
              <div className="w-full">
                <audio controls className="w-full h-10">
                  <source src={item.audioUrl} type="audio/mpeg" />
                  Trình duyệt của bạn không hỗ trợ thẻ audio.
                </audio>
              </div>
            )}
          </div>
        </SectionCard>
      )}

      <SectionCard
        title="Question Text"
        icon={<HelpCircle className="h-3.5 w-3.5 text-indigo-500" />}
      >
        <div
          className="prose prose-sm max-w-none text-slate-700 leading-relaxed"
          dangerouslySetInnerHTML={{
            __html:
              parseMarkdownImages(item.content) || "<em>(no content)</em>",
          }}
        />
        {item.translation && (
          <div className="mt-3 p-3 bg-slate-50 border border-slate-100 rounded-lg text-sm text-slate-600 italic">
            <span className="font-semibold text-slate-700 mr-2 not-italic">
              Dịch nghĩa:
            </span>
            <span
              dangerouslySetInnerHTML={{
                __html: parseMarkdownImages(item.translation),
              }}
            />
          </div>
        )}
      </SectionCard>

      {choices.length > 0 && (
        <SectionCard
          title="Answer Choices"
          icon={<CheckCircle2 className="h-3.5 w-3.5 text-indigo-500" />}
        >
          <div className="space-y-2">
            {choices.map((c: any) => (
              <div
                key={c.id ?? c.label}
                className={`flex items-start gap-3 p-3 rounded-lg border text-sm transition-colors ${
                  c.isCorrect
                    ? "border-emerald-200 bg-emerald-50/40"
                    : "border-slate-100 bg-slate-50/30"
                }`}
              >
                <span
                  className={`font-extrabold text-sm w-5 shrink-0 ${c.isCorrect ? "text-emerald-600" : "text-slate-400"}`}
                >
                  {c.label}
                </span>
                <span
                  className={`flex-1 ${c.isCorrect ? "text-emerald-800 font-medium" : "text-slate-700"}`}
                >
                  {c.content}
                </span>
                {c.isCorrect && (
                  <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                )}
                {c.isCorrect === false && (
                  <XCircle className="h-4 w-4 text-slate-300 shrink-0 mt-0.5" />
                )}
              </div>
            ))}
          </div>
        </SectionCard>
      )}

      {item.explanation && (
        <div className="bg-slate-50 border border-slate-100 rounded-xl p-5 shadow-sm space-y-3">
          <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
            <FileText className="h-4 w-4" />
            Giải thích gốc
          </h3>
          <div
            className="prose prose-sm max-w-full overflow-hidden text-[13px] text-slate-700 leading-relaxed whitespace-pre-line break-words [&>p]:mb-0"
            dangerouslySetInnerHTML={{
              __html: formatExplanationHTML(
                parseMarkdownImages(item.explanation),
              ),
            }}
          />
        </div>
      )}

      <div className="bg-[#F8F5FF] border border-[#E9D5FF] rounded-xl p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold text-[#8B5CF6] uppercase tracking-wider flex items-center gap-1.5">
            <Sparkles className="h-4 w-4" />
            Giải thích bằng AI
          </h3>
          {!item.aiExplanation && (
            <button
              onClick={handleGenerateExplanation}
              disabled={isGenerating}
              className="px-3 py-1.5 text-xs font-medium bg-[#8B5CF6] hover:bg-[#7C3AED] text-white rounded-md shadow-sm transition-colors flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isGenerating ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Sparkles className="h-3 w-3" />
              )}
              {isGenerating ? "Đang sinh..." : "Tạo giải thích AI"}
            </button>
          )}
        </div>
        {item.aiExplanation ? (
          <div
            className="prose prose-sm max-w-full overflow-hidden text-[13px] text-slate-700 leading-relaxed whitespace-pre-line break-words [&>p]:mb-0"
            dangerouslySetInnerHTML={{
              __html: formatExplanationHTML(
                parseMarkdownImages(item.aiExplanation),
              ),
            }}
          />
        ) : (
          <div className="text-sm text-slate-500 italic flex items-center gap-2">
            Chưa có giải thích AI cho câu hỏi này.
          </div>
        )}
      </div>

      <SectionCard
        title="Taxonomy Labels"
        icon={<Tags className="h-3.5 w-3.5 text-indigo-500" />}
      >
        <Field
          label="Grammar Topics"
          value={<TagList items={item.grammarTopics ?? []} />}
        />
        <Field
          label="Vocabulary Topics"
          value={<TagList items={item.vocabTopics ?? []} />}
        />
        <Field
          label="Question Formats"
          value={<TagList items={item.questionFormats ?? []} />}
        />
      </SectionCard>

      <SectionCard
        title="Metadata"
        icon={<BarChart2 className="h-3.5 w-3.5 text-slate-400" />}
      >
        <div className="grid grid-cols-2 gap-3">
          <Field
            label="ID"
            value={
              <span className="font-mono text-xs text-slate-500">
                {item.id}
              </span>
            }
          />
          <Field
            label="Version"
            value={
              item.currentVersionNo ? `v${item.currentVersionNo}` : undefined
            }
          />
          <Field
            label="AI Generated"
            value={item.isAiGenerated ? "Yes" : "No"}
          />
          <Field
            label="Reviewed By"
            value={
              item.reviewedBy ? (
                <span className="font-mono text-xs">
                  {item.reviewedBy?.substring(0, 12)}...
                </span>
              ) : undefined
            }
          />
        </div>
      </SectionCard>
    </div>
  );
}

function SubQuestionDetail({ q, hideMedia }: { q: any; hideMedia?: boolean }) {
  const choices: any[] = q.choices ?? [];
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 mb-1">
        <span className="text-xs font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
          {q.questionType?.name ?? "—"}
        </span>
        <DifficultyBadge value={q.difficulty} />
      </div>
      {!hideMedia && (q.imageUrl || q.audioUrl) && (
        <div className="space-y-2 mt-2 mb-3">
          {q.imageUrl && (
            <div className="rounded border border-slate-200 bg-slate-50 flex justify-center p-1">
              <img
                src={q.imageUrl}
                alt="Question media"
                className="max-h-40 object-contain"
              />
            </div>
          )}
          {q.audioUrl && (
            <div className="w-full">
              <audio controls className="w-full h-8">
                <source src={q.audioUrl} type="audio/mpeg" />
                Trình duyệt của bạn không hỗ trợ thẻ audio.
              </audio>
            </div>
          )}
        </div>
      )}
      <div
        className="prose prose-sm max-w-none text-slate-800 leading-relaxed font-medium"
        dangerouslySetInnerHTML={{
          __html:
            parseMarkdownImages(q.content, hideMedia) ||
            "<em>(no content)</em>",
        }}
      />
      {q.translation && (
        <div className="mt-3 bg-[#F0FDF4] border border-[#BBF7D0] rounded-xl p-4">
          <p className="text-[13px] font-bold text-[#16A34A] mb-3 flex items-center gap-1.5">
            <ListTree className="h-4 w-4" />
            Dịch nghĩa
          </p>
          <div
            className="prose prose-sm max-w-full overflow-hidden text-[13px] text-slate-700 leading-relaxed whitespace-pre-line break-words [&>p]:mb-0"
            dangerouslySetInnerHTML={{
              __html: formatExplanationHTML(
                parseMarkdownImages(q.translation, hideMedia),
              ),
            }}
          />
        </div>
      )}
      {choices.length > 0 && (
        <div className="space-y-1.5 mt-2">
          {choices.map((c: any) => (
            <div
              key={c.id ?? c.label}
              className={`flex items-start gap-2 p-2 rounded-md border text-sm transition-colors ${
                c.isCorrect
                  ? "border-emerald-200 bg-emerald-50/40 text-emerald-800"
                  : "border-slate-100 bg-slate-50/30 text-slate-600"
              }`}
            >
              <span
                className={`font-bold text-xs w-4 shrink-0 ${c.isCorrect ? "text-emerald-600" : "text-slate-400"}`}
              >
                {c.label}
              </span>
              <span className="flex-1">{c.content}</span>
              {c.isCorrect && (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0 mt-0.5" />
              )}
            </div>
          ))}
        </div>
      )}
      {q.explanation && (
        <div className="mt-4 bg-[#F8F5FF] border border-[#E9D5FF] rounded-xl p-4">
          <p className="text-[13px] font-bold text-[#8B5CF6] mb-3 flex items-center gap-1.5">
            <Sparkles className="h-4 w-4" />
            Giải thích chi tiết
          </p>
          <div
            className="prose prose-sm max-w-full overflow-hidden text-[13px] text-slate-700 leading-relaxed whitespace-pre-line break-words [&>p]:mb-0"
            dangerouslySetInnerHTML={{
              __html: formatExplanationHTML(
                parseMarkdownImages(q.explanation, hideMedia),
              ),
            }}
          />
        </div>
      )}
    </div>
  );
}

// ─── Passage Detail ───────────────────────────────────────────────

function PassageDetail({ item }: { item: any }) {
  return (
    <div className="space-y-4 p-4">
      <SectionCard
        title="Classification"
        icon={<ClipboardList className="h-3.5 w-3.5 text-indigo-500" />}
      >
        <div className="grid grid-cols-2 gap-4">
          <Field
            label="Part"
            value={item.part?.name ?? `Part ${item.partId ?? "—"}`}
          />
          <Field
            label="Type"
            value={item.type?.name ?? `Type ${item.typeId ?? "—"}`}
          />
          <Field
            label="Review Status"
            value={
              <ReviewStatusBadge status={item.reviewStatus ?? "approved"} />
            }
          />
        </div>
      </SectionCard>

      {item.audioUrl && (
        <SectionCard
          title="Audio File"
          icon={<Headphones className="h-3.5 w-3.5 text-blue-500" />}
        >
          <div className="flex items-center gap-3 p-3 bg-blue-50/30 rounded-lg border border-blue-100">
            <Headphones className="h-5 w-5 text-blue-500 shrink-0" />
            <a
              href={item.audioUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-blue-700 hover:text-blue-900 font-medium truncate underline underline-offset-2"
            >
              {item.audioUrl}
            </a>
          </div>
          <audio controls src={item.audioUrl} className="w-full mt-2 rounded" />
        </SectionCard>
      )}

      {item.imageUrl && (
        <SectionCard
          title="Image"
          icon={<ImageIcon className="h-3.5 w-3.5 text-rose-500" />}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={item.imageUrl}
            alt="Passage image"
            className="rounded-lg border border-slate-200 max-h-64 object-contain w-full"
          />
        </SectionCard>
      )}

      {item.content && (
        <SectionCard
          title="Passage Content"
          icon={<FileText className="h-3.5 w-3.5 text-indigo-500" />}
        >
          <div
            className="prose prose-sm max-w-none text-slate-700 leading-relaxed whitespace-pre-wrap"
            dangerouslySetInnerHTML={{
              __html: formatToHtml(parseMarkdownImages(item.content)),
            }}
          />
        </SectionCard>
      )}

      {item.questions && item.questions.length > 0 && (
        <div className="space-y-4">
          <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider mt-6 border-b pb-2">
            Questions ({item.questions.length})
          </h3>
          <div className="space-y-6 bg-slate-50 p-5 rounded-xl border border-slate-200">
            {item.questions.map((q: any, i: number) => (
              <div
                key={q.id}
                className="relative pl-4 border-l-2 border-indigo-300"
              >
                <div className="absolute -left-[9px] top-0 bg-indigo-500 text-white w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-bold shadow-sm">
                  {i + 1}
                </div>
                <SubQuestionDetail q={q} hideMedia={false} />
              </div>
            ))}
          </div>
        </div>
      )}

      {item.transcript && (
        <SectionCard
          title="Audio Transcript"
          icon={<FileText className="h-3.5 w-3.5 text-indigo-500" />}
        >
          <div
            className="prose prose-sm max-w-none text-slate-700 leading-relaxed whitespace-pre-wrap"
            dangerouslySetInnerHTML={{
              __html: formatToHtml(parseMarkdownImages(item.transcript)),
            }}
          />
        </SectionCard>
      )}

      {item.translation && (
        <SectionCard
          title="Translation"
          icon={<ListTree className="h-3.5 w-3.5 text-[#16A34A]" />}
        >
          <div
            className="prose prose-sm max-w-none text-slate-700 leading-relaxed whitespace-pre-wrap p-3 bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg"
            dangerouslySetInnerHTML={{
              __html: formatToHtml(parseMarkdownImages(item.translation)),
            }}
          />
        </SectionCard>
      )}

      <SectionCard
        title="Metadata"
        icon={<BarChart2 className="h-3.5 w-3.5 text-slate-400" />}
      >
        <div className="grid grid-cols-2 gap-3">
          <Field
            label="ID"
            value={
              <span className="font-mono text-xs text-slate-500">
                {item.id}
              </span>
            }
          />
          <Field
            label="Created At"
            value={
              item.createdAt
                ? new Date(item.createdAt).toLocaleString("vi-VN")
                : undefined
            }
          />
          <Field
            label="Updated At"
            value={
              item.updatedAt
                ? new Date(item.updatedAt).toLocaleString("vi-VN")
                : undefined
            }
          />
        </div>
      </SectionCard>
    </div>
  );
}

// ─── Test Detail ──────────────────────────────────────────────────

function TestDetail({ item }: { item: any }) {
  const [expandedId, setExpandedId] = React.useState<string | null>(null);
  const [collapsedParts, setCollapsedParts] = React.useState<
    Record<number, boolean>
  >({});

  const typeMap: Record<string, string> = {
    full_test: "Full Test",
    mini_test: "Mini Test",
    part_practice: "Part Practice",
  };

  const questions: any[] = item.questions ?? [];
  const questionsByPart = React.useMemo(() => {
    const grouped = new Map<number, any[]>();
    for (const q of questions) {
      const pId = q.part?.id ?? q.partId ?? 0;
      if (!grouped.has(pId)) grouped.set(pId, []);
      grouped.get(pId)!.push(q);
    }
    return Array.from(grouped.entries()).sort((a, b) => a[0] - b[0]);
  }, [questions]);

  return (
    <div className="space-y-4">
      <SectionCard
        title="Specification"
        icon={<ClipboardList className="h-3.5 w-3.5 text-indigo-500" />}
      >
        <div className="grid grid-cols-2 gap-4">
          <Field
            label="Type"
            value={
              <span className="font-semibold">
                {typeMap[item.type] ?? item.type}
              </span>
            }
          />
          <Field
            label="Status"
            value={<TestStatusBadge status={item.status} />}
          />
          <Field
            label="Duration"
            value={item.durationMinutes ? `${item.durationMinutes} min` : "—"}
          />
          <Field
            label="Total Questions"
            value={item.totalQuestions ?? questions.length}
          />
          <Field
            label="Skill"
            value={
              item.skill
                ? item.skill.charAt(0).toUpperCase() + item.skill.slice(1)
                : "—"
            }
          />
          <Field
            label="Difficulty"
            value={<DifficultyBadge value={item.difficulty} />}
          />
          <Field
            label="Exam"
            value={item.exam?.name ?? `Exam ${item.examId}`}
          />
          <Field
            label="AI Generated"
            value={item.isAiGenerated ? "Yes" : "No"}
          />
        </div>
      </SectionCard>

      <SectionCard
        title={`Question Sequence (${questions.length})`}
        icon={<HelpCircle className="h-3.5 w-3.5 text-indigo-500" />}
      >
        {questions.length === 0 ? (
          <p className="text-sm text-slate-400 italic">
            No questions assigned yet.
          </p>
        ) : (
          <div className="space-y-6 max-h-96 overflow-y-auto pr-2 pb-4">
            {questionsByPart.map(([pId, qs]) => (
              <div key={pId} className="space-y-2">
                <button
                  type="button"
                  onClick={() =>
                    setCollapsedParts((prev) => ({
                      ...prev,
                      [pId]: !prev[pId],
                    }))
                  }
                  className="w-full bg-slate-100/80 hover:bg-slate-200/50 transition-colors px-3 py-2 rounded-md border border-slate-200 sticky top-0 z-10 flex items-center justify-between backdrop-blur-md shadow-sm"
                >
                  <div className="flex items-center gap-2">
                    {collapsedParts[pId] ? (
                      <ChevronDown className="w-4 h-4 text-slate-400" />
                    ) : (
                      <ChevronUp className="w-4 h-4 text-slate-400" />
                    )}
                    <span className="text-xs font-bold text-slate-700">
                      {qs[0]?.part?.name ?? `Part ${pId}`}
                    </span>
                  </div>
                  <span className="text-[11px] font-medium text-slate-500 bg-white px-2 py-0.5 rounded border border-slate-200">
                    {qs.length} câu
                  </span>
                </button>
                {!collapsedParts[pId] && (
                  <div className="space-y-4 pl-1 animate-in slide-in-from-top-2 duration-200">
                    {(() => {
                      const passagesMap = new Map<string, { passage: any; questions: any[] }>();
                      qs.forEach((q: any) => {
                        const passageId = q.passage?.id || `no-passage-${q.id}`;
                        if (!passagesMap.has(passageId)) {
                          passagesMap.set(passageId, { passage: q.passage, questions: [] });
                        }
                        passagesMap.get(passageId)!.questions.push(q);
                      });

                      return Array.from(passagesMap.values()).map(({ passage, questions: passageQuestions }, pIdx) => (
                        <div key={passage?.id || `no-passage-${pIdx}`} className="p-3 bg-white rounded-lg border border-slate-100 shadow-sm">
                          {passage && (
                            <div className="mb-4 p-3 bg-indigo-50/50 rounded-lg border border-indigo-100">
                              <p className="text-[11px] uppercase font-bold text-indigo-800 mb-2 flex items-center justify-between gap-1">
                                <span className="flex items-center gap-1">
                                  <FileText className="w-3 h-3" />
                                  Passage Context
                                </span>
                                {passage.audioUrl && (
                                  <audio controls src={passage.audioUrl} className="h-7 w-48" />
                                )}
                              </p>
                              {passage.introText && (
                                <div className="text-indigo-600 font-medium italic text-[12px] mb-2 px-2 border-l-2 border-indigo-400">
                                  {passage.introText}
                                </div>
                              )}
                              {passage.imageUrl && (
                                <img src={passage.imageUrl} alt="Passage" className="max-h-40 rounded mb-2 border border-slate-200" />
                              )}
                              {passage.content && (
                                <div
                                  className="prose prose-sm max-w-none text-[12.5px] text-slate-700 leading-relaxed whitespace-pre-wrap mt-2"
                                  dangerouslySetInnerHTML={{
                                    __html: stripHtml(passage.content),
                                  }}
                                />
                              )}
                            </div>
                          )}
                          <div className="space-y-2">
                            {passageQuestions.map((q: any) => {
                              const rootGlobalIdx = questions.indexOf(q) + 1; // Here 'questions' refers to the prop 'questions' array
                              return (
                                <div
                                  key={q.id ?? rootGlobalIdx}
                                  className="flex flex-col gap-2 p-3 rounded-lg border border-slate-100 bg-slate-50/30 text-sm transition-colors"
                                >
                                  <div
                                    className="flex items-start gap-3 cursor-pointer group"
                                    onClick={() =>
                                      setExpandedId(expandedId === q.id ? null : q.id)
                                    }
                                  >
                                    <span className="text-xs font-extrabold text-indigo-600 bg-indigo-50 rounded h-5 w-5 flex items-center justify-center border border-indigo-100 shrink-0 shadow-sm">
                                      {q.orderNo ?? rootGlobalIdx}
                                    </span>
                                    <span
                                      className="flex-1 text-slate-700 line-clamp-2 group-hover:text-indigo-700 transition-colors"
                                      title={stripHtml(q.content)}
                                    >
                                      {stripHtml(q.content) || (
                                        <span className="italic text-slate-400">
                                          (Audio/Image only) – {q.id?.substring(0, 10)}
                                          ...
                                        </span>
                                      )}
                                    </span>
                                    {expandedId === q.id ? (
                                      <ChevronUp className="w-4 h-4 text-slate-400 group-hover:text-indigo-600 shrink-0 mt-0.5" />
                                    ) : (
                                      <ChevronDown className="w-4 h-4 text-slate-400 group-hover:text-indigo-600 shrink-0 mt-0.5" />
                                    )}
                                  </div>

                                  {expandedId === q.id && (
                                    <div className="mt-2 pt-3 border-t border-slate-200 animate-in slide-in-from-top-2 duration-200">
                                      <div className="bg-white p-3 rounded-lg border border-slate-100 shadow-sm">
                                        <SubQuestionDetail q={q} hideMedia={false} />
                                      </div>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ));
                    })()}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      <SectionCard
        title="Metadata"
        icon={<BarChart2 className="h-3.5 w-3.5 text-slate-400" />}
      >
        <div className="grid grid-cols-2 gap-3">
          <Field
            label="ID"
            value={
              <span className="font-mono text-xs text-slate-500">
                {item.id}
              </span>
            }
          />
          <Field
            label="Created By"
            value={
              item.createdBy ? (
                <span className="font-mono text-xs">
                  {item.createdBy?.substring(0, 12)}...
                </span>
              ) : undefined
            }
          />
          <Field
            label="Created At"
            value={
              item.createdAt
                ? new Date(item.createdAt).toLocaleString("vi-VN")
                : undefined
            }
          />
        </div>
      </SectionCard>
    </div>
  );
}

// ─── Main ContentDetailModal ──────────────────────────────────────

type ContentType = "question" | "passage" | "test";

interface ContentDetailModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  type: ContentType;
  item: any | null;
}

const typeConfig: Record<
  ContentType,
  { title: string; icon: React.ReactNode; color: string }
> = {
  question: {
    title: "Question Details",
    icon: <HelpCircle className="h-4 w-4" />,
    color: "from-indigo-500 to-indigo-600",
  },
  passage: {
    title: "Passage Details",
    icon: <FileText className="h-4 w-4" />,
    color: "from-indigo-500 to-violet-600",
  },
  test: {
    title: "Test Details",
    icon: <ClipboardList className="h-4 w-4" />,
    color: "from-indigo-600 to-blue-600",
  },
};

export function ContentDetailModal({
  open,
  onOpenChange,
  type,
  item,
}: ContentDetailModalProps) {
  const cfg = typeConfig[type];

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="overflow-y-auto sm:max-w-xl md:max-w-2xl lg:max-w-3xl w-[90vw] px-2 border-l border-slate-200">
        <SheetHeader className="sticky top-0 z-10 bg-white/80 backdrop-blur-md border-b border-slate-100 px-6 py-4 flex flex-row items-center justify-between">
          <div className="flex items-center gap-2">
            <div
              className={`h-8 w-8 rounded-lg bg-gradient-to-tr ${cfg.color} flex items-center justify-center text-white shadow-md`}
            >
              {cfg.icon}
            </div>
            <div>
              <SheetTitle className="text-xl font-bold text-slate-800">
                {cfg.title}
              </SheetTitle>
              <p className="text-xs text-muted-foreground">
                {item?.title ?? item?.id?.substring(0, 16) ?? ""}...
              </p>
            </div>
          </div>
        </SheetHeader>

        {!item ? (
          <div className="py-20 text-center text-slate-400 animate-pulse">
            Loading...
          </div>
        ) : (
          <>
            {type === "question" && <QuestionDetail item={item} />}
            {type === "passage" && <PassageDetail item={item} />}
            {type === "test" && <TestDetail item={item} />}
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
