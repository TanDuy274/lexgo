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
  
  const [removingWordId, setRemovingWordId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (open && setId) {
      loadSetDetails();
      setSearchQuery('');
      setSearchResults([]);
    }
  }, [open, setId]);

  const loadSetDetails = async () => {
    if (!setId) return;
    setLoading(true);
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

  const handleSearch = async () => {
    if (!searchQuery.trim()) return;
    setSearching(true);
    try {
      const res = await fetchApi(`/content-svc/vocabulary?search=${encodeURIComponent(searchQuery)}&limit=10`);
      setSearchResults(Array.isArray(res) ? res : res.data || []);
    } catch (error) {
      console.error(error);
    } finally {
      setSearching(false);
    }
  };

  const handleAddWord = async (wordId: string) => {
    if (!setId) return;
    try {
      await fetchApi(`/content-svc/vocabulary-sets/${setId}/words`, {
        method: 'POST',
        body: JSON.stringify({ vocabularyIds: [wordId] }),
      });
      loadSetDetails();
    } catch (error) {
      console.error(error);
      setErrorMessage('Không thể thêm từ này.');
    }
  };

  const handleRemoveWord = (wordId: string) => {
    setRemovingWordId(wordId);
  };

  const executeRemoveWord = async () => {
    if (!setId || !removingWordId) return;
    try {
      await fetchApi(`/content-svc/vocabulary-sets/${setId}/words/${removingWordId}`, {
        method: 'DELETE',
      });
      loadSetDetails();
    } catch (error) {
      console.error(error);
      setErrorMessage('Không thể xóa từ này.');
    } finally {
      setRemovingWordId(null);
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
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <Input 
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                  placeholder="Tìm kiếm từ vựng để thêm..." 
                  className="pl-9 bg-white"
                />
              </div>
              <Button onClick={handleSearch} disabled={searching}>
                {searching ? 'Đang tìm...' : 'Tìm kiếm'}
              </Button>
            </div>

            {searchResults.length > 0 && (
              <div className="mt-3 max-h-40 overflow-y-auto border border-slate-200 rounded-md bg-white">
                <ul className="divide-y divide-slate-100">
                  {searchResults.map(word => {
                    const isAdded = existingWordIds.has(word.id);
                    return (
                      <li key={word.id} className="flex items-center justify-between p-2 hover:bg-slate-50">
                        <div className="flex flex-col">
                          <span className="font-medium text-sm text-slate-900">{word.word} <span className="text-slate-400 font-normal">({word.pos})</span></span>
                          <span className="text-xs text-slate-500">{word.meaningVi}</span>
                        </div>
                        <Button 
                          size="sm" 
                          variant={isAdded ? "secondary" : "default"}
                          disabled={isAdded}
                          onClick={() => handleAddWord(word.id)}
                          className="h-7 text-xs"
                        >
                          {isAdded ? 'Đã thêm' : <><Plus className="w-3 h-3 mr-1"/> Thêm</>}
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>

          {/* Current words section */}
          <div className="flex-1 flex flex-col min-h-0">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-slate-700">Các từ đã có trong bộ ({setDetails?.vocabularies?.length || 0})</h3>
            </div>
            
            <div className="flex-1 overflow-y-auto border border-slate-200 rounded-md bg-white">
              {loading ? (
                <div className="p-8 text-center text-slate-500">Đang tải...</div>
              ) : !setDetails?.vocabularies?.length ? (
                <div className="p-8 text-center text-slate-500 text-sm">Chưa có từ nào trong bộ này.</div>
              ) : (
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-slate-500 bg-slate-50/50 border-b border-slate-200 uppercase sticky top-0">
                    <tr>
                      <th className="px-4 py-2 font-medium">Từ vựng</th>
                      <th className="px-4 py-2 font-medium">Phiên âm</th>
                      <th className="px-4 py-2 font-medium">Nghĩa</th>
                      <th className="px-4 py-2 font-medium text-right">Xóa</th>
                    </tr>
                  </thead>
                  <tbody>
                    {setDetails.vocabularies.map((word: any) => (
                      <tr key={word.id} className="border-b border-slate-100 hover:bg-slate-50/50">
                        <td className="px-4 py-2 font-medium text-slate-900">{word.word} <span className="text-slate-400 font-normal text-xs ml-1">({word.partOfSpeech || 'noun'})</span></td>
                        <td className="px-4 py-2 text-slate-500 font-mono text-xs">{word.pronunciation}</td>
                        <td className="px-4 py-2 text-slate-700 truncate max-w-[200px]">{word.meaningVi}</td>
                        <td className="px-4 py-2 text-right">
                          <Button variant="ghost" size="sm" className="h-7 w-7 p-0 hover:bg-red-50" onClick={() => handleRemoveWord(word.id)}>
                            <Trash2 className="w-3.5 h-3.5 text-red-500" />
                          </Button>
                        </td>
                      </tr>
                    ))}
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
