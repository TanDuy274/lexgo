"use client";

import Link from "next/link";
import {
  ChartColumn,
  CircleHelp,
  CornerDownLeft,
  Eye,
  HandHelping,
  Headphones,
  Image as ImageIcon,
  Lightbulb,
  ListChecks,
  MessageSquare,
  Play,
  Split,
  Target,
  ThumbsUp,
  User,
  Users,
  type LucideIcon,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { practiceHref, type ListeningPracticeOption } from "@/lib/listening-practice-api";
import { cn } from "@/lib/utils";

/** Biểu tượng + mô tả ngắn của từng dạng câu (khóa = question_formats.code) */
const FORMAT_INFO: Record<string, { icon: LucideIcon; hint: string }> = {
  // Part 1
  "photo-one-person": { icon: User, hint: "Hành động, tư thế, trang phục của một người." },
  "photo-people": { icon: Users, hint: "Hoạt động chung hoặc điểm khác nhau giữa nhiều người." },
  "photo-scene": { icon: ImageIcon, hint: "Vị trí đồ vật, cảnh vật, không có người." },
  // Part 2
  "wh-question": { icon: CircleHelp, hint: "Who, What, When, Where, Why, How, Which." },
  "yes-no-question": { icon: ThumbsUp, hint: "Câu hỏi trả lời có / không." },
  "tag-negative-question": { icon: CornerDownLeft, hint: "Câu hỏi đuôi và câu hỏi phủ định." },
  "choice-question": { icon: Split, hint: "Hỏi chọn một trong hai phương án (A or B)." },
  "request-suggestion": { icon: HandHelping, hint: "Lời đề nghị, yêu cầu, gợi ý, lời mời." },
  statement: { icon: MessageSquare, hint: "Câu nói không phải câu hỏi, chọn câu đáp hợp lý." },
  // Part 3 + 4
  graphic: { icon: ChartColumn, hint: "Vừa nghe vừa nhìn hình, bảng biểu, lịch trình kèm theo." },
  "implied-meaning": { icon: Lightbulb, hint: "Hiểu ý ngầm của một câu được trích trong bài nghe." },
  "main-idea": { icon: Target, hint: "Chủ đề, mục đích chính của hội thoại / bài nói." },
  purpose: { icon: Target, hint: "Mục đích, ý định của người nói." },
  detail: { icon: ListChecks, hint: "Thông tin cụ thể được nhắc đến trong bài." },
  inference: { icon: Eye, hint: "Suy ra điều không nói thẳng trong bài." },
  "multi-speaker": { icon: Users, hint: "Ba người nói trong một hội thoại, khó theo dõi ai nói gì." },
};

function sizeLabel(o: ListeningPracticeOption): string {
  if (o.questions === 0) return "Chưa có câu";
  return o.groups === null ? `${o.questions} câu` : `${o.groups} bài · ${o.questions} câu`;
}

/** Luyện riêng từng dạng câu của một Part: mỗi thẻ sinh một bài luyện từ kho luyện tập */
export function ListeningFormatCards({ options }: { options: ListeningPracticeOption[] }) {
  if (options.length === 0) return null;
  return (
    <section>
      <h3 className="font-display text-base font-bold">Luyện theo dạng câu</h3>
      <p className="mb-3 mt-0.5 text-sm text-muted-foreground">
        Chọn dạng bạn còn yếu, hệ thống ghép một bài luyện gồm các câu cùng dạng.
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {options.map((o) => {
          const info = FORMAT_INFO[o.code] ?? { icon: Headphones, hint: "" };
          const Icon = info.icon;
          const empty = o.questions === 0;
          const card = (
            <Card
              className={cn(
                "h-full border-0 shadow-(--shadow-card) transition",
                empty ? "opacity-60" : "group-hover:-translate-y-0.5 group-hover:shadow-lg",
              )}
            >
              <CardContent className="flex h-full flex-col gap-3 p-4">
                <div className="flex items-start gap-3">
                  <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-linear-to-br from-primary/15 to-accent/20 text-primary">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-display text-sm font-semibold leading-tight">{o.name}</div>
                    {info.hint && <p className="mt-1 text-xs text-muted-foreground">{info.hint}</p>}
                  </div>
                </div>
                <div className="mt-auto flex items-center justify-between border-t pt-3 text-xs">
                  <span className="text-muted-foreground">{sizeLabel(o)}</span>
                  {!empty && (
                    <span className="flex items-center gap-1 font-medium text-primary">
                      Luyện <Play className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
                    </span>
                  )}
                </div>
              </CardContent>
            </Card>
          );
          return empty ? (
            <div key={o.code} aria-disabled>
              {card}
            </div>
          ) : (
            <Link key={o.code} href={practiceHref(o)} className="group block">
              {card}
            </Link>
          );
        })}
      </div>
    </section>
  );
}
