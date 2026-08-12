import React from 'react';
import { Badge } from '@/components/ui/badge';
import { Headphones, BookOpen, Pencil, Mic } from 'lucide-react';

export function ReviewStatusBadge({ status }: { status?: string }) {
  if (!status) return <span className="text-slate-400 text-sm">-</span>;
  
  const statusStr = status.toLowerCase();
  
  let variant: "success" | "warning" | "danger" | "neutral" = "neutral";
  if (statusStr === 'approved') variant = "success";
  else if (statusStr === 'pending') variant = "warning";
  else if (statusStr === 'rejected') variant = "danger";

  return <Badge variant={variant} className="capitalize">{status}</Badge>;
}

export function DifficultyBadge({ value }: { value?: string }) {
  if (!value) return <span className="text-slate-400 text-sm">-</span>;
  
  const diffStr = value.toLowerCase();
  
  let variant: "success" | "warning" | "danger" | "neutral" = "neutral";
  if (diffStr === 'easy') variant = "success";
  else if (diffStr === 'medium') variant = "warning";
  else if (diffStr === 'hard') variant = "danger";

  return <Badge variant={variant} className="capitalize">{value}</Badge>;
}

export function TestStatusBadge({ status }: { status?: string }) {
  if (!status) return <span className="text-slate-400 text-sm">-</span>;
  
  const statusStr = status.toLowerCase();
  
  let variant: "success" | "warning" | "danger" | "neutral" = "neutral";
  if (statusStr === 'published') variant = "success";
  else if (statusStr === 'archived') variant = "danger";
  else if (statusStr === 'draft') variant = "neutral";

  return <Badge variant={variant} className="capitalize">{status}</Badge>;
}

/**
 * SkillBadge — extensible cho mọi kỳ thi (TOEIC, IELTS, HSK, JLPT...).
 * Dùng `part.skill` từ DB, không hardcode số part.
 */
export function SkillBadge({ skill }: { skill?: string }) {
  if (!skill) return null;
  const s = skill.toLowerCase();
  type SkillConfig = { icon: React.ReactNode; cls: string };
  const MAP: Record<string, SkillConfig> = {
    listening: { icon: <Headphones className="h-3 w-3" />, cls: 'bg-blue-50 text-blue-700 border-blue-200' },
    reading:   { icon: <BookOpen className="h-3 w-3" />,   cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
    writing:   { icon: <Pencil className="h-3 w-3" />,     cls: 'bg-violet-50 text-violet-700 border-violet-200' },
    speaking:  { icon: <Mic className="h-3 w-3" />,        cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  };
  const c = MAP[s] ?? { icon: null, cls: 'bg-slate-50 text-slate-600 border-slate-200' };
  return (
    <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold border whitespace-nowrap ${c.cls}`}>
      {c.icon} {skill.charAt(0).toUpperCase() + skill.slice(1)}
    </span>
  );
}

/**
 * PartBadge — hiển thị part.name đầy đủ kèm skill badge.
 * Không hardcode số part, hoạt động với TOEIC/IELTS/HSK/...
 */
export function PartBadge({
  part,
}: {
  part?: { name?: string; code?: string; skill?: string } | null;
}) {
  if (!part) return <span className="text-slate-400 text-xs">—</span>;
  return (
    <div className="flex items-center gap-1 flex-wrap">
      <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-100 whitespace-nowrap">
        {part.name || part.code || '—'}
      </span>
      {part.skill && <SkillBadge skill={part.skill} />}
    </div>
  );
}
