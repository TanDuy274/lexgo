'use client';

import React, { useState, useRef, forwardRef, useImperativeHandle } from 'react';
import { UploadCloud, FileAudio, FileImage, X, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { fetchApi } from '@/lib/api';
import { Progress } from '@/components/ui/progress';

interface DirectUploadZoneProps {
  onUploadSuccess: (objectUrl: string) => void;
  accept?: string;
  maxSizeMB?: number;
  label?: string;
  folder?: 'questions' | 'passages' | 'vocabulary' | 'avatars';
  autoUpload?: boolean;
  onRemove?: () => void;
}

export interface DirectUploadZoneRef {
  openPicker: () => void;
}

export const DirectUploadZone = forwardRef<DirectUploadZoneRef, DirectUploadZoneProps>(({ 
  onUploadSuccess, 
  accept = 'audio/*,image/*', 
  maxSizeMB = 10,
  label = 'Drag and drop your file here, or click to select',
  folder = 'questions',
  autoUpload = false,
  onRemove
}, ref) => {
  const [isDragging, setIsDragging] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  
  const fileInputRef = useRef<HTMLInputElement>(null);

  useImperativeHandle(ref, () => ({
    openPicker: () => {
      if (!isUploading && fileInputRef.current) {
        fileInputRef.current.click();
      }
    }
  }));

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const validateFile = (selectedFile: File) => {
    setError(null);
    if (selectedFile.size > maxSizeMB * 1024 * 1024) {
      setError(`File size exceeds ${maxSizeMB}MB limit.`);
      return false;
    }
    return true;
  };

  const processFile = (selectedFile: File) => {
    if (validateFile(selectedFile)) {
      setFile(selectedFile);
      if (autoUpload) {
        uploadToMinIO(selectedFile);
      }
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processFile(e.dataTransfer.files[0]);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      processFile(e.target.files[0]);
    }
  };

  const removeFile = () => {
    setFile(null);
    setError(null);
    setProgress(0);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    if (onRemove) {
      onRemove();
    }
  };

  const uploadToMinIO = async (fileToUpload: File | null = file) => {
    const targetFile = fileToUpload;
    if (!targetFile) return;
    setIsUploading(true);
    setProgress(10);
    setError(null);

    try {
      // 1. Get Presigned URL from API Gateway
      const presignedRes = await fetchApi(`/content-svc/upload/presigned-url?filename=${encodeURIComponent(targetFile.name)}&contentType=${encodeURIComponent(targetFile.type)}&folder=${folder}`);
      setProgress(30);

      if (!presignedRes || !presignedRes.uploadUrl) {
        throw new Error('Could not get upload URL');
      }

      // 2. Upload file directly to MinIO using XMLHttpRequest for progress tracking
      return new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('PUT', presignedRes.uploadUrl, true);
        xhr.setRequestHeader('Content-Type', targetFile.type);

        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) {
            const percentComplete = 30 + Math.round((e.loaded / e.total) * 60); // progress from 30% to 90%
            setProgress(percentComplete);
          }
        };

        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            setProgress(100);
            onUploadSuccess(presignedRes.objectUrl);
            setTimeout(() => {
              setIsUploading(false);
              setFile(null); // Clear after success
            }, 1000);
            resolve();
          } else {
            reject(new Error(`Upload failed with status ${xhr.status}`));
          }
        };

        xhr.onerror = () => reject(new Error('Network error during upload'));
        xhr.send(targetFile);
      });

    } catch (err: any) {
      console.error('Upload Error:', err);
      setError(err.message || 'An error occurred during upload.');
      setIsUploading(false);
      setProgress(0);
    }
  };

  return (
    <div className="w-full">
      <div 
        className={`border-2 border-dashed rounded-lg p-6 flex flex-col items-center justify-center transition-colors
          ${isDragging ? 'border-primary bg-primary/5' : 'border-border bg-muted/20'}
          ${error ? 'border-destructive/50 bg-destructive/5' : ''}
          ${isUploading ? 'opacity-50 pointer-events-none' : ''}
        `}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => !file && !isUploading && fileInputRef.current?.click()}
      >
        <input 
          type="file" 
          ref={fileInputRef}
          className="hidden" 
          accept={accept}
          onChange={handleFileSelect}
        />

        {!file ? (
          <div className="text-center cursor-pointer">
            <UploadCloud className="w-10 h-10 text-muted-foreground mx-auto mb-4" />
            <p className="text-sm font-medium">{label}</p>
            <p className="text-xs text-muted-foreground mt-1">Maximum size: {maxSizeMB}MB</p>
          </div>
        ) : (
          <div className="w-full">
            <div className="flex flex-col bg-background p-3 rounded-md border gap-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-3 overflow-hidden">
                  {file.type.startsWith('audio/') ? (
                    <FileAudio className="w-8 h-8 text-blue-500 shrink-0" />
                  ) : (
                    <FileImage className="w-8 h-8 text-green-500 shrink-0" />
                  )}
                  <div className="truncate">
                    <p className="text-sm font-medium truncate">{file.name}</p>
                    <p className="text-xs text-muted-foreground">{(file.size / 1024 / 1024).toFixed(2)} MB</p>
                  </div>
                </div>
                {!isUploading && (
                  <Button variant="ghost" size="icon" onClick={(e) => { e.stopPropagation(); removeFile(); }} className="shrink-0 text-destructive">
                    <X className="w-4 h-4" />
                  </Button>
                )}
              </div>
              {file.type.startsWith('audio/') && (
                <div className="w-full" onClick={(e) => e.stopPropagation()}>
                  <audio controls src={URL.createObjectURL(file)} className="w-full h-8" />
                </div>
              )}
            </div>
            
            {isUploading && (
              <div className="mt-4 space-y-2">
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>Uploading...</span>
                  <span>{progress}%</span>
                </div>
                <Progress value={progress} className="h-2" />
              </div>
            )}
          </div>
        )}
      </div>

      {error && <p className="text-sm text-destructive mt-2">{error}</p>}
      
      {file && !isUploading && !autoUpload && (
        <Button onClick={() => uploadToMinIO()} className="w-full mt-4" disabled={isUploading}>
          Start Upload
        </Button>
      )}
    </div>
  );
});

DirectUploadZone.displayName = 'DirectUploadZone';
