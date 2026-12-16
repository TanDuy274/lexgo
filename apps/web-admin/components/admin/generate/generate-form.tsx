"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Info, Loader2, Lock, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FileUpload } from "@/components/ui/file-upload";
import { StockPhotoPicker } from "@/components/admin/generate/stock-photo-picker";
import { CraneIcon } from "@/components/lexgo/crane-icon";
import { ApiError, fetchApi } from "@/lib/api";
import {
  PART_CODES,
  PART_NAMES,
  POOL_LABELS,
  type Part,
  type PartCode,
  type QuestionPool,
  type Topic,
} from "@/lib/content";
import {
  createLot,
  DIFFICULTY_LABEL,
  estimateCalls,
  GROUP_PARTS,
  P2_FORMATS,
  type P2Format,
  type PickedImage,
  type SourcePage,
} from "@/lib/generate";
import { cn } from "@/lib/utils";

type Difficulty = keyof typeof DIFFICULTY_LABEL;
type P7Format = "single" | "double" | "triple";

export type GenerateDefaults = {
  part?: PartCode;
  topicId?: number;
  difficulty?: Difficulty;
  count?: number;
  format?: "grammar" | "vocabulary";
  /** P2: sinh đúng 1 dạng câu (bỏ trống: trộn các dạng) */
  p2Format?: P2Format;
  testId?: string;
  /** P3/P4: kèm hình */
  graphic?: boolean;
  /** P7: số văn bản */
  p7Format?: P7Format;
};

/** Cỡ nhóm theo chuẩn đề (chuan_de_toeic_lr.md §2) */
const GROUP_SIZE: Partial<Record<PartCode, number>> = { P3: 3, P4: 3, P6: 4 };
const MAX_UNITS = 20;
const LISTENING: PartCode[] = ["P1", "P2", "P3", "P4"];

const selectCls =
  "h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

/**
 * Form đặt một lô sinh câu (docs/phan_tich_sinh_bang_ai.md §3). Kho đích cố định theo trang đang mở
 * (Kho đề thi → exam, Kho luyện tập → practice), không cho chọn tay. Part 1: mỗi ảnh một lô.
 */
