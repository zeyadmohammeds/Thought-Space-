import { NextResponse } from 'next/server';
import { isGeminiConfigured, THINKING_MODEL, EMBEDDING_MODEL } from '@/lib/gemini-server';

export async function GET() {
  return NextResponse.json({
    configured: isGeminiConfigured(),
    thinkingModel: THINKING_MODEL,
    embeddingModel: EMBEDDING_MODEL,
  });
}
