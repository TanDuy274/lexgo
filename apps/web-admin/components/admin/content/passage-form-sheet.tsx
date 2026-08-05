'use client';

import * as React from 'react';
import { useState, useEffect } from 'react';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Passage } from './passages-table';
import { DirectUploadZone } from './direct-upload-zone';
import { FileText, FileAudio, ImageIcon, Trash2, Headphones } from 'lucide-react';

interface PassageFormSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingItem: Passage | null;
  onSubmit: (data: Partial<Passage>) => Promise<void>;
  parts: any[];
  passageTypes: any[];
}

export function PassageFormSheet({ open, onOpenChange, editingItem, onSubmit, parts, passageTypes }: PassageFormSheetProps) {
  const [formData, setFormData] = useState<Partial<Passage>>({
    partId: undefined,
    typeId: undefined,
    content: '',
    audioUrl: '',
    transcript: '',
    imageUrl: ''
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  useEffect(() => {
    if (editingItem) {
      setFormData({
        ...editingItem,
        partId: editingItem.partId || (editingItem as any).part?.id,
        typeId: editingItem.typeId || (editingItem as any).type?.id,
      });
    } else {
      setFormData({
        partId: parts?.[0]?.id || undefined,
        typeId: passageTypes?.[0]?.id || undefined,
        content: '',
        audioUrl: '',
        transcript: '',
        imageUrl: ''
      });
    }
  }, [editingItem, open, parts, passageTypes]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsSubmitting(true);
      
      const submitData = { ...formData };
      if (submitData.audioUrl === '') (submitData as any).audioUrl = null;
      if (submitData.imageUrl === '') (submitData as any).imageUrl = null;
      if (submitData.transcript === '') (submitData as any).transcript = null;
      if (submitData.content === '') (submitData as any).content = null;
      
      await onSubmit(submitData);
      onOpenChange(false);
    } catch (error) {
      console.error('Failed to submit form:', error);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent style={{ maxWidth: 'min(960px, 95vw)' }} className="data-[side=right]:sm:max-w-4xl overflow-y-auto w-full border-l border-slate-200 bg-slate-50/95 backdrop-blur-md">
        <SheetHeader className="border-b pb-4 mb-6">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-gradient-to-tr from-indigo-500 to-indigo-600 flex items-center justify-center text-white shadow-md">
              <FileText className="h-4 w-4" />
            </div>
            <div>
              <SheetTitle className="text-xl font-bold text-slate-800">
                {editingItem ? 'Edit Passage Details' : 'Create New Passage'}
              </SheetTitle>
              <p className="text-xs text-muted-foreground">Manage listening and reading passage components.</p>
            </div>
          </div>
        </SheetHeader>
        
        <form onSubmit={handleSubmit} className="flex flex-col md:grid md:grid-cols-12 gap-6">
          {/* Cột trái */}
          <div className="md:col-span-7 lg:col-span-8 space-y-6">
          {/* Texts Section */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
            <h3 className="text-sm font-semibold text-slate-700 uppercase tracking-wider">Content & Transcripts</h3>

            <div className="space-y-2">
              <Label htmlFor="content" className="text-xs font-medium text-slate-600">Passage Content (supports HTML)</Label>
              <textarea
                id="content"
                className="flex min-h-[140px] w-full rounded-md border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm shadow-sm transition-colors focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500"
                value={formData.content || ''}
                onChange={(e) => setFormData({ ...formData, content: e.target.value })}
                placeholder="<p>Please enter the reading text or dialogue outline here...</p>"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="transcript" className="text-xs font-medium text-slate-600">Audio Transcript (Listening Aids)</Label>
              <textarea
                id="transcript"
                className="flex min-h-[100px] w-full rounded-md border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm shadow-sm transition-colors focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500"
                value={formData.transcript || ''}
                onChange={(e) => setFormData({ ...formData, transcript: e.target.value })}
                placeholder="Man: Hello, how may I help you?
Woman: I'd like to ask about the conference room booking..."
              />
            </div>
          </div>
          {/* Media Attachments Section */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
            <h3 className="text-sm font-semibold text-slate-700 uppercase tracking-wider">Media Attachments</h3>

            {/* Audio Upload */}
            <div className="space-y-2">
              <Label className="text-xs font-medium text-slate-600 flex items-center gap-1">
                <FileAudio className="h-3.5 w-3.5 text-indigo-500" />
                Listening Audio File
              </Label>
              {formData.audioUrl ? (
                <div className="flex items-center justify-between p-3 border border-indigo-100 bg-indigo-50/20 rounded-lg shadow-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <Headphones className="h-4 w-4 text-indigo-500 flex-shrink-0" />
                    <p className="text-xs text-indigo-700 font-medium truncate">{formData.audioUrl}</p>
                  </div>
                  <Button 
                    type="button" 
                    variant="ghost" 
                    size="sm" 
                    className="text-rose-500 hover:text-rose-700 hover:bg-rose-50 h-7"
                    onClick={() => setFormData({ ...formData, audioUrl: '' })}
                  >
                    <Trash2 className="h-3.5 w-3.5 mr-1" />
                    Delete
                  </Button>
                </div>
              ) : (
                <DirectUploadZone 
                  accept="audio/*" 
                  label="Click or drag audio file here to upload"
                  folder="passages"
                  onUploadSuccess={(url) => setFormData({ ...formData, audioUrl: url })}
                />
              )}
            </div>

            {/* Image Upload */}
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <Label className="text-xs font-medium text-slate-600 flex items-center gap-1">
                <ImageIcon className="h-3.5 w-3.5 text-indigo-500" />
                Illustrative Image
              </Label>
              {formData.imageUrl ? (
                <div className="flex items-center justify-between p-3 border border-indigo-100 bg-indigo-50/20 rounded-lg shadow-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <ImageIcon className="h-4 w-4 text-indigo-500 flex-shrink-0" />
                    <p className="text-xs text-indigo-700 font-medium truncate">{formData.imageUrl}</p>
                  </div>
                  <Button 
                    type="button" 
                    variant="ghost" 
                    size="sm"
                    className="text-rose-500 hover:text-rose-700 hover:bg-rose-50 h-7"
                    onClick={() => setFormData({ ...formData, imageUrl: '' })}
                  >
                    <Trash2 className="h-3.5 w-3.5 mr-1" />
                    Delete
                  </Button>
                </div>
              ) : (
                <DirectUploadZone 
                  accept="image/*" 
                  label="Click or drag image file here to upload"
                  folder="passages"
                  onUploadSuccess={(url) => setFormData({ ...formData, imageUrl: url })}
                />
              )}
            </div>
          </div>
          </div>
          
          {/* Cột phải */}
          <div className="md:col-span-5 lg:col-span-4 space-y-6">
          {/* Taxonomy Controls */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
            <h3 className="text-sm font-semibold text-slate-700 uppercase tracking-wider">Classification</h3>
            
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="part" className="text-xs font-medium text-slate-600">Part Assignment *</Label>
                <Select
                  value={formData.partId ? String(formData.partId) : ''}
                  onValueChange={(val) => setFormData({ ...formData, partId: val ? parseInt(val) : undefined })}
                  required
                >
                  <SelectTrigger id="part" className="h-9 w-full bg-slate-50/50 shadow-sm">
                    <SelectValue placeholder="-- Select Part --" />
                  </SelectTrigger>
                  <SelectContent>
                    {parts?.map((part) => (
                      <SelectItem key={part.id} value={String(part.id)}>{part.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              
              <div className="space-y-2">
                <Label htmlFor="typeId" className="text-xs font-medium text-slate-600">Passage Format *</Label>
                <Select
                  value={formData.typeId ? String(formData.typeId) : ''}
                  onValueChange={(val) => setFormData({ ...formData, typeId: val ? parseInt(val) : undefined })}
                  required
                >
                  <SelectTrigger id="typeId" className="h-9 w-full bg-slate-50/50 shadow-sm">
                    <SelectValue placeholder="-- Select Type --" />
                  </SelectTrigger>
                  <SelectContent>
                    {passageTypes?.map((type) => (
                      <SelectItem key={type.id} value={String(type.id)}>{type.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
          </div>

          <div className="col-span-full pt-4 border-t flex justify-end gap-3">
            <Button 
              type="button" 
              variant="outline" 
              onClick={() => onOpenChange(false)}
              className="border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              Cancel
            </Button>
            <Button 
              type="submit" 
              disabled={isSubmitting || isUploading}
              className="bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm cursor-pointer"
            >
              {isSubmitting ? 'Saving...' : (editingItem ? 'Save Passage' : 'Create Passage')}
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
