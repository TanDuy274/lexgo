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
import { POS_OPTIONS } from "@/components/admin/content/vocabulary-table";
import {
  CollocationsField,
  RelatedWordsField,
  cleanCollocations,
  cleanWords,
  fromAiCollocations,
  fromAiWords,
  type Collocation,
  type RelatedWord,
} from "@/components/admin/content/related-words-field";

type RichDetails = {
  exampleTranslation: string;
  wordFamily: RelatedWord[];
  synonyms: RelatedWord[];
  antonyms: RelatedWord[];
  collocations: Collocation[];
};
const EMPTY_RICH: RichDetails = { exampleTranslation: "", wordFamily: [], synonyms: [], antonyms: [], collocations: [] };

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
  const [rich, setRich] = useState<RichDetails>(EMPTY_RICH);
  const setRichField = <K extends keyof RichDetails>(k: K, v: RichDetails[K]) =>
    setRich((prev) => ({ ...prev, [k]: v }));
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
      setRich(
        initialData
          ? {
              exampleTranslation: initialData.exampleTranslation || "",
              wordFamily: initialData.wordFamily ?? [],
              synonyms: initialData.synonyms ?? [],
              antonyms: initialData.antonyms ?? [],
              collocations: initialData.collocations ?? [],
            }
          : EMPTY_RICH,
      );
      if (initialData) {
        setFormData({
          word: initialData.word || "",
          language: initialData.language || "en",
          partOfSpeech: initialData.partOfSpeech || "",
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
      toast.error("Nhập từ trước khi nhờ AI điền");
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
              setRich((prev) => ({
                exampleTranslation: data.example_translation || prev.exampleTranslation,
                wordFamily: data.word_family?.length ? fromAiWords(data.word_family) : prev.wordFamily,
                synonyms: data.synonyms?.length ? fromAiWords(data.synonyms) : prev.synonyms,
                antonyms: data.antonyms?.length ? fromAiWords(data.antonyms) : prev.antonyms,
                collocations: data.collocations?.length ? fromAiCollocations(data.collocations) : prev.collocations,
              }));
              toast.success(`AI đã điền thông tin cho "${currentWord}"`);
            }
          } else if (statusRes.status === "failed") {
            stopPolling();
            setIsLookingUp(false);
            const errMsg = statusRes.error_message || "AI chưa điền được, thử lại sau";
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
      const { reviewStatus: _reviewStatus, topicId, partOfSpeech, audioUrl, ...rest } = formData;
      const payload: Record<string, unknown> = {
        ...rest,
        exampleTranslation: rich.exampleTranslation,
        wordFamily: cleanWords(rich.wordFamily),
        synonyms: cleanWords(rich.synonyms),
        antonyms: cleanWords(rich.antonyms),
        collocations: cleanCollocations(rich.collocations),
      };

      // Từ mới bắt buộc có chủ đề; từ cũ chưa có chủ đề vẫn sửa được các ô khác
      if (topicId) payload.topicId = Number(topicId);
      else if (!initialData?.id) {
        setDictionaryError("Vui lòng chọn chủ đề (Topic).");
        setLoading(false);
        return;
      }
      if (partOfSpeech) payload.partOfSpeech = partOfSpeech;

      // Sửa từ mà xoá trống ô audio = gỡ audio; từ mới không có audio thì bỏ trường
      if (audioUrl) payload.audioUrl = audioUrl;
      else if (initialData?.id && initialData.audioUrl) payload.audioUrl = null;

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
        <DialogContent className="w-full gap-0 overflow-hidden p-0 sm:max-w-4xl">
          <DialogHeader className="px-6 py-4 border-b bg-muted/40">
            <DialogTitle>
              {initialData ? "Sửa từ" : "Thêm từ"}
            </DialogTitle>
            <DialogDescription>
              Nhập từ rồi bấm <span className="font-semibold">AI điền</span> để AI điền nghĩa, phiên âm, ví dụ kèm bản dịch, từ liên quan và audio (ghi đè ô đang có).
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit}>
            <div className="px-6 py-5 max-h-[75vh] overflow-y-auto">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-5">
                  <div className="space-y-2 relative">
                    <div className="flex items-center justify-between">
                      <Label className="font-medium">
                        Từ <span className="text-destructive">*</span>
                      </Label>
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={handleMagicFill}
                        disabled={isLookingUp || !formData.word.trim()}
                      >
                        <Wand2 className={isLookingUp ? "animate-spin text-secondary" : "text-secondary"} />
                        {isLookingUp ? "Đang điền…" : "AI điền"}
                      </Button>
                    </div>
                    <div className="relative">
                      <Input
                        value={formData.word}
                        onChange={(e) => handleChange("word", e.target.value)}
                        placeholder="VD: accomplish"
                        className="pr-10 text-base"
                      />
                      {isLookingUp && (
                        <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center text-primary">
                          <Wand2 className="w-4 h-4 animate-spin" />
                        </div>
                      )}
                    </div>
                    {inlineError && (
                      <p className="text-destructive text-sm mt-1">{inlineError}</p>
                    )}
                    {suggestion && (
                      <p className="text-primary text-sm mt-1">
                        Có phải ý bạn là:{" "}
                        <button
                          type="button"
                          onClick={() => {
                            handleChange("word", suggestion);
                            setSuggestion(null);
                            setInlineError(null);
                          }}
                          className="font-semibold underline hover:text-primary/80"
                        >
                          {suggestion}
                        </button>
                        ?
                      </p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label className="font-medium">
                      Loại từ
                    </Label>
                    <Select
                      value={formData.partOfSpeech}
                      onValueChange={(v) => handleChange("partOfSpeech", v || '')}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Chọn loại từ">
                          {(val) => {
                            if (!val) return "Chọn loại từ";
                            const pos = POS_OPTIONS.find((p) => p.value === val);
                            return pos ? `${pos.label} (${pos.value})` : (val as string);
                          }}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {POS_OPTIONS.map((p) => (
                          <SelectItem key={p.value} value={p.value}>
                            {p.label} ({p.value})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2 relative">
                    <div className="flex items-center justify-between">
                      <Label className="font-medium">
                        Phiên âm
                      </Label>
                      <div className="flex gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-6 px-2 text-xs text-muted-foreground gap-1 hover:text-primary"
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
                      placeholder="VD: /əˈkʌm.plɪʃ/"
                     
                    />
                    {showIPA && (
                      <div className="absolute top-full left-0 w-full z-50 mt-1 shadow-lg border rounded-lg bg-card">
                        <div className="flex justify-between items-center px-3 py-2 border-b bg-muted/40 rounded-t-lg">
                          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                            Ký hiệu IPA
                          </span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-5 px-1 text-muted-foreground hover:text-foreground"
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
                    <Label className="font-medium">
                      Ngôn ngữ
                    </Label>
                    <Select
                      value={formData.language}
                      onValueChange={(v) => handleChange("language", v || '')}
                    >
                      <SelectTrigger>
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
                    <Label className="font-medium">
                      Audio phát âm
                    </Label>
                    <DirectUploadZone
                      folder="vocabulary"
                      accept="audio/*"
                      onUploadSuccess={(url) => handleChange("audioUrl", url)}
                    />
                    <Input
                      className="mt-2 text-xs text-muted-foreground"
                      placeholder="Hoặc dán URL audio…"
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
                    <Label className="font-medium">
                      Chủ đề
                    </Label>
                    <Select
                      value={formData.topicId}
                      onValueChange={(v) => handleChange("topicId", v || '')}
                    >
                      <SelectTrigger>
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
                    <Label className="font-medium">
                      Độ khó (CEFR)
                    </Label>
                    <Select
                      value={formData.difficulty}
                      onValueChange={(v) => handleChange("difficulty", v || '')}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Chọn độ khó">
                          {(val) => {
                            const labels: Record<string, string> = {
                              A1: "A1 · Sơ cấp",
                              A2: "A2 · Sơ trung cấp",
                              B1: "B1 · Trung cấp",
                              B2: "B2 · Trung cao cấp",
                              C1: "C1 · Cao cấp",
                              C2: "C2 · Thành thạo",
                            };
                            return val
                              ? labels[val as string] || val
                              : "Chọn độ khó";
                          }}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="A1">A1 · Sơ cấp</SelectItem>
                        <SelectItem value="A2">A2 · Sơ trung cấp</SelectItem>
                        <SelectItem value="B1">B1 · Trung cấp</SelectItem>
                        <SelectItem value="B2">B2 · Trung cao cấp</SelectItem>
                        <SelectItem value="C1">C1 · Cao cấp</SelectItem>
                        <SelectItem value="C2">C2 · Thành thạo</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {initialData && (
                    <div className="space-y-2">
                      <Label className="font-medium">
                        Trạng thái duyệt
                      </Label>
                      <Select
                        value={formData.reviewStatus}
                        onValueChange={(v) => handleChange("reviewStatus", v || '')}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Chọn trạng thái">
                            {(val) =>
                              ({ pending: "Chờ duyệt", approved: "Đã duyệt", rejected: "Từ chối" })[val as string] ??
                              "Chọn trạng thái"
                            }
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="pending">Chờ duyệt</SelectItem>
                          <SelectItem value="approved">Đã duyệt</SelectItem>
                          <SelectItem value="rejected">Từ chối</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  )}

                  <div className="space-y-2">
                    <Label className="font-medium">
                      Nghĩa tiếng Việt <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      value={formData.meaningVi}
                      onChange={(e) =>
                        handleChange("meaningVi", e.target.value)
                      }
                      placeholder="VD: hoàn thành, đạt được"
                     
                    />
                  </div>

                  <div className="space-y-2">
                    <Label className="font-medium">
                      Nghĩa tiếng Anh
                    </Label>
                    <Input
                      value={formData.meaningEn}
                      onChange={(e) =>
                        handleChange("meaningEn", e.target.value)
                      }
                      placeholder="VD: to succeed in doing something"
                     
                    />
                  </div>

                  <div className="space-y-2">
                    <Label className="font-medium">
                      Câu ví dụ
                    </Label>
                    <textarea
                      className="flex min-h-30 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs placeholder:text-muted-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                      value={formData.exampleSentence}
                      onChange={(e) =>
                        handleChange("exampleSentence", e.target.value)
                      }
                      placeholder="VD: The team accomplished its sales target."
                    />
                    <Input
                      value={rich.exampleTranslation}
                      onChange={(e) => setRichField("exampleTranslation", e.target.value)}
                      placeholder="Bản dịch câu ví dụ: Nhóm đã đạt chỉ tiêu doanh số."
                    />
                  </div>
                </div>
              </div>

              {/* Từ liên quan: học viên thấy trên thẻ từ (họ từ, đồng nghĩa, trái nghĩa, cụm từ) */}
              <div className="mt-6 grid grid-cols-1 gap-x-6 gap-y-4 border-t pt-5 md:grid-cols-2">
                <RelatedWordsField
                  label="Họ từ"
                  hint="Từ cùng gốc, khác loại từ (carry → carrier, carriage)."
                  withPos
                  placeholder="VD: carrier"
                  value={rich.wordFamily}
                  onChange={(v) => setRichField("wordFamily", v)}
                />
                <CollocationsField value={rich.collocations} onChange={(v) => setRichField("collocations", v)} />
                <RelatedWordsField
                  label="Đồng nghĩa"
                  value={rich.synonyms}
                  onChange={(v) => setRichField("synonyms", v)}
                />
                <RelatedWordsField
                  label="Trái nghĩa"
                  placeholder="VD: drop"
                  value={rich.antonyms}
                  onChange={(v) => setRichField("antonyms", v)}
                />
              </div>
            </div>

            <DialogFooter className="px-6 py-4 border-t bg-muted/40">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                className="text-muted-foreground"
              >
                Hủy
              </Button>
              <Button
                type="submit"
                disabled={loading}
                className="px-6"
              >
                {loading ? "Đang lưu…" : "Lưu từ"}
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
