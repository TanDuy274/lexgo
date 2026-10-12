"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Eye,
  Layers,
  ListChecks,
  Keyboard,
  Loader2,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { NOTEBOOK_DECK_NAME, type VocabDeckDetail, type VocabWord } from "@/lib/vocab-data";
import {
  deleteVocabularySet,
  fetchStudySession,
  fetchVocabularySetById,
  removeWordFromSet,
  updateVocabularySet,
} from "@/lib/vocab-api";
import { FlashcardSession, QuizMode, TypingMode } from "./StudyModes";
import { WordBrowser } from "./WordBrowser";
import { AddWordsDialog, DeckFormDialog, EditWordDialog } from "./DeckDialogs";

/** Số từ mới tối đa mỗi phiên (từ đến hạn ôn luôn được lấy hết) */
const NEW_WORDS_PER_SESSION = 20;

export function DeckStudy({
  deckId,
  onBack,
  onChanged,
}: {
  deckId: string;
  onBack: () => void;
  /** Bộ bị sửa / xóa hoặc tiến độ đổi → trang danh sách tải lại */
  onChanged: () => void;
}) {
  const [deck, setDeck] = useState<VocabDeckDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState("learn");
  const [dirty, setDirty] = useState(false);

  const [renameOpen, setRenameOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState<VocabWord | null>(null);

  const reload = useCallback(() => {
    fetchVocabularySetById(deckId)
      .then((d) => {
        setDeck(d);
        setDirty(false);
      })
      .catch((e: Error) => setError(e.message));
  }, [deckId]);

  useEffect(() => {
    reload();
  }, [reload]);

  // Học xong thì danh sách từ / trang bộ từ cần số liệu mới
  const markDirty = useCallback(() => {
    setDirty(true);
    onChanged();
  }, [onChanged]);

  const loadSession = useCallback(
    () => fetchStudySession(deckId, NEW_WORDS_PER_SESSION).then((s) => s.cards),
    [deckId],
  );

  const existingIds = useMemo(() => new Set(deck?.words.map((w) => w.id)), [deck]);

  if (error) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" size="sm" onClick={onBack} className="gap-1.5">
          <ArrowLeft className="h-4 w-4" /> Bộ từ
        </Button>
        <div className="rounded-2xl border border-dashed p-10 text-center text-sm text-destructive">{error}</div>
      </div>
    );
  }
  if (!deck) {
    return (
      <div className="flex h-48 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const isPersonalDeck = deck.createdBy !== null;
  const hasWords = deck.words.length > 0;
  const learnedPct = hasWords ? Math.round((deck.learnedCount / deck.words.length) * 100) : 0;

  const changeTab = (value: string) => {
    setTab(value);
    if (dirty) reload();
  };

  const removeWord = async (w: VocabWord) => {
    try {
      await removeWordFromSet(deck.id, w.id);
      toast.success(`Đã xóa “${w.word}” khỏi bộ`);
      reload();
      onChanged();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start gap-3">
        <Button variant="ghost" size="sm" onClick={onBack} className="mt-1 gap-1.5">
          <ArrowLeft className="h-4 w-4" /> Bộ từ
        </Button>
        <div className="min-w-0 flex-1">
          <div className="font-display text-xl font-bold leading-tight">{deck.title}</div>
          <div className="text-xs text-muted-foreground">
            {[deck.topic, `${deck.words.length} từ`, `${deck.masteredCount} đã thuộc`]
              .filter(Boolean)
              .join(" · ")}
            {deck.dueCount > 0 && <span className="text-destructive"> · {deck.dueCount} cần ôn</span>}
          </div>
          {deck.description && (
            <div className="mt-1 max-w-2xl text-sm text-muted-foreground">{deck.description}</div>
          )}
          {hasWords && <Progress value={learnedPct} className="mt-2 h-1.5 max-w-xs" />}
        </div>
        {deck.canManage && isPersonalDeck && (
          <div className="flex gap-1.5">
            <Button variant="outline" size="sm" className="gap-1" onClick={() => setAddOpen(true)}>
              <Plus className="h-3.5 w-3.5" /> Thêm từ
            </Button>
            {deck.title !== NOTEBOOK_DECK_NAME && (
              <Button variant="ghost" size="icon-sm" title="Đổi tên" onClick={() => setRenameOpen(true)}>
                <Pencil className="h-3.5 w-3.5" />
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon-sm"
              title="Xóa bộ"
              className="hover:text-destructive"
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        )}
      </div>

      {!hasWords ? (
        <div className="mt-8 space-y-3 rounded-2xl border border-dashed p-10 text-center text-sm text-muted-foreground">
          <div>Bộ này chưa có từ vựng nào.</div>
          {deck.canManage && isPersonalDeck && (
            <Button variant="outline" className="gap-1.5" onClick={() => setAddOpen(true)}>
              <Plus className="h-4 w-4" /> Thêm từ từ kho
            </Button>
          )}
        </div>
      ) : (
        <Tabs value={tab} onValueChange={changeTab} className="space-y-5">
          <TabsList className="h-11 rounded-xl bg-muted/60 p-1">
            <TabsTrigger value="browse" className="rounded-lg px-4 text-sm data-[state=active]:shadow-sm">
              <Eye className="mr-2 h-4 w-4" /> Xem từ
            </TabsTrigger>
            <TabsTrigger value="learn" className="rounded-lg px-4 text-sm data-[state=active]:shadow-sm">
              <Layers className="mr-2 h-4 w-4" /> Học
            </TabsTrigger>
            <TabsTrigger value="quiz" className="rounded-lg px-4 text-sm data-[state=active]:shadow-sm">
              <ListChecks className="mr-2 h-4 w-4" /> Trắc nghiệm
            </TabsTrigger>
            <TabsTrigger value="typing" className="rounded-lg px-4 text-sm data-[state=active]:shadow-sm">
              <Keyboard className="mr-2 h-4 w-4" /> Gõ từ
            </TabsTrigger>
          </TabsList>

          <TabsContent value="browse" className="mt-0">
            {/* Sửa / xóa từ chỉ có ở bộ cá nhân của chính học viên; bộ hệ thống chỉnh từ trang admin (kể cả khi đăng nhập admin) */}
            <WordBrowser
              words={deck.words}
              onEdit={deck.canManage && isPersonalDeck ? setEditing : undefined}
              onRemove={deck.canManage && isPersonalDeck ? removeWord : undefined}
            />
          </TabsContent>
          <TabsContent value="learn" className="mt-0">
            <FlashcardSession
              load={loadSession}
              onGraded={markDirty}
              emptyState={
                <div className="mx-auto max-w-xl space-y-3 rounded-2xl border border-dashed p-10 text-center">
                  <div className="font-display text-lg font-semibold">Hôm nay bạn đã học xong bộ này</div>
                  <p className="text-sm text-muted-foreground">
                    Không còn từ mới hay từ nào đến hạn ôn. Muốn luyện thêm, dùng Trắc nghiệm hoặc Gõ từ:
                    trả lời đúng không làm lệch lịch ôn, trả lời sai sẽ đưa từ vào ôn sớm.
                  </p>
                  <div className="flex justify-center gap-2">
                    <Button variant="outline" onClick={() => setTab("quiz")}>
                      Trắc nghiệm
                    </Button>
                    <Button variant="outline" onClick={() => setTab("typing")}>
                      Gõ từ
                    </Button>
                  </div>
                </div>
              }
            />
          </TabsContent>
          <TabsContent value="quiz" className="mt-0">
            <QuizMode words={deck.words} onAnswered={markDirty} />
          </TabsContent>
          <TabsContent value="typing" className="mt-0">
            <TypingMode words={deck.words} onAnswered={markDirty} />
          </TabsContent>
        </Tabs>
      )}

      <AddWordsDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        setId={deck.id}
        existingIds={existingIds}
        onAdded={() => {
          reload();
          onChanged();
        }}
      />
      <DeckFormDialog
        open={renameOpen}
        onOpenChange={setRenameOpen}
        title="Đổi tên bộ từ"
        initial={{ name: deck.title, description: deck.description }}
        onSubmit={async (name, description) => {
          await updateVocabularySet(deck.id, name, description);
          reload();
          onChanged();
        }}
      />
      <EditWordDialog word={editing} onOpenChange={(o) => !o && setEditing(null)} onSaved={reload} />
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Xóa bộ “{deck.title}”?</AlertDialogTitle>
            <AlertDialogDescription>
              Chỉ xóa bộ, không xóa từ trong kho. Tiến độ ôn của các từ vẫn được giữ.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Hủy</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={async () => {
                try {
                  await deleteVocabularySet(deck.id);
                  toast.success("Đã xóa bộ từ");
                  onChanged();
                  onBack();
                } catch (e) {
                  toast.error((e as Error).message);
                }
              }}
            >
              Xóa
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
