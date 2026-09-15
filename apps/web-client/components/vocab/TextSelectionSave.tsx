"use client";

import { useEffect, useState, useRef } from "react";
import { Bookmark, Check, X, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function TextSelectionSave() {
  const [selection, setSelection] = useState<{
    text: string;
    x: number;
    y: number;
  } | null>(null);
  
  const [isOpen, setIsOpen] = useState(false);
  const [meaning, setMeaning] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleMouseUp = (e: MouseEvent) => {
      // Don't close if clicking inside the popover
      if (popoverRef.current?.contains(e.target as Node)) {
        return;
      }
      
      setTimeout(() => {
        const sel = window.getSelection();
        const text = sel?.toString().trim();

        if (text && text.length > 1 && text.length < 50) {
          const range = sel?.getRangeAt(0);
          if (range) {
            const rect = range.getBoundingClientRect();
            setSelection({
              text,
              x: rect.left + rect.width / 2,
              y: rect.top - 10,
            });
            setIsOpen(false);
            setSaved(false);
            setMeaning("");
          }
        } else {
          setSelection(null);
          setIsOpen(false);
        }
      }, 10); // Small delay to allow double-click selection to resolve
    };

    document.addEventListener("mouseup", handleMouseUp);
    return () => document.removeEventListener("mouseup", handleMouseUp);
  }, []);

  const handleSave = async () => {
    if (!selection) return;
    setIsSaving(true);
    try {
      const { apiFetch } = await import("@/lib/api");
      const res = await apiFetch("/api/content-svc/vocabulary-sets/quick-save", {
        method: "POST",
        body: JSON.stringify({
          word: selection.text,
          meaningVi: meaning || undefined,
        }),
      });

      if (res.ok) {
        setSaved(true);
        setTimeout(() => {
          setSelection(null);
          setIsOpen(false);
        }, 2000);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsSaving(false);
    }
  };

  if (!selection) return null;

  return (
    <div
      ref={popoverRef}
      className="fixed z-50 flex flex-col items-center shadow-lg animate-in zoom-in-95 duration-200"
      style={{
        left: `${selection.x}px`,
        top: `${selection.y}px`,
        transform: "translate(-50%, -100%)",
      }}
    >
      {!isOpen ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setIsOpen(true);
          }}
          className="group flex items-center gap-1.5 rounded-full bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground shadow-xl transition-transform hover:scale-105"
        >
          <Bookmark className="h-3.5 w-3.5" />
          <span>Lưu "{selection.text}"</span>
        </button>
      ) : (
        <div className="flex w-64 flex-col gap-3 rounded-xl border bg-card p-3 shadow-2xl">
          {saved ? (
            <div className="flex items-center gap-2 text-sm font-medium text-success justify-center py-2">
              <Check className="h-5 w-5" />
              Đã lưu thành công!
            </div>
          ) : (
            <>
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-xs uppercase tracking-wider text-muted-foreground">
                    Từ vựng
                  </div>
                  <div className="font-display font-semibold text-foreground">
                    {selection.text}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelection(null)}
                  className="rounded-full bg-muted/50 p-1 text-muted-foreground hover:bg-muted"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <Input
                placeholder="Nhập nghĩa (tuỳ chọn)..."
                value={meaning}
                onChange={(e) => setMeaning(e.target.value)}
                className="h-8 text-xs"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleSave();
                }}
              />
              <Button size="sm" className="w-full h-8 text-xs" onClick={handleSave} disabled={isSaving}>
                {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : <Bookmark className="h-3.5 w-3.5 mr-1.5" />}
                Lưu vào Thư viện
              </Button>
            </>
          )}
        </div>
      )}
      {/* Down Arrow */}
      {!isOpen && (
        <div className="h-2 w-2 rotate-45 border-b border-r bg-primary -mt-1 translate-y-[2px]" />
      )}
    </div>
  );
}
