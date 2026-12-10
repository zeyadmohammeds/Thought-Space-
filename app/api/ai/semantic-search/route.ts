import { NextRequest, NextResponse } from 'next/server';
import { Type } from '@google/genai';
import { cosineSimilarity } from '@/lib/canvas-math';
import {
  EMBEDDING_MODEL,
  THINKING_MODEL,
  extractJsonObject,
  formatGeminiError,
  getGeminiClient,
  withGeminiRetry,
} from '@/lib/gemini-server';

interface CandidateThought {
  id: string;
  text: string;
}

interface SemanticMatchResult {
  id: string;
  score: number;
}

export async function POST(req: NextRequest) {
  const ai = getGeminiClient();
  if (!ai) {
    return NextResponse.json(
      {
        error:
          'Gemini AI is not configured on this server. Add GEMINI_API_KEY in Settings > Secrets to enable semantic search.',
        code: 'AI_UNCONFIGURED',
      },
      { status: 503 }
    );
  }

  try {
    const body = (await req.json()) as {
      query?: string;
      thoughts?: CandidateThought[];
    };

    const query = (body.query ?? '').trim().slice(0, 400);
    const thoughts = (body.thoughts ?? [])
      .filter((t) => t && typeof t.id === 'string' && typeof t.text === 'string' && t.text.trim().length > 0)
      .slice(0, 60)
      .map((t) => ({ id: t.id, text: t.text.trim().slice(0, 600) }));

    if (!query || thoughts.length === 0) {
      return NextResponse.json({ matches: [], mode: 'empty' });
    }

    // Path 1: Fast Gemini Embeddings vector similarity when available with 1:1 vector count
    try {
      const texts = [query, ...thoughts.map((t) => t.text)];
      const embedRes = await ai.models.embedContent({
        model: EMBEDDING_MODEL,
        contents: texts,
      });

      const vectors = (embedRes.embeddings ?? []).map((e) => e.values ?? []);
      if (vectors.length === texts.length && vectors[0]?.length > 0) {
        const queryVec = vectors[0];
        const scored = thoughts
          .map((t, i) => ({
            id: t.id,
            score: cosineSimilarity(queryVec, vectors[i + 1] ?? []),
          }))
          .sort((a, b) => b.score - a.score);

        const top = scored[0]?.score ?? 0;
        const threshold = Math.max(0.42, top - 0.12);
        const matches = scored
          .filter((item) => item.score >= threshold)
          .map((item) => ({
            id: item.id,
            score: Number(Math.max(0, Math.min(1, item.score)).toFixed(3)),
          }));

        return NextResponse.json({ matches, mode: 'embeddings' });
      }
    } catch {
      // Gracefully fall through to Gemini semantic reasoning below
    }

    // Path 2: Bilingual semantic matching with Gemini Thinking model (handles English + Arabic cross-lingually)
    const thoughtsBlock = thoughts
      .map((t) => `[id=${t.id}] ${t.text}`)
      .join('\n');

    const prompt = `You are the semantic search engine for Thoughtspace, a bilingual (English + Arabic) thinking canvas.

Search query: "${query}"

Notes on the canvas:
${thoughtsBlock}

Task:
Return ONLY the notes that are genuinely relevant by meaning, concept, synonym, or cross-language equivalence to the search query (e.g., "workout" matches "gym & movement"; "focus" matches Arabic "التركيز على حاجة واحدة").
- Exclude unrelated notes.
- Give each matching note a relevance score between 0.55 and 0.99.
- If no notes match meaningfully, return an empty array.`;

    const response = await withGeminiRetry(() =>
      ai.models.generateContent({
        model: THINKING_MODEL,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              matches: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    score: { type: Type.NUMBER },
                  },
                  required: ['id', 'score'],
                },
              },
            },
            required: ['matches'],
          },
        },
      })
    );

    const parsed = extractJsonObject<{ matches?: SemanticMatchResult[] }>(
      response.text,
      { matches: [] }
    );

    const validIds = new Set(thoughts.map((t) => t.id));
    const matches = (parsed.matches ?? [])
      .filter((m) => m && validIds.has(m.id) && typeof m.score === 'number' && m.score >= 0.5)
      .map((m) => ({
        id: m.id,
        score: Number(Math.max(0.5, Math.min(0.99, m.score)).toFixed(3)),
      }))
      .sort((a, b) => b.score - a.score);

    return NextResponse.json({ matches, mode: 'semantic-model' });
  } catch (error) {
    const formatted = formatGeminiError(error);
    return NextResponse.json(
      { error: formatted.message },
      { status: formatted.status }
    );
  }
}
