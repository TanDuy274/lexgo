import { NextResponse } from 'next/server';

const AI_SVC_URL = process.env.AI_SVC_URL || 'http://ai-svc:8000';
const CONTENT_SVC_URL = process.env.CONTENT_SVC_URL || 'http://content-svc:3002';

/** Chuyển tiếp cookie đăng nhập để content-svc kiểm quyền admin / content manager. */
const authHeaders = (req: Request) => ({ cookie: req.headers.get('cookie') ?? '' });

export async function POST(req: Request) {
  try {
    const { title, content } = await req.json();

    if (!title || !content) {
      return NextResponse.json({ message: 'Title and content are required' }, { status: 400 });
    }

    // 1. Get embedding from ai-svc
    const embedRes = await fetch(`${AI_SVC_URL}/rag/embed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: `${title}\n${content}` }),
    });

    if (!embedRes.ok) {
      const err = await embedRes.text();
      return NextResponse.json({ message: 'Failed to embed text', error: err }, { status: 500 });
    }

    const { vector } = await embedRes.json();

    // 2. Save to content-svc
    const saveRes = await fetch(`${CONTENT_SVC_URL}/internal/knowledge-base`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders(req) },
      body: JSON.stringify({ title, content, embedding: vector }),
    });

    if (!saveRes.ok) {
      const err = await saveRes.text();
      return NextResponse.json({ message: 'Failed to save knowledge base', error: err }, { status: 500 });
    }

    const data = await saveRes.json();
    return NextResponse.json(data);
  } catch (error) {
    console.error('Error creating knowledge base:', error);
    return NextResponse.json({ message: 'Internal server error' }, { status: 500 });
  }
}

export async function GET(req: Request) {
  try {
    const res = await fetch(`${CONTENT_SVC_URL}/internal/knowledge-base`, { headers: authHeaders(req) });
    if (!res.ok) {
      return NextResponse.json({ message: 'Failed to fetch knowledge bases' }, { status: res.status });
    }
    const data = await res.json();
    return NextResponse.json(data);
  } catch (error) {
    console.error('Error fetching knowledge bases:', error);
    return NextResponse.json({ message: 'Internal server error' }, { status: 500 });
  }
}
