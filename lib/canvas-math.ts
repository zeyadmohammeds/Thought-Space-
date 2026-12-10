import type { Camera, InkStroke, Point, Rect, Thought } from './types';

export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 2.6;
export const MIN_THOUGHT_SCALE = 0.55;
export const MAX_THOUGHT_SCALE = 2.8;

export function clampThoughtScale(scale: number): number {
  if (!Number.isFinite(scale)) return 1;
  return Number(Math.min(MAX_THOUGHT_SCALE, Math.max(MIN_THOUGHT_SCALE, scale)).toFixed(3));
}

export function computeCornerResizeScale(
  baseWidth: number,
  baseHeight: number,
  dxWorld: number,
  dyWorld: number,
  initialScale = 1
): number {
  const safeW = Math.max(48, baseWidth);
  const safeH = Math.max(36, baseHeight);
  const ratioX = (safeW * initialScale + dxWorld) / safeW;
  const ratioY = (safeH * initialScale + dyWorld) / safeH;
  const dominant =
    Math.abs(dxWorld / safeW) >= Math.abs(dyWorld / safeH)
      ? ratioX * 0.72 + ratioY * 0.28
      : ratioY * 0.72 + ratioX * 0.28;
  return clampThoughtScale(dominant);
}

export function computePinchThoughtScale(
  initialScale: number,
  initialDist: number,
  currentDist: number
): number {
  const safeInit = Math.max(12, initialDist);
  return clampThoughtScale(initialScale * (currentDist / safeInit));
}

/** Deterministic pseudo-random generator from a string seed (0..1) */
export function seededNoise(seed: string, salt = 0): number {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

/** Detect Arabic/Hebrew RTL characters to support seamless bilingual writing */
export function detectTextDirection(text: string): 'rtl' | 'ltr' {
  const rtlRegex = /[\u0591-\u07FF\u200F\u202B\u202E\uFB1D-\uFDFD\uFE70-\uFEFC]/;
  const ltrRegex = /[A-Za-z]/;
  for (const ch of text) {
    if (rtlRegex.test(ch)) return 'rtl';
    if (ltrRegex.test(ch)) return 'ltr';
  }
  return 'ltr';
}

export function isUrlString(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  try {
    const u = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    return Boolean(u.hostname && u.hostname.includes('.'));
  } catch {
    return false;
  }
}

export function screenToWorld(
  screenX: number,
  screenY: number,
  camera: Camera,
  containerLeft = 0,
  containerTop = 0
): Point {
  return {
    x: (screenX - containerLeft - camera.x) / camera.zoom,
    y: (screenY - containerTop - camera.y) / camera.zoom,
  };
}

export function worldToScreen(worldX: number, worldY: number, camera: Camera): Point {
  return {
    x: worldX * camera.zoom + camera.x,
    y: worldY * camera.zoom + camera.y,
  };
}

/** Computes world coordinates so a newly captured thought sits centered in the current viewport */
export function computeViewportCenterPlacement(
  viewport: { width: number; height: number },
  camera: Camera,
  estimatedWidth = 220,
  estimatedHeight = 52
): Point {
  const worldCenter = screenToWorld(viewport.width / 2, viewport.height / 2, camera);
  return {
    x: Math.round(worldCenter.x - estimatedWidth / 2),
    y: Math.round(worldCenter.y - estimatedHeight / 2),
  };
}

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

export function zoomCameraAtPoint(
  camera: Camera,
  nextZoomRaw: number,
  anchorX: number,
  anchorY: number
): Camera {
  const nextZoom = clampZoom(nextZoomRaw);
  const worldBeforeX = (anchorX - camera.x) / camera.zoom;
  const worldBeforeY = (anchorY - camera.y) / camera.zoom;
  return {
    x: anchorX - worldBeforeX * nextZoom,
    y: anchorY - worldBeforeY * nextZoom,
    zoom: nextZoom,
  };
}

export function estimateThoughtRect(thought: Thought): Rect {
  const scale = clampThoughtScale(thought.scale ?? 1);

  if (thought.style === 'image') {
    const w = (thought.width ?? 260) * scale;
    const h = (210 + (thought.text.trim() ? 32 : 0)) * scale;
    return { x: thought.x, y: thought.y, width: Math.round(w), height: Math.round(h) };
  }

  if (thought.style === 'document' || thought.style === 'pdf') {
    const w = (thought.width ?? 272) * scale;
    const h = 158 * scale;
    return { x: thought.x, y: thought.y, width: Math.round(w), height: Math.round(h) };
  }

  const lines = thought.text.split('\n');
  const longestLine = Math.max(4, ...lines.map((l) => l.length));
  const charWidth =
    thought.style === 'heading'
      ? 12.5
      : thought.style === 'handwritten' || thought.style === 'margin'
      ? 9.8
      : thought.style === 'code'
      ? 8.5
      : 9.2;

  const maxAutoWidth = thought.style === 'code' ? 380 : 320;
  const width =
    thought.width ??
    Math.min(maxAutoWidth, Math.max(88, Math.round(longestLine * charWidth + 32)));

  const charsPerLine = Math.max(10, Math.floor((width - 28) / charWidth));
  const wrappedLines = lines.reduce(
    (sum, line) => sum + Math.max(1, Math.ceil(line.length / charsPerLine)),
    0
  );

  const lineHeight =
    thought.style === 'heading'
      ? 34
      : thought.style === 'handwritten' || thought.style === 'margin'
      ? 29
      : 26;
  const verticalPad = thought.style === 'circled' ? 30 : 20;

  return {
    x: thought.x,
    y: thought.y,
    width: Math.round(width * scale),
    height: Math.round(Math.max(44, wrappedLines * lineHeight + verticalPad) * scale),
  };
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return !(
    a.x + a.width < b.x ||
    b.x + b.width < a.x ||
    a.y + a.height < b.y ||
    b.y + b.height < a.y
  );
}

export function normalizeSelectionRect(start: Point, end: Point): Rect {
  return {
    x: Math.min(start.x, end.x),
    y: Math.min(start.y, end.y),
    width: Math.abs(end.x - start.x),
    height: Math.abs(end.y - start.y),
  };
}

export function computeContentBounds(
  thoughts: Thought[],
  strokes: InkStroke[]
): Rect | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const t of thoughts) {
    const r = estimateThoughtRect(t);
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.width);
    maxY = Math.max(maxY, r.y + r.height);
  }

  for (const s of strokes) {
    for (const [px, py] of s.points) {
      minX = Math.min(minX, px);
      minY = Math.min(minY, py);
      maxX = Math.max(maxX, px);
      maxY = Math.max(maxY, py);
    }
  }

  if (!Number.isFinite(minX)) return null;
  return {
    x: minX,
    y: minY,
    width: Math.max(120, maxX - minX),
    height: Math.max(120, maxY - minY),
  };
}

