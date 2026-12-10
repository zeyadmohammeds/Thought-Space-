import { NextRequest, NextResponse } from 'next/server';
import { Type } from '@google/genai';
import {
  THINKING_MODEL,
  extractJsonObject,
  formatGeminiError,
  getGeminiClient,
  withGeminiRetry,
} from '@/lib/gemini-server';
import { sanitizeEditorialSvg, svgToDataUrl } from '@/lib/svg-sanitize';

export type ReferenceImageAspect = '4:3' | '1:1' | '16:9';
export type ReferenceImagePalette = 'editorial' | 'sepia' | 'blueprint';

const ASPECT_DIMS: Record<ReferenceImageAspect, { w: number; h: number }> = {
  '4:3': { w: 640, h: 480 },
  '1:1': { w: 560, h: 560 },
  '16:9': { w: 720, h: 405 },
};

const PALETTE_SPEC: Record<ReferenceImagePalette, string> = {
  editorial:
    'Warm ivory paper background (#F8F5EE), deep charcoal ink (#1F232B), muted slate blue accent (#274878), terracotta sienna highlight (#A64B2A), soft parchment wash (#EFEAE0).',
  sepia:
    'Aged cotton paper (#F6EFE2), warm walnut ink (#3A2A1D), burnt sienna accent (#A64B2A), olive-ochre wash (#D7C7A8), soft graphite linework (#6E6053).',
  blueprint:
    'Soft blueprint paper (#EFF3F8), technical cobalt ink (#1E3D6B), fine cyan construction lines (#7FA3C9), white highlight strokes (#FFFFFF), subtle grid tick marks.',
};

export async function POST(req: NextRequest) {
  const ai = getGeminiClient();
  if (!ai) {
    return NextResponse.json(
      {
        error:
          'Gemini AI is not configured on this server. Add GEMINI_API_KEY in Settings > Secrets to generate AI reference visuals.',
        code: 'AI_UNCONFIGURED',
      },
      { status: 503 }
    );
  }

  try {
    const body = (await req.json()) as {
      prompt?: string;
      aspectRatio?: ReferenceImageAspect;
      palette?: ReferenceImagePalette;
    };

    const userPrompt = (body.prompt ?? '').trim().slice(0, 400);
    if (!userPrompt) {
      return NextResponse.json(
        { error: 'Please describe the reference visual you want to generate.' },
        { status: 400 }
      );
    }

    const aspect: ReferenceImageAspect =
      body.aspectRatio && body.aspectRatio in ASPECT_DIMS
        ? body.aspectRatio
        : '4:3';
    const palette: ReferenceImagePalette =
      body.palette && body.palette in PALETTE_SPEC ? body.palette : 'editorial';
    const dims = ASPECT_DIMS[aspect];

    const instruction = `You are a master editorial illustrator and architectural/scientific draftsperson creating a bespoke reference illustration for a physical paper notebook called Thoughtspace.

User request: "${userPrompt}"
Canvas size: viewBox="0 0 ${dims.w} ${dims.h}"
Color palette: ${PALETTE_SPEC[palette]}

Create a rich, detailed, museum-grade vector illustration as a self-contained <svg viewBox="0 0 ${dims.w} ${dims.h}" xmlns="http://www.w3.org/2000/svg">...</svg> that looks like an authentic editorial notebook reference plate:
- Start with a full-bleed background <rect> matching the paper palette and a delicate thin inner plate border.
- Draw recognizable, layered, artistic forms directly depicting "${userPrompt}" using clean SVG <path>, <circle>, <ellipse>, <rect>, <polygon>, <line>, and subtle translucent washes (opacity 0.08-0.25) plus crisp fountain-pen linework (stroke-width 1.4 to 2.8, stroke-linecap="round").
- Add fine architectural/editorial craft details: subtle cross-hatching or shading lines, directional callout hairlines, small scale ticks, and at most 2–4 tasteful short uppercase or handwritten plate annotations if helpful (matching the user's language).
- Include 25–60 well-crafted SVG elements so the illustration feels genuinely rich and specific, never a bare stick figure or empty box.
- NEVER use <script>, <style>, <foreignObject>, external image URLs, or event handlers.
- Also return a concise 3–7 word caption matching the user's language (English or Arabic).`;

    const response = await withGeminiRetry(() =>
      ai.models.generateContent({
        model: THINKING_MODEL,
        contents: instruction,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              svg: {
                type: Type.STRING,
                description:
                  'Complete self-contained SVG markup starting with <svg and ending with </svg>.',
              },
              caption: {
                type: Type.STRING,
                description:
                  'Short 3-7 word editorial caption for the reference visual.',
              },
            },
            required: ['svg', 'caption'],
          },
        },
      })
    );

    const parsed = extractJsonObject<{ svg?: string; caption?: string }>(
      response.text,
      {}
    );

    const cleanSvg = sanitizeEditorialSvg(parsed.svg ?? '', dims.w, dims.h);
    if (!cleanSvg) {
      return NextResponse.json(
        { error: 'Could not compose a valid reference visual. Try a more concrete subject.' },
        { status: 502 }
      );
    }

    const caption = (parsed.caption ?? userPrompt).trim().slice(0, 90);
    return NextResponse.json({
      imageDataUrl: svgToDataUrl(cleanSvg),
      caption,
      width: dims.w,
      height: dims.h,
    });
  } catch (error) {
    const formatted = formatGeminiError(error);
    return NextResponse.json(
      { error: formatted.message },
      { status: formatted.status }
    );
  }
}
