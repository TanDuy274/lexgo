import { NextResponse } from 'next/server';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const word = searchParams.get('word');
  
  if (!word) {
    return NextResponse.json({ error: 'Word is required' }, { status: 400 });
  }

  try {
    const res = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`);
    const text = await res.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch (e) {
      // If it's not JSON (e.g., Cloudflare HTML error page for non-English words), return a graceful 404
      return NextResponse.json(
        { title: 'Not Found', message: 'No Definitions Found' },
        { status: 404 }
      );
    }
    
    return NextResponse.json(data, { status: res.status });
  } catch (error) {
    console.error('Dictionary proxy error:', error);
    return NextResponse.json({ error: 'Failed to fetch dictionary' }, { status: 500 });
  }
}