export function fitCameraToBounds(
  bounds: Rect,
  viewportWidth: number,
  viewportHeight: number,
  padding = 120
): Camera {
  const availW = Math.max(200, viewportWidth - padding * 2);
  const availH = Math.max(200, viewportHeight - padding * 2);
  const zoom = clampZoom(Math.min(availW / bounds.width, availH / bounds.height, 1.15));
  const centerX = bounds.x + bounds.width / 2;
  const centerY = bounds.y + bounds.height / 2;
  return {
    x: viewportWidth / 2 - centerX * zoom,
    y: viewportHeight / 2 - centerY * zoom,
    zoom,
  };
}

/** Find point on the perimeter of a rect facing a target center */
function rectPerimeterAnchor(rect: Rect, toward: Point, margin = 10): Point {
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  const dx = toward.x - cx;
  const dy = toward.y - cy;
  if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) {
    return { x: cx, y: cy };
  }
  const halfW = rect.width / 2 + margin;
  const halfH = rect.height / 2 + margin;
  const scaleX = Math.abs(dx) > 0.001 ? halfW / Math.abs(dx) : Infinity;
  const scaleY = Math.abs(dy) > 0.001 ? halfH / Math.abs(dy) : Infinity;
  const t = Math.min(scaleX, scaleY);
  return {
    x: cx + dx * t,
    y: cy + dy * t,
  };
}

export interface OrganicConnectionGeometry {
  pathD: string;
  arrowD: string;
  midpoint: Point;
  angleDeg: number;
  start: Point;
  end: Point;
}

/**
 * Generates an organic hand-drawn curved ink stroke between two thoughts,
 * with deterministic subtle pen curvature and open V hand-drawn arrowhead.
 */
