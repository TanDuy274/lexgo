"use client";

import { useState, useEffect, useRef } from "react";
import { fetchApi } from "@/lib/api";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ConfirmModal } from "@/components/admin/content/shared/confirm-modal";
import { DirectUploadZone } from "@/components/admin/content/shared/direct-upload-zone";
import { Wand2, Keyboard as KeyboardIcon, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { IPAKeyboard } from "@/components/admin/content/shared/ipa-keyboard";

interface VocabularyFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialData?: any;
  onSuccess: () => void;
}

export function VocabularyForm({
  open,
  onOpenChange,
  initialData,
  onSuccess,
}: VocabularyFormProps) {
  const [loading, setLoading] = useState(false);
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [lastLookedUpWord, setLastLookedUpWord] = useState("");
  const [dictionaryError, setDictionaryError] = useState<string | null>(null);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [suggestion, setSuggestion] = useState<string | null>(null);
  const [showIPA, setShowIPA] = useState(false);
  const [topics, setTopics] = useState<any[]>([]);
  // Magic Fill hỏi trạng thái job định kỳ; đóng form thì dừng hỏi
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const stopPolling = () => {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = null;
  };
  const [formData, setFormData] = useState({
    word: "",
    language: "en",
    partOfSpeech: "noun",
    pronunciation: "",
    meaningVi: "",
    meaningEn: "",
    exampleSentence: "",
    topicId: "",
    difficulty: "B1",
    audioUrl: "",
    reviewStatus: "approved",
  });

  useEffect(() => {
    if (!open) {
      stopPolling();
      setIsLookingUp(false);
    }
    return stopPolling;
  }, [open]);

  useEffect(() => {
    if (open) {
      loadTopics();
      setShowIPA(false);
      if (initialData) {
        setFormData({
          word: initialData.word || "",
          language: initialData.language || "en",
          partOfSpeech: initialData.partOfSpeech || "noun",
          pronunciation: initialData.pronunciation || "",
          meaningVi: initialData.meaningVi || "",
          meaningEn: initialData.meaningEn || "",
          exampleSentence: initialData.exampleSentence || "",
          topicId: initialData.topic?.id
            ? String(initialData.topic.id)
            : initialData.topicId
              ? String(initialData.topicId)
              : "",
          difficulty: initialData.difficulty || "B1",
          audioUrl: initialData.audioUrl || "",
          reviewStatus: initialData.reviewStatus || "approved",
        });
      } else {
        setFormData({
          word: "",
          language: "en",
          partOfSpeech: "noun",
          pronunciation: "",
          meaningVi: "",
          meaningEn: "",
          exampleSentence: "",
          topicId: "",
          difficulty: "B1",
          audioUrl: "",
          reviewStatus: "approved",
        });
        setLastLookedUpWord("");
      }
    }
  }, [open, initialData]);

  const loadTopics = async () => {
    try {
      const res = await fetchApi("/content-svc/taxonomy/vocab-topics");
      setTopics(Array.isArray(res) ? res : res.data || []);
    } catch (e) {
      console.error(e);
    }
  };

  const handleChange = (field: string, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleMagicFill = async () => {
    const currentWord = formData.word.trim();
    if (!currentWord) {
      toast.error("Vui lòng nhập từ vựng trước khi Magic Fill");
      return;
    }

    try {
      setIsLookingUp(true);
      setInlineError(null);
      setSuggestion(null);
      
      // 1. Trigger AI generation
      const triggerRes = await fetchApi("/ai-svc/generate/vocabulary", {
        method: "POST",
        body: JSON.stringify({ word: currentWord }),
      });
      
      const jobId = triggerRes.job_id;
      if (!jobId) throw new Error("Không nhận được Job ID từ AI Service");

      // 2. Poll job status
      stopPolling();
      pollRef.current = setInterval(async () => {
        try {
          const statusRes = await fetchApi(`/ai-svc/generate/job/${jobId}`);
          
          if (statusRes.status === "done") {
            stopPolling();
            setIsLookingUp(false);
            
            const data = statusRes.vocabulary_data;
            if (data) {
              setFormData((prev) => ({
                ...prev,
                meaningVi: data.meaning_vi || prev.meaningVi,
                meaningEn: data.meaning_en || prev.meaningEn,
                partOfSpeech: data.part_of_speech || prev.partOfSpeech,
                pronunciation: data.pronunciation || prev.pronunciation,
                exampleSentence: data.example_sentence || prev.exampleSentence,
                difficulty: data.difficulty || prev.difficulty,
                audioUrl: data.audio_url || prev.audioUrl,
                topicId: data.topic_id ? String(data.topic_id) : prev.topicId,
              }));
              toast.success(`Magic Fill thành công cho từ "${currentWord}"`);
            }
          } else if (statusRes.status === "failed") {
            stopPolling();
            setIsLookingUp(false);
            const errMsg = statusRes.error_message || "Magic Fill thất bại";
            const match = errMsg.match(/Có phải ý bạn là '(.*?)'/);
            if (match) {
              setInlineError(`Từ vựng '${currentWord}' không hợp lệ hoặc không có thật.`);
              setSuggestion(match[1]);
            } else {
              setInlineError(errMsg);
            }
          }
        } catch (pollErr) {
          console.error("Polling error:", pollErr);
        }
      }, 2000);

    } catch (e) {
      console.error("Magic Fill Error:", e);
      setIsLookingUp(false);
      setInlineError("Lỗi kết nối đến AI Service!");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      // Trạng thái duyệt đi qua endpoint /review riêng (admin tạo mới thì backend duyệt luôn)
      const { reviewStatus: _reviewStatus, ...payload } = formData;

      if (!payload.topicId) {
        setDictionaryError("Vui lòng chọn chủ đề (Topic).");
        setLoading(false);
        return;
      }
      (payload as any).topicId = Number(payload.topicId);

      if (!payload.audioUrl) {
        delete (payload as any).audioUrl;
      }

      let res;
      if (initialData?.id) {
        res = await fetchApi(`/content-svc/vocabulary/${initialData.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
          silent: true,
        });

        if (res && res.id && formData.reviewStatus !== (initialData.reviewStatus || 'pending')) {
          await fetchApi(`/content-svc/vocabulary/${initialData.id}/review`, {
            method: "PATCH",
            body: JSON.stringify({ status: formData.reviewStatus }),
          });
        }
      } else {
        res = await fetchApi("/content-svc/vocabulary", {
          method: "POST",
          body: JSON.stringify(payload),
          silent: true,
        });
      }

      if (res && res.id) {
        onSuccess();
        onOpenChange(false);
      } else {
        setDictionaryError("Lưu không thành công!");
      }
    } catch (error) {
      console.error(error);
      // vd. 409 "Từ ... đã có trong kho"
      setDictionaryError(error instanceof Error && error.message ? error.message : "Có lỗi xảy ra khi lưu từ vựng.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-4xl w-full bg-white p-0 overflow-hidden rounded-xl border-slate-200">
          <DialogHeader className="px-6 py-4 border-b border-slate-100 bg-slate-50/50">
            <DialogTitle className="text-xl font-semibold text-slate-800">
              {initialData ? "Chỉnh sửa từ vựng" : "Thêm từ vựng mới"}
            </DialogTitle>
            <DialogDescription className="text-slate-500 text-sm mt-1">
              Điền thông tin chi tiết cho từ vựng. Gợi ý: Hãy dùng tính năng 
              <span className="font-semibold text-indigo-600 ml-1">Magic Fill</span> để tiết kiệm thời gian!
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit}>
            <div className="px-6 py-5 max-h-[75vh] overflow-y-auto">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-5">
                  <div className="space-y-2 relative">
                    <div className="flex items-center justify-between">
                      <Label className="text-slate-700 font-medium">
                        Từ vựng (Word) <span className="text-red-500">*</span>
                      </Label>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 px-3 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-md shadow-sm flex items-center gap-1.5 transition-colors"
                        onClick={handleMagicFill}
                        disabled={isLookingUp || !formData.word.trim()}
                      >
                        <Wand2
                          className={`w-3.5 h-3.5 ${isLookingUp ? "animate-spin" : ""}`}
                        />{" "}
                        {isLookingUp ? "Đang xử lý..." : "Magic Fill"}
                      </Button>
                    </div>
                    <div className="relative">
                      <Input
                        value={formData.word}
                        onChange={(e) => handleChange("word", e.target.value)}
                        placeholder="e.g. Accomplish"
                        className="pr-10 border-slate-200 focus-visible:ring-indigo-500 text-base"
                      />
                      {isLookingUp && (
                        <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center text-indigo-500">
                          <Wand2 className="w-4 h-4 animate-spin" />
                        </div>
                      )}
                    </div>
                    {inlineError && (
                      <p className="text-red-500 text-sm mt-1">{inlineError}</p>
                    )}
                    {suggestion && (
                      <p className="text-indigo-600 text-sm mt-1">
                        Có phải ý bạn là:{" "}
                        <button
                          type="button"
                          onClick={() => {
                            handleChange("word", suggestion);
                            setSuggestion(null);
                            setInlineError(null);
                          }}
                          className="font-semibold underline hover:text-indigo-800"
                        >
                          {suggestion}
                        </button>
                        ?
                      </p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label className="text-slate-700 font-medium">
                      Loại từ (Part of Speech)
                    </Label>
                    <Select
                      value={formData.partOfSpeech}
                      onValueChange={(v) => handleChange("partOfSpeech", v || '')}
                    >
                      <SelectTrigger className="border-slate-200 focus:ring-indigo-500">
                        <SelectValue placeholder="Chọn loại từ">
                          {(val) => {
                            const labels: Record<string, string> = {
                              noun: "Danh từ (Noun)",
                              verb: "Động từ (Verb)",
                              adj: "Tính từ (Adjective)",
                              adv: "Trạng từ (Adverb)",
                              prep: "Giới từ (Preposition)",
                              conj: "Liên từ (Conjunction)",
                              pron: "Đại từ (Pronoun)",
                            };
                            return val
                              ? labels[val as string] || val
                              : "Chọn loại từ";
                          }}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="noun">Danh từ (Noun)</SelectItem>
                        <SelectItem value="verb">Động từ (Verb)</SelectItem>
                        <SelectItem value="adj">Tính từ (Adjective)</SelectItem>
                        <SelectItem value="adv">Trạng từ (Adverb)</SelectItem>
                        <SelectItem value="prep">
                          Giới từ (Preposition)
                        </SelectItem>
                        <SelectItem value="conj">
                          Liên từ (Conjunction)
                        </SelectItem>
                        <SelectItem value="pron">Đại từ (Pronoun)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2 relative">
                    <div className="flex items-center justify-between">
                      <Label className="text-slate-700 font-medium">
                        Phiên âm (Pronunciation)
                      </Label>
                      <div className="flex gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-6 px-2 text-xs text-slate-500 gap-1 hover:text-indigo-600"
                          onClick={() => setShowIPA(!showIPA)}
                        >
                          <KeyboardIcon className="w-3.5 h-3.5" /> Bàn phím IPA
                        </Button>
                      </div>
                    </div>
                    <Input
                      value={formData.pronunciation}
                      onChange={(e) =>
                        handleChange("pronunciation", e.target.value)
                      }
                      placeholder="e.g. /ˈæp.əl/"
                      className="border-slate-200 focus-visible:ring-indigo-500"
                    />
                    {showIPA && (
                      <div className="absolute top-full left-0 w-full z-50 mt-1 shadow-lg border border-slate-200 rounded-lg bg-white">
                        <div className="flex justify-between items-center px-3 py-2 border-b border-slate-100 bg-slate-50 rounded-t-lg">
                          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                            Bảng ký hiệu ngữ âm quốc tế (IPA)
                          </span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-5 px-1 text-slate-400 hover:text-slate-700"
                            onClick={() => setShowIPA(false)}
                          >
                            Đóng
                          </Button>
                        </div>
                        <div className="p-1 pb-2">
                          <IPAKeyboard
                            inputName="pronunciation"
                            value={formData.pronunciation}
                            onChange={(input) =>
                              handleChange("pronunciation", input)
                            }
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label className="text-slate-700 font-medium">
                      Ngôn ngữ (Language)
                    </Label>
                    <Select
                      value={formData.language}
                      onValueChange={(v) => handleChange("language", v || '')}
                    >
                      <SelectTrigger className="border-slate-200 focus:ring-indigo-500">
                        <SelectValue placeholder="Chọn ngôn ngữ">
                          {(val) => {
                            const labels: Record<string, string> = {
                              en: "Tiếng Anh",
                              vi: "Tiếng Việt",
                              ja: "Tiếng Nhật",
                            };
                            return val
                              ? labels[val as string] || val
                              : "Chọn ngôn ngữ";
                          }}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="en">Tiếng Anh</SelectItem>
                        <SelectItem value="vi">Tiếng Việt</SelectItem>
                        <SelectItem value="ja">Tiếng Nhật</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-slate-700 font-medium">
                      Audio (Phát âm)
                    </Label>
                    <DirectUploadZone
                      folder="vocabulary"
                      accept="audio/*"
                      onUploadSuccess={(url) => handleChange("audioUrl", url)}
                    />
                    <Input
                      className="mt-2 text-xs text-slate-500 border-slate-200 focus-visible:ring-indigo-500"
                      placeholder="Hoặc dán URL audio..."
                      value={formData.audioUrl}
                      onChange={(e) => handleChange("audioUrl", e.target.value)}
                    />
                    {formData.audioUrl && (
                      <div className="flex items-center gap-2 mt-2">
                        <audio
                          controls
                          src={formData.audioUrl}
                          className="h-8 w-full max-w-full"
                        />
                      </div>
                    )}
                  </div>
                </div>

                {/* Right Column */}
                <div className="space-y-5">
                  <div className="space-y-2">
                    <Label className="text-slate-700 font-medium">
                      Chủ đề (Topic)
                    </Label>
                    <Select
                      value={formData.topicId}
                      onValueChange={(v) => handleChange("topicId", v || '')}
                    >
                      <SelectTrigger className="border-slate-200 focus:ring-indigo-500">
                        <SelectValue placeholder="Chọn chủ đề">
                          {(val) => {
                            const topic = topics.find(
                              (t) => String(t.id) === String(val),
                            );
                            return topic
                              ? topic.name
                              : val
                                ? val
                                : "Chọn chủ đề";
                          }}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {topics.map((t) => (
                          <SelectItem key={t.id} value={String(t.id)}>
                            {t.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-slate-700 font-medium">
                      Độ khó (Difficulty)
                    </Label>
                    <Select
                      value={formData.difficulty}
                      onValueChange={(v) => handleChange("difficulty", v || '')}
                    >
                      <SelectTrigger className="border-slate-200 focus:ring-indigo-500">
                        <SelectValue placeholder="Chọn độ khó">
                          {(val) => {
                            const labels: Record<string, string> = {
                              A1: "A1 (Beginner)",
                              A2: "A2 (Elementary)",
                              B1: "B1 (Intermediate)",
                              B2: "B2 (Upper Intermediate)",
                              C1: "C1 (Advanced)",
                              C2: "C2 (Proficient)",
                            };
                            return val
                              ? labels[val as string] || val
                              : "Chọn độ khó";
                          }}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="A1">A1 (Beginner)</SelectItem>
                        <SelectItem value="A2">A2 (Elementary)</SelectItem>
                        <SelectItem value="B1">B1 (Intermediate)</SelectItem>
                        <SelectItem value="B2">B2 (Upper Intermediate)</SelectItem>
                        <SelectItem value="C1">C1 (Advanced)</SelectItem>
                        <SelectItem value="C2">C2 (Proficient)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {initialData && (
                    <div className="space-y-2">
                      <Label className="text-slate-700 font-medium">
                        Trạng thái duyệt (Review Status)
                      </Label>
                      <Select
                        value={formData.reviewStatus}
                        onValueChange={(v) => handleChange("reviewStatus", v || '')}
                      >
                        <SelectTrigger className="border-slate-200 focus:ring-indigo-500">
                          <SelectValue placeholder="Chọn trạng thái" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="pending">Chờ duyệt (Pending)</SelectItem>
                          <SelectItem value="approved">Đã duyệt (Approved)</SelectItem>
                          <SelectItem value="rejected">Từ chối (Rejected)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  )}

                  <div className="space-y-2">
                    <Label className="text-slate-700 font-medium">
                      Nghĩa Tiếng Việt <span className="text-red-500">*</span>
                    </Label>
                    <Input
                      value={formData.meaningVi}
                      onChange={(e) =>
                        handleChange("meaningVi", e.target.value)
                      }
                      placeholder="e.g. Quả táo"
                      className="border-slate-200 focus-visible:ring-indigo-500"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label className="text-slate-700 font-medium">
                      Nghĩa Tiếng Anh (English Meaning)
                    </Label>
                    <Input
                      value={formData.meaningEn}
                      onChange={(e) =>
                        handleChange("meaningEn", e.target.value)
                      }
                      placeholder="e.g. A round fruit..."
                      className="border-slate-200 focus-visible:ring-indigo-500"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label className="text-slate-700 font-medium">
                      Câu ví dụ (Example Sentence)
                    </Label>
                    <textarea
                      className="w-full flex min-h-[120px] rounded-md border border-slate-200 bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
                      value={formData.exampleSentence}
                      onChange={(e) =>
                        handleChange("exampleSentence", e.target.value)
                      }
                      placeholder="e.g. I eat an apple every day."
                    />
                  </div>
                </div>
              </div>
            </div>

            <DialogFooter className="px-6 py-4 m-1 border-t border-slate-100 bg-slate-50/50">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                className="border-slate-200 hover:bg-slate-100 text-slate-600"
              >
                Hủy
              </Button>
              <Button
                type="submit"
                disabled={loading}
                className="bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm px-6"
              >
                {loading ? "Đang lưu..." : "Lưu từ vựng"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <ConfirmModal
        open={!!dictionaryError}
        onOpenChange={(open) => {
          if (!open) setDictionaryError(null);
        }}
        title="Thông báo"
        description={dictionaryError || ""}
        onConfirm={() => setDictionaryError(null)}
        confirmText="Đóng"
        variant="default"
        hideCancel={true}
      />
    </>
  );
}
