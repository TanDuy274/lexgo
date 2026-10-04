'use client';

import { useState, useEffect } from 'react';
import { fetchApi } from '@/lib/api';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ConfirmModal } from '@/components/admin/content/shared/confirm-modal';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Trash2, Search, Plus } from 'lucide-react';
import { Vocabulary } from './vocabulary-table';

interface VocabularySetWordsManagerProps {
  setId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function VocabularySetWordsManager({ setId, open, onOpenChange }: VocabularySetWordsManagerProps) {
  const [setDetails, setSetDetails] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Vocabulary[]>([]);
  const [searching, setSearching] = useState(false);
  
  const [topics, setTopics] = useState<any[]>([]);
  const [selectedTopic, setSelectedTopic] = useState<string>('all');
  const [selectedDifficulty, setSelectedDifficulty] = useState<string>('all');
  
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [removingWordId, setRemovingWordId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (open && setId) {
      setSetDetails(null);
      loadSetDetails();
      setSearchQuery('');
      setSelectedTopic('all');
      setSelectedDifficulty('all');
      
      fetchApi('/content-svc/taxonomy/vocab-topics')
        .then(res => setTopics(Array.isArray(res) ? res : res.data || []))
        .catch(console.error);

      fetchWords('', 'all', 'all');
    }
  }, [open, setId]);

