import { NextResponse } from 'next/server';

const AI_SVC_URL = process.env.AI_SVC_URL || 'http://ai-svc:8000';
const CONTENT_SVC_URL = process.env.CONTENT_SVC_URL || 'http://content-svc:3002';

/** Chuyển tiếp cookie đăng nhập để content-svc kiểm quyền admin / content manager. */
const authHeaders = (req: Request) => ({ cookie: req.headers.get('cookie') ?? '' });

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const res = await fetch(`${CONTENT_SVC_URL}/internal/knowledge-base/${id}`, {
      method: 'DELETE',
      headers: authHeaders(req),
    });

    if (!res.ok) {
      return NextResponse.json({ message: 'Failed to delete knowledge base' }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error deleting knowledge base:', error);
    return NextResponse.json({ message: 'Internal server error' }, { status: 500 });
  }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { title, content } = await req.json();
    let vector = undefined;

    // Nếu có đổi nội dung, cần tạo lại vector (để chuẩn xác có thể check title và content)
    // Tạm thời nếu có submit thì nhúng lại luôn cho an toàn
    if (title || content) {
      const embedRes = await fetch(`${AI_SVC_URL}/rag/embed`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: `${title || ''}\n${content || ''}` }),
      });

      if (embedRes.ok) {
        const data = await embedRes.json();
        vector = data.vector;
      }
    }

    const saveRes = await fetch(`${CONTENT_SVC_URL}/internal/knowledge-base/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...authHeaders(req) },
      body: JSON.stringify({ title, content, embedding: vector }),
    });

    if (!saveRes.ok) {
      const err = await saveRes.text();
      return NextResponse.json({ message: 'Failed to update knowledge base', error: err }, { status: 500 });
    }

    const data = await saveRes.json();
    return NextResponse.json(data);
  } catch (error) {
    console.error('Error updating knowledge base:', error);
    return NextResponse.json({ message: 'Internal server error' }, { status: 500 });
  }
}
