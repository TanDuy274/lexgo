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
import { Passage } from './passages-table';
import { DirectUploadZone } from './direct-upload-zone';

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

  // Upload handled directly by DirectUploadZone

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsSubmitting(true);
      
      // Clean up empty strings for URLs to pass class-validator @IsUrl() checks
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
      <SheetContent className="sm:max-w-md overflow-y-auto">
        <SheetHeader>
          <SheetTitle>{editingItem ? 'Edit Passage' : 'Create New Passage'}</SheetTitle>
        </SheetHeader>
        
        <form onSubmit={handleSubmit} className="space-y-4 mt-6">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="part">Part *</Label>
              <select
                id="part"
                required
                value={formData.partId || ''}
                onChange={(e) => setFormData({ ...formData, partId: parseInt(e.target.value) })}
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"
              >
                <option value="">-- Select Part --</option>
                {parts?.map((part) => (
                  <option key={part.id} value={part.id}>{part.name}</option>
                ))}
              </select>
            </div>
            
            <div className="space-y-2">
              <Label htmlFor="typeId">Passage Type *</Label>
              <select
                id="typeId"
                required
                value={formData.typeId || ''}
                onChange={(e) => setFormData({ ...formData, typeId: parseInt(e.target.value) })}
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"
              >
                <option value="">-- Select Type --</option>
                {passageTypes?.map((type) => (
                  <option key={type.id} value={type.id}>{type.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="content">Content (HTML)</Label>
            <textarea
              id="content"
              className="flex min-h-[120px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"
              value={formData.content || ''}
              onChange={(e) => setFormData({ ...formData, content: e.target.value })}
              placeholder="<p>Reading passage text...</p>"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="transcript">Transcript (Listening)</Label>
            <textarea
              id="transcript"
              className="flex min-h-[80px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"
              value={formData.transcript || ''}
              onChange={(e) => setFormData({ ...formData, transcript: e.target.value })}
              placeholder="Speaker A: Hello..."
            />
          </div>

          <div className="space-y-2 border p-4 rounded-md bg-muted/10">
            <Label>Upload Audio (for Listening Parts)</Label>
            {formData.audioUrl ? (
              <div className="flex flex-col gap-2 p-3 bg-muted/30 rounded-md">
                <p className="text-xs text-green-600 font-medium truncate">Current Audio: {formData.audioUrl}</p>
                <Button 
                  type="button" 
                  variant="destructive" 
                  size="sm" 
                  className="w-fit"
                  onClick={() => setFormData({ ...formData, audioUrl: '' })}
                >
                  Remove Audio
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

          <div className="space-y-2 border p-4 rounded-md bg-muted/10">
            <Label>Upload Image (Optional)</Label>
            {formData.imageUrl ? (
              <div className="flex flex-col gap-2 p-3 bg-muted/30 rounded-md">
                <p className="text-xs text-green-600 font-medium truncate">Current Image: {formData.imageUrl}</p>
                <Button 
                  type="button" 
                  variant="destructive" 
                  size="sm"
                  className="w-fit"
                  onClick={() => setFormData({ ...formData, imageUrl: '' })}
                >
                  Remove Image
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

          <div className="pt-4 flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting || isUploading}>
              {isSubmitting ? 'Saving...' : (editingItem ? 'Save Changes' : 'Create')}
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
