import { NextRequest, NextResponse } from 'next/server';
import {
  formatGeminiError,
  getGeminiClient,
  TRANSCRIBE_MODEL,
} from '@/lib/gemini-server';

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/ogg',
  'audio/flac',
  'audio/aac',
]);

function normalizeAudioMime(rawMime?: string): string {
  const base = (rawMime || 'audio/webm').split(';')[0].trim().toLowerCase();
  if (ALLOWED_AUDIO_MIMES.has(base)) return base;
  return 'audio/webm';
}

export async function POST(req: NextRequest) {
  const ai = getGeminiClient();
  if (!ai) {
    return NextResponse.json(
      {
        error:
          'Gemini transcription is not configured on this server. Add GEMINI_API_KEY in Settings > Secrets.',
        code: 'AI_UNCONFIGURED',
      },
      { status: 503 }
    );
  }

  try {
    const body = (await req.json()) as {
      audioBase64?: string;
      mimeType?: string;
    };

    const audioBase64 = body.audioBase64?.trim();
    if (!audioBase64 || audioBase64.length < 32) {
      return NextResponse.json(
        { error: 'No audio recording was received.' },
        { status: 400 }
      );
    }

    // Cap raw base64 payload (~12 MB) for safety
    if (audioBase64.length > 16_000_000) {
      return NextResponse.json(
        { error: 'Recording is too long. Try capturing one thought at a time.' },
        { status: 413 }
      );
    }

    const mimeType = normalizeAudioMime(body.mimeType);

    const response = await ai.models.generateContent({
      model: TRANSCRIBE_MODEL,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType,
              data: audioBase64,
            },
          },
          {
            text: 'Transcribe this spoken thought accurately in its original language (English, Arabic, or mixed). Return only the clean transcribed text with natural punctuation and no commentary, labels, or quotes.',
          },
        ],
      },
    });

    const text = (response.text ?? '').trim();
    if (!text) {
      return NextResponse.json(
        { error: 'Could not detect clear speech in that recording.' },
        { status: 422 }
      );
    }

    return NextResponse.json({ text });
  } catch (error) {
    const formatted = formatGeminiError(error);
    return NextResponse.json(
      { error: formatted.message },
      { status: formatted.status }
    );
  }
}
