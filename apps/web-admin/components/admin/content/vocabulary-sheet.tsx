'use client';

import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { ReviewBadge } from '@/components/admin/status';
import type { ReviewStatus } from '@/lib/content';
import { AiTag, AudioButton, POS_OPTIONS, Vocabulary, topicName } from './vocabulary-table';

interface VocabularySheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  item: Vocabulary | null;
}

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-lg border bg-card px-3 py-2">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="truncate text-sm font-medium">{children}</span>
    </div>
  );
}

export function VocabularySheet({ open, onOpenChange, item }: VocabularySheetProps) {
  if (!item) return null;

  const status = (item.reviewStatus || 'pending').toLowerCase() as ReviewStatus;
  const pos = item.partOfSpeech || item.pos;
  const posLabel = POS_OPTIONS.find((p) => p.value === pos)?.label ?? pos;
  const example = item.exampleSentence || item.example;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 overflow-y-auto p-0 sm:max-w-md">
        <SheetHeader className="border-b px-5 py-4">
          <SheetTitle className="flex items-center gap-2 font-display text-2xl font-bold">
            {item.word}
            <AudioButton url={item.audioUrl} />
            {item.isAiGenerated && <AiTag />}
          </SheetTitle>
          <SheetDescription className="flex items-center gap-3">
            <span>
              {item.pronunciationVariants?.us || item.pronunciationVariants?.uk
                ? [
                    item.pronunciationVariants.us && `US ${item.pronunciationVariants.us}`,
                    item.pronunciationVariants.uk && `UK ${item.pronunciationVariants.uk}`,
                  ]
                    .filter(Boolean)
                    .join(' · ')
                : item.pronunciation || '—'}
            </span>
            <ReviewBadge status={status} />
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-col gap-4 p-5">
          <div className="grid grid-cols-3 gap-2">
            <Info label="Loại từ">{posLabel || '—'}</Info>
            <Info label="Cấp độ">{item.difficulty || '—'}</Info>
            <Info label="Chủ đề">{topicName(item) || '—'}</Info>
          </div>

          <section className="flex flex-col gap-1">
            <h4 className="text-xs font-semibold text-muted-foreground">Nghĩa tiếng Việt</h4>
            <p className="font-medium">{item.meaningVi || '—'}</p>
          </section>
          {item.meaningEn && (
            <section className="flex flex-col gap-1">
              <h4 className="text-xs font-semibold text-muted-foreground">Nghĩa tiếng Anh</h4>
              <p>{item.meaningEn}</p>
            </section>
          )}
          <section className="flex flex-col gap-1">
            <h4 className="text-xs font-semibold text-muted-foreground">Ví dụ</h4>
            <p className="italic">{example || '—'}</p>
            {item.exampleTranslation && <p className="text-sm text-muted-foreground">{item.exampleTranslation}</p>}
          </section>

          {(
            [
              ['Họ từ', item.wordFamily, 'secondary'],
              ['Đồng nghĩa', item.synonyms, 'outline'],
              ['Trái nghĩa', item.antonyms, 'outline'],
            ] as const
          ).map(([label, list]) =>
            list?.length ? (
              <section key={label} className="flex flex-col gap-1.5">
                <h4 className="text-xs font-semibold text-muted-foreground">{label}</h4>
                <div className="flex flex-wrap gap-1.5">
                  {list.map((w) => (
                    <span key={w.word} className="rounded-md border px-2 py-0.5 text-sm">
                      <b className="font-medium">{w.word}</b>
                      {w.partOfSpeech && <span className="text-muted-foreground"> ({w.partOfSpeech})</span>}
                      {w.meaningVi && <span className="text-muted-foreground"> · {w.meaningVi}</span>}
                    </span>
                  ))}
                </div>
              </section>
            ) : null,
          )}
          {!!item.collocations?.length && (
            <section className="flex flex-col gap-1.5">
              <h4 className="text-xs font-semibold text-muted-foreground">Cụm từ hay đi kèm</h4>
              <ul className="flex flex-col gap-0.5 text-sm">
                {item.collocations.map((c) => (
                  <li key={c.phrase}>
                    <b className="font-medium">{c.phrase}</b>
                    {c.meaningVi && <span className="text-muted-foreground"> · {c.meaningVi}</span>}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {item.createdAt && (
            <p className="border-t pt-3 text-xs text-muted-foreground">
              Tạo ngày {new Date(item.createdAt).toLocaleDateString('vi-VN')}
            </p>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