export function buildOrganicConnectionPath(
  sourceRect: Rect,
  targetRect: Rect,
  seedId: string
): OrganicConnectionGeometry {
  const sCenter = {
    x: sourceRect.x + sourceRect.width / 2,
    y: sourceRect.y + sourceRect.height / 2,
  };
  const tCenter = {
    x: targetRect.x + targetRect.width / 2,
    y: targetRect.y + targetRect.height / 2,
  };

  const start = rectPerimeterAnchor(sourceRect, tCenter, 8);
  const end = rectPerimeterAnchor(targetRect, sCenter, 12);

  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const dist = Math.hypot(dx, dy) || 1;

  // Normal vector for gentle organic arc
  const nx = -dy / dist;
  const ny = dx / dist;
  const sign = seededNoise(seedId, 1) > 0.5 ? 1 : -1;
  const bendMagnitude = Math.min(72, Math.max(18, dist * 0.16)) * (0.75 + seededNoise(seedId, 2) * 0.5);

  const ctrlX = (start.x + end.x) / 2 + nx * bendMagnitude * sign;
  const ctrlY = (start.y + end.y) / 2 + ny * bendMagnitude * sign;

  const pathD = `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} Q ${ctrlX.toFixed(1)} ${ctrlY.toFixed(1)} ${end.x.toFixed(1)} ${end.y.toFixed(1)}`;

  // Quadratic midpoint at t = 0.5
  const midX = 0.25 * start.x + 0.5 * ctrlX + 0.25 * end.x;
  const midY = 0.25 * start.y + 0.5 * ctrlY + 0.25 * end.y;

  // Tangent at end (t = 1) is from control point to end
  const tanX = end.x - ctrlX;
  const tanY = end.y - ctrlY;
  const angle = Math.atan2(tanY, tanX);
  const arrowLen = 11;
  const spread = 0.46;

  const leftWingX = end.x - arrowLen * Math.cos(angle - spread);
  const leftWingY = end.y - arrowLen * Math.sin(angle - spread);
  const rightWingX = end.x - arrowLen * Math.cos(angle + spread);
  const rightWingY = end.y - arrowLen * Math.sin(angle + spread);

  const arrowD = `M ${leftWingX.toFixed(1)} ${leftWingY.toFixed(1)} Q ${(end.x - 3 * Math.cos(angle)).toFixed(1)} ${(end.y - 3 * Math.sin(angle)).toFixed(1)} ${end.x.toFixed(1)} ${end.y.toFixed(1)} L ${rightWingX.toFixed(1)} ${rightWingY.toFixed(1)}`;

  return {
    pathD,
    arrowD,
    midpoint: { x: midX, y: midY },
    angleDeg: (angle * 180) / Math.PI,
    start,
    end,
  };
}

/**
 * Generates an organic hand-drawn oval loop around a thought
 * inspired by the circled words ("gym", "English", "أول") in the user's notebook.
 */
export function buildHandDrawnOvalPath(
  width: number,
  height: number,
  seedId: string
): string {
  const cx = width / 2;
  const cy = height / 2;
  const rx = width / 2 - 4;
  const ry = height / 2 - 4;
  const wobbleA = (seededNoise(seedId, 3) - 0.5) * 4;
  const wobbleB = (seededNoise(seedId, 4) - 0.5) * 4;
  const overshoot = 6 + seededNoise(seedId, 5) * 5;

  // Slightly asymmetric hand-drawn loop that begins and overlaps near top-left
  return [
    `M ${(cx - rx * 0.55).toFixed(1)} ${(cy - ry + wobbleA).toFixed(1)}`,
    `C ${(cx + rx * 0.45).toFixed(1)} ${(cy - ry - 3 + wobbleB).toFixed(1)}, ${(cx + rx + 4).toFixed(1)} ${(cy - ry * 0.35).toFixed(1)}, ${(cx + rx - 1).toFixed(1)} ${(cy + ry * 0.1).toFixed(1)}`,
    `C ${(cx + rx - 2).toFixed(1)} ${(cy + ry * 0.72).toFixed(1)}, ${(cx + rx * 0.3).toFixed(1)} ${(cy + ry + 3).toFixed(1)}, ${(cx - rx * 0.25).toFixed(1)} ${(cy + ry - 1 + wobbleA).toFixed(1)}`,
    `C ${(cx - rx * 0.85).toFixed(1)} ${(cy + ry - 2).toFixed(1)}, ${(cx - rx - 3).toFixed(1)} ${(cy + ry * 0.2).toFixed(1)}, ${(cx - rx + 1).toFixed(1)} ${(cy - ry * 0.45).toFixed(1)}`,
    `C ${(cx - rx + 3).toFixed(1)} ${(cy - ry * 0.85).toFixed(1)}, ${(cx - rx * 0.55 + overshoot).toFixed(1)} ${(cy - ry - 2).toFixed(1)}, ${(cx - rx * 0.25).toFixed(1)} ${(cy - ry + 2).toFixed(1)}`,
  ].join(' ');
}

/**
 * Generates an expressive hand-drawn underline path (with optional double stroke).
 */
