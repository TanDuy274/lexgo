'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { fetchApi } from '@/lib/api';
import { ArrowLeft, Loader2, Sparkles, AlertCircle, CheckCircle2, X, XCircle, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';

export default function GenerateAiPage() {
  const router = useRouter();
  
  const [parts, setParts] = useState<any[]>([]);
  const [grammarTopics, setGrammarTopics] = useState<any[]>([]);
  const [vocabTopics, setVocabTopics] = useState<any[]>([]);
  const [questionFormats, setQuestionFormats] = useState<any[]>([]);
  
  const [qfSearch, setQfSearch] = useState('');
  const [gtSearch, setGtSearch] = useState('');
  const [vtSearch, setVtSearch] = useState('');
  
  const [grammarTopicIds, setGrammarTopicIds] = useState<number[]>([]);
  const [vocabTopicIds, setVocabTopicIds] = useState<number[]>([]);
  const [questionFormatIds, setQuestionFormatIds] = useState<number[]>([]);
  
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  // Form state
  const [partId, setPartId] = useState<string>('');
  const [count, setCount] = useState<number | string>(5);
  const [difficulty, setDifficulty] = useState<string>('medium');
  const [styleNotes, setStyleNotes] = useState<string>('');
  
  // Job state
  const [jobId, setJobId] = useState<string | null>(null);
  const [jobStatus, setJobStatus] = useState<string | null>(null);
  const [createdQuestionIds, setCreatedQuestionIds] = useState<string[]>([]);
  
  useEffect(() => {
    loadTaxonomy();
  }, []);
  
  // Polling for job status
  useEffect(() => {
    let interval: NodeJS.Timeout;
    
    if (jobId && ['queued', 'processing'].includes(jobStatus || 'queued')) {
      interval = setInterval(async () => {
        try {
          const res = await fetchApi(`/ai-svc/generate/job/${jobId}`);
          setJobStatus(res.status);
          
          if (res.status === 'done') {
            setCreatedQuestionIds(res.created_question_ids || []);
            clearInterval(interval);
          } else if (res.status === 'failed') {
            setError(res.error_message || 'Quá trình sinh câu hỏi thất bại');
            clearInterval(interval);
          }
        } catch (err) {
          console.error("Error polling job status", err);
        }
      }, 3000);
    }
    
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [jobId, jobStatus]);

  const loadTaxonomy = async () => {
    try {
      const [pData, gData, vData, qfData] = await Promise.all([
        fetchApi('/content-svc/taxonomy/parts').catch(() => []),
        fetchApi('/content-svc/taxonomy/grammar-topics').catch(() => []),
        fetchApi('/content-svc/taxonomy/vocab-topics').catch(() => []),
        fetchApi('/content-svc/taxonomy/question-formats').catch(() => [])
      ]);
      setParts(pData);
      setGrammarTopics(gData);
      setVocabTopics(vData);
      setQuestionFormats(qfData);
      
      // Select Part 5 by default if exists
      const p5 = pData.find((p: any) => p.code === 'P5');
      if (p5) setPartId(p5.id.toString());
    } catch (e) {
      console.error("Failed to load taxonomy", e);
    }
  };

  const handleGenerate = async () => {
    if (!partId) {
      setError('Vui lòng chọn Part');
      return;
    }
    
    const selectedPart = parts.find(p => p.id.toString() === partId);
    
    setLoading(true);
    setError(null);
    setJobId(null);
    setJobStatus('queued');
    setCreatedQuestionIds([]);
    
    try {
      const payload = {
        exam_id: 1, // TOEIC
        part_id: parseInt(partId),
        part_code: selectedPart?.code || 'P5',
        count: typeof count === 'number' ? count : (parseInt(count) || 5),
        difficulty: difficulty,
        grammar_topic_ids: grammarTopicIds,
        vocab_topic_ids: vocabTopicIds,
        question_format_ids: questionFormatIds,
        style_notes: styleNotes || null
      };
      
      const res = await fetchApi('/ai-svc/generate/question', {
        method: 'POST',
        body: JSON.stringify(payload)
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
      console.error("Lỗi khi hủy job:", e);
      setError(e.message || 'Lỗi khi hủy tiến trình');
    }
  };

  const viewQuestions = () => {
    router.push('/dashboard/content/questions?status=pending');
  };

  const toggleArrayItem = (setter: React.Dispatch<React.SetStateAction<number[]>>, id: number) => {
    setter(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  const filteredQf = questionFormats.filter(t => t.name.toLowerCase().includes(qfSearch.toLowerCase()));
  const filteredGt = grammarTopics.filter(t => t.name.toLowerCase().includes(gtSearch.toLowerCase()));
  const filteredVt = vocabTopics.filter(t => t.name.toLowerCase().includes(vtSearch.toLowerCase()));

  return (
    <div className="mx-auto max-w-5xl space-y-6 animate-in fade-in duration-300 pb-20">
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={() => router.back()}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">Sinh câu hỏi bằng AI</h2>
          <p className="mt-1 text-sm text-slate-500">Tự động tạo câu hỏi TOEIC chất lượng cao với Gemini 1.5 Pro</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <CardHeader>
            <CardTitle>Cấu hình sinh</CardTitle>
            <CardDescription>Thiết lập thông số cho LLM</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label>Phần thi (Part)</Label>
              <Select value={partId} onValueChange={(v) => setPartId(v || '')} disabled={loading || !!jobId}>
                <SelectTrigger>
                  <SelectValue placeholder="Chọn Part" />
                </SelectTrigger>
                <SelectContent>
                  {parts.map(p => (
                    <SelectItem key={p.id} value={p.id.toString()}>{p.name} ({p.code})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Số lượng câu</Label>
                <Input 
                  type="number" 
                  min={1} max={20} 
                  value={count} 
                  onChange={e => setCount(e.target.value === '' ? '' : parseInt(e.target.value))} 
                  disabled={loading || !!jobId}
                />
              </div>
              <div className="space-y-2">
                <Label>Độ khó</Label>
                <Select value={difficulty} onValueChange={(v) => setDifficulty(v || '')} disabled={loading || !!jobId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="easy">Dễ (Easy)</SelectItem>
                    <SelectItem value="medium">Trung bình (Medium)</SelectItem>
                    <SelectItem value="hard">Khó (Hard)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            
            <div className="space-y-2">
              <Label>Ghi chú cho AI (Style Notes)</Label>
              <textarea 
                className="flex min-h-[80px] w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm ring-offset-white placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                placeholder="VD: Chủ đề về công nghệ thông tin, nhân vật tên John..." 
                value={styleNotes}
                onChange={e => setStyleNotes(e.target.value)}
                disabled={loading || !!jobId}
                rows={3}
              />
            </div>
            
            {/* Taxonomy Selection Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4 border-t border-slate-100">
              {/* Question Formats */}
              <div className="space-y-3 bg-slate-50 p-4 rounded-lg border border-slate-100 flex flex-col">
                <Label className="text-slate-800 font-medium border-b border-slate-200 pb-2">Định dạng câu hỏi</Label>
                <Input 
                  placeholder="Tìm định dạng..." 
                  value={qfSearch} 
                  onChange={e => setQfSearch(e.target.value)} 
                  className="h-8 text-xs bg-white" 
                  disabled={loading || !!jobId}
                />
                <div className="flex flex-col gap-2.5 overflow-y-auto pr-2 custom-scrollbar flex-1" style={{ maxHeight: '200px' }}>
                  {filteredQf.map(item => (
                    <div key={item.id} className="flex items-start space-x-2">
                      <Checkbox 
                        id={`qf-${item.id}`} 
                        checked={questionFormatIds.includes(item.id)}
                        onCheckedChange={() => toggleArrayItem(setQuestionFormatIds, item.id)}
                        className="mt-0.5"
                        disabled={loading || !!jobId}
                      />
                      <label htmlFor={`qf-${item.id}`} className="text-sm text-slate-600 leading-none cursor-pointer">
                        {item.name}
                      </label>
                    </div>
                  ))}
                  {filteredQf.length === 0 && <span className="text-xs text-slate-400">Không tìm thấy</span>}
                </div>
              </div>

              {/* Grammar Topics */}
              <div className="space-y-3 bg-slate-50 p-4 rounded-lg border border-slate-100 flex flex-col">
                <Label className="text-slate-800 font-medium border-b border-slate-200 pb-2">Ngữ pháp</Label>
                <Input 
                  placeholder="Tìm ngữ pháp..." 
                  value={gtSearch} 
                  onChange={e => setGtSearch(e.target.value)} 
                  className="h-8 text-xs bg-white" 
                  disabled={loading || !!jobId}
                />
                <div className="flex flex-col gap-2.5 overflow-y-auto pr-2 custom-scrollbar flex-1" style={{ maxHeight: '200px' }}>
                  {filteredGt.map(item => (
                    <div key={item.id} className="flex items-start space-x-2">
                      <Checkbox 
                        id={`gt-${item.id}`} 
                        checked={grammarTopicIds.includes(item.id)}
                        onCheckedChange={() => toggleArrayItem(setGrammarTopicIds, item.id)}
                        className="mt-0.5"
                        disabled={loading || !!jobId}
                      />
                      <label htmlFor={`gt-${item.id}`} className="text-sm text-slate-600 leading-none cursor-pointer">
                        {item.name}
                      </label>
                    </div>
                  ))}
                  {filteredGt.length === 0 && <span className="text-xs text-slate-400">Không tìm thấy</span>}
                </div>
              </div>

              {/* Vocab Topics */}
              <div className="space-y-3 bg-slate-50 p-4 rounded-lg border border-slate-100 flex flex-col">
                <Label className="text-slate-800 font-medium border-b border-slate-200 pb-2">Từ vựng</Label>
                <Input 
                  placeholder="Tìm từ vựng..." 
                  value={vtSearch} 
                  onChange={e => setVtSearch(e.target.value)} 
                  className="h-8 text-xs bg-white" 
                  disabled={loading || !!jobId}
                />
                <div className="flex flex-col gap-2.5 overflow-y-auto pr-2 custom-scrollbar flex-1" style={{ maxHeight: '200px' }}>
                  {filteredVt.map(item => (
                    <div key={item.id} className="flex items-start space-x-2">
                      <Checkbox 
                        id={`vt-${item.id}`} 
                        checked={vocabTopicIds.includes(item.id)}
                        onCheckedChange={() => toggleArrayItem(setVocabTopicIds, item.id)}
                        className="mt-0.5"
                        disabled={loading || !!jobId}
                      />
                      <label htmlFor={`vt-${item.id}`} className="text-sm text-slate-600 leading-none cursor-pointer">
                        {item.name}
                      </label>
                    </div>
                  ))}
                  {filteredVt.length === 0 && <span className="text-xs text-slate-400">Không tìm thấy</span>}
                </div>
              </div>
            </div>
            
          </CardContent>
          <CardFooter>
            <Button 
              onClick={handleGenerate} 
              disabled={loading || !!jobId || !partId}
              className="w-full bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white"
            >
              {loading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Sparkles className="h-4 w-4 mr-2" />}
              Bắt đầu sinh
            </Button>
          </CardFooter>
        </Card>
        </div>

        <div className="space-y-6">
          {error && (
            <div className="relative w-full rounded-lg border border-red-200 bg-red-50 p-4 text-red-900 [&>svg]:absolute [&>svg]:left-4 [&>svg]:top-4 [&>svg]:text-red-900">
              <AlertCircle className="h-4 w-4" />
              <h5 className="mb-1 font-medium leading-none tracking-tight pl-7">Lỗi</h5>
              <div className="text-sm [&_p]:leading-relaxed pl-7">{error}</div>
            </div>
          )}

          {jobId && (
            <Card className="border-indigo-100 shadow-md">
              <CardHeader className="bg-indigo-50/50 pb-4">
                <CardTitle className="text-indigo-800 text-lg flex items-center gap-2">
                  Trạng thái công việc
                  {jobStatus === 'done' && <Badge className="bg-emerald-500">Hoàn thành</Badge>}
                  {jobStatus === 'failed' && <Badge variant="destructive">Thất bại</Badge>}
                  {jobStatus === 'cancelled' && <Badge variant="destructive" className="bg-slate-500">Đã hủy</Badge>}
                  {['queued', 'processing'].includes(jobStatus || '') && (
                    <Badge variant="outline" className="border-indigo-300 text-indigo-700 bg-indigo-50 animate-pulse">
                      Đang xử lý
                    </Badge>
                  )}
                </CardTitle>
                <CardDescription>ID: <code className="text-xs">{jobId}</code></CardDescription>
              </CardHeader>
              <CardContent className="pt-6">
                <div className="space-y-4">
                  <div className="flex items-center gap-3">
                    <div className={`h-8 w-8 rounded-full flex items-center justify-center ${jobStatus === 'queued' ? 'bg-indigo-100 text-indigo-600' : 'bg-indigo-600 text-white'}`}>
                      {jobStatus === 'queued' ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-5 w-5" />}
                    </div>
                    <div>
                      <p className="font-medium text-sm">Đang xếp hàng</p>
                      <p className="text-xs text-slate-500">Chờ worker nhận job</p>
                    </div>
                  </div>
                  
                  <div className="flex items-center gap-3">
                    <div className={`h-8 w-8 rounded-full flex items-center justify-center ${
                      ['queued'].includes(jobStatus || '') ? 'bg-slate-100 text-slate-400' : 
                      jobStatus === 'processing' ? 'bg-indigo-100 text-indigo-600' : 'bg-indigo-600 text-white'
                    }`}>
                      {jobStatus === 'processing' ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-5 w-5" />}
                    </div>
                    <div>
                      <p className="font-medium text-sm">Đang xử lý</p>
                      <p className="text-xs text-slate-500">LLM đang sinh câu hỏi (có thể mất 10-30s)</p>
                    </div>
                  </div>
                  
                  <div className="flex items-center gap-3">
                    <div className={`h-8 w-8 rounded-full flex items-center justify-center ${
                      ['queued', 'processing'].includes(jobStatus || '') ? 'bg-slate-100 text-slate-400' : 
                      jobStatus === 'failed' ? 'bg-red-100 text-red-600' : 
                      jobStatus === 'cancelled' ? 'bg-slate-100 text-slate-600' : 
                      'bg-emerald-100 text-emerald-600'
                    }`}>
                      {jobStatus === 'failed' ? <X className="h-5 w-5" /> : 
                       jobStatus === 'cancelled' ? <XCircle className="h-5 w-5" /> : 
                       <CheckCircle2 className="h-5 w-5" />}
                    </div>
                    <div>
                      <p className="font-medium text-sm">Hoàn tất</p>
                      <p className="text-xs text-slate-500">Lưu kết quả vào Database</p>
                    </div>
                  </div>
                </div>

                {['queued', 'processing'].includes(jobStatus || '') && (
                  <div className="pt-6 mt-6 flex justify-center border-t border-slate-100">
                    <Button variant="destructive" onClick={handleCancel} className="w-full sm:w-auto">
                      <XCircle className="h-4 w-4 mr-2" />
                      Hủy tiến trình
                    </Button>
                  </div>
                )}
                
                {['done', 'failed', 'cancelled'].includes(jobStatus || '') && (
                  <div className="pt-6 mt-6 flex justify-center border-t border-slate-100">
                    <Button variant="outline" onClick={() => setJobId(null)} className="w-full sm:w-auto">
                      <RotateCcw className="h-4 w-4 mr-2" />
                      Tạo tác vụ mới
                    </Button>
                  </div>
                )}

                {jobStatus === 'done' && createdQuestionIds.length > 0 && (
                  <div className="mt-6 p-4 bg-emerald-50 rounded-lg border border-emerald-100">
                    <p className="text-sm font-medium text-emerald-800 mb-2">
                      Đã tạo thành công {createdQuestionIds.length} câu hỏi.
                    </p>
                    <Button onClick={viewQuestions} className="w-full bg-emerald-600 hover:bg-emerald-700 text-white">
                      Xem câu hỏi chờ duyệt
                    </Button>
                    <Button variant="outline" onClick={() => setJobId(null)} className="w-full mt-2">
                      Sinh tiếp
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}