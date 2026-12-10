import type { Point, SnappedShape } from './types';

export interface ShapeRecognitionResult {
  shape: SnappedShape;
  label: string;
  /** Clean sampled points in world space for bounds and eraser hit-testing */
  sampledPoints: [number, number, number][];
}

function dist(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function pointToSegmentDist(p: Point, a: Point, b: Point): number {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 1e-6) return dist(p, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / lenSq));
  return Math.hypot(p.x - (a.x + t * vx), p.y - (a.y + t * vy));
}

function totalPathLength(pts: Point[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) {
    len += dist(pts[i - 1], pts[i]);
  }
  return len;
}

function rdpSimplify(pts: Point[], epsilon: number): Point[] {
  if (pts.length <= 2) return pts;
  let maxDist = 0;
  let index = 0;
  const first = pts[0];
  const last = pts[pts.length - 1];
  for (let i = 1; i < pts.length - 1; i++) {
    const d = pointToSegmentDist(pts[i], first, last);
    if (d > maxDist) {
      maxDist = d;
      index = i;
    }
  }
  if (maxDist > epsilon) {
    const left = rdpSimplify(pts.slice(0, index + 1), epsilon);
    const right = rdpSimplify(pts.slice(index), epsilon);
    return [...left.slice(0, -1), ...right];
  }
  return [first, last];
}

/** Generate evenly spaced points along a snapped shape for bounds and eraser hit-testing */
export function sampleShapePoints(shape: SnappedShape): [number, number, number][] {
  const pts: [number, number, number][] = [];

  const pushSegment = (a: Point, b: Point, steps = 16) => {
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      pts.push([a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, 0.5]);
    }
  };

  switch (shape.kind) {
    case 'line':
      pushSegment({ x: shape.x1, y: shape.y1 }, { x: shape.x2, y: shape.y2 }, 28);
      break;

    case 'circle': {
      const steps = 48;
      for (let i = 0; i <= steps; i++) {
        const theta = (i / steps) * Math.PI * 2;
        pts.push([
          shape.cx + Math.cos(theta) * shape.r,
          shape.cy + Math.sin(theta) * shape.r,
          0.5,
        ]);
      }
      break;
    }

    case 'ellipse': {
      const steps = 48;
      for (let i = 0; i <= steps; i++) {
        const theta = (i / steps) * Math.PI * 2;
        pts.push([
          shape.cx + Math.cos(theta) * shape.rx,
          shape.cy + Math.sin(theta) * shape.ry,
          0.5,
        ]);
      }
      break;
    }

    case 'square': {
      const { x, y, size } = shape;
      const corners: Point[] = [
        { x, y },
        { x: x + size, y },
        { x: x + size, y: y + size },
        { x, y: y + size },
      ];
      for (let i = 0; i < 4; i++) {
        pushSegment(corners[i], corners[(i + 1) % 4], 12);
      }
      break;
    }

    case 'rectangle': {
      const { x, y, width, height } = shape;
      const corners: Point[] = [
        { x, y },
        { x: x + width, y },
        { x: x + width, y: y + height },
        { x, y: y + height },
      ];
      for (let i = 0; i < 4; i++) {
        pushSegment(corners[i], corners[(i + 1) % 4], 12);
      }
      break;
    }

    case 'triangle':
    case 'polygon': {
      const verts = shape.vertices;
      for (let i = 0; i < verts.length; i++) {
        pushSegment(verts[i], verts[(i + 1) % verts.length], 12);
      }
      break;
    }
  }

  return pts;
}

function measureRectError(pts: Point[], minX: number, minY: number, maxX: number, maxY: number): number {
  const tl = { x: minX, y: minY };
  const tr = { x: maxX, y: minY };
  const br = { x: maxX, y: maxY };
  const bl = { x: minX, y: maxY };
  let sum = 0;
  for (const p of pts) {
    const d = Math.min(
      pointToSegmentDist(p, tl, tr),
      pointToSegmentDist(p, tr, br),
      pointToSegmentDist(p, br, bl),
      pointToSegmentDist(p, bl, tl)
    );
    sum += d;
  }
  return sum / Math.max(1, pts.length);
}

function measureEllipseError(pts: Point[], cx: number, cy: number, rx: number, ry: number): number {
  if (rx < 1 || ry < 1) return Infinity;
  let sum = 0;
  for (const p of pts) {
    const nx = (p.x - cx) / rx;
    const ny = (p.y - cy) / ry;
    const radial = Math.hypot(nx, ny);
    // Approximate geometric distance to ellipse perimeter
    sum += Math.abs(radial - 1) * Math.sqrt(rx * ry);
  }
  return sum / Math.max(1, pts.length);
}

