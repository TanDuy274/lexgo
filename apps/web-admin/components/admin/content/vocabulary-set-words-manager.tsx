'use client';

import { useState, useEffect } from 'react';
import { fetchApi } from '@/lib/api';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ConfirmModal } from '@/components/admin/content/shared/confirm-modal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { FilterMenu } from '@/components/admin/filter-menu';
import { CheckCheck, Loader2, Plus, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useCurrentUser } from '@/lib/current-user';
import { can } from '@/lib/permissions';
import { SetStatus } from './vocabulary-set-form';
import { Vocabulary, WordCell, topicName } from './vocabulary-table';
import { languageLabel, languageOf } from './vocab-languages';

interface VocabularySetWordsManagerProps {
  setId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

type SetDetails = { id: string; name: string; language?: string; status?: 'draft' | 'published'; vocabularies?: Vocabulary[] };
type Named = { id: number | string; name: string };

/** Huy hiệu CEFR + chủ đề của một từ */
function WordTags({ word, topics }: { word: Vocabulary; topics: Named[] }) {
  const topic = topicName(word) || topics.find((t) => String(t.id) === String(word.topicId))?.name;
  return (
    <div className="flex flex-wrap gap-1">
      {word.difficulty && (
        <Badge variant="outline" className="font-mono">
          {word.difficulty}
        </Badge>
      )}
      {topic && (
        <Badge variant="outline" className="font-normal">
          {topic}
        </Badge>
      )}
    </div>
  );
}

export function VocabularySetWordsManager({ setId, open, onOpenChange }: VocabularySetWordsManagerProps) {
  const [setDetails, setSetDetails] = useState<SetDetails | null>(null);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Vocabulary[]>([]);
  const [searching, setSearching] = useState(false);

  const [topics, setTopics] = useState<Named[]>([]);
  // '' = không lọc
  const [selectedTopic, setSelectedTopic] = useState('');
  const [selectedDifficulty, setSelectedDifficulty] = useState('');

  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [removingWordId, setRemovingWordId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [approving, setApproving] = useState(false);
  const isAdmin = can(useCurrentUser(), 'vocabulary.review');

  useEffect(() => {
    if (open && setId) {
      setSetDetails(null);
      loadSetDetails().then((d) => fetchWords('', '', '', d?.language));
      setSearchQuery('');
      setSelectedTopic('');
      setSelectedDifficulty('');

      fetchApi('/content-svc/taxonomy/vocab-topics')
        .then(res => setTopics(Array.isArray(res) ? res : res.data || []))
        .catch(console.error);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, setId]);

  const loadSetDetails = async (silent: boolean = false): Promise<SetDetails | undefined> => {
    if (!setId) return;
    if (!silent && !setDetails) setLoading(true);
    try {
      const res = await fetchApi(`/content-svc/vocabulary-sets/${setId}`);
      if (res && res.id) {
        setSetDetails(res);
        return res;
      }
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  const fetchWords = async (
    query: string = searchQuery,
    topic: string = selectedTopic,
    diff: string = selectedDifficulty,
    language: string | undefined = setDetails?.language,
  ) => {
    setSearching(true);
    try {
      // Bộ hệ thống chỉ nhận từ đã duyệt (học viên sẽ học các từ này)
      const params = new URLSearchParams({ limit: '50', reviewStatus: 'approved' });
      if (query.trim()) params.append('search', query.trim());
      if (topic) params.append('topicId', topic);
      if (diff) params.append('difficulty', diff);
      // Bộ hệ thống chỉ nhận từ cùng ngôn ngữ với bộ
      if (language) params.append('language', language);

      const res = await fetchApi(`/content-svc/vocabulary?${params.toString()}`);
      setSearchResults(Array.isArray(res) ? res : res.data || []);
    } catch (error) {
      console.error(error);
    } finally {
      setSearching(false);
    }
  };

  const handleAddWord = async (wordId: string) => {
    if (!setId) return;
    setActionLoadingId(wordId);
    try {
      await fetchApi(`/content-svc/vocabulary-sets/${setId}/words`, {
        method: 'POST',
        body: JSON.stringify({ vocabularyIds: [wordId] }),
      });
      await loadSetDetails(true);
    } catch (error) {
      console.error(error);
      setErrorMessage(error instanceof Error ? error.message : 'Không thể thêm từ này.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const executeRemoveWord = async () => {
    if (!setId || !removingWordId) return;
    const targetId = removingWordId;
    setActionLoadingId(targetId);
    try {
      await fetchApi(`/content-svc/vocabulary-sets/${setId}/words/${targetId}`, {
        method: 'DELETE',
      });
      await loadSetDetails(true);
    } catch (error) {
      console.error(error);
      setErrorMessage(error instanceof Error ? error.message : 'Không thể xóa từ này.');
    } finally {
      setRemovingWordId(null);
      setActionLoadingId(null);
    }
  };

  const words = setDetails?.vocabularies ?? [];
  const existingWordIds = new Set(words.map((v) => v.id));
  const pending = words.filter((w) => w.reviewStatus === 'pending').length;

  // Từ AI sinh thẳng vào bộ còn chờ duyệt: duyệt cả bộ một lần (sau khi đã soát / sửa)
  const approveAll = async () => {
    if (!setId) return;
    setApproving(true);
    try {
      const res = await fetchApi(`/content-svc/vocabulary-sets/${setId}/approve-pending`, { method: 'POST' });
      toast.success(`Đã duyệt ${res?.approved ?? 0} từ`);
      await loadSetDetails(true);
    } catch (error) {
      console.error(error);
    } finally {
      setApproving(false);
    }
  };

  return (
    <>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] w-full flex-col sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-3">
            Quản lý từ: {setDetails?.name}
            {setDetails && <SetStatus status={setDetails.status} />}
          </DialogTitle>
          <DialogDescription>
            Tìm thêm từ đã duyệt trong kho ({languageLabel(setDetails?.language ?? 'en').toLowerCase()}). Từ sinh bằng AI vào bộ còn chờ duyệt: soát rồi duyệt cả bộ. Học viên
            chỉ thấy từ đã duyệt.
          </DialogDescription>
        </DialogHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-hidden">
          {/* Thêm từ vào bộ */}
          <section className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-48 flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && fetchWords(searchQuery)}
                  placeholder="Tìm từ, Enter để tìm…"
                  className="h-8 pl-8"
                />
              </div>
              <FilterMenu
                label="Chủ đề"
                value={selectedTopic}
                options={topics.map((t) => [String(t.id), t.name])}
                onChange={(v) => {
                  setSelectedTopic(v ?? '');
                  fetchWords(searchQuery, v ?? '', selectedDifficulty);
                }}
              />
              <FilterMenu
                label="Cấp độ"
                value={selectedDifficulty}
                options={languageOf(setDetails?.language).levels.map((c) => [c, c])}
                onChange={(v) => {
                  setSelectedDifficulty(v ?? '');
                  fetchWords(searchQuery, selectedTopic, v ?? '');
                }}
              />
              <Button size="sm" variant="outline" onClick={() => fetchWords(searchQuery)} disabled={searching}>
                {searching ? <Loader2 className="animate-spin" /> : <Search />} Tìm
              </Button>
            </div>

            <div className="max-h-44 overflow-y-auto rounded-lg border">
              {searching && searchResults.length === 0 ? (
                <div className="flex flex-col gap-2 p-3">
                  <Skeleton className="h-4" />
                  <Skeleton className="h-4" />
                </div>
              ) : searchResults.length === 0 ? (
                <p className="p-4 text-sm text-muted-foreground">Không có từ nào khớp bộ lọc.</p>
              ) : (
                <ul className="divide-y">
                  {searchResults.map((word) => {
                    const isAdded = existingWordIds.has(word.id);
                    return (
                      <li key={word.id} className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-muted/40">
                        <div className="flex min-w-0 flex-col gap-1">
                          <WordCell item={word} />
                          <span className="truncate text-xs">{word.meaningVi}</span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <WordTags word={word} topics={topics} />
                          <Button
                            size="xs"
                            variant={isAdded ? 'ghost' : 'outline'}
                            disabled={isAdded || actionLoadingId === word.id}
                            onClick={() => handleAddWord(word.id)}
                          >
                            {actionLoadingId === word.id ? (
                              <Loader2 className="animate-spin" />
                            ) : isAdded ? (
                              'Đã có'
                            ) : (
                              <><Plus /> Thêm</>
                            )}
                          </Button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>

          {/* Từ đã có trong bộ */}
          <section className="flex min-h-0 flex-1 flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold">Từ trong bộ ({words.length})</h3>
              {pending > 0 && isAdmin && (
                <Button size="xs" variant="outline" className="ml-auto" disabled={approving} onClick={approveAll}>
                  {approving ? <Loader2 className="animate-spin" /> : <CheckCheck />} Duyệt {pending} từ chờ duyệt
                </Button>
              )}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border">
              {loading && !setDetails ? (
                <div className="flex flex-col gap-2 p-3">
                  <Skeleton className="h-4" />
                  <Skeleton className="h-4" />
                  <Skeleton className="h-4" />
                </div>
              ) : words.length === 0 ? (
                <p className="p-4 text-sm text-muted-foreground">Bộ chưa có từ nào. Tìm và thêm từ ở trên.</p>
              ) : (
                <table className="w-full text-sm">
                  <thead className="sticky top-0">
                    <tr className="h-9 border-b bg-muted text-left text-xs font-semibold text-muted-foreground">
                      <th className="pl-3">Từ</th>
                      <th className="px-2">Nghĩa</th>
                      <th className="w-40 px-2">CEFR · chủ đề</th>
                      <th className="w-12" />
                    </tr>
                  </thead>
                  <tbody>
                    {words.map((word) => (
                      <tr key={word.id} className="border-b last:border-0 hover:bg-muted/40">
                        <td className="py-2 pl-3">
                          <WordCell item={word} />
                          {word.reviewStatus && word.reviewStatus !== 'approved' && (
                            <span
                              title="Học viên chưa thấy từ này cho tới khi được duyệt"
                              className="mt-1 inline-block text-xs font-medium text-warning-foreground"
                            >
                              {word.reviewStatus === 'rejected' ? 'Bị từ chối' : 'Chờ duyệt'}
                            </span>
                          )}
                        </td>
                        <td className="max-w-44 truncate px-2 py-2">{word.meaningVi}</td>
                        <td className="px-2 py-2">
                          <WordTags word={word} topics={topics} />
                        </td>
                        <td className="py-1.5 pr-2 text-right">
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Bỏ ${word.word} khỏi bộ`}
                            title="Bỏ khỏi bộ"
                            className="text-muted-foreground hover:text-destructive"
                            disabled={actionLoadingId === word.id}
                            onClick={() => setRemovingWordId(word.id)}
                          >
                            {actionLoadingId === word.id ? <Loader2 className="animate-spin" /> : <Trash2 />}
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        </div>
      </DialogContent>
    </Dialog>
    <ConfirmModal
      open={!!removingWordId}
      onOpenChange={(open) => { if (!open) setRemovingWordId(null); }}
      title="Bỏ từ khỏi bộ?"
      description="Từ vẫn giữ trong kho, chỉ không còn nằm trong bộ này."
      onConfirm={executeRemoveWord}
    />
    <ConfirmModal
      open={!!errorMessage}
      onOpenChange={(open) => { if (!open) setErrorMessage(null); }}
      title="Thông báo"
      description={errorMessage || ''}
      onConfirm={() => setErrorMessage(null)}
      confirmText="Đóng"
      variant="default"
      hideCancel={true}
    />
    </>
  );
}
