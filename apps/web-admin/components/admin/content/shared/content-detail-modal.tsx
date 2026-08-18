'use client';

import * as React from 'react';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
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
} from 'lucide-react';
import { ReviewStatusBadge, DifficultyBadge, TestStatusBadge } from './badges';

function parseMarkdownImages(text: string | null | undefined, strip = false): string {
  if (!text) return '';
  if (strip) {
    return text.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '');
  }
  return text.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '<img src="$2" alt="$1" class="max-w-full h-auto rounded-md my-2 object-contain inline-block" />');
}

// ─── Shared helpers ───────────────────────────────────────────────

function SectionCard({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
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
      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">{label}</p>
      <div className="text-sm text-slate-700">{value}</div>
    </div>
  );
}

function TagList({ items }: { items: { id: number; name: string }[] }) {
  if (!items?.length) return <span className="text-slate-400 text-sm italic">None</span>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((t) => (
        <span key={t.id} className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-100">
          {t.name}
        </span>
      ))}
    </div>
  );
}

// ─── Question Detail ──────────────────────────────────────────────

function QuestionDetail({ item }: { item: any }) {
  const choices: any[] = item.choices ?? [];
  const correctChoice = choices.find((c: any) => c.isCorrect);

  return (
    <div className="space-y-4">
      <SectionCard title="Classification" icon={<ClipboardList className="h-3.5 w-3.5 text-indigo-500" />}>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Part" value={item.part?.name ?? `Part ${item.partId ?? '—'}`} />
          <Field label="Question Type" value={item.questionType?.name ?? '—'} />
          <Field label="Difficulty" value={<DifficultyBadge value={item.difficulty} />} />
          <Field label="Review Status" value={<ReviewStatusBadge status={item.reviewStatus ?? item.status} />} />
        </div>
        {item.passage && (
          <Field
            label="Linked Passage"
            value={
              <span className="text-indigo-600 text-xs font-mono bg-indigo-50 px-2 py-0.5 rounded">
                {item.passage.id?.substring(0, 12)}...
              </span>
            }
          />
        )}
      </SectionCard>

      {(item.imageUrl || item.audioUrl) && (
        <SectionCard title="Media" icon={<ImageIcon className="h-3.5 w-3.5 text-indigo-500" />}>
          <div className="space-y-4">
            {item.imageUrl && (
              <div className="rounded-lg overflow-hidden border border-slate-200 bg-slate-50 flex justify-center p-2">
                <img src={item.imageUrl} alt="Question media" className="max-h-64 object-contain" />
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

      <SectionCard title="Question Text" icon={<HelpCircle className="h-3.5 w-3.5 text-indigo-500" />}>
        <div
          className="prose prose-sm max-w-none text-slate-700 leading-relaxed"
          dangerouslySetInnerHTML={{ __html: parseMarkdownImages(item.content) || '<em>(no content)</em>' }}
        />
        {item.translation && (
          <div className="mt-3 p-3 bg-slate-50 border border-slate-100 rounded-lg text-sm text-slate-600 italic">
            <span className="font-semibold text-slate-700 mr-2 not-italic">Dịch nghĩa:</span>
            <span dangerouslySetInnerHTML={{ __html: parseMarkdownImages(item.translation) }} />
          </div>
        )}
      </SectionCard>

      {choices.length > 0 && (
        <SectionCard title="Answer Choices" icon={<CheckCircle2 className="h-3.5 w-3.5 text-indigo-500" />}>
          <div className="space-y-2">
            {choices.map((c: any) => (
              <div
                key={c.id ?? c.label}
                className={`flex items-start gap-3 p-3 rounded-lg border text-sm transition-colors ${c.isCorrect
                  ? 'border-emerald-200 bg-emerald-50/40'
                  : 'border-slate-100 bg-slate-50/30'
                  }`}
              >
                <span className={`font-extrabold text-sm w-5 shrink-0 ${c.isCorrect ? 'text-emerald-600' : 'text-slate-400'}`}>
                  {c.label}
                </span>
                <span className={`flex-1 ${c.isCorrect ? 'text-emerald-800 font-medium' : 'text-slate-700'}`}>
                  {c.content}
                </span>
                {c.isCorrect && <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />}
                {c.isCorrect === false && <XCircle className="h-4 w-4 text-slate-300 shrink-0 mt-0.5" />}
              </div>
            ))}
          </div>
        </SectionCard>
      )}

      {item.explanation && (
        <SectionCard title="Explanation" icon={<Award className="h-3.5 w-3.5 text-indigo-500" />}>
          <div 
            className="prose prose-sm max-w-none text-sm text-slate-700 leading-relaxed" 
            dangerouslySetInnerHTML={{ __html: parseMarkdownImages(item.explanation) }} 
          />
        </SectionCard>
      )}

      <SectionCard title="Taxonomy Labels" icon={<Tags className="h-3.5 w-3.5 text-indigo-500" />}>
        <Field label="Grammar Topics" value={<TagList items={item.grammarTopics ?? []} />} />
        <Field label="Vocabulary Topics" value={<TagList items={item.vocabTopics ?? []} />} />
        <Field label="Question Formats" value={<TagList items={item.questionFormats ?? []} />} />
      </SectionCard>

      <SectionCard title="Metadata" icon={<BarChart2 className="h-3.5 w-3.5 text-slate-400" />}>
        <div className="grid grid-cols-2 gap-3">
          <Field label="ID" value={<span className="font-mono text-xs text-slate-500">{item.id}</span>} />
          <Field label="Version" value={item.currentVersionNo ? `v${item.currentVersionNo}` : undefined} />
          <Field label="AI Generated" value={item.isAiGenerated ? 'Yes' : 'No'} />
          <Field label="Reviewed By" value={item.reviewedBy ? <span className="font-mono text-xs">{item.reviewedBy?.substring(0, 12)}...</span> : undefined} />
        </div>
      </SectionCard>
    </div>
  );
}

function SubQuestionDetail({ q, hideMedia }: { q: any, hideMedia?: boolean }) {
  const choices: any[] = q.choices ?? [];
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 mb-1">
        <span className="text-xs font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded">{q.questionType?.name ?? '—'}</span>
        <DifficultyBadge value={q.difficulty} />
      </div>
      {!hideMedia && (q.imageUrl || q.audioUrl) && (
        <div className="space-y-2 mt-2 mb-3">
          {q.imageUrl && (
            <div className="rounded border border-slate-200 bg-slate-50 flex justify-center p-1">
              <img src={q.imageUrl} alt="Question media" className="max-h-40 object-contain" />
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
        dangerouslySetInnerHTML={{ __html: parseMarkdownImages(q.content, hideMedia) || '<em>(no content)</em>' }}
      />
      {q.translation && (
        <div className="mt-2 p-2 bg-slate-50 border border-slate-100 rounded-md text-xs text-slate-600 italic">
          <span className="font-semibold text-slate-700 mr-1 not-italic">Dịch nghĩa:</span>
          <span dangerouslySetInnerHTML={{ __html: parseMarkdownImages(q.translation, hideMedia) }} />
        </div>
      )}
      {choices.length > 0 && (
        <div className="space-y-1.5 mt-2">
          {choices.map((c: any) => (
            <div
              key={c.id ?? c.label}
              className={`flex items-start gap-2 p-2 rounded-md border text-sm transition-colors ${c.isCorrect
                ? 'border-emerald-200 bg-emerald-50/40 text-emerald-800'
                : 'border-slate-100 bg-slate-50/30 text-slate-600'
                }`}
            >
              <span className={`font-bold text-xs w-4 shrink-0 ${c.isCorrect ? 'text-emerald-600' : 'text-slate-400'}`}>
                {c.label}
              </span>
              <span className="flex-1">
                {c.content}
              </span>
              {c.isCorrect && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0 mt-0.5" />}
            </div>
          ))}
        </div>
      )}
      {q.explanation && (
        <div className="mt-2 bg-indigo-50/50 border border-indigo-100 rounded-md p-3">
          <p className="text-xs font-semibold text-indigo-800 mb-1 flex items-center gap-1">
            <Award className="h-3 w-3" />
            Explanation
          </p>
          <div 
            className="prose prose-sm max-w-none text-xs text-slate-700 leading-relaxed" 
            dangerouslySetInnerHTML={{ __html: parseMarkdownImages(q.explanation, hideMedia) }} 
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
      <SectionCard title="Classification" icon={<ClipboardList className="h-3.5 w-3.5 text-indigo-500" />}>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Part" value={item.part?.name ?? `Part ${item.partId ?? '—'}`} />
          <Field label="Type" value={item.type?.name ?? `Type ${item.typeId ?? '—'}`} />
        </div>
      </SectionCard>

      {item.audioUrl && (
        <SectionCard title="Audio File" icon={<Headphones className="h-3.5 w-3.5 text-blue-500" />}>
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
        <SectionCard title="Image" icon={<ImageIcon className="h-3.5 w-3.5 text-rose-500" />}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={item.imageUrl} alt="Passage image" className="rounded-lg border border-slate-200 max-h-64 object-contain w-full" />
        </SectionCard>
      )}

      {item.content && (
        <SectionCard title="Passage Content" icon={<FileText className="h-3.5 w-3.5 text-indigo-500" />}>
          <div
            className="prose prose-sm max-w-none text-slate-700 leading-relaxed"
            dangerouslySetInnerHTML={{ __html: parseMarkdownImages(item.content) }}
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
              <div key={q.id} className="relative pl-4 border-l-2 border-indigo-300">
                <div className="absolute -left-[9px] top-0 bg-indigo-500 text-white w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-bold shadow-sm">
                  {i + 1}
                </div>
                <SubQuestionDetail q={q} hideMedia={true} />
              </div>
            ))}
          </div>
        </div>
      )}

      {item.transcript && (
        <SectionCard title="Audio Transcript" icon={<FileText className="h-3.5 w-3.5 text-indigo-500" />}>
          <div
            className="prose prose-sm max-w-none text-slate-700 leading-relaxed"
            dangerouslySetInnerHTML={{ __html: parseMarkdownImages(item.transcript) }}
          />
        </SectionCard>
      )}

      <SectionCard title="Metadata" icon={<BarChart2 className="h-3.5 w-3.5 text-slate-400" />}>
        <div className="grid grid-cols-2 gap-3">
          <Field label="ID" value={<span className="font-mono text-xs text-slate-500">{item.id}</span>} />
          <Field label="Created At" value={item.createdAt ? new Date(item.createdAt).toLocaleString('vi-VN') : undefined} />
          <Field label="Updated At" value={item.updatedAt ? new Date(item.updatedAt).toLocaleString('vi-VN') : undefined} />
        </div>
      </SectionCard>
    </div>
  );
}

// ─── Test Detail ──────────────────────────────────────────────────

function TestDetail({ item }: { item: any }) {
  const typeMap: Record<string, string> = {
    full_test: 'Full Test',
    mini_test: 'Mini Test',
    part_practice: 'Part Practice',
  };

  const questions: any[] = item.questions ?? [];

  return (
    <div className="space-y-4">
      <SectionCard title="Specification" icon={<ClipboardList className="h-3.5 w-3.5 text-indigo-500" />}>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Type" value={<span className="font-semibold">{typeMap[item.type] ?? item.type}</span>} />
          <Field label="Status" value={<TestStatusBadge status={item.status} />} />
          <Field label="Duration" value={item.durationMinutes ? `${item.durationMinutes} min` : '—'} />
          <Field label="Total Questions" value={item.totalQuestions ?? questions.length} />
          <Field label="Exam" value={item.exam?.name ?? `Exam ${item.examId}`} />
          <Field label="AI Generated" value={item.isAiGenerated ? 'Yes' : 'No'} />
        </div>
      </SectionCard>

      <SectionCard title={`Question Sequence (${questions.length})`} icon={<HelpCircle className="h-3.5 w-3.5 text-indigo-500" />}>
        {questions.length === 0 ? (
          <p className="text-sm text-slate-400 italic">No questions assigned yet.</p>
        ) : (
          <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
            {questions.map((q: any, idx: number) => (
              <div key={q.id ?? idx} className="flex items-start gap-3 p-3 rounded-lg border border-slate-100 bg-slate-50/30 text-sm">
                <span className="text-xs font-extrabold text-indigo-600 bg-indigo-50 rounded h-5 w-5 flex items-center justify-center border border-indigo-100 shrink-0">
                  {q.orderNo ?? idx + 1}
                </span>
                <span className="flex-1 text-slate-700 line-clamp-2">
                  {q.content
                    ? q.content.replace(/<[^>]+>/g, '').substring(0, 100)
                    : <span className="italic text-slate-400">(Audio/No text) – {q.id?.substring(0, 10)}...</span>
                  }
                </span>
                <span className="shrink-0 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-indigo-50 text-indigo-600 border border-indigo-100">
                  {q.part?.name ?? `P${q.partId ?? '?'}`}
                </span>
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      <SectionCard title="Metadata" icon={<BarChart2 className="h-3.5 w-3.5 text-slate-400" />}>
        <div className="grid grid-cols-2 gap-3">
          <Field label="ID" value={<span className="font-mono text-xs text-slate-500">{item.id}</span>} />
          <Field label="Created By" value={item.createdBy ? <span className="font-mono text-xs">{item.createdBy?.substring(0, 12)}...</span> : undefined} />
          <Field label="Created At" value={item.createdAt ? new Date(item.createdAt).toLocaleString('vi-VN') : undefined} />
        </div>
      </SectionCard>
    </div>
  );
}

// ─── Main ContentDetailModal ──────────────────────────────────────

type ContentType = 'question' | 'passage' | 'test';

interface ContentDetailModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  type: ContentType;
  item: any | null;
}

const typeConfig: Record<ContentType, { title: string; icon: React.ReactNode; color: string }> = {
  question: {
    title: 'Question Details',
    icon: <HelpCircle className="h-4 w-4" />,
    color: 'from-indigo-500 to-indigo-600',
  },
  passage: {
    title: 'Passage Details',
    icon: <FileText className="h-4 w-4" />,
    color: 'from-indigo-500 to-violet-600',
  },
  test: {
    title: 'Test Details',
    icon: <ClipboardList className="h-4 w-4" />,
    color: 'from-indigo-600 to-blue-600',
  },
};

export function ContentDetailModal({ open, onOpenChange, type, item }: ContentDetailModalProps) {
  const cfg = typeConfig[type];

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="overflow-y-auto sm:max-w-xl md:max-w-2xl lg:max-w-3xl w-[90vw] p-0 border-l border-slate-200">
        <SheetHeader className="sticky top-0 z-10 bg-white/80 backdrop-blur-md border-b border-slate-100 px-6 py-4 flex flex-row items-center justify-between">
          <div className="flex items-center gap-2">
            <div className={`h-8 w-8 rounded-lg bg-gradient-to-tr ${cfg.color} flex items-center justify-center text-white shadow-md`}>
              {cfg.icon}
            </div>
            <div>
              <SheetTitle className="text-xl font-bold text-slate-800">{cfg.title}</SheetTitle>
              <p className="text-xs text-muted-foreground">
                {item?.title ?? item?.id?.substring(0, 16) ?? ''}...
              </p>
            </div>
          </div>
        </SheetHeader>

        {!item ? (
          <div className="py-20 text-center text-slate-400 animate-pulse">Loading...</div>
        ) : (
          <>
            {type === 'question' && <QuestionDetail item={item} />}
            {type === 'passage' && <PassageDetail item={item} />}
            {type === 'test' && <TestDetail item={item} />}
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