export function buildHandDrawnUnderlinePath(
  width: number,
  seedId: string,
  doubleLine = true
): string {
  const w = Math.max(40, width);
  const sag = (seededNoise(seedId, 7) - 0.5) * 3.5;
  const primary = `M 2 5 Q ${(w * 0.48).toFixed(1)} ${(4 + sag).toFixed(1)} ${(w - 2).toFixed(1)} ${(3.5 - sag * 0.5).toFixed(1)}`;
  if (!doubleLine) return primary;
  const secondary = ` M ${(w * 0.08).toFixed(1)} 9.5 Q ${(w * 0.55).toFixed(1)} ${(8.5 - sag * 0.6).toFixed(1)} ${(w * 0.9).toFixed(1)} 9`;
  return primary + secondary;
}

/**
 * Generates a loose organic ink loop enclosing a group of thoughts without rigid boxes.
 */
export function buildLooseGroupPath(rects: Rect[], seedId: string): { pathD: string; bounds: Rect } | null {
  if (rects.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const r of rects) {
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.width);
    maxY = Math.max(maxY, r.y + r.height);
  }
  const pad = 28;
  const x = minX - pad;
  const y = minY - pad;
  const width = maxX - minX + pad * 2;
  const height = maxY - minY + pad * 2;

  const w1 = (seededNoise(seedId, 11) - 0.5) * 10;
  const w2 = (seededNoise(seedId, 12) - 0.5) * 10;
  const rx = Math.min(48, width * 0.2);
  const ry = Math.min(48, height * 0.2);

  const pathD = [
    `M ${(x + rx).toFixed(1)} ${(y + w1 * 0.3).toFixed(1)}`,
    `Q ${(x + width * 0.5).toFixed(1)} ${(y - 8 + w2 * 0.4).toFixed(1)} ${(x + width - rx).toFixed(1)} ${(y + 2).toFixed(1)}`,
    `Q ${(x + width + 8).toFixed(1)} ${(y + height * 0.5).toFixed(1)} ${(x + width - rx).toFixed(1)} ${(y + height + w1 * 0.3).toFixed(1)}`,
    `Q ${(x + width * 0.5).toFixed(1)} ${(y + height + 8 - w2 * 0.4).toFixed(1)} ${(x + rx).toFixed(1)} ${(y + height - 2).toFixed(1)}`,
    `Q ${(x - 8).toFixed(1)} ${(y + height * 0.5).toFixed(1)} ${(x + rx).toFixed(1)} ${(y + w1 * 0.3).toFixed(1)}`,
    'Z',
  ].join(' ');

  return { pathD, bounds: { x, y, width, height } };
}

/**
 * Places newly generated AI ghost thoughts radially around an anchor thought
 * without overlapping or ever moving existing user thoughts.
 */
export function computeRadialPlacement(
  anchor: Thought,
  existingThoughts: Thought[],
  index: number,
  total: number
): Point {
  const anchorRect = estimateThoughtRect(anchor);
  const anchorCenter = {
    x: anchorRect.x + anchorRect.width / 2,
    y: anchorRect.y + anchorRect.height / 2,
  };

  const baseAngle = -Math.PI / 3 + (index / Math.max(1, total)) * Math.PI * 1.45;
  let radius = 260;

  for (let attempt = 0; attempt < 6; attempt++) {
    const angle = baseAngle + attempt * 0.24;
    const candidateX = Math.round(anchorCenter.x + Math.cos(angle) * radius - 110);
    const candidateY = Math.round(anchorCenter.y + Math.sin(angle) * radius - 35);
    const candidateRect: Rect = { x: candidateX, y: candidateY, width: 220, height: 76 };

    const overlaps = existingThoughts.some((other) => {
      const r = estimateThoughtRect(other);
      const padded: Rect = {
        x: r.x - 18,
        y: r.y - 18,
        width: r.width + 36,
        height: r.height + 36,
      };
      return rectsIntersect(candidateRect, padded);
    });

    if (!overlaps) {
      return { x: candidateX, y: candidateY };
    }
    radius += 55;
  }

  return {
    x: Math.round(anchorRect.x + anchorRect.width + 90),
    y: Math.round(anchorRect.y + index * 105),
  };
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

/** Distance from a point to a stroke polyline for eraser hit-testing */
export function distancePointToStroke(point: Point, stroke: InkStroke): number {
  let minDist = Infinity;
  for (const [px, py] of stroke.points) {
    const d = Math.hypot(point.x - px, point.y - py);
    if (d < minDist) minDist = d;
  }
  return minDist;
}