  const loadSetDetails = async (silent: boolean = false) => {
    if (!setId) return;
    if (!silent && !setDetails) setLoading(true);
    try {
      const res = await fetchApi(`/content-svc/vocabulary-sets/${setId}`);
      if (res && res.id) {
        setSetDetails(res);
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
    diff: string = selectedDifficulty
  ) => {
    setSearching(true);
    try {
      // Bộ hệ thống chỉ nhận từ đã duyệt (học viên sẽ học các từ này)
      const params = new URLSearchParams({ limit: '50', reviewStatus: 'approved' });
      if (query.trim()) params.append('search', query.trim());
      if (topic !== 'all') params.append('topicId', topic);
      if (diff !== 'all') params.append('difficulty', diff);

      const res = await fetchApi(`/content-svc/vocabulary?${params.toString()}`);
      setSearchResults(Array.isArray(res) ? res : res.data || []);
    } catch (error) {
      console.error(error);
    } finally {
      setSearching(false);
    }
  };

  const handleSearch = () => {
    fetchWords(searchQuery);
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

  const handleRemoveWord = (wordId: string) => {
    setRemovingWordId(wordId);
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

  const existingWordIds = new Set(setDetails?.vocabularies?.map((v: any) => v.id) || []);

  return (
    <>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl w-full max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Quản lý từ vựng: {setDetails?.name}</DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-hidden flex flex-col gap-6 py-4">
          
          {/* Add new words section */}
          <div className="space-y-3 bg-slate-50 p-4 rounded-lg border border-slate-100">
            <h3 className="text-sm font-semibold text-slate-700">Thêm từ vào bộ</h3>
            <p className="text-xs text-slate-500">Chỉ hiện từ đã duyệt. Từ đang chờ duyệt cần duyệt ở tab Hàng đợi duyệt trước.</p>
            
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <Input 
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                  placeholder="Tìm kiếm từ vựng..." 
                  className="pl-9 bg-white text-xs h-9"
                />
              </div>

              {/* Topic Filter */}
              <select
                value={selectedTopic}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedTopic(val);
                  fetchWords(searchQuery, val, selectedDifficulty);
                }}
                className="text-xs h-9 rounded-md border border-slate-200 bg-white px-2 text-slate-700 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              >
                <option value="all">Tất cả chủ đề</option>
                {topics.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>

              {/* Difficulty Filter */}
              <select
                value={selectedDifficulty}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedDifficulty(val);
                  fetchWords(searchQuery, selectedTopic, val);
                }}
                className="text-xs h-9 rounded-md border border-slate-200 bg-white px-2 text-slate-700 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              >
                <option value="all">Tất cả độ khó</option>
                <option value="A1">A1 - Sơ cấp</option>
                <option value="A2">A2 - Sơ trung cấp</option>
                <option value="B1">B1 - Trung cấp</option>
                <option value="B2">B2 - Trung cao cấp</option>
                <option value="C1">C1 - Cao cấp</option>
                <option value="C2">C2 - Thành thạo</option>
              </select>

              <Button onClick={handleSearch} disabled={searching} className="h-9 px-3 text-xs">
                {searching ? 'Đang tìm...' : 'Tìm kiếm'}
              </Button>
            </div>

            {searching ? (
              <div className="mt-3 p-4 text-center text-xs text-slate-500 bg-white rounded-md border border-slate-200">
                Đang tải danh sách từ vựng...
              </div>
            ) : searchResults.length > 0 ? (
              <div className="mt-3 max-h-44 overflow-y-auto border border-slate-200 rounded-md bg-white">
                <ul className="divide-y divide-slate-100">
                  {searchResults.map((word: any) => {
                    const isAdded = existingWordIds.has(word.id);
                    const topicName = word.topic?.name || topics.find(t => String(t.id) === String(word.topicId))?.name;
                    return (
                      <li key={word.id} className="flex items-center justify-between p-2 hover:bg-slate-50 gap-2">
                        <div className="flex flex-col min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-medium text-sm text-slate-900">{word.word}</span>
                            <span className="text-slate-400 font-normal text-xs">{(word.pos || word.partOfSpeech) && `(${word.pos || word.partOfSpeech})`}</span>
                            {word.difficulty && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded font-semibold bg-indigo-50 text-indigo-600 border border-indigo-100">
                                {word.difficulty}
                              </span>
                            )}
                            {topicName && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded font-medium bg-slate-100 text-slate-600">
                                {topicName}
                              </span>
                            )}
                          </div>
                          <span className="text-xs text-slate-500 truncate">{word.meaningVi}</span>
                        </div>
                        <Button 
                          size="sm" 
                          variant={isAdded ? "secondary" : "default"}
                          disabled={isAdded || actionLoadingId === word.id}
                          onClick={() => handleAddWord(word.id)}
                          className="h-7 text-xs shrink-0"
                        >
                          {actionLoadingId === word.id ? (
                            <div className="h-3 w-3 animate-spin rounded-full border-2 border-slate-300 border-t-white" />
                          ) : isAdded ? (
                            'Đã thêm'
                          ) : (
                            <><Plus className="w-3 h-3 mr-1"/> Thêm</>
                          )}
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : (
              <div className="mt-3 p-4 text-center text-xs text-slate-400 bg-white rounded-md border border-slate-200">
                Không tìm thấy từ vựng phù hợp với bộ lọc.
              </div>
            )}
          </div>

          {/* Current words section */}
          <div className="flex-1 flex flex-col min-h-0">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-slate-700">Các từ đã có trong bộ ({setDetails?.vocabularies?.length || 0})</h3>
            </div>
            
            <div className="flex-1 overflow-y-auto border border-slate-200 rounded-md bg-white">
              {loading && !setDetails ? (
                <div className="p-8 text-center text-slate-500">Đang tải...</div>
              ) : !setDetails?.vocabularies?.length ? (
                <div className="p-8 text-center text-slate-500 text-sm">Chưa có từ nào trong bộ này.</div>
              ) : (
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-slate-500 bg-slate-50/50 border-b border-slate-200 uppercase sticky top-0">
                    <tr>
                      <th className="px-4 py-2 font-medium">Từ vựng</th>
                      <th className="px-4 py-2 font-medium">Phiên âm</th>
                      <th className="px-4 py-2 font-medium">Chủ đề & Độ khó</th>
                      <th className="px-4 py-2 font-medium">Nghĩa</th>
                      <th className="px-4 py-2 font-medium text-right">Xóa</th>
                    </tr>
                  </thead>
                  <tbody>
                    {setDetails.vocabularies.map((word: any) => {
                      const topicName = word.topic?.name || topics.find(t => String(t.id) === String(word.topicId))?.name;
                      return (
                        <tr key={word.id} className="border-b border-slate-100 hover:bg-slate-50/50">
                          <td className="px-4 py-2 font-medium text-slate-900">
                            {word.word} <span className="text-slate-400 font-normal text-xs ml-1">{word.partOfSpeech && `(${word.partOfSpeech})`}</span>
                            {word.reviewStatus !== 'approved' && (
                              <span
                                title="Học viên chưa thấy từ này cho tới khi được duyệt"
                                className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded font-medium bg-amber-50 text-amber-700 border border-amber-200"
                              >
                                {word.reviewStatus === 'rejected' ? 'Bị từ chối' : 'Chờ duyệt'}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-2 text-slate-500 font-mono text-xs">{word.pronunciation || '-'}</td>
                          <td className="px-4 py-2 text-xs">
                            <div className="flex items-center gap-1 flex-wrap">
                              {word.difficulty && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded font-semibold bg-indigo-50 text-indigo-600 border border-indigo-100">
                                  {word.difficulty}
                                </span>
                              )}
                              {topicName ? (
                                <span className="text-[10px] px-1.5 py-0.5 rounded font-medium bg-slate-100 text-slate-600">
                                  {topicName}
                                </span>
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-2 text-slate-700 truncate max-w-[180px]">{word.meaningVi}</td>
                          <td className="px-4 py-2 text-right">
                            <Button 
                              variant="ghost" 
                              size="sm" 
                              className="h-7 w-7 p-0 hover:bg-red-50" 
                              disabled={actionLoadingId === word.id}
                              onClick={() => handleRemoveWord(word.id)}
                            >
                              {actionLoadingId === word.id ? (
                                <div className="h-3 w-3 animate-spin rounded-full border-2 border-slate-300 border-t-red-500" />
                              ) : (
                                <Trash2 className="w-3.5 h-3.5 text-red-500" />
                              )}
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
    <ConfirmModal
      open={!!removingWordId}
      onOpenChange={(open) => { if (!open) setRemovingWordId(null); }}
      title="Xác nhận xóa"
      description="Bạn có chắc muốn xóa từ này khỏi bộ?"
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
