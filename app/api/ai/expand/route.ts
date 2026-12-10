import { NextRequest, NextResponse } from 'next/server';
import { ThinkingLevel, Type } from '@google/genai';
import {
  extractJsonObject,
  formatGeminiError,
  getGeminiClient,
  THINKING_MODEL,
  withGeminiRetry,
} from '@/lib/gemini-server';
import type { ExpandMode } from '@/lib/types';

const MODE_INSTRUCTIONS: Record<ExpandMode, string> = {
  expand:
    'Expand this thought into 3 distinct, deeper sub-ideas that push the thinking further without repeating the original.',
  alternatives:
    'Generate 3 genuinely different alternative directions or framing angles.',
  perspectives:
    'Offer 3 contrasting perspectives (e.g., first-principles, skeptical critic, long-term systems view).',
  missing:
    'Identify 3 critical blind spots, missing pieces of information, or unspoken constraints.',
  questions:
    'Generate 3 sharp, open-ended questions that unlock deeper clarity about this thought.',
  experiments:
    'Suggest 3 small, concrete, low-friction experiments that could test this thought this week.',
  applications:
    'Propose 3 unexpected real-world applications or tangible projects that could grow from this.',
  challenge:
    'Creatively and respectfully challenge the core assumption behind this thought with 3 sharp counter-arguments or inversions. Do not agree blindly.',
  action_plan:
    'Turn these selected thoughts into 4 crisp, concrete, sequential project milestones or actionable next steps.',
};

export async function POST(req: NextRequest) {
  const ai = getGeminiClient();
  if (!ai) {
    return NextResponse.json(
      {
        error:
          'Gemini AI is not configured on this server. Add GEMINI_API_KEY in Settings > Secrets to expand thoughts.',
        code: 'AI_UNCONFIGURED',
      },
      { status: 503 }
    );
  }

  try {
    const body = (await req.json()) as {
      selectedThoughts?: Array<{ id: string; text: string }>;
      canvasContext?: Array<{ id: string; text: string }>;
      mode?: ExpandMode;
    };

    const selected = (body.selectedThoughts ?? []).filter((t) => t.text?.trim());
    const mode: ExpandMode =
      body.mode && body.mode in MODE_INSTRUCTIONS ? body.mode : 'expand';

    if (selected.length === 0) {
      return NextResponse.json(
        { error: 'Select at least one thought to expand.' },
        { status: 400 }
      );
    }

    const contextLines = (body.canvasContext ?? [])
      .slice(0, 30)
      .map((t) => `- ${t.text}`);

    const prompt = [
      MODE_INSTRUCTIONS[mode],
      'Write naturally, concisely (1-2 crisp sentences per branch, suitable to sit as handwritten/editorial ink on paper).',
      'Respond in the SAME language as the selected thought (Arabic if Arabic, English if English).',
      '',
      'SELECTED THOUGHT(S):',
      ...selected.map((t) => `• ${t.text}`),
      '',
      contextLines.length > 0
        ? `SURROUNDING CANVAS CONTEXT:\n${contextLines.join('\n')}`
        : '',
    ].join('\n');

    const response = await withGeminiRetry(() =>
      ai.models.generateContent({
        model: THINKING_MODEL,
        contents: prompt,
        config: {
          systemInstruction:
            'You are Thoughtspace, a sharp creative thinking partner writing margin notes on a physical sheet of paper. Never sound corporate or generic.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              branches: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    text: {
                      type: Type.STRING,
                      description: 'Concise thought to place on the paper canvas.',
                    },
                    relationLabel: {
                      type: Type.STRING,
                      description: 'Short 1-3 word arrow label from source to branch.',
                    },
                    style: {
                      type: Type.STRING,
                      description:
                        'Suggested visual treatment: plain, handwritten, margin, question, underlined, or circled.',
                    },
                    rationale: {
                      type: Type.STRING,
                      description: 'One-sentence reason why this branch matters.',
                    },
                  },
                  required: ['text', 'relationLabel', 'style', 'rationale'],
                },
              },
            },
            required: ['branches'],
          },
        },
      })
    );

    const parsed = extractJsonObject<{
      branches?: Array<{
        text: string;
        relationLabel: string;
        style: string;
        rationale: string;
      }>;
    }>(response.text, { branches: [] });

    const validStyles = new Set([
      'plain',
      'handwritten',
      'margin',
      'question',
      'underlined',
      'circled',
    ]);

    const branches = (parsed.branches ?? [])
      .filter((b) => b.text?.trim())
      .slice(0, 4)
      .map((b) => ({
        text: b.text.trim(),
        relationLabel: (b.relationLabel || mode).slice(0, 40),
        style: validStyles.has(b.style) ? b.style : mode === 'questions' ? 'question' : 'margin',
        rationale: (b.rationale || '').slice(0, 220),
      }));

    return NextResponse.json({ branches });
  } catch (error) {
    const formatted = formatGeminiError(error);
    return NextResponse.json(
      { error: formatted.message },
      { status: formatted.status }
    );
  }
}
