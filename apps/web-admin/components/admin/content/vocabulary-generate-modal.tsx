"use client";

import { useState, useEffect, useRef } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { fetchApi } from "@/lib/api";
import { Loader2, Trash2, Wand2 } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { fromAiCollocations, fromAiWords } from "./related-words-field";

type TestOption = { id: string; title: string; type: string; skill?: string | null; isAiGenerated?: boolean };
/** Đề đo (Full / Mini Nghe + Đọc): khớp isMeasurementTest của content-svc theo loại + kỹ năng */
const isMeasurement = (t: TestOption) => t.type === "full_test" || (t.type === "mini_test" && t.skill === "mixed");
/** Đề có cả Nghe và Đọc → tách bộ Nghe / bộ Đọc */
const multiSkill = (t: TestOption) => t.type === "full_test" || t.skill === "mixed";

interface VocabularyGenerateModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
}

export function VocabularyGenerateModal({
  open,
  onOpenChange,
  onSuccess,
}: VocabularyGenerateModalProps) {
  const [activeTab, setActiveTab] = useState("extract");
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  
  // Extract inputs
  const [tests, setTests] = useState<any[]>([]);
  const [selectedTestId, setSelectedTestId] = useState<string>("");
  const [extractCount, setExtractCount] = useState<number | string>(10);
  // Trống = không giới hạn độ khó (ô "Tùy chọn"); tách khỏi độ khó của tab Theo chủ đề
  const [extractDifficulty, setExtractDifficulty] = useState("");
  
  // Generate inputs
  const [topics, setTopics] = useState<any[]>([]);
  const [selectedTopics, setSelectedTopics] = useState<string[]>([]);
  const [generateCount, setGenerateCount] = useState<number | string>(10);
  const [difficulty, setDifficulty] = useState("B1");

  // Results
  const [results, setResults] = useState<any[]>([]);

  // Lưu thẳng vào bộ từ: '' = không, '__new' = tạo bộ nháp mới, còn lại = id bộ hệ thống
  const [sets, setSets] = useState<{ id: string; name: string; status?: string; sourceTestId?: string | null }[]>([]);
  // Bộ từ của đề: giữ cả từ đã có trong kho để bộ đủ từ của đề (từ đã có không lưu lại, chỉ gắn vào bộ)
  const [includeExisting, setIncludeExisting] = useState(true);
  // Đề nhiều kỹ năng (Full / Mini): bộ Nghe (Part 1–4) và bộ Đọc (Part 5–7) riêng, như LC / RC
  const [extractSkill, setExtractSkill] = useState<"listening" | "reading">("listening");
  const [targetSet, setTargetSet] = useState("");
  const [newSetName, setNewSetName] = useState("");

  // Hỏi trạng thái job định kỳ; đóng hộp thì dừng (tránh toast / kết quả của lần sinh cũ)
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const stopPolling = () => {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = null;
  };

  useEffect(() => {
    if (!open) stopPolling();
    return stopPolling;
  }, [open]);
  const handleOpenChange = (o: boolean) => {
    if (!o) {
      stopPolling();
      setIsGenerating(false);
    }
    onOpenChange(o);
  };

  useEffect(() => {
    if (open) {
      loadInitialData();
      setResults([]);
      setSelectedTestId("");
      setSelectedTopics([]);
      setExtractDifficulty("");
      setTargetSet("");
      setNewSetName("");
    }
  }, [open]);

  const loadInitialData = async () => {
    try {
      const resTopics = await fetchApi("/content-svc/taxonomy/vocab-topics");
      setTopics(Array.isArray(resTopics) ? resTopics : resTopics.data || []);
      
      const resTests = await fetchApi("/content-svc/tests?status=published&limit=200");
      setTests((resTests.data || resTests.items || []).filter((t: { isAiGenerated?: boolean }) => !t.isAiGenerated));
      

      const resSets = await fetchApi("/content-svc/vocabulary-sets?creatorMode=system");
      setSets(Array.isArray(resSets) ? resSets : resSets.data || []);
    } catch (e) {
      console.error(e);
    }
  };

  /** Gợi ý bộ đích theo đề (+ kỹ năng nếu đề nhiều kỹ năng): đã có bộ thì chọn, chưa có thì bộ mới đặt tên theo đề */
  const suggestSet = (id: string, skill: "listening" | "reading") => {
    const test = tests.find((t) => t.id === id);
    const suffix = test && multiSkill(test) ? ` · ${skill === "listening" ? "Nghe" : "Đọc"}` : "";
    const name = test ? `Từ vựng · ${test.title}${suffix}` : "";
    const own = sets.find((x) => x.sourceTestId === id && x.name === name) ?? (suffix ? undefined : sets.find((x) => x.sourceTestId === id));
    if (own) setTargetSet(own.id);
    else {
      setTargetSet("__new");
      setNewSetName(name);
    }
  };
  const pickTest = (id: string) => {
    setSelectedTestId(id);
    suggestSet(id, extractSkill);
  };

  const handleGenerate = async () => {
    setIsGenerating(true);
    setResults([]);
    try {
      let body: any = {
        action_type: activeTab
      };

      if (activeTab === "extract") {
        if (!selectedTestId) {
          toast.error("Vui lòng chọn một đề thi");
          setIsGenerating(false);
          return;
        }
        const finalExtractCount = parseInt(String(extractCount));
        if (isNaN(finalExtractCount) || finalExtractCount < 1) {
          toast.error("Vui lòng nhập số lượng tối thiểu là 1");
          setIsGenerating(false);
          return;
        }
        if (finalExtractCount > 50) {
          toast.error("Chỉ hỗ trợ tối đa 50 từ mỗi lần trích xuất");
          setIsGenerating(false);
          return;
        }
        body.action_type = "extract_from_test";
        body.test_id = selectedTestId;
        body.count = finalExtractCount;
        body.include_existing = includeExisting;
        const picked = tests.find((t) => t.id === selectedTestId);
        if (picked && multiSkill(picked)) body.skill = extractSkill;
        if (extractDifficulty) {
           body.difficulty = extractDifficulty;
        }
      } else {
        if (selectedTopics.length === 0) {
          toast.error("Vui lòng chọn ít nhất 1 chủ đề");
          setIsGenerating(false);
          return;
        }
        const finalGenerateCount = parseInt(String(generateCount));
        if (isNaN(finalGenerateCount) || finalGenerateCount < 1) {
          toast.error("Vui lòng nhập số lượng tối thiểu là 1");
          setIsGenerating(false);
          return;
        }
        if (finalGenerateCount > 30) {
          toast.error("Chỉ hỗ trợ tối đa 30 từ mỗi lần sinh");
          setIsGenerating(false);
          return;
        }
        body.topic_ids = selectedTopics.map(id => parseInt(id, 10));
        body.count = finalGenerateCount;
        body.difficulty = difficulty;
      }

      const triggerRes = await fetchApi("/ai-svc/generate/vocabulary", {
        method: "POST",
        body: JSON.stringify(body),
      });

      const jobId = triggerRes.job_id;
      if (!jobId) throw new Error("Không nhận được Job ID từ AI Service");

      // Poll job status (tối đa 4 phút: bộ xử lý AI dừng thì job nằm "chờ" mãi)
      stopPolling();
      const startedAt = Date.now();
      pollRef.current = setInterval(async () => {
        if (Date.now() - startedAt > 4 * 60_000) {
          stopPolling();
          setIsGenerating(false);
          toast.error("AI chưa phản hồi sau 4 phút", {
            description: "Bộ xử lý AI có thể đang dừng. Thêm từ thủ công hoặc thử lại sau.",
          });
          return;
        }
        try {
          const statusRes = await fetchApi(`/ai-svc/generate/job/${jobId}`);
          
          if (statusRes.status === "done") {
            stopPolling();
            setIsGenerating(false);
            
            const data = statusRes.vocabulary_list_data;
            if (data && data.length > 0) {
              setResults(data.map((item: any, idx: number) => ({ ...item, _id: idx, selected: true })));
              toast.success(`Đã sinh thành công ${data.length} từ vựng!`);
            } else {
              toast.info("Không tìm thấy hoặc không sinh được từ vựng mới nào (có thể đã bị lọc trùng).");
            }
          } else if (statusRes.status === "failed") {
            stopPolling();
            setIsGenerating(false);
            toast.error(statusRes.error_message || "Sinh từ vựng thất bại");
          }
        } catch (pollErr) {
          console.error("Polling error:", pollErr);
        }
      }, 3000);

    } catch (e) {
      console.error(e);
      toast.error("Có lỗi xảy ra khi gọi AI Service");
      setIsGenerating(false);
    }
  };

  const selectedTest = tests.find((t) => t.id === selectedTestId);

  const handleSave = async () => {
    const selectedItems = results.filter(r => r.selected);
    if (selectedItems.length === 0) {
      toast.error("Vui lòng chọn ít nhất 1 từ vựng để lưu");
      return;
    }

    setIsSaving(true);
    try {
      const payload = selectedItems.map(item => ({
        word: item.word,
        language: "en",
        partOfSpeech: item.part_of_speech,
        pronunciation: item.pronunciation,
        pronunciationVariants: item.pronunciation_variants,
        meaningVi: item.meaning_vi,
        meaningEn: item.meaning_en,
        exampleSentence: item.example_sentence,
        exampleTranslation: item.example_translation,
        wordFamily: fromAiWords(item.word_family),
        synonyms: fromAiWords(item.synonyms),
        antonyms: fromAiWords(item.antonyms),
        collocations: fromAiCollocations(item.collocations),
        difficulty: item.difficulty,
        topicId: item.topic_id,
        audioUrl: item.audio_url,
      }));

      const res = await fetchApi("/content-svc/vocabulary/batch", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      if (res && res.total !== undefined) {
        const notes: string[] = [];
        if (res.skipped) notes.push(`${res.skipped} từ đã có trong kho không lưu lại`);

        // Gắn từ mới vào bộ đã chọn (từ còn chờ duyệt; duyệt cả bộ trong "Quản lý từ")
        // Bộ của đề nhận cả từ đã có trong kho (không lưu lại, chỉ gắn vào bộ)
        const ids: string[] = [
          ...(res.createdIds ?? []),
          ...(activeTab === "extract" && includeExisting ? (res.existingItems ?? []).map((x: { id: string }) => x.id) : []),
        ];
        if (targetSet && ids.length > 0) {
          try {
            let setId = targetSet;
            let setName = sets.find((x) => x.id === targetSet)?.name ?? "";
            if (targetSet === "__new") {
              const created = await fetchApi("/content-svc/vocabulary-sets", {
                method: "POST",
                body: JSON.stringify({
                  name: newSetName.trim(),
                  isSystem: true,
                  ...(activeTab === "extract" && selectedTest
                    ? {
                        sourceTestId: selectedTest.id,
                        groupName: `${isMeasurement(selectedTest) ? "Theo đề thi thử" : "Theo đề luyện"} · ${
                          (multiSkill(selectedTest) ? extractSkill : selectedTest.skill) === "listening" ? "Nghe" : "Đọc"
                        }`,
                      }
                    : {}),
                }),
              });
              setId = created.id;
              setName = created.name;
            }
            await fetchApi(`/content-svc/vocabulary-sets/${setId}/words`, {
              method: "POST",
              body: JSON.stringify({ vocabularyIds: ids }),
            });
            notes.push(`đã gắn ${ids.length} từ vào bộ "${setName}" (soát rồi duyệt ở tab Bộ từ → Quản lý từ)`);
          } catch (setErr) {
            // Lỗi đã hiện toast từ fetchApi; từ vẫn lưu trong kho
            console.error(setErr);
          }
        }
        
        // Kích hoạt sinh audio ngầm cho các từ mới được tạo
        if (res.createdItems && res.createdItems.length > 0) {
          try {
            await fetchApi("/ai-svc/generate/vocabulary-audio", {
              method: "POST",
              body: JSON.stringify({ items: res.createdItems }),
            });
            notes.push("audio Mỹ / Anh đang tạo nền");
          } catch (audioErr) {
            console.error("Lỗi khi trigger sinh audio:", audioErr);
            notes.push("chưa tạo được audio (mở từ → AI tạo lại audio)");
          }
        }
        toast.success(`Đã lưu ${res.inserted} từ mới vào hàng Chờ duyệt`, {
          description: notes.length ? notes.join("; ") + "." : undefined,
        });
        
        onSuccess();
        onOpenChange(false);
      } else {
        toast.error("Có lỗi xảy ra khi lưu vào Database");
      }
    } catch (e) {
      console.error(e);
      toast.error("Lỗi kết nối khi lưu dữ liệu");
    } finally {
      setIsSaving(false);
    }
  };

  const toggleSelect = (id: number) => {
    setResults(prev => prev.map(item => item._id === id ? { ...item, selected: !item.selected } : item));
  };

  const toggleSelectAll = (checked: boolean) => {
    setResults(prev => prev.map(item => ({ ...item, selected: checked })));
  };

  const removeResult = (id: number) => {
    setResults(prev => prev.filter(item => item._id !== id));
  };

  const hasResults = results.length > 0;
  const selectedCount = results.filter(r => r.selected).length;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className={`w-full gap-0 overflow-hidden p-0 sm:max-w-4xl transition-all ${hasResults ? 'sm:max-w-300' : ''}`}>
        <DialogHeader className="px-6 py-4 border-b bg-muted/40">
          <DialogTitle className="flex items-center gap-2">
            <Wand2 className="size-5 text-secondary" /> Sinh từ vựng bằng AI
          </DialogTitle>
          <DialogDescription>
            Từ mới lưu vào kho ở trạng thái Chờ duyệt; chọn bộ ở cuối để gắn luôn vào bộ từ.
          </DialogDescription>
        </DialogHeader>

        <div className={`flex flex-col md:flex-row ${hasResults ? "h-[65vh] max-h-200" : ""}`}>
          {/* Cột trái: Form nhập liệu */}
          <div className={`${hasResults ? 'w-full md:w-100 border-b md:border-b-0 md:border-r shrink-0' : 'w-full'} p-6 overflow-y-auto bg-muted/40`}>
            <Tabs
              value={activeTab}
              onValueChange={(v) => {
                setActiveTab(v);
                setResults([]);
                setTargetSet("");
                setNewSetName("");
              }}
              className="w-full"
            >
              <TabsList className="grid w-full grid-cols-2 mb-6">
                <TabsTrigger value="extract">Từ đề thi</TabsTrigger>
                <TabsTrigger value="generate">Theo chủ đề</TabsTrigger>
              </TabsList>
              
              <TabsContent value="extract" className="space-y-4">
                <div className="space-y-2">
                  <Label>Đề</Label>
                  <Select value={selectedTestId} onValueChange={(val) => val && pickTest(val)}>
                    <SelectTrigger>
                      <SelectValue placeholder="Chọn đề đã xuất bản…">
                        {selectedTestId ? tests.find(t => t.id === selectedTestId)?.title : null}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {tests.map(t => (
                        <SelectItem key={t.id} value={t.id}>
                          {t.title}
                          {isMeasurement(t) ? " · đề đo" : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {selectedTest && isMeasurement(selectedTest) && (
                    <p className="text-xs text-muted-foreground">
                      Bộ từ của đề đo chỉ mở cho học viên đã làm đề này (tránh lộ đề). Câu ví dụ do AI tự viết, không chép từ đề.
                    </p>
                  )}
                </div>
                {selectedTest && multiSkill(selectedTest) && (
                  <div className="space-y-2">
                    <Label>Phần của đề</Label>
                    <Select
                      value={extractSkill}
                      onValueChange={(v) => {
                        const k = v === "reading" ? "reading" : "listening";
                        setExtractSkill(k);
                        suggestSet(selectedTest.id, k);
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue>{(v) => (v === "reading" ? "Đọc (Part 5–7)" : "Nghe (Part 1–4)")}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="listening">Nghe (Part 1–4)</SelectItem>
                        <SelectItem value="reading">Đọc (Part 5–7)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}
                <label className="flex items-start gap-2 text-sm">
                  <Checkbox checked={includeExisting} onCheckedChange={(c) => setIncludeExisting(!!c)} className="mt-0.5" />
                  <span>
                    Lấy cả từ đã có trong kho
                    <span className="block text-xs text-muted-foreground">
                      Bộ từ của đề đủ các từ quan trọng; từ đã có không lưu lại, chỉ gắn vào bộ.
                    </span>
                  </span>
                </label>
                <div className="grid grid-cols-2 gap-4 mt-4">
                  <div className="space-y-2">
                    <Label>Số từ tối đa</Label>
                    <Input 
                      type="number" 
                      min={1} 
                      max={50} 
                      value={extractCount}
                      onChange={(e) => {
                        if (e.target.value === '') return setExtractCount('');
                        const val = parseInt(e.target.value);
                        setExtractCount(val > 50 ? 50 : val);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === '-' || e.key === 'e' || e.key === '.') e.preventDefault();
                      }}
                    />
                  </div>
                  
                  <div className="space-y-2">
                    <Label>CEFR (tùy chọn)</Label>
                    <Select value={extractDifficulty || "all"} onValueChange={(v) => v !== null && setExtractDifficulty(v === "all" ? "" : v)}>
                      <SelectTrigger>
                        <SelectValue placeholder="Tất cả các mức độ">
                          {(val) => (!val || val === "all" ? "Tất cả các mức độ" : (val as string))}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Tất cả các mức độ</SelectItem>
                        <SelectItem value="A1">A1 · Sơ cấp</SelectItem>
                        <SelectItem value="A2">A2 · Sơ trung cấp</SelectItem>
                        <SelectItem value="B1">B1 · Trung cấp</SelectItem>
                        <SelectItem value="B2">B2 · Trung cao cấp</SelectItem>
                        <SelectItem value="C1">C1 · Cao cấp</SelectItem>
                        <SelectItem value="C2">C2 · Thành thạo</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </TabsContent>
              
              <TabsContent value="generate" className="space-y-4">
                <div className="space-y-2">
                  <Label>Chủ đề</Label>
                  <Select 
                    value={selectedTopics[0] ?? null} 
                    onValueChange={(val) => val && setSelectedTopics([val])}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Chọn 1 chủ đề...">
                        {selectedTopics.length > 0 ? topics.find(t => String(t.id) === selectedTopics[0])?.name : null}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {topics.map(t => (
                        <SelectItem key={t.id} value={String(t.id)}>{t.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    AI sinh từ thuộc chủ đề này, bỏ từ đã có trong kho.
                  </p>
                </div>
                
                <div className="grid grid-cols-2 gap-4 mt-4">
                  <div className="space-y-2">
                    <Label>Số từ</Label>
                    <Input 
                      type="number" 
                      min={1} 
                      max={30} 
                      value={generateCount}
                      onChange={(e) => {
                        if (e.target.value === '') return setGenerateCount('');
                        const val = parseInt(e.target.value);
                        setGenerateCount(val > 30 ? 30 : val);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === '-' || e.key === 'e' || e.key === '.') e.preventDefault();
                      }}
                    />
                  </div>
                  
                  <div className="space-y-2">
                    <Label>CEFR</Label>
                    <Select value={difficulty} onValueChange={(v) => v && setDifficulty(v)}>
                      <SelectTrigger>
                        <SelectValue />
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
                </div>
              </TabsContent>
            </Tabs>
            
            <div className="mt-8">
              <Button 
                onClick={handleGenerate} 
                disabled={isGenerating} 
                className="w-full"
              >
                {isGenerating ? (
                  <><Loader2 className="animate-spin" /> AI đang sinh…</>
                ) : (
                  <><Wand2 /> Sinh từ</>
                )}
              </Button>
            </div>
          </div>

          {/* Cột phải: Preview kết quả */}
          {hasResults && (
            <div className="flex-1 flex flex-col bg-muted/40 min-w-0">
              <div className="p-4 border-b flex justify-between items-center bg-card sticky top-0 z-10">
                <h3 className="font-semibold flex items-center gap-2">
                  {results.length} từ
                  {results.some((r) => r.in_bank) && (
                    <span className="text-xs font-normal text-muted-foreground">
                      ({results.filter((r) => !r.in_bank).length} mới, {results.filter((r) => r.in_bank).length} đã có trong kho)
                    </span>
                  )}
                </h3>
                <div className="flex items-center gap-4 text-sm">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <Checkbox 
                      checked={selectedCount === results.length && results.length > 0} 
                      onCheckedChange={(c) => toggleSelectAll(!!c)} 
                    />
                    <span className="text-muted-foreground font-medium">Chọn tất cả</span>
                  </label>
                  <span className="font-semibold tabular-nums">{selectedCount} đã chọn</span>
                </div>
              </div>
              
              <div className="flex-1 overflow-y-auto p-4">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {results.map((item) => (
                    <div 
                      key={item._id} 
                      className={`flex items-start gap-3 p-4 rounded-xl border transition-all ${item.selected ? 'border-primary/40 bg-primary/5' : ' bg-card hover:border-foreground/20'}`}
                    >
                      <div className="pt-1">
                        <Checkbox 
                          checked={item.selected} 
                          onCheckedChange={() => toggleSelect(item._id)} 
                        />
                      </div>
                      
                      <div className="flex-1 min-w-0 space-y-2">
                        <div className="flex justify-between items-start gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-lg">{item.word}</span>
                            {item.in_bank && (
                              <span className="rounded bg-muted px-1.5 text-[11px] text-muted-foreground">Đã có trong kho</span>
                            )}
                            <span className="text-xs px-2 py-0.5 bg-muted text-muted-foreground rounded-md font-medium capitalize">{item.part_of_speech}</span>
                            <span className="text-xs px-2 py-0.5 border rounded-md font-semibold">{item.difficulty}</span>
                            {/* Không dùng font-mono: font mono vẽ IPA (ɪ, ˈ, ː) giống I, ', : */}
                            <span className="text-sm text-muted-foreground w-full sm:w-auto">
                              {item.pronunciation_variants?.us || item.pronunciation_variants?.uk
                                ? [
                                    item.pronunciation_variants.us && `US ${item.pronunciation_variants.us}`,
                                    item.pronunciation_variants.uk && `UK ${item.pronunciation_variants.uk}`,
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")
                                : item.pronunciation}
                            </span>
                          </div>
                          
                          <div className="flex items-center gap-1">
                            <Button 
                              variant="ghost" 
                              size="icon" 
                              aria-label="Bỏ từ này"
                              className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10 shrink-0"
                              onClick={() => removeResult(item._id)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                        
                        <div className="text-sm space-y-1 bg-card p-2.5 rounded-lg border">
                          <p><span className="font-semibold text-muted-foreground w-6 inline-block">VI</span> {item.meaning_vi}</p>
                          {item.meaning_en && <p><span className="font-semibold text-muted-foreground w-6 inline-block">EN</span> {item.meaning_en}</p>}
                        </div>
                        
                        <div className="pt-1 text-sm">
                          <p className="italic text-muted-foreground leading-relaxed"><span className="text-primary font-semibold text-xs not-italic uppercase tracking-wider mr-1">Ví dụ</span>{item.example_sentence}</p>
                          {item.example_translation && <p className="text-xs text-muted-foreground">{item.example_translation}</p>}
                          {[
                            ["Họ từ", item.word_family],
                            ["Đồng nghĩa", item.synonyms],
                            ["Trái nghĩa", item.antonyms],
                          ].map(([label, list]) =>
                            list?.length ? (
                              <p key={label} className="mt-1 text-xs">
                                <span className="font-semibold text-muted-foreground">{label}:</span>{" "}
                                {list.map((w: { word: string; meaning_vi?: string }) => `${w.word}${w.meaning_vi ? ` (${w.meaning_vi})` : ""}`).join(", ")}
                              </p>
                            ) : null,
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              
              <div className="sticky bottom-0 z-10 flex flex-col gap-3 border-t bg-card p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Label className="w-20 shrink-0 text-sm">Lưu vào bộ</Label>
                  <Select value={targetSet || "none"} onValueChange={(v) => setTargetSet(!v || v === "none" ? "" : v)}>
                    <SelectTrigger className="min-w-48 flex-1">
                      <SelectValue>
                        {(v) =>
                          !v || v === "none"
                            ? "Không thêm vào bộ"
                            : v === "__new"
                              ? "+ Bộ mới (nháp)"
                              : sets.find((x) => x.id === v)?.name ?? ""
                        }
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Không thêm vào bộ</SelectItem>
                      <SelectItem value="__new">+ Bộ mới (nháp)</SelectItem>
                      {sets.map((x) => (
                        <SelectItem key={x.id} value={x.id}>
                          {x.name}
                          {x.status !== "published" ? " · nháp" : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {targetSet === "__new" && (
                    <Input
                      className="min-w-48 flex-1"
                      placeholder="Tên bộ mới"
                      value={newSetName}
                      onChange={(e) => setNewSetName(e.target.value)}
                    />
                  )}
                </div>
                <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setResults([])}>Xóa kết quả</Button>
                <Button 
                  onClick={handleSave} 
                  disabled={selectedCount === 0 || isSaving || (targetSet === "__new" && !newSetName.trim())}
                  className="min-w-40"
                >
                  {isSaving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                  {isSaving ? 'Đang lưu…' : `Lưu ${selectedCount} từ`}
                </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