function measurePolygonError(pts: Point[], vertices: Point[]): number {
  if (vertices.length < 3) return Infinity;
  let sum = 0;
  for (const p of pts) {
    let best = Infinity;
    for (let i = 0; i < vertices.length; i++) {
      const d = pointToSegmentDist(p, vertices[i], vertices[(i + 1) % vertices.length]);
      if (d < best) best = d;
    }
    sum += best;
  }
  return sum / Math.max(1, pts.length);
}

/**
 * Recognizes a hand-drawn stroke when the user holds their pen still at the end of a stroke,
 * snapping it cleanly into a straight line, circle, ellipse, square, rectangle, triangle, or polygon
 * with zero hand-jitter or waves.
 */
export function recognizeHeldShape(
  rawPoints: [number, number, number][]
): ShapeRecognitionResult | null {
  if (rawPoints.length < 4) return null;

  const pts: Point[] = rawPoints.map(([x, y]) => ({ x, y }));
  const pathLen = totalPathLength(pts);
  if (pathLen < 24) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }

  const width = maxX - minX;
  const height = maxY - minY;
  const diag = Math.hypot(width, height);
  if (diag < 20) return null;

  const start = pts[0];
  const end = pts[pts.length - 1];
  const endToEnd = dist(start, end);

  // 1. Check for STRAIGHT LINE first: open path with small perpendicular deviation
  let maxLineDev = 0;
  let avgLineDev = 0;
  for (const p of pts) {
    const d = pointToSegmentDist(p, start, end);
    if (d > maxLineDev) maxLineDev = d;
    avgLineDev += d;
  }
  avgLineDev /= pts.length;

  const straightnessRatio = endToEnd / pathLen;
  if (
    endToEnd > 24 &&
    (straightnessRatio > 0.84 || (maxLineDev < Math.max(16, endToEnd * 0.14) && avgLineDev < Math.max(9, endToEnd * 0.07)))
  ) {
    let x2 = end.x;
    let y2 = end.y;
    // Snap near-horizontal or near-vertical lines within 6 degrees for razor-clean ink lines
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const angleDeg = Math.abs((Math.atan2(dy, dx) * 180) / Math.PI);
    if (angleDeg < 6 || Math.abs(angleDeg - 180) < 6) {
      y2 = start.y;
    } else if (Math.abs(angleDeg - 90) < 6) {
      x2 = start.x;
    }
    const shape: SnappedShape = {
      kind: 'line',
      x1: Math.round(start.x * 10) / 10,
      y1: Math.round(start.y * 10) / 10,
      x2: Math.round(x2 * 10) / 10,
      y2: Math.round(y2 * 10) / 10,
    };
    return { shape, label: 'Straight line', sampledPoints: sampleShapePoints(shape) };
  }

  // 2. Check if the stroke is a CLOSED shape (start near end, or encloses area)
  const isClosed = endToEnd < Math.max(48, diag * 0.42) || pathLen > diag * 1.9;
  if (!isClosed) {
    // Open curved or wavy stroke -> straighten cleanly into a crisp line when user holds!
    let x2 = end.x;
    let y2 = end.y;
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const angleDeg = Math.abs((Math.atan2(dy, dx) * 180) / Math.PI);
    if (angleDeg < 6 || Math.abs(angleDeg - 180) < 6) {
      y2 = start.y;
    } else if (Math.abs(angleDeg - 90) < 6) {
      x2 = start.x;
    }
    const shape: SnappedShape = {
      kind: 'line',
      x1: Math.round(start.x * 10) / 10,
      y1: Math.round(start.y * 10) / 10,
      x2: Math.round(x2 * 10) / 10,
      y2: Math.round(y2 * 10) / 10,
    };
    return { shape, label: 'Straight line', sampledPoints: sampleShapePoints(shape) };
  }

  // Compute centroid & bounding box geometry for closed shapes
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const rx = Math.max(8, width / 2);
  const ry = Math.max(8, height / 2);
  const aspectRatio = Math.min(width, height) / Math.max(1, Math.max(width, height));

  // Evaluate candidate shapes by average perimeter error (normalized by size)
  const ellipseErr = measureEllipseError(pts, cx, cy, rx, ry);
  const rectErr = measureRectError(pts, minX, minY, maxX, maxY);

  // Extract simplified polygon vertices using Douglas-Peucker on closed loop
  const closedPts = [...pts, pts[0]];
  const eps = Math.max(8, diag * 0.068);
  let simplified = rdpSimplify(closedPts, eps);
  if (simplified.length > 1 && dist(simplified[0], simplified[simplified.length - 1]) < eps * 1.4) {
    simplified = simplified.slice(0, -1);
  }
  // Merge vertices that are too close
  const mergedVerts: Point[] = [];
  for (const v of simplified) {
    if (
      mergedVerts.length === 0 ||
      dist(mergedVerts[mergedVerts.length - 1], v) > Math.max(12, diag * 0.1)
    ) {
      mergedVerts.push(v);
    }
  }
  if (
    mergedVerts.length > 2 &&
    dist(mergedVerts[0], mergedVerts[mergedVerts.length - 1]) < Math.max(12, diag * 0.1)
  ) {
    mergedVerts.pop();
  }

  // Check Triangle (3 clean vertices)
  if (mergedVerts.length === 3) {
    const triErr = measurePolygonError(pts, mergedVerts);
    if (triErr < ellipseErr * 0.92 && triErr < rectErr * 0.95) {
      const shape: SnappedShape = {
        kind: 'triangle',
        vertices: mergedVerts.map((v) => ({
          x: Math.round(v.x * 10) / 10,
          y: Math.round(v.y * 10) / 10,
        })),
      };
      return { shape, label: 'Triangle', sampledPoints: sampleShapePoints(shape) };
    }
  }

  // Check Circle / Ellipse vs Square / Rectangle vs Diamond/Polygon
  // Check how close the user's points pass near the 4 corners of the bounding box
  const bboxCorners: Point[] = [
    { x: minX, y: minY },
    { x: maxX, y: minY },
    { x: maxX, y: maxY },
    { x: minX, y: maxY },
  ];
  const cornerHitCount = bboxCorners.filter((corner) => {
    let minD = Infinity;
    for (const p of pts) {
      const d = dist(p, corner);
      if (d < minD) minD = d;
    }
    return minD < Math.max(18, Math.min(width, height) * 0.24);
  }).length;

  // Prefer Square/Rectangle when points hug the 4 edges/corners better than an ellipse
  const prefersRect =
    rectErr < ellipseErr * 0.98 ||
    (cornerHitCount >= 3 && rectErr < ellipseErr * 1.15);

  if (prefersRect) {
    if (aspectRatio >= 0.78) {
      const size = Math.round(((width + height) / 2) * 10) / 10;
      const shape: SnappedShape = {
        kind: 'square',
        x: Math.round((cx - size / 2) * 10) / 10,
        y: Math.round((cy - size / 2) * 10) / 10,
        size,
      };
      return { shape, label: 'Perfect square', sampledPoints: sampleShapePoints(shape) };
    }
    const shape: SnappedShape = {
      kind: 'rectangle',
      x: Math.round(minX * 10) / 10,
      y: Math.round(minY * 10) / 10,
      width: Math.round(width * 10) / 10,
      height: Math.round(height * 10) / 10,
    };
    return { shape, label: 'Rectangle', sampledPoints: sampleShapePoints(shape) };
  }

  // Check Diamond / Pentagon / Hexagon if clearly angular (4-6 vertices) & tighter than ellipse
  if (mergedVerts.length >= 4 && mergedVerts.length <= 6) {
    const polyErr = measurePolygonError(pts, mergedVerts);
    if (polyErr < ellipseErr * 0.72) {
      const shape: SnappedShape = {
        kind: 'polygon',
        vertices: mergedVerts.map((v) => ({
          x: Math.round(v.x * 10) / 10,
          y: Math.round(v.y * 10) / 10,
        })),
      };
      const label =
        mergedVerts.length === 4
          ? 'Diamond'
          : mergedVerts.length === 5
          ? 'Pentagon'
          : 'Hexagon';
      return { shape, label, sampledPoints: sampleShapePoints(shape) };
    }
  }

  // Default closed smooth shape -> Perfect Circle or Ellipse
  if (aspectRatio >= 0.78) {
    const r = Math.round(((rx + ry) / 2) * 10) / 10;
    const shape: SnappedShape = {
      kind: 'circle',
      cx: Math.round(cx * 10) / 10,
      cy: Math.round(cy * 10) / 10,
      r,
    };
    return { shape, label: 'Perfect circle', sampledPoints: sampleShapePoints(shape) };
  }

  const shape: SnappedShape = {
    kind: 'ellipse',
    cx: Math.round(cx * 10) / 10,
    cy: Math.round(cy * 10) / 10,
    rx: Math.round(rx * 10) / 10,
    ry: Math.round(ry * 10) / 10,
  };
  return { shape, label: 'Ellipse', sampledPoints: sampleShapePoints(shape) };
}
