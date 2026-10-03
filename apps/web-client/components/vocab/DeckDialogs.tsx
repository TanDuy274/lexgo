"use client";

import { useEffect, useState } from "react";
import { Check, Loader2, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { VocabWord } from "@/lib/vocab-data";
import { addWordsToSet, searchVocabulary, updatePersonalWord } from "@/lib/vocab-api";

/** Tạo / đổi tên bộ từ cá nhân */
export function DeckFormDialog({
  open,
  onOpenChange,
  initial,
  title,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initial?: { name: string; description: string };
  title: string;
  onSubmit: (name: string, description: string) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  // Mở dialog thì nạp lại giá trị ban đầu (điều chỉnh state ngay khi render, không qua effect)
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setName(initial?.name ?? "");
      setDescription(initial?.description ?? "");
    }
  }

  const submit = async () => {
    if (!name.trim()) return;
    setSaving(true);
    try {
      await onSubmit(name.trim(), description.trim());
      onOpenChange(false);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="deck-name">Tên bộ từ</Label>
            <Input
              id="deck-name"
              value={name}
              maxLength={255}
              onChange={(e) => setName(e.target.value)}
              placeholder="Vd: Từ vựng Part 7 hay sai"
              onKeyDown={(e) => e.key === "Enter" && submit()}
              autoFocus
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="deck-desc">Mô tả (tùy chọn)</Label>
            <Textarea
              id="deck-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Hủy
          </Button>
          <Button onClick={submit} disabled={!name.trim() || saving}>
            {saving && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />} Lưu
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Tìm trong kho từ (đã duyệt) và thêm vào bộ cá nhân */
export function AddWordsDialog({
  open,
  onOpenChange,
  setId,
  existingIds,
  onAdded,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  setId: string;
  existingIds: Set<string>;
  onAdded: () => void;
}) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<VocabWord[]>([]);
  const [loading, setLoading] = useState(false);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [added, setAdded] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      setLoading(true);
      searchVocabulary(q, 20)
        .then(setResults)
        .catch((e: Error) => toast.error(e.message))
        .finally(() => setLoading(false));
    }, 300);
    return () => clearTimeout(t);
  }, [q, open]);

  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setAdded(new Set());
  }

  const add = async (w: VocabWord) => {
    setAddingId(w.id);
    try {
      await addWordsToSet(setId, [w.id]);
      setAdded((s) => new Set(s).add(w.id));
      onAdded();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setAddingId(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Thêm từ vào bộ</DialogTitle>
          <DialogDescription>Tìm trong kho từ vựng TOEIC của hệ thống.</DialogDescription>
        </DialogHeader>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Gõ từ tiếng Anh hoặc nghĩa tiếng Việt…"
            className="pl-9"
            autoFocus
          />
        </div>
        <div className="max-h-80 overflow-y-auto rounded-xl border">
          {loading ? (
            <div className="flex justify-center p-6">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : results.length === 0 ? (
            <div className="p-6 text-center text-sm text-muted-foreground">Không tìm thấy từ phù hợp.</div>
          ) : (
            <ul className="divide-y">
              {results.map((w) => {
                const inSet = existingIds.has(w.id) || added.has(w.id);
                return (
                  <li key={w.id} className="flex items-center gap-3 p-3">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold">
                        {w.word}
                        {w.pos && <span className="ml-1.5 text-xs font-normal text-muted-foreground">{w.pos}</span>}
                      </div>
                      <div className="truncate text-xs text-muted-foreground">{w.meaning}</div>
                    </div>
                    <Button
                      size="sm"
                      variant={inSet ? "secondary" : "outline"}
                      disabled={inSet || addingId === w.id}
                      onClick={() => add(w)}
                    >
                      {addingId === w.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : inSet ? (
                        <>
                          <Check className="h-3.5 w-3.5" /> Đã có
                        </>
                      ) : (
                        <>
                          <Plus className="h-3.5 w-3.5" /> Thêm
                        </>
                      )}
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <DialogFooter>
          <Button onClick={() => onOpenChange(false)}>Xong</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Sửa nghĩa / ví dụ của từ cá nhân (từ lưu nhanh) */
export function EditWordDialog({
  word,
  onOpenChange,
  onSaved,
}: {
  word: VocabWord | null;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const [meaning, setMeaning] = useState("");
  const [pos, setPos] = useState("");
  const [example, setExample] = useState("");
  const [saving, setSaving] = useState(false);

  // Mở cho từ nào thì nạp giá trị của từ đó; đóng thì quên để lần mở sau nạp lại
  const [loadedId, setLoadedId] = useState<string | null>(null);
  if (!word && loadedId) setLoadedId(null);
  if (word && word.id !== loadedId) {
    setLoadedId(word.id);
    setMeaning(word.meaning);
    setPos(word.pos);
    setExample(word.example);
  }

  const save = async () => {
    if (!word) return;
    setSaving(true);
    try {
      await updatePersonalWord(word.id, {
        meaningVi: meaning.trim(),
        partOfSpeech: pos.trim(),
        exampleSentence: example.trim(),
      });
      onSaved();
      onOpenChange(false);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={!!word} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Sửa từ “{word?.word}”</DialogTitle>
          <DialogDescription>Từ bạn tự lưu, chỉ mình bạn thấy.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="w-meaning">Nghĩa tiếng Việt</Label>
            <Input id="w-meaning" value={meaning} onChange={(e) => setMeaning(e.target.value)} autoFocus />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="w-pos">Từ loại</Label>
            <Input
              id="w-pos"
              value={pos}
              maxLength={20}
              onChange={(e) => setPos(e.target.value)}
              placeholder="noun, verb, adj…"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="w-example">Câu ví dụ</Label>
            <Textarea id="w-example" value={example} onChange={(e) => setExample(e.target.value)} rows={2} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Hủy
          </Button>
          <Button onClick={save} disabled={saving}>
            {saving && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />} Lưu
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
