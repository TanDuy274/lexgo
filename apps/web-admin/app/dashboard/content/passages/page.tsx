'use client';

import { useState, useEffect } from 'react';
import { fetchApi } from '@/lib/api';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PassagesTable, Passage } from '@/components/admin/content/passages-table';
import { PassageFormSheet } from '@/components/admin/content/passage-form-sheet';
import { ContentDetailModal } from '@/components/admin/content/content-detail-modal';
import { AdminPagination } from '@/components/admin/content/admin-pagination';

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

  useEffect(() => {
    loadTaxonomy();
  }, []);

  useEffect(() => {
    loadPassages(page);
  }, [page]);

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

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Passages Management</h2>
          <p className="mt-1 text-sm text-muted-foreground">Manage reading and listening passages (Part 3, 4, 7).</p>
        </div>
        <Button onClick={handleAddContent}>
          <Plus className="mr-2 h-4 w-4" />
          Add Passage
        </Button>
      </div>

      <PassagesTable 
        passages={passages} 
        loading={loading} 
        onView={handleViewPassage}
        onEdit={handleEditPassage}
        onDelete={handleDeletePassage}
      />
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
