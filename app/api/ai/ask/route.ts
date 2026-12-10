import { NextRequest, NextResponse } from 'next/server';
import { ThinkingLevel } from '@google/genai';
import {
  formatGeminiError,
  getGeminiClient,
  sanitizeChatHistory,
  THINKING_MODEL,
  withGeminiRetry,
} from '@/lib/gemini-server';

export async function POST(req: NextRequest) {
  const ai = getGeminiClient();
  if (!ai) {
    return NextResponse.json(
      {
        error:
          'Gemini AI is not configured on this server. Add GEMINI_API_KEY in Settings > Secrets to ask questions about your canvas.',
        code: 'AI_UNCONFIGURED',
      },
      { status: 503 }
    );
  }

  try {
    const body = (await req.json()) as {
      question?: string;
      workspaceTitle?: string;
      thoughts?: Array<{ id: string; text: string; style: string; x: number; y: number }>;
      connections?: Array<{ sourceText: string; targetText: string; label: string }>;
      selectedTexts?: string[];
      history?: Array<{ role: 'user' | 'assistant'; text: string }>;
    };

    const question = body.question?.trim();
    if (!question) {
      return NextResponse.json(
        { error: 'Please enter a question about your canvas.' },
        { status: 400 }
      );
    }

    const thoughts = body.thoughts ?? [];
    const connections = body.connections ?? [];
    const selectedTexts = body.selectedTexts ?? [];
    const sanitizedHistory = sanitizeChatHistory(body.history ?? []);

    const canvasSnapshot = [
      `WORKSPACE: ${body.workspaceTitle || 'Untitled Sheet'}`,
      thoughts.length > 0
        ? `THOUGHTS ON CANVAS (${thoughts.length}):\n${thoughts
            .map((t, i) => `${i + 1}. [${t.style}] ${t.text}`)
            .join('\n')}`
        : 'The canvas is currently blank.',
      connections.length > 0
        ? `\nCONFIRMED CONNECTIONS:\n${connections
            .map((c) => `- "${c.sourceText}" --(${c.label || 'linked'})--> "${c.targetText}"`)
            .join('\n')}`
        : '',
      selectedTexts.length > 0
        ? `\nCURRENTLY FOCUSED / SELECTED THOUGHTS:\n${selectedTexts
            .map((t) => `* ${t}`)
            .join('\n')}`
        : '',
    ]
      .filter(Boolean)
      .join('\n');

    const contents = [
      ...sanitizedHistory,
      {
        role: 'user',
        parts: [
          {
            text: `${canvasSnapshot}\n\nUSER QUESTION:\n${question}`,
          },
        ],
      },
    ];

    const response = await withGeminiRetry(() =>
      ai.models.generateContent({
        model: THINKING_MODEL,
        contents,
        config: {
          systemInstruction:
            'You are Thoughtspace, a perceptive editorial thinking partner reading the user’s infinite sheet of paper. Answer with insight, intellectual honesty, and brevity. Reference the user’s exact thoughts by quoting them naturally. Challenge weak assumptions gently rather than flattering. Reply in the same language as the user’s question (Arabic or English). Use clean Markdown bullets when helpful.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      })
    );

    const answer = (response.text ?? '').trim();
    if (!answer) {
      return NextResponse.json(
        { error: 'Gemini returned an empty response.' },
        { status: 502 }
      );
    }

    return NextResponse.json({ answer });
  } catch (error) {
    const formatted = formatGeminiError(error);
    return NextResponse.json(
      { error: formatted.message },
      { status: formatted.status }
    );
  }
}
