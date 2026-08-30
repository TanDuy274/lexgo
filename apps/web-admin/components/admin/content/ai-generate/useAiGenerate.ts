'use client';

import { useState, useEffect, useRef } from 'react';
import { fetchApi } from '@/lib/api';

export type JobStatus = 'queued' | 'processing' | 'done' | 'failed' | 'cancelled' | null;

export interface AiGenerateState {
  loading: boolean;
  error: string | null;
  jobId: string | null;
  jobStatus: JobStatus;
  createdQuestionIds: string[];
  handleGenerate: (payload: Record<string, unknown>) => Promise<void>;
  handleCancel: () => Promise<void>;
  resetJob: () => void;
}

export function useAiGenerate(): AiGenerateState {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [jobStatus, setJobStatus] = useState<JobStatus>(null);
  const [createdQuestionIds, setCreatedQuestionIds] = useState<string[]>([]);
  const pollingRef = useRef<NodeJS.Timeout | null>(null);

  // Polling for job status
  useEffect(() => {
    if (!jobId || !['queued', 'processing'].includes(jobStatus || '')) {
      if (pollingRef.current) clearInterval(pollingRef.current);
      return;
    }

    pollingRef.current = setInterval(async () => {
      try {
        const res = await fetchApi(`/ai-svc/generate/job/${jobId}`);
        setJobStatus(res.status as JobStatus);

        if (res.status === 'done') {
          setCreatedQuestionIds(res.created_question_ids || []);
          clearInterval(pollingRef.current!);
        } else if (['failed', 'cancelled'].includes(res.status)) {
          if (res.status === 'failed') {
            setError(res.error_message || 'Tác vụ thất bại, vui lòng thử lại.');
          }
          clearInterval(pollingRef.current!);
        }
      } catch (e) {
        console.error('Polling error:', e);
      }
    }, 2500);

    return () => {
      if (pollingRef.current) clearInterval(pollingRef.current);
    };
  }, [jobId, jobStatus]);

  const handleGenerate = async (payload: Record<string, unknown>) => {
    setLoading(true);
    setError(null);
    setJobId(null);
    setJobStatus('queued');
    setCreatedQuestionIds([]);

    try {
      const res = await fetchApi('/ai-svc/generate/question', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (res.job_id) {
        setJobId(res.job_id);
      } else {
        throw new Error('Không nhận được job_id từ server');
      }
    } catch (err: any) {
      setError(err.message || 'Có lỗi xảy ra khi gọi API');
      setJobStatus(null);
    } finally {
      setLoading(false);
    }
  };

  const handleCancel = async () => {
    if (!jobId) return;
    try {
      await fetchApi(`/ai-svc/generate/job/${jobId}/cancel`, { method: 'POST' });
      setJobStatus('cancelled');
      setError('Đã hủy tiến trình sinh câu hỏi theo yêu cầu.');
    } catch (e: any) {
      setError(e.message || 'Lỗi khi hủy tiến trình');
    }
  };

  const resetJob = () => {
    if (pollingRef.current) clearInterval(pollingRef.current);
    setJobId(null);
    setJobStatus(null);
    setCreatedQuestionIds([]);
    setError(null);
  };

  return { loading, error, jobId, jobStatus, createdQuestionIds, handleGenerate, handleCancel, resetJob };
}
