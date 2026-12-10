import getStroke from 'perfect-freehand';
import {
  buildHandDrawnOvalPath,
  buildHandDrawnUnderlinePath,
  buildLooseGroupPath,
  buildOrganicConnectionPath,
  computeContentBounds,
  detectTextDirection,
  estimateThoughtRect,
} from './canvas-math';
import {
  INK_HEX,
  type InkStroke,
  type Rect,
  type SnappedShape,
  type Thought,
  type Workspace,
} from './types';

export type ExportScope = 'viewport' | 'full';
export type ExportFormat = 'png' | 'pdf';

export interface ThoughtSizeMap {
  [id: string]: { w: number; h: number };
}

interface PdfImageOverlay {
  x: number;
  y: number;
  width: number;
  height: number;
  jpegBytes: Uint8Array;
  pixelWidth: number;
  pixelHeight: number;
}

function getThoughtRect(t: Thought, sizes: ThoughtSizeMap): Rect {
  const m = sizes[t.id];
  if (m) {
    return { x: t.x, y: t.y, width: m.w, height: m.h };
  }
  return estimateThoughtRect(t);
}

/** Computes world-space export region for either the current viewport or the entire canvas */
export function computeExportRegion(
  workspace: Workspace,
  viewport: { width: number; height: number },
  scope: ExportScope,
  thoughtSizes: ThoughtSizeMap = {}
): Rect {
  const cam = workspace.camera;
  const viewportRect: Rect = {
    x: -cam.x / cam.zoom,
    y: -cam.y / cam.zoom,
    width: Math.max(240, viewport.width / cam.zoom),
    height: Math.max(240, viewport.height / cam.zoom),
  };

  if (scope === 'viewport') {
    return viewportRect;
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const visibleThoughts = workspace.thoughts.filter((t) => !t.isAiSuggested);
  for (const t of visibleThoughts) {
    const r = getThoughtRect(t, thoughtSizes);
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.width);
    maxY = Math.max(maxY, r.y + r.height);
  }

  for (const s of workspace.strokes) {
    for (const [px, py] of s.points) {
      minX = Math.min(minX, px);
      minY = Math.min(minY, py);
      maxX = Math.max(maxX, px);
      maxY = Math.max(maxY, py);
    }
  }

  if (!Number.isFinite(minX)) {
    const fallback = computeContentBounds(workspace.thoughts, workspace.strokes);
    if (!fallback) return viewportRect;
    minX = fallback.x;
    minY = fallback.y;
    maxX = fallback.x + fallback.width;
    maxY = fallback.y + fallback.height;
  }

  const pad = 76;
  return {
    x: minX - pad,
    y: minY - pad,
    width: Math.max(320, maxX - minX + pad * 2),
    height: Math.max(260, maxY - minY + pad * 2),
  };
}

function hexToRgb01(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return [
    Number.isFinite(r) ? r : 0.12,
    Number.isFinite(g) ? g : 0.14,
    Number.isFinite(b) ? b : 0.17,
  ];
}

function fmt(n: number): string {
  return Number.isFinite(n) ? n.toFixed(2) : '0';
}

function isPurePdfAscii(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c > 126 || (c < 32 && c !== 10 && c !== 13 && c !== 9)) {
      return false;
    }
  }
  return true;
}

