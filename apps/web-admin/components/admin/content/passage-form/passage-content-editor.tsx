import React from 'react';
import { Loader2 } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { FileUpload } from '@/components/ui/file-upload';
import { RichTextEditor } from '@/components/ui/rich-text-editor';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export interface PassageContentEditorProps {
  parts: any[];
  passageTypes: any[];
  partId: string;
  setPartId: (val: string) => void;
  typeId: string;
  setTypeId: (val: string) => void;
  format: string;
  setFormat: (val: string) => void;
  content: string;
  setContent: (val: string) => void;
  transcript: string;
  setTranscript: (val: string) => void;
  translation: string;
  setTranslation: (val: string) => void;
  audioUrl: string;
  setAudioUrl: (val: string) => void;
  imageUrl: string;
  setImageUrl: (val: string) => void;
  errors: Record<string, string>;
  isListening: boolean;
  savingPassage: boolean;
  onSaveAndContinue: () => void;
  reviewStatus?: string;
  setReviewStatus?: (val: string) => void;
  isEditing?: boolean;
}

export function PassageContentEditor({
  parts,
  passageTypes,
  partId,
  setPartId,
  typeId,
  setTypeId,
  format,
  setFormat,
  content,
  setContent,
  transcript,
  setTranscript,
  translation,
  setTranslation,
  audioUrl,
  setAudioUrl,
  imageUrl,
  setImageUrl,
  errors,
  isListening,
  savingPassage,
  onSaveAndContinue,
  reviewStatus,
  setReviewStatus,
  isEditing,
}: PassageContentEditorProps) {
  const DIVIDER = '<hr class="passage-divider" />';
  const contents = (content || '').split(DIVIDER);
  const c1 = contents[0] || '';
  const c2 = contents[1] || '';
  const c3 = contents[2] || '';

  const translations = (translation || '').split(DIVIDER);
  const t1 = translations[0] || '';
  const t2 = translations[1] || '';
  const t3 = translations[2] || '';

  const handleContentChange = (index: number, val: string) => {
    const newContents = [c1, c2, c3];
    if (newContents[index] === val) return;
    newContents[index] = val;
    
    if (format === 'double') {
      setContent([newContents[0], newContents[1]].join(DIVIDER));
    } else if (format === 'triple') {
      setContent([newContents[0], newContents[1], newContents[2]].join(DIVIDER));
    } else {
      setContent(newContents[0]);
    }
  };

  const handleTranslationChange = (index: number, val: string) => {
    const newTranslations = [t1, t2, t3];
    if (newTranslations[index] === val) return;
    newTranslations[index] = val;
    
    if (format === 'double') {
      setTranslation([newTranslations[0], newTranslations[1]].join(DIVIDER));
    } else if (format === 'triple') {
      setTranslation([newTranslations[0], newTranslations[1], newTranslations[2]].join(DIVIDER));
    } else {
      setTranslation(newTranslations[0]);
    }
  };

  const partCode = parts.find((p) => String(p.id) === String(partId))?.code;

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/50">
        <h3 className="font-semibold text-slate-800">Passage</h3>
      </div>
      <div className="p-5 space-y-8">
        {/* Phân loại */}
        <div>
          <h4 className="text-sm font-semibold text-slate-700 mb-4 pb-2 border-b border-slate-100">
            Phân loại
          </h4>
          <div className="grid grid-cols-2 gap-5">
            <div className="space-y-2">
              <Label className="text-slate-700">
                Part <span className="text-rose-500">*</span>
              </Label>
              <Select value={partId} onValueChange={(val) => setPartId(val || '')}>
                <SelectTrigger className="w-full bg-white">
                  <SelectValue placeholder="Chọn Part">
                    {partId ? parts?.find((p) => String(p.id) === String(partId))?.name || partId : 'Chọn Part'}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {parts
                    .filter((p) => ['P3', 'P4', 'P6', 'P7'].includes(p.code))
                    .map((p) => (
                      <SelectItem key={p.id} value={String(p.id)}>
                        {p.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            
            {/* Passage Type */}
            {parts.find((p) => String(p.id) === String(partId))?.code !== 'P7' && (
              <div className="space-y-2">
                <Label className="text-slate-700">
                  Passage type
                </Label>
                <Select value={typeId} onValueChange={(val) => setTypeId(val || '')}>
                  <SelectTrigger className="w-full bg-white">
                    <SelectValue placeholder="Chọn loại passage">
                      {typeId ? passageTypes?.find((t) => String(t.id) === String(typeId))?.name || typeId : 'Chọn loại passage'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {passageTypes.map((t) => (
                      <SelectItem key={t.id} value={String(t.id)}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* Status (only when editing) */}
            {isEditing && reviewStatus !== undefined && setReviewStatus && (
              <div className="space-y-2">
                <Label className="text-slate-700">Trạng thái duyệt</Label>
                <Select value={reviewStatus} onValueChange={(val) => val && setReviewStatus(val as any)}>
                  <SelectTrigger className="w-full bg-white">
                    <SelectValue placeholder="Chọn trạng thái">
                      {reviewStatus === 'pending' ? <span className="flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-amber-400" /> Chờ duyệt</span> :
                       reviewStatus === 'approved' ? <span className="flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-emerald-500" /> Đã duyệt</span> :
                       reviewStatus === 'rejected' ? <span className="flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-rose-500" /> Từ chối</span> : 'Chọn trạng thái'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pending">
                      <span className="flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-amber-400" /> Chờ duyệt</span>
                    </SelectItem>
                    <SelectItem value="approved">
                      <span className="flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-emerald-500" /> Đã duyệt</span>
                    </SelectItem>
                    <SelectItem value="rejected">
                      <span className="flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-rose-500" /> Từ chối</span>
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* Format (only for P7) */}
            {parts.find((p) => String(p.id) === String(partId))?.code === 'P7' && (
              <div className="space-y-2">
                <Label className="text-slate-700">Định dạng (Format)</Label>
                <Select value={format} onValueChange={(val) => setFormat(val || '')}>
                  <SelectTrigger className="w-full bg-white">
                    <SelectValue placeholder="Chọn định dạng">
                      {format === 'single' ? 'Đoạn đơn (Single Passage)' :
                       format === 'double' ? 'Đoạn kép (Double Passage)' :
                       format === 'triple' ? 'Đoạn ba (Triple Passage)' : 'Chọn định dạng'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="single">Đoạn đơn (Single Passage)</SelectItem>
                    <SelectItem value="double">Đoạn kép (Double Passage)</SelectItem>
                    <SelectItem value="triple">Đoạn ba (Triple Passage)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
        </div>

        {/* Nội dung */}
        <div>
          <h4 className="text-sm font-semibold text-slate-700 mb-4 pb-2 border-b border-slate-100">
            Nội dung
          </h4>
          <div className="space-y-5">
            {!isListening && (partCode !== 'P7' || format === 'single') && (
              <div className="space-y-2">
                <div className="flex items-baseline justify-between">
                  <Label className="text-slate-700">
                    Content <span className="text-rose-500">*</span>
                  </Label>
                  <span className="text-[11px] text-slate-400">Văn bản hiển thị cho học viên</span>
                </div>
                <div className={errors['content'] ? 'ring-2 ring-rose-500 ring-offset-2 rounded-md' : ''}>
                  <RichTextEditor
                    value={c1}
                    onChange={(val) => handleContentChange(0, val)}
                    placeholder="Attention all staff. Beginning next Monday…"
                  />
                </div>
                {errors['content'] && (
                  <p className="text-xs text-rose-500 font-medium mt-2">{errors['content']}</p>
                )}
              </div>
            )}
            {!isListening && partCode === 'P7' && format !== 'single' && (
              <div className="space-y-6 bg-slate-50 p-4 rounded-lg border border-slate-100">
                {/* Đoạn 1 */}
                <div className="space-y-2">
                  <div className="flex items-baseline justify-between">
                    <Label className="text-slate-700 font-bold">Văn bản 1</Label>
                  </div>
                  <div className={errors['content'] ? 'ring-2 ring-rose-500 ring-offset-2 rounded-md' : ''}>
                    <RichTextEditor value={c1} onChange={(val) => handleContentChange(0, val)} />
                  </div>
                </div>

                {/* Đoạn 2 */}
                <div className="space-y-2">
                  <div className="flex items-baseline justify-between">
                    <Label className="text-slate-700 font-bold">Văn bản 2</Label>
                  </div>
                  <div className={errors['content'] ? 'ring-2 ring-rose-500 ring-offset-2 rounded-md' : ''}>
                    <RichTextEditor value={c2} onChange={(val) => handleContentChange(1, val)} />
                  </div>
                </div>

                {/* Đoạn 3 (Nếu triple) */}
                {format === 'triple' && (
                  <div className="space-y-2">
                    <div className="flex items-baseline justify-between">
                      <Label className="text-slate-700 font-bold">Văn bản 3</Label>
                    </div>
                    <div className={errors['content'] ? 'ring-2 ring-rose-500 ring-offset-2 rounded-md' : ''}>
                      <RichTextEditor value={c3} onChange={(val) => handleContentChange(2, val)} />
                    </div>
                  </div>
                )}
                {errors['content'] && (
                  <p className="text-xs text-rose-500 font-medium mt-2">{errors['content']}</p>
                )}
              </div>
            )}

            {isListening && (
              <div className="space-y-2">
                <div className="flex items-baseline justify-between">
                  <Label className="text-slate-700">
                    Transcript <span className="text-rose-500">*</span>
                  </Label>
                  <span className="text-[11px] text-slate-400">Bắt buộc với bài nghe</span>
                </div>
                <div className={errors['transcript'] ? 'ring-2 ring-rose-500 ring-offset-2 rounded-md' : ''}>
                  <RichTextEditor
                    value={transcript}
                    onChange={setTranscript}
                    placeholder="W: Are we still meeting the supplier at three?…"
                  />
                </div>
                {errors['transcript'] && (
                  <p className="text-xs text-rose-500 font-medium mt-2">{errors['transcript']}</p>
                )}
              </div>
            )}
            {/* Translation */}
            <div className="space-y-5">
              <div className="flex items-baseline justify-between">
                <Label className="text-slate-700">
                  Bản dịch (Translation)
                </Label>
                <span className="text-[11px] text-slate-400">Bản dịch tiếng Việt của nội dung/transcript</span>
              </div>
              
              {(!isListening && partCode === 'P7' && format !== 'single') ? (
                <div className="space-y-6 bg-emerald-50/30 p-4 rounded-lg border border-emerald-100">
                  {/* Dịch đoạn 1 */}
                  <div className="space-y-2">
                    <Label className="text-slate-700 font-bold">Bản dịch 1</Label>
                    <div className={errors['translation'] ? 'ring-2 ring-rose-500 ring-offset-2 rounded-md' : ''}>
                      <RichTextEditor value={t1} onChange={(val) => handleTranslationChange(0, val)} />
                    </div>
                  </div>

                  {/* Dịch đoạn 2 */}
                  <div className="space-y-2">
                    <Label className="text-slate-700 font-bold">Bản dịch 2</Label>
                    <div className={errors['translation'] ? 'ring-2 ring-rose-500 ring-offset-2 rounded-md' : ''}>
                      <RichTextEditor value={t2} onChange={(val) => handleTranslationChange(1, val)} />
                    </div>
                  </div>

                  {/* Dịch đoạn 3 (Nếu triple) */}
                  {format === 'triple' && (
                    <div className="space-y-2">
                      <Label className="text-slate-700 font-bold">Bản dịch 3</Label>
                      <div className={errors['translation'] ? 'ring-2 ring-rose-500 ring-offset-2 rounded-md' : ''}>
                        <RichTextEditor value={t3} onChange={(val) => handleTranslationChange(2, val)} />
                      </div>
                    </div>
                  )}
                  {errors['translation'] && (
                    <p className="text-xs text-rose-500 font-medium mt-2">{errors['translation']}</p>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  <div className={errors['translation'] ? 'ring-2 ring-rose-500 ring-offset-2 rounded-md' : ''}>
                    <RichTextEditor
                      value={translation}
                      onChange={setTranslation}
                      placeholder="Nhập bản dịch tiếng Việt..."
                    />
                  </div>
                  {errors['translation'] && (
                    <p className="text-xs text-rose-500 font-medium mt-2">{errors['translation']}</p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Media */}
        <div>
          <h4 className="text-sm font-semibold text-slate-700 mb-4 pb-2 border-b border-slate-100">
            Media
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            {isListening && (
              <div className="space-y-2">
                <div className="flex items-baseline justify-between">
                  <Label className="text-slate-700">Audio URL</Label>
                  <span className="text-[11px] text-slate-400">Nên có</span>
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    value={audioUrl}
                    onChange={(e) => setAudioUrl(e.target.value)}
                    placeholder="https://..."
                    className="flex-1 bg-white"
                  />
                  <FileUpload
                    folder="passages"
                    accept="audio/*"
                    label="Upload Audio"
                    onUploadComplete={(url) => setAudioUrl(url)}
                  />
                </div>
              </div>
            )}
            <div className="space-y-2">
              <div className="flex items-baseline justify-between">
                <Label className="text-slate-700">Image URL</Label>
                <span className="text-[11px] text-slate-400">Tuỳ chọn</span>
              </div>
              <div className="flex items-center gap-2">
                <Input
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder="https://..."
                  className="flex-1 bg-white"
                />
                <FileUpload
                  folder="passages"
                  accept="image/*"
                  label="Upload Image"
                  onUploadComplete={(url) => setImageUrl(url)}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="px-5 py-4 border-t border-slate-100 bg-slate-50/50 flex justify-end">
        <Button
          onClick={onSaveAndContinue}
          disabled={savingPassage}
          className="bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm"
        >
          {savingPassage && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Lưu & Tiếp tục · Bộ câu hỏi
        </Button>
      </div>
    </div>
  );
}
