import { NextRequest, NextResponse } from 'next/server';
import { ThinkingLevel } from '@google/genai';
import {
  extractJsonObject,
  formatGeminiError,
  getGeminiClient,
  sanitizeChatHistory,
  THINKING_MODEL,
  withGeminiRetry,
} from '@/lib/gemini-server';
import type { AiCanvasPlan } from '@/lib/mindmap-layout';

const FALLBACK_LITE_MODEL = 'gemini-3.5-flash-lite';

interface FlatAskResponse {
  actionKind?: string;
  title?: string;
  centerText?: string;
  branches?: Array<{
    text?: string;
    relationLabel?: string;
    subNotes?: string[];
  }>;
  linksToExisting?: Array<{
    sourceId: string;
    targetId: string;
    label: string;
  }>;
  answer?: string;
}

function toCanvasPlan(parsed: FlatAskResponse): AiCanvasPlan {
  const rawKind = (parsed.actionKind ?? 'none').trim().toLowerCase();
  const kind: AiCanvasPlan['kind'] =
    rawKind === 'mind_map' ||
    rawKind === 'add_thoughts' ||
    rawKind === 'connect_existing'
      ? rawKind
      : 'none';

  if (kind === 'none') return { kind: 'none' };

  const branches = Array.isArray(parsed.branches)
    ? parsed.branches
        .filter((b) => b && typeof b.text === 'string' && b.text.trim().length > 0)
        .slice(0, 7)
        .map((b) => ({
          text: b.text!.trim().slice(0, 90),
          relationLabel: (b.relationLabel ?? '').trim().slice(0, 26),
          children: Array.isArray(b.subNotes)
            ? b.subNotes
                .filter((s) => typeof s === 'string' && s.trim().length > 0)
                .slice(0, 3)
                .map((s) => ({ text: s.trim().slice(0, 90) }))
            : [],
        }))
    : [];

  return {
    kind,
    title: (parsed.title || parsed.centerText || '').trim().slice(0, 70),
    centerNode:
      kind === 'mind_map'
        ? {
            text: (parsed.centerText || parsed.title || 'Central Idea')
              .trim()
              .slice(0, 70),
            style: 'circled',
            inkColor: 'blue',
          }
        : undefined,
    branches,
    linksToExisting: Array.isArray(parsed.linksToExisting)
      ? parsed.linksToExisting
      : undefined,
  };
}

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
            .map((t, i) => `${i + 1}. [id=${t.id}] [${t.style}] ${t.text}`)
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
            text: `${canvasSnapshot}\n\nUSER MESSAGE:\n${question}`,
          },
        ],
      },
    ];

    const systemInstruction = [
      'You are Thoughtspace, a sharp editorial thinking partner who can BOTH converse AND draw directly onto the user’s infinite canvas.',
      'Always respond in the exact language of the user (English or Arabic).',
      'Return ONLY a valid JSON object matching this exact structure (no markdown fences):',
      '{',
      '  "actionKind": "mind_map" | "add_thoughts" | "connect_existing" | "none",',
      '  "title": "Short 2-5 word title",',
      '  "centerText": "Short central topic (2-5 words, required for mind_map)",',
      '  "branches": [',
      '    { "text": "Branch heading (2-6 words)", "relationLabel": "1-2 word arrow label", "subNotes": ["Short leaf note 1", "Short leaf note 2"] }',
      '  ],',
      '  "linksToExisting": [',
      '    { "sourceId": "existing_id", "targetId": "existing_id", "label": "short label" }',
      '  ],',
      '  "answer": "Concise 2-4 sentence reply in Markdown summarizing your insight or what you drew on the canvas."',
      '}',
      '',
      'DECISION RULES:',
      '- Use actionKind="mind_map" whenever the user asks to make/create/draw/build a mind map ("mind map", "خريطة ذهنية"), diagram, roadmap, study plan, outline, breakdown, or brainstorm on ANY topic (or structuring their existing notes). ALWAYS include 4 to 6 branches, each with 2 crisp subNotes.',
      '- Use actionKind="add_thoughts" when the user asks to place individual notes/ideas/tasks on the sheet.',
      '- Use actionKind="connect_existing" when the user asks to link existing thoughts (use exact [id=...] values from THOUGHTS ON CANVAS).',
      '- Use actionKind="none" for pure Q&A, critique, or reflection that should not modify the canvas.',
    ].join('\n');

    const callModel = (model: string, withThinking: boolean) =>
      ai.models.generateContent({
        model,
        contents,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          maxOutputTokens: 2048,
          ...(withThinking ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
        },
      });

    let response;
    try {
      response = await withGeminiRetry(() => callModel(THINKING_MODEL, true), 1);
    } catch (primaryErr) {
      const msg = primaryErr instanceof Error ? primaryErr.message : String(primaryErr ?? '');
      if (/503|502|504|429|UNAVAILABLE|OVERLOADED/i.test(msg)) {
        response = await withGeminiRetry(() => callModel(FALLBACK_LITE_MODEL, false), 1);
      } else {
        throw primaryErr;
      }
    }

    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      return NextResponse.json(
        { error: 'Gemini returned an empty response.' },
        { status: 502 }
      );
    }

    const parsed = extractJsonObject<FlatAskResponse>(rawText, {
      actionKind: 'none',
      answer: rawText.slice(0, 1200),
    });

    const answer = (parsed.answer ?? '').trim() || 'Updated your canvas.';
    const canvasAction = toCanvasPlan(parsed);

    return NextResponse.json({ answer, canvasAction });
  } catch (error) {
    const formatted = formatGeminiError(error);
    return NextResponse.json(
      { error: formatted.message },
      { status: formatted.status }
    );
  }
}