function escapePdfString(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

/** Convert an SVG path string containing M, L, Q, C, Z commands into PDF path operators */
function svgPathToPdfOps(
  pathD: string,
  mapX: (x: number) => number,
  mapY: (y: number) => number
): string {
  const tokens = pathD.match(/[MLQCZmlqcz]|-?\d*\.?\d+/g);
  if (!tokens) return '';

  const ops: string[] = [];
  let i = 0;
  let cmd = '';
  let curX = 0;
  let curY = 0;

  while (i < tokens.length) {
    const tk = tokens[i];
    if (/^[MLQCZmlqcz]$/.test(tk)) {
      cmd = tk;
      i++;
      if (cmd === 'Z' || cmd === 'z') {
        ops.push('h');
      }
      continue;
    }

    if (cmd === 'M') {
      const x = Number(tokens[i++]);
      const y = Number(tokens[i++]);
      curX = x;
      curY = y;
      ops.push(`${fmt(mapX(x))} ${fmt(mapY(y))} m`);
      cmd = 'L';
    } else if (cmd === 'L') {
      const x = Number(tokens[i++]);
      const y = Number(tokens[i++]);
      curX = x;
      curY = y;
      ops.push(`${fmt(mapX(x))} ${fmt(mapY(y))} l`);
    } else if (cmd === 'Q') {
      const qx = Number(tokens[i++]);
      const qy = Number(tokens[i++]);
      const x = Number(tokens[i++]);
      const y = Number(tokens[i++]);
      // Exact degree elevation from quadratic to cubic Bezier for PDF 'c'
      const c1x = curX + (2 / 3) * (qx - curX);
      const c1y = curY + (2 / 3) * (qy - curY);
      const c2x = x + (2 / 3) * (qx - x);
      const c2y = y + (2 / 3) * (qy - y);
      ops.push(
        `${fmt(mapX(c1x))} ${fmt(mapY(c1y))} ${fmt(mapX(c2x))} ${fmt(mapY(c2y))} ${fmt(mapX(x))} ${fmt(mapY(y))} c`
      );
      curX = x;
      curY = y;
    } else if (cmd === 'C') {
      const c1x = Number(tokens[i++]);
      const c1y = Number(tokens[i++]);
      const c2x = Number(tokens[i++]);
      const c2y = Number(tokens[i++]);
      const x = Number(tokens[i++]);
      const y = Number(tokens[i++]);
      ops.push(
        `${fmt(mapX(c1x))} ${fmt(mapY(c1y))} ${fmt(mapX(c2x))} ${fmt(mapY(c2y))} ${fmt(mapX(x))} ${fmt(mapY(y))} c`
      );
      curX = x;
      curY = y;
    } else {
      i++;
    }
  }

  return ops.join('\n');
}

function pdfEllipseOps(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  mapX: (x: number) => number,
  mapY: (y: number) => number
): string {
  const k = 0.55228475;
  const kx = rx * k;
  const ky = ry * k;
  return [
    `${fmt(mapX(cx + rx))} ${fmt(mapY(cy))} m`,
    `${fmt(mapX(cx + rx))} ${fmt(mapY(cy + ky))} ${fmt(mapX(cx + kx))} ${fmt(mapY(cy + ry))} ${fmt(mapX(cx))} ${fmt(mapY(cy + ry))} c`,
    `${fmt(mapX(cx - kx))} ${fmt(mapY(cy + ry))} ${fmt(mapX(cx - rx))} ${fmt(mapY(cy + ky))} ${fmt(mapX(cx - rx))} ${fmt(mapY(cy))} c`,
    `${fmt(mapX(cx - rx))} ${fmt(mapY(cy - ky))} ${fmt(mapX(cx - kx))} ${fmt(mapY(cy - ry))} ${fmt(mapX(cx))} ${fmt(mapY(cy - ry))} c`,
    `${fmt(mapX(cx + kx))} ${fmt(mapY(cy - ry))} ${fmt(mapX(cx + rx))} ${fmt(mapY(cy - ky))} ${fmt(mapX(cx + rx))} ${fmt(mapY(cy))} c`,
    'h',
  ].join('\n');
}

function pdfSnappedShapeOps(
  shape: SnappedShape,
  mapX: (x: number) => number,
  mapY: (y: number) => number
): string {
  switch (shape.kind) {
    case 'line':
      return `${fmt(mapX(shape.x1))} ${fmt(mapY(shape.y1))} m\n${fmt(mapX(shape.x2))} ${fmt(mapY(shape.y2))} l\nS`;
    case 'circle':
      return `${pdfEllipseOps(shape.cx, shape.cy, shape.r, shape.r, mapX, mapY)}\nS`;
    case 'ellipse':
      return `${pdfEllipseOps(shape.cx, shape.cy, shape.rx, shape.ry, mapX, mapY)}\nS`;
    case 'square': {
      const x1 = mapX(shape.x);
      const y1 = mapY(shape.y + shape.size);
      const w = mapX(shape.x + shape.size) - x1;
      const h = mapY(shape.y) - y1;
      return `${fmt(x1)} ${fmt(y1)} ${fmt(w)} ${fmt(h)} re\nS`;
    }
    case 'rectangle': {
      const x1 = mapX(shape.x);
      const y1 = mapY(shape.y + shape.height);
      const w = mapX(shape.x + shape.width) - x1;
      const h = mapY(shape.y) - y1;
      return `${fmt(x1)} ${fmt(y1)} ${fmt(w)} ${fmt(h)} re\nS`;
    }
    case 'triangle':
    case 'polygon': {
      if (shape.vertices.length < 3) return '';
      const lines = shape.vertices.map((v, idx) =>
        `${fmt(mapX(v.x))} ${fmt(mapY(v.y))} ${idx === 0 ? 'm' : 'l'}`
      );
      lines.push('h', 'S');
      return lines.join('\n');
    }
  }
}

function wrapTextLines(text: string, maxCharsPerLine: number): string[] {
  const paragraphs = text.split('\n');
  const out: string[] = [];
  for (const para of paragraphs) {
    if (!para.trim()) {
      out.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let current = '';
    for (const word of words) {
      if (!current) {
        current = word;
      } else if ((current + ' ' + word).length <= maxCharsPerLine) {
        current += ' ' + word;
      } else {
        out.push(current);
        current = word;
      }
    }
    if (current) out.push(current);
  }
  return out;
}

/**
 * Pure deterministic Vector PDF 1.4 generator.
 * Emits all paper backgrounds, textures, loose groups, ink strokes, snapped geometric shapes,
 * curved connections, arrowheads, ovals, underlines, and Latin text as true lossless PDF vectors.
 * Optional JPEG image overlays render Arabic RTL calligraphy, handwriting, or mounted images crisply.
 */
export function buildVectorPdfBytes(
  workspace: Workspace,
  region: Rect,
  thoughtSizes: ThoughtSizeMap = {},
  overlays: PdfImageOverlay[] = []
): Uint8Array {
  const maxLongEdgePt = 842; // A4 landscape reference long edge
  const scale = maxLongEdgePt / Math.max(region.width, region.height, 1);
  const pageW = Math.max(240, region.width * scale);
  const pageH = Math.max(200, region.height * scale);

  const mapX = (wx: number) => (wx - region.x) * scale;
  const mapY = (wy: number) => pageH - (wy - region.y) * scale;

  const streamParts: string[] = [];

  // 1. Warm ivory paper background
  streamParts.push('q');
  streamParts.push('0.973 0.961 0.933 rg');
  streamParts.push(`0 0 ${fmt(pageW)} ${fmt(pageH)} re f`);

  // 2. Subtle notebook texture vectors
  if (workspace.paperTexture === 'ruled') {
    streamParts.push('0.84 0.85 0.87 RG 0.45 w');
    const step = 36;
    const startY = Math.floor(region.y / step) * step;
    for (let y = startY; y <= region.y + region.height; y += step) {
      const py = mapY(y);
      streamParts.push(`0 ${fmt(py)} m ${fmt(pageW)} ${fmt(py)} l S`);
    }
  } else if (workspace.paperTexture === 'grid') {
    streamParts.push('0.87 0.86 0.83 RG 0.4 w');
    const step = 32;
    const startX = Math.floor(region.x / step) * step;
    const startY = Math.floor(region.y / step) * step;
    for (let x = startX; x <= region.x + region.width; x += step) {
      const px = mapX(x);
      streamParts.push(`${fmt(px)} 0 m ${fmt(px)} ${fmt(pageH)} l S`);
    }
    for (let y = startY; y <= region.y + region.height; y += step) {
      const py = mapY(y);
      streamParts.push(`0 ${fmt(py)} m ${fmt(pageW)} ${fmt(py)} l S`);
    }
  } else if (workspace.paperTexture === 'dots') {
    streamParts.push('0.78 0.80 0.84 rg');
    const step = 28;
    const startX = Math.floor(region.x / step) * step;
    const startY = Math.floor(region.y / step) * step;
    const r = Math.max(0.55, 0.9 * scale);
    for (let x = startX; x <= region.x + region.width; x += step) {
      for (let y = startY; y <= region.y + region.height; y += step) {
        streamParts.push(`${fmt(mapX(x) - r)} ${fmt(mapY(y) - r)} ${fmt(r * 2)} ${fmt(r * 2)} re f`);
      }
    }
  }

  const visibleThoughts = workspace.thoughts.filter((t) => !t.isAiSuggested);
  const thoughtMap = new Map(visibleThoughts.map((t) => [t.id, t]));

  // 3. Loose visual groups (dashed vector curves)
  for (const group of workspace.groups) {
    const rects = group.thoughtIds
      .map((id) => thoughtMap.get(id))
      .filter((t): t is Thought => Boolean(t))
      .map((t) => getThoughtRect(t, thoughtSizes));
    const geo = buildLooseGroupPath(rects, group.id);
    if (!geo) continue;
    const [r, g, b] = hexToRgb01(INK_HEX[group.inkColor] ?? INK_HEX.graphite);
    streamParts.push('q');
    streamParts.push(`${fmt(r)} ${fmt(g)} ${fmt(b)} RG ${fmt(Math.max(0.7, 1.2 * scale))} w [${fmt(5 * scale)} ${fmt(5 * scale)}] 0 d 1 J`);
    streamParts.push(svgPathToPdfOps(geo.pathD, mapX, mapY));
    streamParts.push('S');
    if (group.label && isPurePdfAscii(group.label)) {
      streamParts.push('[] 0 d');
      streamParts.push(
        `BT /F2 ${fmt(Math.max(8, 13 * scale))} Tf ${fmt(r)} ${fmt(g)} ${fmt(b)} rg ${fmt(mapX(geo.bounds.x + 12))} ${fmt(mapY(geo.bounds.y - 8))} Td (${escapePdfString(group.label)}) Tj ET`
      );
    }
    streamParts.push('Q');
  }

  // 4. Ink strokes & snapped geometric shapes (100% vector)
  for (const stroke of workspace.strokes) {
    const [r, g, b] = hexToRgb01(INK_HEX[stroke.color] ?? INK_HEX.charcoal);
    streamParts.push('q');
    if (stroke.shape) {
      streamParts.push(
        `${fmt(r)} ${fmt(g)} ${fmt(b)} RG ${fmt(Math.max(0.8, stroke.size * 1.15 * scale))} w 1 J 1 j`
      );
      streamParts.push(pdfSnappedShapeOps(stroke.shape, mapX, mapY));
    } else {
      const outline = getStroke(stroke.points, {
        size: stroke.size * 2.2,
        thinning: 0.58,
        smoothing: 0.55,
        streamline: 0.45,
        simulatePressure: true,
      });
      if (outline.length >= 3) {
        streamParts.push(`${fmt(r)} ${fmt(g)} ${fmt(b)} rg`);
        const polyOps = outline.map(
          ([px, py], idx) => `${fmt(mapX(px))} ${fmt(mapY(py))} ${idx === 0 ? 'm' : 'l'}`
        );
        polyOps.push('h f');
        streamParts.push(polyOps.join('\n'));
      }
    }
    streamParts.push('Q');
  }

  // 5. Organic curved connections & arrowheads (true cubic Bezier vectors)
  for (const conn of workspace.connections) {
    if (conn.status === 'suggested') continue;
    const src = thoughtMap.get(conn.sourceId);
    const dst = thoughtMap.get(conn.targetId);
    if (!src || !dst) continue;
    const geo = buildOrganicConnectionPath(
      getThoughtRect(src, thoughtSizes),
      getThoughtRect(dst, thoughtSizes),
      conn.id
    );
    const [r, g, b] = hexToRgb01(INK_HEX[conn.inkColor ?? 'blue'] ?? INK_HEX.blue);
    streamParts.push('q');
    streamParts.push(`${fmt(r)} ${fmt(g)} ${fmt(b)} RG ${fmt(Math.max(0.8, 1.6 * scale))} w 1 J 1 j`);
    streamParts.push(svgPathToPdfOps(geo.pathD, mapX, mapY));
    streamParts.push('S');
    streamParts.push(svgPathToPdfOps(geo.arrowD, mapX, mapY));
    streamParts.push('S');
    if (conn.label && isPurePdfAscii(conn.label)) {
      const fontSize = Math.max(7.5, 11.5 * scale);
      const approxW = conn.label.length * fontSize * 0.52 + 8;
      const mx = mapX(geo.midpoint.x);
      const my = mapY(geo.midpoint.y);
      streamParts.push('0.973 0.961 0.933 rg');
      streamParts.push(`${fmt(mx - approxW / 2)} ${fmt(my - fontSize * 0.6)} ${fmt(approxW)} ${fmt(fontSize * 1.4)} re f`);
      streamParts.push(
        `BT /F2 ${fmt(fontSize)} Tf 0.36 0.34 0.31 rg ${fmt(mx - approxW / 2 + 4)} ${fmt(my - fontSize * 0.25)} Td (${escapePdfString(conn.label)}) Tj ET`
      );
    }
    streamParts.push('Q');
  }

  // 6. Thoughts: vector ovals, underlines, code boxes, and vector Latin text
  for (const thought of visibleThoughts) {
    const rect = getThoughtRect(thought, thoughtSizes);
    const [r, g, b] = hexToRgb01(INK_HEX[thought.inkColor] ?? INK_HEX.charcoal);

    // Code paper box
    if (thought.style === 'code') {
      streamParts.push('q');
      streamParts.push('0.937 0.918 0.878 rg 0.867 0.835 0.773 RG 0.6 w');
      const px = mapX(rect.x);
      const py = mapY(rect.y + rect.height);
      streamParts.push(`${fmt(px)} ${fmt(py)} ${fmt(rect.width * scale)} ${fmt(rect.height * scale)} re B`);
      streamParts.push('Q');
    }

    // Hand-drawn oval around circled thoughts
    if (thought.style === 'circled') {
      const ovalD = buildHandDrawnOvalPath(rect.width, rect.height, thought.id);
      streamParts.push('q');
      streamParts.push(`${fmt(r)} ${fmt(g)} ${fmt(b)} RG ${fmt(Math.max(0.8, 1.55 * scale))} w 1 J`);
      streamParts.push(
        svgPathToPdfOps(
          ovalD,
          (lx) => mapX(rect.x + lx),
          (ly) => mapY(rect.y + ly)
        )
      );
      streamParts.push('S');
      streamParts.push('Q');
    }

    // Hand-drawn double underline
    if (thought.style === 'underlined') {
      const uD = buildHandDrawnUnderlinePath(Math.max(60, rect.width - 16), thought.id, true);
      streamParts.push('q');
      streamParts.push(`${fmt(r)} ${fmt(g)} ${fmt(b)} RG ${fmt(Math.max(0.8, 1.5 * scale))} w 1 J`);
      streamParts.push(
        svgPathToPdfOps(
          uD,
          (lx) => mapX(rect.x + 8 + lx),
          (ly) => mapY(rect.y + rect.height - 12 + ly)
        )
      );
      streamParts.push('S');
      streamParts.push('Q');
    }

    // Vector text for pure ASCII notes (non-ASCII Arabic / images use crisp image overlays below)
    if (thought.style !== 'image' && isPurePdfAscii(thought.text)) {
      const fontTag =
        thought.style === 'code'
          ? '/F3'
          : thought.style === 'heading' || thought.style === 'question' || thought.style === 'handwritten' || thought.style === 'margin' || thought.style === 'circled'
          ? '/F2'
          : '/F1';
      const basePt =
        thought.style === 'heading'
          ? 22
          : thought.style === 'handwritten' || thought.style === 'margin' || thought.style === 'circled'
          ? 17
          : thought.style === 'question'
          ? 17
          : thought.style === 'code'
          ? 12
          : 14.5;
      const fontSize = Math.max(8, basePt * scale);
      const padX = thought.style === 'circled' ? 20 : 10;
      const padY = thought.style === 'circled' ? 14 : 8;
      const approxChars = Math.max(14, Math.floor((rect.width - padX * 2) / (basePt * 0.45)));
      const lines = wrapTextLines(
        thought.style === 'question' ? `? ${thought.text}` : thought.text,
        approxChars
      );
      const lineStep = fontSize * 1.38;

      streamParts.push('q');
      streamParts.push(`BT ${fontTag} ${fmt(fontSize)} Tf ${fmt(r)} ${fmt(g)} ${fmt(b)} rg`);
      lines.forEach((line, idx) => {
        const tx = mapX(rect.x + padX);
        const ty = mapY(rect.y + padY) - fontSize * 0.9 - idx * lineStep;
        streamParts.push(`1 0 0 1 ${fmt(tx)} ${fmt(ty)} Tm (${escapePdfString(line)}) Tj`);
      });
      streamParts.push('ET');
      streamParts.push('Q');
    }
  }

  // 7. Embedded high-DPI image overlays (for Arabic RTL calligraphy & mounted photos)
  overlays.forEach((ov, idx) => {
    const x = mapX(ov.x);
    const y = mapY(ov.y + ov.height);
    const w = ov.width * scale;
    const h = ov.height * scale;
    streamParts.push('q');
    streamParts.push(`${fmt(w)} 0 0 ${fmt(h)} ${fmt(x)} ${fmt(y)} cm`);
    streamParts.push(`/Im${idx + 1} Do`);
    streamParts.push('Q');
  });

  streamParts.push('Q');

  const contentStreamStr = streamParts.join('\n');
  const encoder = new TextEncoder();
  const contentBytes = encoder.encode(contentStreamStr);

  // Assemble PDF objects cleanly with exact byte offsets for xref table
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let cursor = 0;

  const pushBytes = (bytes: Uint8Array) => {
    chunks.push(bytes);
    cursor += bytes.length;
  };
  const pushStr = (s: string) => pushBytes(encoder.encode(s));

  pushStr('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');

  const beginObj = (objNum: number) => {
    offsets[objNum] = cursor;
    pushStr(`${objNum} 0 obj\n`);
  };

  // Obj 1: Catalog
  beginObj(1);
  pushStr('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // Obj 2: Pages
  beginObj(2);
  pushStr('<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

  // Obj 4, 5, 6: Built-in Type1 Fonts (Helvetica, Times-Italic, Courier)
  // Obj 7: Page Content Stream
  // Obj 8+: Optional Image XObjects
  const xObjDictEntries = overlays
    .map((_, idx) => `/Im${idx + 1} ${8 + idx} 0 R`)
    .join(' ');

  // Obj 3: Page
  beginObj(3);
  pushStr(
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${fmt(pageW)} ${fmt(pageH)}] /Resources << /Font << /F1 4 0 R /F2 5 0 R /F3 6 0 R >>${
      xObjDictEntries ? ` /XObject << ${xObjDictEntries} >>` : ''
    } >> /Contents 7 0 R >>\nendobj\n`
  );

  beginObj(4);
  pushStr('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n');

  beginObj(5);
  pushStr('<< /Type /Font /Subtype /Type1 /BaseFont /Times-Italic >>\nendobj\n');

  beginObj(6);
  pushStr('<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n');

  beginObj(7);
  pushStr(`<< /Length ${contentBytes.length} >>\nstream\n`);
  pushBytes(contentBytes);
  pushStr('\nendstream\nendobj\n');

  overlays.forEach((ov, idx) => {
    beginObj(8 + idx);
    pushStr(
      `<< /Type /XObject /Subtype /Image /Width ${ov.pixelWidth} /Height ${ov.pixelHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${ov.jpegBytes.length} >>\nstream\n`
    );
    pushBytes(ov.jpegBytes);
    pushStr('\nendstream\nendobj\n');
  });

  const totalObjs = 7 + overlays.length;
  const xrefPos = cursor;
  pushStr(`xref\n0 ${totalObjs + 1}\n`);
  pushStr('0000000000 65535 f \n');
  for (let i = 1; i <= totalObjs; i++) {
    const off = String(offsets[i] ?? 0).padStart(10, '0');
    pushStr(`${off} 00000 n \n`);
  }

  pushStr(
    `trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`
  );

  const out = new Uint8Array(cursor);
  let pos = 0;
  for (const ch of chunks) {
    out.set(ch, pos);
    pos += ch.length;
  }
  return out;
}

function getCanvasFontForThought(thought: Thought, dir: 'rtl' | 'ltr'): string {
  if (thought.style === 'heading') {
    return '500 26px Fraunces, Amiri, Georgia, serif';
  }
  if (thought.style === 'question') {
    return 'italic 400 20px Fraunces, Amiri, Georgia, serif';
  }
  if (thought.style === 'handwritten' || thought.style === 'margin') {
    return dir === 'rtl'
      ? '400 23px "Aref Ruqaa", Amiri, cursive'
      : '500 25px Caveat, cursive';
  }
  if (thought.style === 'circled') {
    return dir === 'rtl'
      ? '500 21px "Aref Ruqaa", Amiri, cursive'
      : '500 25px Caveat, cursive';
  }
  if (thought.style === 'code') {
    return '400 13.5px "JetBrains Mono", monospace';
  }
  return '400 16.5px "Plus Jakarta Sans", "IBM Plex Sans Arabic", sans-serif';
}

function drawCanvasSnappedShape(
  ctx: CanvasRenderingContext2D,
  shape: SnappedShape,
  color: string,
  lineWidth: number
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();

  switch (shape.kind) {
    case 'line':
      ctx.moveTo(shape.x1, shape.y1);
      ctx.lineTo(shape.x2, shape.y2);
      break;
    case 'circle':
      ctx.arc(shape.cx, shape.cy, shape.r, 0, Math.PI * 2);
      break;
    case 'ellipse':
      ctx.ellipse(shape.cx, shape.cy, shape.rx, shape.ry, 0, 0, Math.PI * 2);
      break;
    case 'square':
      ctx.rect(shape.x, shape.y, shape.size, shape.size);
      break;
    case 'rectangle':
      ctx.rect(shape.x, shape.y, shape.width, shape.height);
      break;
    case 'triangle':
    case 'polygon':
      if (shape.vertices.length >= 3) {
        ctx.moveTo(shape.vertices[0].x, shape.vertices[0].y);
        for (let i = 1; i < shape.vertices.length; i++) {
          ctx.lineTo(shape.vertices[i].x, shape.vertices[i].y);
        }
        ctx.closePath();
      }
      break;
  }

  ctx.stroke();
  ctx.restore();
}

function drawWrappedCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  dir: 'rtl' | 'ltr'
) {
  ctx.direction = dir;
  ctx.textAlign = dir === 'rtl' ? 'right' : 'left';
  ctx.textBaseline = 'top';
  const anchorX = dir === 'rtl' ? x + maxWidth : x;

  const paragraphs = text.split('\n');
  let curY = y;

  for (const para of paragraphs) {
    const words = para.split(/\s+/);
    let line = '';
    for (const word of words) {
      const testLine = line ? `${line} ${word}` : word;
      if (ctx.measureText(testLine).width > maxWidth && line) {
        ctx.fillText(line, anchorX, curY);
        line = word;
        curY += lineHeight;
      } else {
        line = testLine;
      }
    }
    if (line) {
      ctx.fillText(line, anchorX, curY);
      curY += lineHeight;
    } else {
      curY += lineHeight;
    }
  }
}

function loadHtmlImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function renderInkStrokeOnCanvas(ctx: CanvasRenderingContext2D, stroke: InkStroke) {
  const color = INK_HEX[stroke.color] ?? INK_HEX.charcoal;
  if (stroke.shape) {
    drawCanvasSnappedShape(ctx, stroke.shape, color, Math.max(1.5, stroke.size * 1.25));
    return;
  }

  const outline = getStroke(stroke.points, {
    size: stroke.size * 2.2,
    thinning: 0.58,
    smoothing: 0.55,
    streamline: 0.45,
    simulatePressure: true,
  });
  if (outline.length < 3) return;
  ctx.save();
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.86;
  ctx.beginPath();
  ctx.moveTo(outline[0][0], outline[0][1]);
  for (let i = 1; i < outline.length; i++) {
    ctx.lineTo(outline[i][0], outline[i][1]);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Renders the current viewport or full canvas to a crisp 2x PNG Blob */
export async function renderWorkspaceToPngBlob(
  workspace: Workspace,
  viewport: { width: number; height: number },
  scope: ExportScope,
  thoughtSizes: ThoughtSizeMap = {}
): Promise<Blob> {
  if (typeof document !== 'undefined' && document.fonts) {
    await document.fonts.ready;
  }

  const region = computeExportRegion(workspace, viewport, scope, thoughtSizes);
  const maxDim = 3200;
  const scale = Math.min(2, maxDim / Math.max(region.width, region.height, 1));

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(region.width * scale));
  canvas.height = Math.max(1, Math.round(region.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D rendering is unavailable in this browser.');

  // Warm ivory paper background
  ctx.fillStyle = '#F8F5EE';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.scale(scale, scale);
  ctx.translate(-region.x, -region.y);

  // Paper texture
  if (workspace.paperTexture === 'ruled') {
    ctx.strokeStyle = 'rgba(39, 72, 120, 0.085)';
    ctx.lineWidth = 1;
    const step = 36;
    for (let y = Math.floor(region.y / step) * step; y <= region.y + region.height; y += step) {
      ctx.beginPath();
      ctx.moveTo(region.x, y);
      ctx.lineTo(region.x + region.width, y);
      ctx.stroke();
    }
  } else if (workspace.paperTexture === 'grid') {
    ctx.strokeStyle = 'rgba(134, 128, 116, 0.09)';
    ctx.lineWidth = 1;
    const step = 32;
    for (let x = Math.floor(region.x / step) * step; x <= region.x + region.width; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, region.y);
      ctx.lineTo(x, region.y + region.height);
      ctx.stroke();
    }
    for (let y = Math.floor(region.y / step) * step; y <= region.y + region.height; y += step) {
      ctx.beginPath();
      ctx.moveTo(region.x, y);
      ctx.lineTo(region.x + region.width, y);
      ctx.stroke();
    }
  } else if (workspace.paperTexture === 'dots') {
    ctx.fillStyle = 'rgba(39, 72, 120, 0.16)';
    const step = 28;
    for (let x = Math.floor(region.x / step) * step; x <= region.x + region.width; x += step) {
      for (let y = Math.floor(region.y / step) * step; y <= region.y + region.height; y += step) {
        ctx.beginPath();
        ctx.arc(x, y, 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  const visibleThoughts = workspace.thoughts.filter((t) => !t.isAiSuggested);
  const thoughtMap = new Map(visibleThoughts.map((t) => [t.id, t]));

  // Loose groups
  for (const group of workspace.groups) {
    const rects = group.thoughtIds
      .map((id) => thoughtMap.get(id))
      .filter((t): t is Thought => Boolean(t))
      .map((t) => getThoughtRect(t, thoughtSizes));
    const geo = buildLooseGroupPath(rects, group.id);
    if (!geo) continue;
    const color = INK_HEX[group.inkColor] ?? INK_HEX.graphite;
    ctx.save();
    const p = new Path2D(geo.pathD);
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.032;
    ctx.fill(p);
    ctx.globalAlpha = 0.34;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.35;
    ctx.setLineDash([6, 6]);
    ctx.stroke(p);
    ctx.setLineDash([]);
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = '#68635A';
    ctx.font = '400 18px Caveat, "Aref Ruqaa", cursive';
    ctx.fillText(group.label, geo.bounds.x + 14, geo.bounds.y - 6);
    ctx.restore();
  }

  // Ink strokes & snapped shapes
  for (const stroke of workspace.strokes) {
    renderInkStrokeOnCanvas(ctx, stroke);
  }

  // Connections
  for (const conn of workspace.connections) {
    if (conn.status === 'suggested') continue;
    const src = thoughtMap.get(conn.sourceId);
    const dst = thoughtMap.get(conn.targetId);
    if (!src || !dst) continue;
    const geo = buildOrganicConnectionPath(
      getThoughtRect(src, thoughtSizes),
      getThoughtRect(dst, thoughtSizes),
      conn.id
    );
    const color = INK_HEX[conn.inkColor ?? 'blue'] ?? INK_HEX.blue;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.75;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke(new Path2D(geo.pathD));
    ctx.stroke(new Path2D(geo.arrowD));
    if (conn.label) {
      const dir = detectTextDirection(conn.label);
      ctx.font =
        dir === 'rtl'
          ? '400 14px Amiri, serif'
          : '400 17px Caveat, cursive';
      const w = ctx.measureText(conn.label).width + 14;
      ctx.fillStyle = 'rgba(248, 245, 238, 0.94)';
      ctx.fillRect(geo.midpoint.x - w / 2, geo.midpoint.y - 11, w, 22);
      ctx.fillStyle = '#5B574F';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.direction = dir;
      ctx.fillText(conn.label, geo.midpoint.x, geo.midpoint.y);
    }
    ctx.restore();
  }

  // Thoughts
  for (const thought of visibleThoughts) {
    const rect = getThoughtRect(thought, thoughtSizes);
    const color = INK_HEX[thought.inkColor] ?? INK_HEX.charcoal;
    const dir = detectTextDirection(thought.text);

    ctx.save();
    const cx = rect.x + rect.width / 2;
    const cy = rect.y + rect.height / 2;
    if (thought.rotation) {
      ctx.translate(cx, cy);
      ctx.rotate((thought.rotation * Math.PI) / 180);
      ctx.translate(-cx, -cy);
    }

    if (thought.style === 'code') {
      ctx.fillStyle = 'rgba(239, 234, 224, 0.85)';
      ctx.strokeStyle = '#DDD5C5';
      ctx.lineWidth = 1;
      ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
      ctx.strokeRect(rect.x, rect.y, rect.width, rect.height);
    }

    if (thought.style === 'circled') {
      ctx.save();
      ctx.translate(rect.x, rect.y);
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.78;
      ctx.lineWidth = 1.65;
      ctx.lineCap = 'round';
      ctx.stroke(new Path2D(buildHandDrawnOvalPath(rect.width, rect.height, thought.id)));
      ctx.restore();
    }

    if (thought.style === 'image' && thought.imageDataUrl) {
      const img = await loadHtmlImage(thought.imageDataUrl);
      if (img) {
        ctx.fillStyle = '#FBF9F4';
        ctx.strokeStyle = '#DDD5C5';
        ctx.lineWidth = 1;
        ctx.fillRect(rect.x, rect.y, rect.width, rect.height - 24);
        ctx.strokeRect(rect.x, rect.y, rect.width, rect.height - 24);
        ctx.drawImage(img, rect.x + 6, rect.y + 6, rect.width - 12, Math.max(40, rect.height - 36));
      }
    }

    if (thought.text.trim()) {
      ctx.fillStyle = color;
      ctx.font = getCanvasFontForThought(thought, dir);
      const padX = thought.style === 'circled' ? 24 : 10;
      const padY = thought.style === 'circled' ? 14 : 6;
      const lineH =
        thought.style === 'heading'
          ? 32
          : thought.style === 'handwritten' || thought.style === 'margin' || thought.style === 'circled'
          ? 29
          : thought.style === 'code'
          ? 21
          : 25;
      const textToDraw =
        thought.style === 'question' ? `? ${thought.text}` : thought.text;
      const textTop = thought.style === 'image' ? rect.y + rect.height - 20 : rect.y + padY;
      drawWrappedCanvasText(
        ctx,
        textToDraw,
        rect.x + padX,
        textTop,
        Math.max(60, rect.width - padX * 2),
        lineH,
        dir
      );
    }

    if (thought.style === 'underlined') {
      ctx.save();
      ctx.translate(rect.x + 8, rect.y + rect.height - 12);
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.78;
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      ctx.stroke(new Path2D(buildHandDrawnUnderlinePath(Math.max(60, rect.width - 16), thought.id, true)));
      ctx.restore();
    }

    ctx.restore();
  }

  ctx.restore();

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) reject(new Error('Failed to encode PNG image.'));
      else resolve(blob);
    }, 'image/png');
  });
}

/** Rasterizes non-ASCII (Arabic RTL) or image thoughts into crisp 2x JPEG overlays for the Vector PDF */
async function buildOverlayForNonAsciiOrImage(
  thought: Thought,
  rect: Rect
): Promise<PdfImageOverlay | null> {
  if (typeof document === 'undefined') return null;
  const dpr = 2;
  const w = Math.max(40, Math.ceil(rect.width));
  const h = Math.max(30, Math.ceil(rect.height));
  const canvas = document.createElement('canvas');
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#F8F5EE';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(dpr, dpr);

  if (thought.style === 'image' && thought.imageDataUrl) {
    const img = await loadHtmlImage(thought.imageDataUrl);
    if (img) {
      ctx.drawImage(img, 4, 4, w - 8, Math.max(32, h - 28));
    }
  }

  if (thought.text.trim()) {
    const dir = detectTextDirection(thought.text);
    ctx.fillStyle = INK_HEX[thought.inkColor] ?? INK_HEX.charcoal;
    ctx.font = getCanvasFontForThought(thought, dir);
    const padX = thought.style === 'circled' ? 22 : 8;
    const padY = thought.style === 'circled' ? 12 : 6;
    const lineH =
      thought.style === 'handwritten' || thought.style === 'margin' || thought.style === 'circled'
        ? 29
        : 26;
    drawWrappedCanvasText(
      ctx,
      thought.style === 'question' ? `? ${thought.text}` : thought.text,
      padX,
      thought.style === 'image' ? h - 22 : padY,
      Math.max(40, w - padX * 2),
      lineH,
      dir
    );
  }

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.94)
  );
  if (!blob) return null;
  const buf = await blob.arrayBuffer();
  return {
    x: rect.x,
    y: rect.y,
    width: w,
    height: h,
    jpegBytes: new Uint8Array(buf),
    pixelWidth: canvas.width,
    pixelHeight: canvas.height,
  };
}

/** Exports the workspace viewport or full canvas as a genuine Vector PDF Blob */
export async function renderWorkspaceToVectorPdfBlob(
  workspace: Workspace,
  viewport: { width: number; height: number },
  scope: ExportScope,
  thoughtSizes: ThoughtSizeMap = {}
): Promise<Blob> {
  if (typeof document !== 'undefined' && document.fonts) {
    await document.fonts.ready;
  }

  const region = computeExportRegion(workspace, viewport, scope, thoughtSizes);
  const overlays: PdfImageOverlay[] = [];

  for (const thought of workspace.thoughts) {
    if (thought.isAiSuggested) continue;
    if (thought.style === 'image' || !isPurePdfAscii(thought.text)) {
      const rect = getThoughtRect(thought, thoughtSizes);
      const ov = await buildOverlayForNonAsciiOrImage(thought, rect);
      if (ov) overlays.push(ov);
    }
  }

  const bytes = buildVectorPdfBytes(workspace, region, thoughtSizes, overlays);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy], { type: 'application/pdf' });
}

export function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function buildExportFilename(
  workspaceTitle: string,
  scope: ExportScope,
  format: ExportFormat
): string {
  const slug = workspaceTitle
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06FF]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'thoughtspace';
  return `${slug}-${scope}.${format}`;
}
