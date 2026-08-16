import React, { useState, useRef } from 'react';
import { Upload, Loader2, CheckCircle2, XCircle } from 'lucide-react';
import { Button } from './button';
import { fetchApi } from '@/lib/api';

interface FileUploadProps {
  folder: 'passages' | 'questions' | 'vocabulary';
  accept: 'audio/*' | 'image/*';
  onUploadComplete: (url: string) => void;
  className?: string;
  label?: string;
}

export function FileUpload({ folder, accept, onUploadComplete, className, label = 'Upload File' }: FileUploadProps) {
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    setError(null);
    setSuccess(false);

    try {
      // 1. Get presigned URL
      const { uploadUrl, objectUrl } = await fetchApi(
        `/content-svc/upload/presigned-url?filename=${encodeURIComponent(file.name)}&contentType=${encodeURIComponent(file.type)}&folder=${folder}`
      );

      // 2. Upload file directly to S3/MinIO
      const uploadRes = await fetch(uploadUrl, {
        method: 'PUT',
        body: file,
        headers: {
          'Content-Type': file.type,
        },
      });

      if (!uploadRes.ok) {
        throw new Error('Failed to upload file to storage server');
      }

      // 3. Notify parent
      onUploadComplete(objectUrl);
      setSuccess(true);
      
      // Reset after 3 seconds
      setTimeout(() => setSuccess(false), 3000);
    } catch (err: any) {
      console.error('Upload error:', err);
      setError(err.message || 'Upload failed');
    } finally {
      setIsUploading(false);
      // Reset input so the same file can be selected again if needed
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  return (
    <div className={`flex items-center gap-3 ${className || ''}`}>
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        accept={accept}
        className="hidden"
      />
      <Button
        type="button"
        variant="outline"
        disabled={isUploading}
        onClick={() => fileInputRef.current?.click()}
        className="gap-2"
      >
        {isUploading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : success ? (
          <CheckCircle2 className="h-4 w-4 text-emerald-500" />
        ) : (
          <Upload className="h-4 w-4" />
        )}
        {isUploading ? 'Uploading...' : success ? 'Uploaded' : label}
      </Button>
      {error && <span className="text-xs text-rose-500 font-medium">{error}</span>}
    </div>
  );
}
