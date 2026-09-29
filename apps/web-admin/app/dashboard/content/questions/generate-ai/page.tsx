'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { fetchApi } from '@/lib/api';
import { ArrowLeft, Loader2, Sparkles, AlertCircle, X, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { useAiGenerate } from '@/components/admin/content/ai-generate/useAiGenerate';
import { JobStatusCard } from '@/components/admin/content/ai-generate/JobStatusCard';
import { TaxonomySelector } from '@/components/admin/content/ai-generate/TaxonomySelector';
import { Checkbox } from '@/components/ui/checkbox';
import { DirectUploadZone, DirectUploadZoneRef } from '@/components/admin/content/shared/direct-upload-zone';

// Parts dành cho Question (câu hỏi độc lập, không cần passage)
const QUESTION_PART_CODES = ['P1', 'P2', 'P5'];

function toggleId(ids: number[], id: number): number[] {
  return ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
}

export default function GenerateQuestionAiPage() {
  const router = useRouter();
  const { loading, error, jobId, jobStatus, createdQuestionIds, handleGenerate, handleCancel, resetJob } = useAiGenerate();

  // Taxonomy data
  const [parts, setParts] = useState<any[]>([]);
  const [grammarTopics, setGrammarTopics] = useState<any[]>([]);
  const [vocabTopics, setVocabTopics] = useState<any[]>([]);
  const [questionFormats, setQuestionFormats] = useState<any[]>([]);

  // Taxonomy search
  const [qfSearch, setQfSearch] = useState('');
  const [gtSearch, setGtSearch] = useState('');
  const [vtSearch, setVtSearch] = useState('');

  // Taxonomy selections
  const [grammarTopicIds, setGrammarTopicIds] = useState<number[]>([]);
  const [vocabTopicIds, setVocabTopicIds] = useState<number[]>([]);
  const [questionFormatIds, setQuestionFormatIds] = useState<number[]>([]);

  // Form fields
  const [partId, setPartId] = useState<string>('');
  const [count, setCount] = useState<number | string>(5);
  const [difficulty, setDifficulty] = useState<string>('medium');
  const [styleNotes, setStyleNotes] = useState<string>('');
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const uploadZoneRef = useRef<DirectUploadZoneRef>(null);

  useEffect(() => {
    loadTaxonomy();
  }, []);

  const loadTaxonomy = async () => {
    try {
      const [pData, gData, vData, qfData] = await Promise.all([
        fetchApi('/content-svc/taxonomy/parts').catch(() => []),
        fetchApi('/content-svc/taxonomy/grammar-topics').catch(() => []),
        fetchApi('/content-svc/taxonomy/vocab-topics').catch(() => []),
        fetchApi('/content-svc/taxonomy/question-formats').catch(() => []),
      ]);
      // Chỉ giữ P1, P2, P5
      const filtered = (pData as any[]).filter((p: any) => QUESTION_PART_CODES.includes(p.code));
      setParts(filtered);
      setGrammarTopics(gData);
      setVocabTopics(vData);
      setQuestionFormats(qfData);
      // Mở từ Tổng quan ("Sinh 10 câu" cho phần học viên yếu): ?part=5&topic=2&count=10 điền sẵn; mặc định P5
      const q = new URLSearchParams(window.location.search);
      const wanted =
        filtered.find((p: any) => p.code === `P${q.get('part') ?? '5'}`) ?? filtered.find((p: any) => p.code === 'P5');
      if (wanted) setPartId(wanted.id.toString());
      const topic = Number(q.get('topic'));
      if (topic && (gData as any[]).some((t: any) => t.id === topic)) setGrammarTopicIds([topic]);
      const n = Number(q.get('count'));
      if (n > 0) setCount(n);
    } catch (e) {
      console.error('Failed to load taxonomy', e);
    }
  };

  const isJobActive = !!jobId;
  const selectedPart = parts.find((p) => p.id.toString() === partId);
  const isListeningPart = ['P1', 'P2'].includes(selectedPart?.code || '');
  const isImagePart = selectedPart?.code === 'P1';

  // Force count to 1 if image is uploaded for P1. Otherwise let it be whatever the user types (even empty string).
  const displayCount = (isImagePart && imageUrl) ? 1 : count;
  const effectiveCount = (isImagePart && imageUrl) ? 1 : (typeof count === 'number' ? count : parseInt(count as string) || 5);

  const onSubmit = async () => {
    if (!partId) return;

    if (isImagePart && !imageUrl) {
      alert('Vui lòng tải ảnh lên trước khi sinh câu hỏi Part 1');
      return;
    }

    await handleGenerate({
      exam_id: 1,
      part_id: parseInt(partId),
      part_code: selectedPart?.code || 'P5',
      count: effectiveCount,
      difficulty,
      grammar_topic_ids: grammarTopicIds,
      vocab_topic_ids: vocabTopicIds,
      question_format_ids: questionFormatIds,
      style_notes: styleNotes || null,
      audio_config: { enabled: audioEnabled },
      image_config: imageUrl ? { enabled: true, mode: 'upload', image_url: imageUrl } : { enabled: false, mode: 'upload' },
    });
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 animate-in fade-in duration-300 pb-20">
      {/* Header */}
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={() => router.back()}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">Sinh câu hỏi bằng AI</h2>
          <p className="mt-1 text-sm text-slate-500">
            Tự động tạo câu hỏi TOEIC Part 1, 2, 5 — độc lập, không cần passage
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Form */}
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Cấu hình sinh</CardTitle>
              <CardDescription>Thiết lập thông số cho LLM</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Part */}
              <div className="space-y-2">
                <Label>Phần thi (Part)</Label>
                <Select value={partId} onValueChange={(v) => setPartId(v || '')} disabled={loading || isJobActive}>
                  <SelectTrigger>
                    <SelectValue placeholder="Chọn Part">
                      {parts.find(p => p.id.toString() === partId) 
                        ? `${parts.find(p => p.id.toString() === partId)?.name} (${parts.find(p => p.id.toString() === partId)?.code})` 
                        : "Chọn Part"}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {parts.map((p) => (
                      <SelectItem key={p.id} value={p.id.toString()}>
                        {p.name} ({p.code})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                {/* Count */}
                <div className="space-y-2">
                  <Label>Số lượng câu {isImagePart && imageUrl && <span className="text-emerald-600 font-medium">(Khóa ở 1 câu/ảnh)</span>}</Label>
                  <Input
                    type="number"
                    min={1}
                    max={20}
                    value={displayCount}
                    onChange={(e) => setCount(e.target.value === '' ? '' : parseInt(e.target.value))}
                    disabled={loading || isJobActive || (isImagePart && !!imageUrl)}
                  />
                </div>

                {/* Difficulty */}
                <div className="space-y-2">
                  <Label>Độ khó</Label>
                  <Select value={difficulty} onValueChange={(v) => v && setDifficulty(v)} disabled={loading || isJobActive}>
                    <SelectTrigger>
                    <SelectValue>
                      {difficulty === 'easy' ? 'Dễ' : difficulty === 'medium' ? 'Trung bình' : 'Khó'}
                    </SelectValue>
                  </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="easy">Dễ</SelectItem>
                      <SelectItem value="medium">Trung bình</SelectItem>
                      <SelectItem value="hard">Khó</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Optional Settings */}
              {isListeningPart && (
                <div className="flex items-center space-x-2 pt-2 pb-2">
                  <Checkbox
                    id="audio-toggle"
                    checked={audioEnabled}
                    onCheckedChange={(checked) => setAudioEnabled(checked as boolean)}
                    disabled={loading || isJobActive}
                  />
                  <div className="grid gap-1.5 leading-none">
                    <label
                      htmlFor="audio-toggle"
                      className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                    >
                      Sinh âm thanh tự động (TTS)
                    </label>
                    <p className="text-xs text-slate-500">
                      Tự động tạo file nghe bằng giọng bản xứ chuẩn.
                    </p>
                  </div>
                </div>
              )}

              {/* Image Upload for Part 1 */}
              {isImagePart && (
                <div className="space-y-2 pt-2">
                  <Label>Hình ảnh (Bắt buộc cho mô tả chính xác)</Label>
                  <p className="text-xs text-slate-500 mb-2">
                    Tải lên hình ảnh muốn AI phân tích. AI sẽ sinh ra 1 câu hỏi Part 1 mô tả bức ảnh này.
                  </p>
                  {!imageUrl && (
                    <DirectUploadZone
                      ref={uploadZoneRef}
                      folder="questions"
                      accept="image/*"
                      maxSizeMB={5}
                      autoUpload={true}
                      onUploadSuccess={(url) => setImageUrl(url)}
                      onRemove={() => setImageUrl(null)}
                    />
                  )}
                  {imageUrl && (
                    <div className="mt-4 border rounded-md overflow-hidden bg-slate-50 border-emerald-200 animate-in fade-in zoom-in-95 duration-200">
                      <div className="p-2.5 bg-emerald-50/80 text-emerald-700 text-sm font-medium border-b border-emerald-100 flex items-center justify-between">
                        <span>Đã tải ảnh lên thành công! Ảnh này sẽ được AI dùng để sinh câu hỏi.</span>
                        <div className="flex items-center space-x-2">
                          <Button 
                            variant="ghost" 
                            size="sm" 
                            onClick={() => {
                              setImageUrl(null);
                              setTimeout(() => uploadZoneRef.current?.openPicker(), 50);
                            }} 
                            className="h-7 px-2 text-emerald-700 hover:text-emerald-900 hover:bg-emerald-200/50"
                          >
                            <RefreshCw className="w-4 h-4 mr-1" /> Đổi ảnh
                          </Button>
                          <Button 
                            variant="ghost" 
                            size="sm" 
                            onClick={() => setImageUrl(null)} 
                            className="h-7 px-2 text-rose-600 hover:text-rose-800 hover:bg-rose-100/50"
                          >
                            <X className="w-4 h-4 mr-1" /> Xóa
                          </Button>
                        </div>
                      </div>
                      <div className="p-4 flex justify-center bg-white/50">
                        <img src={imageUrl} alt="preview" className="max-h-72 w-auto object-contain rounded shadow-sm border" />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Style notes */}
              <div className="space-y-2">
                <Label>Ghi chú cho AI (Style Notes)</Label>
                <textarea
                  className="flex min-h-[80px] w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-50"
                  placeholder="VD: Chủ đề về công nghệ thông tin, nhân vật tên John..."
                  value={styleNotes}
                  onChange={(e) => setStyleNotes(e.target.value)}
                  disabled={loading || isJobActive}
                  rows={3}
                />
              </div>

              {/* Taxonomy Selectors */}
              <TaxonomySelector
                questionFormats={questionFormats}
                grammarTopics={grammarTopics}
                vocabTopics={vocabTopics}
                selectedFormatIds={questionFormatIds}
                selectedGrammarIds={grammarTopicIds}
                selectedVocabIds={vocabTopicIds}
                onToggleFormat={(id) => setQuestionFormatIds((prev) => toggleId(prev, id))}
                onToggleGrammar={(id) => setGrammarTopicIds((prev) => toggleId(prev, id))}
                onToggleVocab={(id) => setVocabTopicIds((prev) => toggleId(prev, id))}
                qfSearch={qfSearch}
                gtSearch={gtSearch}
                vtSearch={vtSearch}
                onQfSearchChange={setQfSearch}
                onGtSearchChange={setGtSearch}
                onVtSearchChange={setVtSearch}
                disabled={loading || isJobActive}
              />
            </CardContent>
            <CardFooter>
              <Button
                onClick={onSubmit}
                disabled={loading || isJobActive || !partId}
                className="w-full bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white"
              >
                {loading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Sparkles className="h-4 w-4 mr-2" />}
                Bắt đầu sinh
              </Button>
            </CardFooter>
          </Card>
        </div>

        {/* Right column: error + job status */}
        <div className="space-y-6">
          {error && (
            <div className="relative w-full rounded-lg border border-red-200 bg-red-50 p-4 text-red-900">
              <AlertCircle className="h-4 w-4 absolute top-4 left-4" />
              <h5 className="mb-1 font-medium leading-none tracking-tight pl-7">Lỗi</h5>
              <div className="text-sm pl-7">{error}</div>
            </div>
          )}

          {jobId && (
            <JobStatusCard
              jobId={jobId}
              jobStatus={jobStatus}
              createdQuestionIds={createdQuestionIds}
              onCancel={handleCancel}
              onReset={resetJob}
              onViewResult={() => router.push('/dashboard/content/questions?status=pending')}
              resultLabel="Xem câu hỏi chờ duyệt"
            />
          )}
        </div>
      </div>
    </div>
  );
}