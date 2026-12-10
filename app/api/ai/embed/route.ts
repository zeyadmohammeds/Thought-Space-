import { NextRequest, NextResponse } from 'next/server';
import {
  EMBEDDING_MODEL,
  formatGeminiError,
  getGeminiClient,
  withGeminiRetry,
} from '@/lib/gemini-server';

export async function POST(req: NextRequest) {
  const ai = getGeminiClient();
  if (!ai) {
    return NextResponse.json(
      {
        error:
          'Gemini AI is not configured on this server. Add GEMINI_API_KEY in Settings > Secrets to enable semantic cross-canvas search.',
        code: 'AI_UNCONFIGURED',
      },
      { status: 503 }
    );
  }

  try {
    const body = (await req.json()) as { texts?: string[] };
    const texts = (body.texts ?? [])
      .map((t) => (typeof t === 'string' ? t.trim().slice(0, 1500) : ''))
      .filter(Boolean)
      .slice(0, 64);

    if (texts.length === 0) {
      return NextResponse.json({ embeddings: [] });
    }

    const batchResult = await withGeminiRetry(() =>
      ai.models.embedContent({
        model: EMBEDDING_MODEL,
        contents: texts.map((text) => ({ parts: [{ text }] })),
      })
    );

    let embeddings = (batchResult.embeddings ?? []).map((e) => e.values ?? []);

    // Some Gemini embedding endpoints merge array contents into a single vector;
    // guarantee an exact 1-to-1 vector per input text using bounded parallel calls.
    if (embeddings.length !== texts.length) {
      const results: number[][] = new Array(texts.length);
      const CONCURRENCY = 8;
      let cursor = 0;

      const worker = async () => {
        while (cursor < texts.length) {
          const idx = cursor++;
          const single = await withGeminiRetry(() =>
            ai.models.embedContent({
              model: EMBEDDING_MODEL,
              contents: texts[idx],
            })
          );
          results[idx] = single.embeddings?.[0]?.values ?? [];
        }
      };

      await Promise.all(
        Array.from({ length: Math.min(CONCURRENCY, texts.length) }, () => worker())
      );
      embeddings = results;
    }

    return NextResponse.json({ embeddings });
  } catch (error) {
    const formatted = formatGeminiError(error);
    return NextResponse.json(
      { error: formatted.message },
      { status: formatted.status }
    );
  }
}
