import React from 'react';
import { Badge } from '@/components/ui/badge';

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