export function GenerateForm({
  pool,
  sourcePage,
  defaults,
  onCreated,
}: {
  pool: QuestionPool;
  sourcePage: SourcePage;
  defaults?: GenerateDefaults;
  onCreated?: (jobIds: string[]) => void;
}) {
  const [parts, setParts] = useState<Part[]>([]);
  const [grammar, setGrammar] = useState<Topic[]>([]);
  const [vocab, setVocab] = useState<Topic[]>([]);
  const [passageTypes, setPassageTypes] = useState<(Topic & { applicableParts?: number[] | null })[]>([]);

  const [part, setPart] = useState<PartCode>(defaults?.part ?? "P5");
  const [format, setFormat] = useState<"grammar" | "vocabulary">(defaults?.format ?? "grammar");
  const [p2Format, setP2Format] = useState<P2Format | "">(defaults?.p2Format ?? "");
  const [grammarId, setGrammarId] = useState<number | "">(defaults?.topicId ?? "");
  const [vocabId, setVocabId] = useState<number | "">("");
  const [difficulty, setDifficulty] = useState<Difficulty>(defaults?.difficulty ?? "medium");
  const [count, setCount] = useState(Math.min(MAX_UNITS, Math.max(1, defaults?.count ?? 5)));
  const [p7Format, setP7Format] = useState<P7Format>(defaults?.p7Format ?? "single");
  const [p7Size, setP7Size] = useState(3);
  const [passageTypeId, setPassageTypeId] = useState<number | "">("");
  const [images, setImages] = useState<PickedImage[]>([]);
  const [imageSource, setImageSource] = useState<"upload" | "stock">("stock");
  const [rag, setRag] = useState(true);
  const [withGraphic, setWithGraphic] = useState(defaults?.graphic ?? false);
  const [notes, setNotes] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    Promise.all([
      fetchApi("/content-svc/taxonomy/parts", { silent: true }),
      fetchApi("/content-svc/taxonomy/grammar-topics", { silent: true }),
      fetchApi("/content-svc/taxonomy/vocab-topics", { silent: true }),
      fetchApi("/content-svc/taxonomy/passage-types", { silent: true }),
    ])
      .then(([p, g, v, t]) => {
        setParts(p);
        setGrammar(g);
        setVocab(v);
        setPassageTypes(t);
      })
      .catch(() => toast.error("Không tải được danh mục (Part, chủ đề)"));
  }, []);

  const isGroup = GROUP_PARTS.includes(part);
  const perGroup = part === "P7" ? (p7Format === "single" ? p7Size : 5) : (GROUP_SIZE[part] ?? 1);
  const units = part === "P1" ? images.length : count;
  const useRag = rag;
  const calls = estimateCalls(part, Math.max(units, part === "P1" ? 1 : 0), useRag);
  const partId = parts.find((p) => p.code === part)?.id;
  const partTypes = passageTypes.filter(
    (t) => !t.applicableParts || t.applicableParts.includes(Number(part.slice(1))),
  );
  const missing =
    !partId
      ? "Đang tải danh mục…"
      : part === "P1" && images.length === 0
        ? "Tải ít nhất 1 ảnh: mỗi ảnh thành 1 câu Part 1."
        : part === "P5" && format === "grammar" && !grammarId
          ? "Chọn chủ điểm ngữ pháp cần kiểm tra."
          : null;

  const submit = async () => {
    if (missing || !partId) return;
    const base = {
      exam_id: 1,
      part_id: partId,
      part_code: part,
      difficulty,
      grammar_topic_ids: part === "P5" && format === "grammar" && grammarId ? [grammarId] : [],
      vocab_topic_ids: vocabId ? [vocabId] : [],
      question_format: part === "P5" ? format : part === "P2" && p2Format ? p2Format : null,
      // Chỉ nhóm câu mới có "câu mỗi nhóm" (ai-svc nhận 2–5); câu lẻ để ai-svc dùng mặc định
      ...(isGroup ? { questions_per_passage: perGroup } : {}),
      passage_format: part === "P7" ? p7Format : "single",
      passage_type_id: isGroup && passageTypeId ? passageTypeId : null,
      style_notes: notes.trim() || null,
      audio_config: { enabled: LISTENING.includes(part) },
      rag_explanation: useRag,
      with_graphic: (part === "P3" || part === "P4") && withGraphic,
      pool,
      source_page: sourcePage,
      test_id: defaults?.testId ?? null,
    };
    const bodies =
      part === "P1"
        ? images.map((img) => ({
            ...base,
            count: 1,
            image_config: {
              enabled: true,
              mode: img.credit ? "stock" : "upload",
              image_url: img.url,
              credit: img.credit ?? null,
              download_location: img.downloadLocation ?? null,
            },
          }))
        : [{ ...base, count }];
    setSending(true);
    const ids: string[] = [];
    try {
      for (const b of bodies) ids.push((await createLot(b)).job_id);
      toast.success(bodies.length > 1 ? `Đã đặt ${bodies.length} lô` : "Đã đặt lô sinh câu", {
        description: "AI sinh trong nền; theo dõi ở Lô gần đây. Câu đạt kiểm tra vào Chờ duyệt.",
      });
      if (part === "P1") setImages([]);
    } catch (e) {
      toast.error("Không đặt được lô", { description: (e as ApiError).message });
    } finally {
      setSending(false);
      if (ids.length) onCreated?.(ids);
    }
  };

  return (
    <section className="flex flex-col gap-4 rounded-xl border bg-card p-4">
      <div className="flex items-center gap-2">
        <CraneIcon className="size-5 text-secondary" />
        <h2 className="font-display text-base font-bold">Sinh câu bằng AI</h2>
      </div>

      <Field label="Part">
        <select className={selectCls} value={part} onChange={(e) => setPart(e.target.value as PartCode)}>
          {PART_CODES.map((c) => (
            <option key={c} value={c}>
              Part {c.slice(1)} · {PART_NAMES[c]}
            </option>
          ))}
        </select>
      </Field>

      {/* {isGroup && (
        <p className="flex gap-2 rounded-lg bg-muted px-3 py-2 text-xs leading-5 text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" />
          Nhóm câu đang dùng khuôn cũ; khuôn theo chuẩn đề cho Part 3, 4, 6, 7 làm ở giai đoạn 2.
        </p>
      )} */}

      {part === "P2" && (
        <Field label="Dạng câu" hint="Cả lô cùng một dạng; câu AI viết lệch dạng sẽ bị loại">
          <select className={selectCls} value={p2Format} onChange={(e) => setP2Format(e.target.value as P2Format | "")}>
            <option value="">Trộn các dạng</option>
            {P2_FORMATS.map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>
        </Field>
      )}

      {part === "P5" && (
        <>
          <Field label="Dạng câu">
            <Segmented
              options={[
                ["grammar", "Ngữ pháp"],
                ["vocabulary", "Từ vựng"],
              ]}
              value={format}
              onChange={(v) => setFormat(v as "grammar" | "vocabulary")}
            />
          </Field>
          {format === "grammar" ? (
            <Field label="Chủ điểm ngữ pháp">
              <select
                className={selectCls}
                value={grammarId}
                onChange={(e) => setGrammarId(e.target.value ? Number(e.target.value) : "")}
              >
                <option value="">Chọn chủ điểm…</option>
                {grammar.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </Field>
          ) : (
            <Field label="Bối cảnh từ vựng" hint="Không bắt buộc">
              <select
                className={selectCls}
                value={vocabId}
                onChange={(e) => setVocabId(e.target.value ? Number(e.target.value) : "")}
              >
                <option value="">AI tự chọn</option>
                {vocab.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </>
      )}

      {part === "P1" && (
        <Field label="Ảnh" hint="Mỗi ảnh thành 1 câu: AI nhìn ảnh rồi viết 4 câu mô tả.">
          {images.length > 0 && (
            <ul className="grid grid-cols-3 gap-2">
              {images.map((img) => (
                <li key={img.url} className="relative overflow-hidden rounded-lg border">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={img.thumb ?? img.url} alt="Ảnh Part 1 đã chọn" className="aspect-[4/3] w-full object-cover grayscale" />
                  {img.credit && (
                    <span className="block truncate px-1 py-0.5 text-[10px] text-muted-foreground">
                      {img.credit.name} / Unsplash
                    </span>
                  )}
                  <Button
                    size="icon-xs"
                    variant="secondary"
                    className="absolute top-1 right-1"
                    aria-label="Bỏ ảnh"
                    onClick={() => setImages(images.filter((x) => x.url !== img.url))}
                  >
                    <X />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <Segmented
            options={[
              ["stock", "Tìm ảnh Unsplash"],
              ["upload", "Tải ảnh lên"],
            ]}
            value={imageSource}
            onChange={(v) => setImageSource(v as "upload" | "stock")}
          />
          {imageSource === "stock" ? (
            <StockPhotoPicker
              picked={images}
              max={MAX_UNITS}
              onToggle={(p) =>
                setImages((xs) =>
                  xs.some((x) => x.url === p.url)
                    ? xs.filter((x) => x.url !== p.url)
                    : xs.length < MAX_UNITS
                      ? [...xs, { url: p.url, thumb: p.thumb, credit: p.credit, downloadLocation: p.download_location }]
                      : xs,
                )
              }
            />
          ) : (
            <FileUpload
              folder="questions"
              accept="image/*"
              label={images.length ? "Thêm ảnh" : "Tải ảnh lên"}
              onUploadComplete={(url) => setImages((xs) => (xs.length < MAX_UNITS ? [...xs, { url }] : xs))}
            />
          )}
        </Field>
      )}

      {part === "P7" && (
        <Field label="Số văn bản">
          <Segmented
            options={[
              ["single", "1 văn bản"],
              ["double", "2 văn bản"],
              ["triple", "3 văn bản"],
            ]}
            value={p7Format}
            onChange={(v) => setP7Format(v as P7Format)}
          />
        </Field>
      )}

      {(part === "P3" || part === "P4") && (
        <label className="flex items-start gap-2.5 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 size-4 accent-[var(--primary)]"
            checked={withGraphic}
            onChange={(e) => setWithGraphic(e.target.checked)}
          />
          <span className="flex flex-col">
            <span className="font-medium">Kèm hình (bảng / biểu đồ)</span>
            <span className="text-xs text-muted-foreground">
              Mỗi nhóm có 1 câu &ldquo;Look at the graphic&rdquo;; hình vẽ từ dữ liệu AI trả, chữ trong hình khớp câu hỏi.
            </span>
          </span>
        </label>
      )}

      {isGroup && part !== "P3" && part !== "P4" && !(part === "P7" && p7Format !== "single") && partTypes.length > 0 && (
        <Field label="Loại văn bản" hint="Không bắt buộc">
          <select
            className={selectCls}
            value={passageTypeId}
            onChange={(e) => setPassageTypeId(e.target.value ? Number(e.target.value) : "")}
          >
            <option value="">AI tự chọn</option>
            {partTypes.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </Field>
      )}

      <Field label="Độ khó" hint="Độ khó AI gán là giá trị tạm; người duyệt chốt lại.">
        <Segmented
          options={(Object.keys(DIFFICULTY_LABEL) as Difficulty[]).map((d) => [d, DIFFICULTY_LABEL[d]])}
          value={difficulty}
          onChange={(v) => setDifficulty(v as Difficulty)}
        />
      </Field>

      {part !== "P1" && (
        <div className="grid grid-cols-2 gap-3">
          <Field label={isGroup ? "Số nhóm" : "Số câu"}>
            <Input
              type="number"
              min={1}
              max={MAX_UNITS}
              value={count}
              onChange={(e) => setCount(Math.min(MAX_UNITS, Math.max(1, Number(e.target.value) || 1)))}
            />
          </Field>
          {isGroup && (
            <Field label="Câu mỗi nhóm">
              {part === "P7" && p7Format === "single" ? (
                <select className={selectCls} value={p7Size} onChange={(e) => setP7Size(Number(e.target.value))}>
                  {[2, 3, 4].map((n) => (
                    <option key={n} value={n}>
                      {n} câu
                    </option>
                  ))}
                </select>
              ) : (
                <LockedValue>{perGroup} câu (theo chuẩn đề)</LockedValue>
              )}
            </Field>
          )}
        </div>
      )}

      <Field label="Kho đích" hint={pool === "exam" ? "Câu cho đề đo năng lực; học viên không luyện được." : "Câu cho bài luyện và lộ trình."}>
        <LockedValue>{POOL_LABELS[pool]}</LockedValue>
      </Field>

      <label className="flex items-start gap-2.5 text-sm">
        <input
          type="checkbox"
          className="mt-0.5 size-4 accent-[var(--primary)]"
          checked={rag}
          onChange={(e) => setRag(e.target.checked)}
        />
        <span className="flex flex-col">
          <span className="font-medium">Viết giải thích có nguồn (RAG)</span>
          <span className="text-xs text-muted-foreground">
            Tra kho tri thức; 1 lượt AI mỗi {isGroup ? "nhóm câu" : "câu"}.
          </span>
        </span>
      </label>

      <Field label="Ghi chú cho AI" hint="Không bắt buộc">
        <textarea
          className="min-h-16 w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          placeholder="Bối cảnh, phong cách, điều cần tránh…"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </Field>

      <p className="rounded-lg bg-muted px-3 py-2 text-xs leading-5 text-muted-foreground">
        Ước tính <b className="text-foreground">≈ {calls} lượt AI</b>
        {part === "P1" && images.length > 1 ? ` cho ${images.length} lô` : ""}. Câu sinh ra qua bộ kiểm tra chuẩn
        đề và kiểm trùng với ngân hàng; câu lỗi bị loại, ghi lý do vào lô.
      </p>

      {missing && <p className="text-xs text-muted-foreground">{missing}</p>}
      <Button disabled={!!missing || sending} onClick={submit}>
        {sending && <Loader2 className="animate-spin" />}
        {part === "P1"
          ? `Sinh ${images.length || ""} câu`.replace("  ", " ")
          : isGroup
            ? `Sinh ${count} nhóm (${count * perGroup} câu)`
            : `Sinh ${count} câu`}
      </Button>
    </section>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-semibold">{label}</span>
      {children}
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </div>
  );
}

function LockedValue({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-9 items-center justify-between rounded-lg border bg-muted px-2.5 text-sm">
      {children}
      <Lock className="size-3.5 text-muted-foreground" aria-hidden />
    </div>
  );
}

function Segmented({
  options,
  value,
  onChange,
}: {
  options: [string, string][];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div role="radiogroup" className="flex gap-0.5 rounded-lg bg-muted p-[3px]">
      {options.map(([v, label]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={cn(
            "h-7 flex-1 cursor-pointer rounded-md text-sm transition-colors",
            value === v ? "bg-card font-semibold text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
