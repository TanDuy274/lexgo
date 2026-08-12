'use client';

import { useState, useEffect } from 'react';
import { fetchApi } from '@/lib/api';
import { Plus, X } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { PassagesTable, Passage } from '@/components/admin/content/passages-table';
import { PassageFormSheet } from '@/components/admin/content/passage-form-sheet';
import { ContentDetailModal } from '@/components/admin/content/content-detail-modal';
import { AdminPagination } from '@/components/admin/content/admin-pagination';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export default function PassagesPage() {
  const [passages, setPassages] = useState<Passage[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewingPassage, setViewingPassage] = useState<any>(null);
  
  // Taxonomy Data
  const [parts, setParts] = useState<any[]>([]);
  const [passageTypes, setPassageTypes] = useState<any[]>([]);

  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const [editingPassage, setEditingPassage] = useState<Passage | null>(null);

  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState<{ total: number; totalPages: number } | null>(null);
  const [selectedPartId, setSelectedPartId] = useState<string>('all');
  const [selectedSkill, setSelectedSkill] = useState<string>('all');
  const [selectedPassageType, setSelectedPassageType] = useState<string>('all');

  useEffect(() => {
    loadTaxonomy();
  }, []);

  useEffect(() => {
    loadPassages(page);
  }, [page, selectedPartId, selectedSkill]);

  const loadTaxonomy = async () => {
    try {
      const [partsData, passageTypesData] = await Promise.all([
        fetchApi('/content-svc/taxonomy/parts').catch(() => []),
        fetchApi('/content-svc/taxonomy/passage-types').catch(() => [])
      ]);
      setParts(partsData);
      setPassageTypes(passageTypesData);
    } catch (error) {
      console.error('Failed to load taxonomy data', error);
    }
  };

  const loadPassages = async (pageNum: number) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(pageNum), limit: '20' });
      if (selectedPartId && selectedPartId !== 'all') {
        params.append('partId', selectedPartId);
      }
      const pData = await fetchApi(`/content-svc/passages?${params.toString()}`);
      if (pData && pData.meta) {
        setPassages(pData.data || []);
        setMeta({ total: pData.meta.total ?? 0, totalPages: pData.meta.totalPages || 1 });
      } else {
        setPassages(Array.isArray(pData) ? pData : pData.data || []);
        setMeta(null);
      }
    } catch (error) {
      console.error('Failed to load passages', error);
    } finally {
      setLoading(false);
    }
  };

  const handleAddContent = () => {
    setEditingPassage(null);
    setIsSheetOpen(true);
  };

  const handleEditPassage = (passage: Passage) => {
    setEditingPassage(passage);
    setIsSheetOpen(true);
  };

  const handleViewPassage = async (passage: Passage) => {
    try {
      const detail = await fetchApi(`/content-svc/passages/${passage.id}`);
      setViewingPassage(detail);
    } catch {
      setViewingPassage(passage);
    }
  };

  const handleDeletePassage = async (id: string) => {
    if (!confirm('Are you sure you want to delete this passage?')) return;
    try {
      await fetchApi(`/content-svc/passages/${id}`, { method: 'DELETE' });
      await loadPassages(page);
    } catch (e) {
      console.error(e);
      alert('Failed to delete passage.');
    }
  };

  const handleSubmitPassage = async (data: Partial<Passage>) => {
    try {
      if (editingPassage) {
        await fetchApi(`/content-svc/passages/${editingPassage.id}`, {
          method: 'PATCH',
          body: JSON.stringify(data)
        });
      } else {
        await fetchApi('/content-svc/passages', {
          method: 'POST',
          body: JSON.stringify(data)
        });
      }
      await loadPassages(page);
    } catch (e) {
      console.error(e);
      alert('Failed to save passage.');
      throw e;
    }
  };

  const totalCount = meta?.total ?? passages.length;

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">Passages</h2>
          <p className="mt-1 text-sm text-slate-500">{totalCount}/{totalCount} bản ghi - bảng passages (part_id, type_id, content, transcript, audio_url, image_url)</p>
        </div>
        <Button onClick={() => window.location.href = '/admin/dashboard/content/passages/new'} className="bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm cursor-pointer h-9 px-4 text-sm rounded-lg">
          <Plus className="mr-1.5 h-4 w-4" /> Thêm passage
        </Button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-transparent pb-2">
        <div className="flex flex-wrap items-center gap-4">
          
          {/* Skill Filter */}
          <div className="flex items-center gap-2">
            <span className="text-sm text-slate-500">Kỹ năng</span>
            <Select
              value={selectedSkill}
              onValueChange={(val) => {
                setSelectedSkill(val || 'all');
                setSelectedPartId('all'); // Reset part when skill changes
                setPage(1);
              }}
            >
              <SelectTrigger className="w-32 h-9 bg-white border-slate-200 text-sm shadow-sm rounded-md">
                <SelectValue placeholder="Tất cả" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tất cả</SelectItem>
                <SelectItem value="listening">Listening</SelectItem>
                <SelectItem value="reading">Reading</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Part Filter */}
          <div className="flex items-center gap-2">
            <span className="text-sm text-slate-500">Part</span>
            <Select
              value={selectedPartId}
              onValueChange={(val) => {
                setSelectedPartId(val || 'all');
                setPage(1);
              }}
            >
              <SelectTrigger className="w-44 h-9 bg-white border-slate-200 text-sm shadow-sm rounded-md">
                <SelectValue placeholder="Tất cả" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tất cả</SelectItem>
                {parts?.filter(p => selectedSkill === 'all' || p.skill?.toLowerCase() === selectedSkill.toLowerCase())?.map((part) => (
                  <SelectItem key={part.id} value={String(part.id)}>
                    {part.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Passage Type Filter */}
          <div className="flex items-center gap-2">
            <span className="text-sm text-slate-500">Passage type</span>
            <Select
              value={selectedPassageType}
              onValueChange={(val) => {
                setSelectedPassageType(val || 'all');
                setPage(1);
              }}
            >
              <SelectTrigger className="w-44 h-9 bg-white border-slate-200 text-sm shadow-sm rounded-md">
                <SelectValue placeholder="Tất cả" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tất cả</SelectItem>
                {passageTypes?.map((type) => (
                  <SelectItem key={type.id} value={String(type.id)}>
                    {type.name || type.code}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {(selectedPartId !== 'all' || selectedSkill !== 'all' || selectedPassageType !== 'all') && (
            <button
              className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
              onClick={() => {
                setSelectedPartId('all');
                setSelectedSkill('all');
                setSelectedPassageType('all');
                setPage(1);
              }}
            >
              <X className="h-4 w-4" /> Clear
            </button>
          )}
        </div>
      </div>

      {(() => {
        const displayedPassages = passages.filter((p) => {
          if (selectedSkill !== 'all') {
            const partObj = (p as any).part;
            if (partObj?.skill?.toLowerCase() !== selectedSkill.toLowerCase()) return false;
          }
          if (selectedPassageType !== 'all') {
            const typeObj = (p as any).passageType;
            if (String(typeObj?.id) !== selectedPassageType) return false;
          }
          return true;
        });
        return (
          <PassagesTable 
            passages={displayedPassages} 
            loading={loading} 
            onView={handleViewPassage}
            onEdit={handleEditPassage}
            onDelete={handleDeletePassage}
          />
        );
      })()}
      <AdminPagination page={page} totalPages={meta?.totalPages ?? 1} onPageChange={setPage} />

      <PassageFormSheet 
        open={isSheetOpen} 
        onOpenChange={setIsSheetOpen} 
        editingItem={editingPassage} 
        onSubmit={handleSubmitPassage}
        parts={parts}
        passageTypes={passageTypes}
      />
      <ContentDetailModal
        open={!!viewingPassage}
        onOpenChange={(v) => { if (!v) setViewingPassage(null); }}
        type="passage"
        item={viewingPassage}
      />
    </div>
  );
}
