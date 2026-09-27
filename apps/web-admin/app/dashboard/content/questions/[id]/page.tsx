import { ItemEditor } from "@/components/admin/editor/item-editor";

// Sửa câu lẻ (Part 1, 2, 5); câu thuộc nhóm sẽ được chuyển sang trình soạn nhóm
export default async function EditQuestionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ItemEditor key={id} mode="single" id={id} />;
}
