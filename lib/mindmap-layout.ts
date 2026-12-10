import {
  computeContentBounds,
  estimateThoughtRect,
  rectsIntersect,
  seededNoise,
} from './canvas-math';
import { createId } from './workspace-store';
import type {
  Connection,
  InkColor,
  LooseGroup,
  Point,
  Rect,
  Thought,
  ThoughtStyle,
} from './types';

export interface AiCanvasChildNode {
  text: string;
  style?: ThoughtStyle;
  inkColor?: InkColor;
  relationLabel?: string;
}

export interface AiCanvasBranchNode {
  text: string;
  style?: ThoughtStyle;
  inkColor?: InkColor;
  relationLabel?: string;
  children?: AiCanvasChildNode[];
}

export interface AiCanvasPlan {
  kind: 'mind_map' | 'add_thoughts' | 'connect_existing' | 'none';
  title?: string;
  centerNode?: {
    text: string;
    style?: ThoughtStyle;
    inkColor?: InkColor;
  };
  branches?: AiCanvasBranchNode[];
  linksToExisting?: Array<{
    sourceId: string;
    targetId: string;
    label: string;
  }>;
  groupLabel?: string;
}

const BRANCH_INK_PALETTE: InkColor[] = ['blue', 'sienna', 'forest', 'charcoal', 'graphite'];

function sanitizeStyle(style?: string, fallback: ThoughtStyle = 'plain'): ThoughtStyle {
  const allowed: ThoughtStyle[] = [
    'plain',
    'handwritten',
    'circled',
    'underlined',
    'margin',
    'question',
    'heading',
    'code',
  ];
  return style && allowed.includes(style as ThoughtStyle)
    ? (style as ThoughtStyle)
    : fallback;
}

function sanitizeInk(ink?: string, fallback: InkColor = 'charcoal'): InkColor {
  const allowed: InkColor[] = ['charcoal', 'blue', 'sienna', 'forest', 'graphite'];
  return ink && allowed.includes(ink as InkColor) ? (ink as InkColor) : fallback;
}

function findClearOrigin(
  preferredCenter: Point,
  existingThoughts: Thought[],
  mapSpan = 760
): Point {
  if (existingThoughts.length === 0) return preferredCenter;

  const existingRects = existingThoughts.map((t) => estimateThoughtRect(t));
  const checkFree = (cx: number, cy: number): boolean => {
    const probe: Rect = {
      x: cx - mapSpan / 2,
      y: cy - mapSpan / 2,
      width: mapSpan,
      height: mapSpan,
    };
    return !existingRects.some((r) => rectsIntersect(probe, r));
  };

  if (checkFree(preferredCenter.x, preferredCenter.y)) {
    return preferredCenter;
  }

  const contentBounds = computeContentBounds(existingThoughts, []);
  if (contentBounds) {
    return {
      x: Math.round(contentBounds.x + contentBounds.width + mapSpan * 0.56),
      y: Math.round(contentBounds.y + contentBounds.height * 0.5),
    };
  }

  return { x: preferredCenter.x + mapSpan, y: preferredCenter.y };
}

function nudgeAwayFromOverlap(
  candidate: Point,
  estW: number,
  estH: number,
  placed: Thought[],
  angle: number
): Point {
  let x = candidate.x;
  let y = candidate.y;
  for (let step = 0; step < 8; step++) {
    const rect: Rect = { x: x - 14, y: y - 14, width: estW + 28, height: estH + 28 };
    const hit = placed.some((other) => rectsIntersect(rect, estimateThoughtRect(other)));
    if (!hit) return { x: Math.round(x), y: Math.round(y) };
    x += Math.cos(angle) * 48;
    y += Math.sin(angle) * 48;
  }
  return { x: Math.round(x), y: Math.round(y) };
}

export interface BuiltCanvasPlan {
  thoughts: Thought[];
  connections: Connection[];
  group?: LooseGroup;
  centerThoughtId?: string;
  bounds: Rect | null;
}

