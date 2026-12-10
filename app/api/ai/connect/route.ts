import { NextRequest, NextResponse } from 'next/server';
import { ThinkingLevel, Type } from '@google/genai';
import {
  extractJsonObject,
  formatGeminiError,
  getGeminiClient,
  THINKING_MODEL,
  withGeminiRetry,
} from '@/lib/gemini-server';

interface ConnectThoughtInput {
  id: string;
  text: string;
  style?: string;
}

export async function POST(req: NextRequest) {
  const ai = getGeminiClient();
  if (!ai) {
    return NextResponse.json(
      {
        error:
          'Gemini AI is not configured on this server. Add GEMINI_API_KEY in Settings > Secrets to enable thought connection analysis.',
        code: 'AI_UNCONFIGURED',
      },
      { status: 503 }
    );
  }

  try {
    const body = (await req.json()) as {
      sourceThought?: ConnectThoughtInput;
      otherThoughts?: ConnectThoughtInput[];
      existingPairs?: string[];
    };

    const source = body.sourceThought;
    const others = (body.otherThoughts ?? []).filter(
      (t) => t && t.id && t.text?.trim() && t.id !== source?.id
    );

    if (!source || !source.text?.trim()) {
      return NextResponse.json(
        { error: 'A source thought is required.' },
        { status: 400 }
      );
    }

    if (others.length === 0) {
      return NextResponse.json({ suggestions: [] });
    }

    const existingSet = new Set(body.existingPairs ?? []);
    const candidateList = others
      .filter((o) => !existingSet.has([source.id, o.id].sort().join('::')))
      .slice(0, 40);

    if (candidateList.length === 0) {
      return NextResponse.json({ suggestions: [] });
    }

    const prompt = [
      'Analyze the focal thought against the existing thoughts on the user canvas.',
      'Identify genuine, non-obvious relationships: semantic links, shared concepts, dependencies, contradictions, opportunities, or related questions.',
      'Be selective: only suggest meaningful relationships (0 to 4 suggestions max). Do NOT invent weak or forced links.',
      'Match the language of the user thoughts (Arabic or English) in the short label and explanation.',
      '',
      `FOCAL THOUGHT [${source.id}]: ${source.text}`,
      '',
      'EXISTING THOUGHTS ON CANVAS:',
      ...candidateList.map((t) => `- [${t.id}]: ${t.text}`),
    ].join('\n');

    const response = await withGeminiRetry(() =>
      ai.models.generateContent({
        model: THINKING_MODEL,
        contents: prompt,
        config: {
          systemInstruction:
            'You are Thoughtspace, a perceptive editorial thinking partner. Return concise, high-signal connection suggestions in strict JSON.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              suggestions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    targetId: {
                      type: Type.STRING,
                      description: 'Exact ID of the related existing thought.',
                    },
                    relationshipType: {
                      type: Type.STRING,
                      description:
                        'One of: semantic, shared_concept, dependency, contradiction, opportunity, question',
                    },
                    label: {
                      type: Type.STRING,
                      description:
                        'Short 2-4 word handwritten arrow label describing the link.',
                    },
                    explanation: {
                      type: Type.STRING,
                      description:
                        'One concise sentence explaining why these two thoughts connect or clash.',
                    },
                    confidence: {
                      type: Type.NUMBER,
                      description: 'Confidence score between 0.5 and 1.0.',
                    },
                  },
                  required: [
                    'targetId',
                    'relationshipType',
                    'label',
                    'explanation',
                    'confidence',
                  ],
                },
              },
            },
            required: ['suggestions'],
          },
        },
      })
    );

    const parsed = extractJsonObject<{
      suggestions?: Array<{
        targetId: string;
        relationshipType: string;
        label: string;
        explanation: string;
        confidence: number;
      }>;
    }>(response.text, { suggestions: [] });

    const validIds = new Set(candidateList.map((t) => t.id));
    const allowedTypes = new Set([
      'semantic',
      'shared_concept',
      'dependency',
      'contradiction',
      'opportunity',
      'question',
    ]);

    const suggestions = (parsed.suggestions ?? [])
      .filter((s) => validIds.has(s.targetId) && s.confidence >= 0.55)
      .slice(0, 4)
      .map((s) => ({
        targetId: s.targetId,
        relationshipType: allowedTypes.has(s.relationshipType)
          ? s.relationshipType
          : 'semantic',
        label: s.label.slice(0, 48),
        explanation: s.explanation.slice(0, 220),
        confidence: Math.min(1, Math.max(0.5, Number(s.confidence) || 0.7)),
      }));

    return NextResponse.json({ suggestions });
  } catch (error) {
    const formatted = formatGeminiError(error);
    return NextResponse.json(
      { error: formatted.message },
      { status: formatted.status }
    );
  }
}
