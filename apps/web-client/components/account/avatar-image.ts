/**
 * Thu ảnh người dùng chọn về hình vuông 256×256 (cắt giữa) ngay trên trình duyệt, xuất WebP (trình duyệt không
 * mã hóa được WebP, vd. Safari cũ, thì JPEG). Ảnh gửi lên chỉ vài chục KB, server giới hạn 256 KB.
 */
export async function toAvatarDataUrl(file: File, size = 256): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Vui lòng chọn một tệp ảnh");
  if (file.size > 10 * 1024 * 1024) throw new Error("Ảnh tối đa 10 MB");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("Không đọc được ảnh này, hãy thử ảnh PNG hoặc JPEG khác");
  }
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Trình duyệt không hỗ trợ xử lý ảnh");
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
  bitmap.close();
  const webp = canvas.toDataURL("image/webp", 0.85);
  return webp.startsWith("data:image/webp") ? webp : canvas.toDataURL("image/jpeg", 0.85);
}
