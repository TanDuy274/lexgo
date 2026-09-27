import { ItemEditor } from "@/components/admin/editor/item-editor";

// Sửa nhóm câu (Part 3, 4, 6, 7): đoạn văn / bài nghe + câu con
export default async function EditGroupPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ItemEditor key={id} mode="group" id={id} />;
}
