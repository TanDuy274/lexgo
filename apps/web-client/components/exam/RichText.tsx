import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "@/lib/utils";

/**
 * Nội dung đề theo quy ước docs/chuan_de_toeic_lr.md §4b: Markdown giới hạn (đậm, danh sách, bảng),
 * xuống dòng đơn giữ nguyên như bản gốc (tiêu đề email, chữ ký…), `---` ngăn các văn bản Part 7.
 */
export function RichText({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  // Xuống dòng đơn → ngắt dòng cứng (Markdown mặc định nối thành một dòng); chừa dòng bảng
  const source = text.replace(/([^\n|])\n(?=[^\n|])/g, "$1  \n");
  return (
    <div
      className={cn(
        "rich-text text-[15px] text-foreground sm:text-base",
        className,
      )}
    >
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{source}</ReactMarkdown>
    </div>
  );
}

/** Chỗ trống Part 6 `{{k}}` → số câu thật theo vị trí trong đề (câu thứ k của nhóm). */
export function numberBlanks(text: string, questionNumbers: number[]) {
  return text.replace(/\{\{(\d)\}\}/g, (m, k) => {
    const n = questionNumbers[Number(k) - 1];
    // Khoảng trắng không ngắt để "( 133 ) ___" không bị xuống dòng giữa chừng
    return n ? `**( ${n} )** \\_\\_\\_\\_\\_\\_` : m;
  });
}