export function buildCanvasPlanLayout(
  plan: AiCanvasPlan,
  preferredCenter: Point,
  existingThoughts: Thought[]
): BuiltCanvasPlan {
  const now = Date.now();
  const createdThoughts: Thought[] = [];
  const createdConnections: Connection[] = [];
  const existingIdSet = new Set(existingThoughts.map((t) => t.id));

  if (plan.kind === 'none') {
    return { thoughts: [], connections: [], bounds: null };
  }

  if (Array.isArray(plan.linksToExisting)) {
    for (const link of plan.linksToExisting) {
      if (
        link.sourceId &&
        link.targetId &&
        link.sourceId !== link.targetId &&
        existingIdSet.has(link.sourceId) &&
        existingIdSet.has(link.targetId)
      ) {
        createdConnections.push({
          id: createId('conn'),
          sourceId: link.sourceId,
          targetId: link.targetId,
          label: (link.label || '').slice(0, 32),
          relationshipType: 'semantic',
          status: 'confirmed',
          inkColor: 'blue',
          createdAt: now,
        });
      }
    }
  }

  const branches = Array.isArray(plan.branches)
    ? plan.branches.filter((b) => b && typeof b.text === 'string' && b.text.trim().length > 0)
    : [];

  if (plan.kind === 'connect_existing' && branches.length === 0 && !plan.centerNode?.text) {
    return {
      thoughts: [],
      connections: createdConnections,
      bounds: null,
    };
  }

  const hasChildren = branches.some((b) => Array.isArray(b.children) && b.children.length > 0);
  const mapSpan = plan.kind === 'mind_map' ? (hasChildren ? 960 : 720) : 580;
  const origin = findClearOrigin(preferredCenter, existingThoughts, mapSpan);
  const allPlaced: Thought[] = [...existingThoughts];

  let centerThought: Thought | null = null;
  if (plan.kind === 'mind_map' || plan.centerNode?.text?.trim()) {
    const centerText = (plan.centerNode?.text || plan.title || 'Central Idea').trim();
    const centerId = createId('th');
    centerThought = {
      id: centerId,
      x: Math.round(origin.x - 110),
      y: Math.round(origin.y - 34),
      scale: 1.18,
      text: centerText,
      style: sanitizeStyle(plan.centerNode?.style, 'circled'),
      inkColor: sanitizeInk(plan.centerNode?.inkColor, 'blue'),
      rotation: -0.6,
      createdAt: now,
      updatedAt: now,
      revisions: [{ text: centerText, timestamp: now }],
    };
    createdThoughts.push(centerThought);
    allPlaced.push(centerThought);
  }

  const branchCount = branches.length;
  const primaryRadius = hasChildren ? 320 : 270;

  branches.forEach((branch, bIdx) => {
    const baseAngle =
      branchCount === 1
        ? 0
        : -Math.PI / 2 + (bIdx / branchCount) * Math.PI * 2;
    const jitter = (seededNoise(branch.text, bIdx + 3) - 0.5) * 0.14;
    const angle = baseAngle + jitter;

    const branchInk = sanitizeInk(
      branch.inkColor,
      BRANCH_INK_PALETTE[bIdx % BRANCH_INK_PALETTE.length]
    );
    const branchStyle = sanitizeStyle(
      branch.style,
      plan.kind === 'mind_map' ? 'underlined' : 'plain'
    );

    const rawPt: Point = centerThought
      ? {
          x: origin.x + Math.cos(angle) * primaryRadius - 95,
          y: origin.y + Math.sin(angle) * primaryRadius - 26,
        }
      : {
          x: origin.x - 240 + (bIdx % 3) * 240,
          y: origin.y - 120 + Math.floor(bIdx / 3) * 140,
        };

    const placedPt = nudgeAwayFromOverlap(rawPt, 210, 62, allPlaced, angle);
    const branchId = createId('th');
    const branchThought: Thought = {
      id: branchId,
      x: placedPt.x,
      y: placedPt.y,
      scale: plan.kind === 'mind_map' ? 1.04 : 1,
      text: branch.text.trim(),
      style: branchStyle,
      inkColor: branchInk,
      rotation: Number(((seededNoise(branch.text, 19) - 0.5) * 1.8).toFixed(2)),
      createdAt: now + bIdx + 1,
      updatedAt: now + bIdx + 1,
      revisions: [{ text: branch.text.trim(), timestamp: now + bIdx + 1 }],
    };

    createdThoughts.push(branchThought);
    allPlaced.push(branchThought);

    if (centerThought) {
      createdConnections.push({
        id: createId('conn'),
        sourceId: centerThought.id,
        targetId: branchId,
        label: (branch.relationLabel || '').trim().slice(0, 28),
        relationshipType: 'semantic',
        status: 'confirmed',
        inkColor: branchInk,
        createdAt: now + bIdx + 1,
      });
    }

    const children = Array.isArray(branch.children)
      ? branch.children.filter((c) => c && typeof c.text === 'string' && c.text.trim().length > 0)
      : [];

    const sectorSpread = Math.min(0.95, (Math.PI * 1.45) / Math.max(2, branchCount));
    children.forEach((child, cIdx) => {
      const offsetRatio =
        children.length === 1 ? 0 : cIdx / (children.length - 1) - 0.5;
      const childAngle = angle + offsetRatio * sectorSpread;
      const childRadius = 235;
      const branchCenter = {
        x: branchThought.x + 95,
        y: branchThought.y + 26,
      };
      const rawChildPt: Point = {
        x: branchCenter.x + Math.cos(childAngle) * childRadius - 85,
        y: branchCenter.y + Math.sin(childAngle) * childRadius - 22,
      };
      const placedChildPt = nudgeAwayFromOverlap(rawChildPt, 195, 54, allPlaced, childAngle);
      const childId = createId('th');
      const childThought: Thought = {
        id: childId,
        x: placedChildPt.x,
        y: placedChildPt.y,
        text: child.text.trim(),
        style: sanitizeStyle(child.style, 'handwritten'),
        inkColor: sanitizeInk(child.inkColor, branchInk),
        rotation: Number(((seededNoise(child.text, cIdx + 31) - 0.5) * 1.6).toFixed(2)),
        createdAt: now + (bIdx + 1) * 10 + cIdx,
        updatedAt: now + (bIdx + 1) * 10 + cIdx,
        revisions: [{ text: child.text.trim(), timestamp: now + (bIdx + 1) * 10 + cIdx }],
      };

      createdThoughts.push(childThought);
      allPlaced.push(childThought);

      createdConnections.push({
        id: createId('conn'),
        sourceId: branchId,
        targetId: childId,
        label: (child.relationLabel || '').trim().slice(0, 26),
        relationshipType: 'semantic',
        status: 'confirmed',
        inkColor: branchInk,
        createdAt: now + (bIdx + 1) * 10 + cIdx,
      });
    });
  });

  const group: LooseGroup | undefined =
    plan.groupLabel?.trim() && createdThoughts.length >= 2
      ? {
          id: createId('grp'),
          label: plan.groupLabel.trim().slice(0, 36),
          thoughtIds: createdThoughts.map((t) => t.id),
          inkColor: 'graphite',
          createdAt: now,
        }
      : undefined;

  return {
    thoughts: createdThoughts,
    connections: createdConnections,
    group,
    centerThoughtId: centerThought?.id ?? createdThoughts[0]?.id,
    bounds: computeContentBounds(createdThoughts, []),
  };
}
