import React from 'react';
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from '@/components/ui/pagination';
import { Button } from '@/components/ui/button';

interface AdminPaginationProps {
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  compact?: boolean;
}

export function AdminPagination({ page, totalPages, onPageChange, compact = false }: AdminPaginationProps) {
  const safeTotalPages = Math.max(1, totalPages || 1);
  const safePage = Math.min(Math.max(1, page), safeTotalPages);

  if (safeTotalPages <= 1) return null;

  if (compact) {
    return (
      <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border bg-card px-2 py-1.5 text-xs">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
          className="h-7 px-2 text-xs"
        >
          Trước
        </Button>
        <span className="shrink-0 font-medium text-muted-foreground">Trang {safePage}/{safeTotalPages}</span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={safePage >= safeTotalPages}
          onClick={() => onPageChange(safePage + 1)}
          className="h-7 px-2 text-xs"
        >
          Sau
        </Button>
      </div>
    );
  }

  const pages: Array<number | 'ellipsis'> = [];
  for (let i = 1; i <= safeTotalPages; i++) {
    if (i === 1 || i === safeTotalPages || (i >= safePage - 1 && i <= safePage + 1)) {
      pages.push(i);
    } else if (i === safePage - 2 || i === safePage + 2) {
      pages.push('ellipsis');
    }
  }

  const displayPages = pages.filter((p, idx, arr) => p !== 'ellipsis' || arr[idx - 1] !== 'ellipsis');

  return (
    <Pagination className="mt-2">
      <PaginationContent>
        <PaginationItem>
          <PaginationPrevious
            href="#"
            text="Trước"
            aria-label="Trang trước"
            onClick={(e) => { e.preventDefault(); if (safePage > 1) onPageChange(safePage - 1); }}
            className={safePage <= 1 ? 'pointer-events-none opacity-50' : 'cursor-pointer'}
          />
        </PaginationItem>

        {displayPages.map((p, idx) => (
          <PaginationItem key={`${p}-${idx}`}>
            {p === 'ellipsis' ? (
              <PaginationEllipsis />
            ) : (
              <PaginationLink
                href="#"
                isActive={p === safePage}
                onClick={(e) => { e.preventDefault(); onPageChange(p); }}
                className="cursor-pointer"
              >
                {p}
              </PaginationLink>
            )}
          </PaginationItem>
        ))}

        <PaginationItem>
          <PaginationNext
            href="#"
            text="Sau"
            aria-label="Trang sau"
            onClick={(e) => { e.preventDefault(); if (safePage < safeTotalPages) onPageChange(safePage + 1); }}
            className={safePage >= safeTotalPages ? 'pointer-events-none opacity-50' : 'cursor-pointer'}
          />
        </PaginationItem>
      </PaginationContent>
    </Pagination>
  );
}