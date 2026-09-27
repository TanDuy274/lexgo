import { ItemEditor } from "@/components/admin/editor/item-editor";
import { PART_CODES, type PartCode } from "@/lib/content";

// Soạn mới: ?part=P1…P7 (không có thì hiện bước chọn Part)
export default async function NewItemPage({ searchParams }: { searchParams: Promise<{ part?: string }> }) {
  const { part } = await searchParams;
  const valid = PART_CODES.includes(part as PartCode) ? (part as PartCode) : undefined;
  return <ItemEditor key={valid ?? "pick"} mode="new" part={valid} />;
}
