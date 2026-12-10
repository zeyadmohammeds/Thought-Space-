'use client';

import React from 'react';
import { motion } from 'motion/react';
import getStroke from 'perfect-freehand';
import { Check, X } from 'lucide-react';
import {
  buildLooseGroupPath,
  buildOrganicConnectionPath,
  detectTextDirection,
  estimateThoughtRect,
} from '@/lib/canvas-math';
import {
  INK_HEX,
  type Connection,
  type InkStroke,
  type LooseGroup,
  type Point,
  type Thought,
} from '@/lib/types';

function getSvgPathFromStroke(stroke: number[][]): string {
  if (!stroke.length) return '';
  const d = stroke.reduce(
    (acc, [x0, y0], i, arr) => {
      const [x1, y1] = arr[(i + 1) % arr.length];
      acc.push(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
      return acc;
    },
    ['M', ...stroke[0], 'Q'] as (string | number)[]
  );
  d.push('Z');
  return d.join(' ');
}

interface InkCanvasLayerProps {
  thoughts: Thought[];
  thoughtSizes?: Record<string, { w: number; h: number }>;
  connections: Connection[];
  strokes: InkStroke[];
  activeStroke: InkStroke | null;
  groups: LooseGroup[];
  selectedConnectionId: string | null;
  focusThoughtId: string | null;
  searchFilterIds?: Set<string> | null;
  connectPreview: { from: Point; to: Point } | null;
  onSelectConnection: (id: string) => void;
  onAcceptConnection: (id: string) => void;
  onDismissConnection: (id: string) => void;
  onDeleteGroup: (id: string) => void;
}

export function InkCanvasLayer({
  thoughts,
  thoughtSizes = {},
  connections,
  strokes,
  activeStroke,
  groups,
  selectedConnectionId,
  focusThoughtId,
  searchFilterIds = null,
  connectPreview,
  onSelectConnection,
  onAcceptConnection,
  onDismissConnection,
  onDeleteGroup,
}: InkCanvasLayerProps) {
  const thoughtMap = new Map<string, Thought>();
  for (const t of thoughts) {
    thoughtMap.set(t.id, t);
  }

  const getRect = (t: Thought) => {
    const measured = thoughtSizes[t.id];
    if (measured) {
      return { x: t.x, y: t.y, width: measured.w, height: measured.h };
    }
    return estimateThoughtRect(t);
  };

  const [sessionMountTs] = React.useState<number>(() => Date.now());
  const allStrokes = activeStroke ? [...strokes, activeStroke] : strokes;
  const isSearchFiltering = Boolean(searchFilterIds);

  return (
    <>
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute left-0 top-0 overflow-visible"
        width={1}
        height={1}
      >
        {/* Loose visual groupings (organic hand-drawn ink lasso, no rigid container boxes) */}
        {groups.map((group) => {
          const memberRects = group.thoughtIds
            .map((id) => thoughtMap.get(id))
            .filter((t): t is Thought => Boolean(t))
            .map(getRect);
          const geo = buildLooseGroupPath(memberRects, group.id);
          if (!geo) return null;
          const hasMatchedMember =
            !searchFilterIds || group.thoughtIds.some((id) => searchFilterIds.has(id));
          const color = INK_HEX[group.inkColor] ?? INK_HEX.graphite;
          return (
            <g
              key={group.id}
              opacity={!hasMatchedMember ? 0 : focusThoughtId ? 0.25 : 0.85}
            >
              <path
                d={geo.pathD}
                fill={color}
                fillOpacity={0.032}
                stroke={color}
                strokeOpacity={0.3}
                strokeWidth={1.35}
                strokeDasharray="6 6"
                strokeLinecap="round"
              />
            </g>
          );
        })}

        {/* Freehand ink sketches & razor-sharp hold-to-snap geometric shapes */}
        {allStrokes.map((stroke) => {
          const hex = INK_HEX[stroke.color] ?? INK_HEX.charcoal;
          const opacity = isSearchFiltering ? 0.12 : focusThoughtId ? 0.18 : 0.88;

          if (stroke.shape) {
            const sw = Math.max(1.8, stroke.size * 1.25);
            const common = {
              fill: 'none',
              stroke: hex,
              strokeWidth: sw,
              strokeOpacity: opacity,
              strokeLinecap: 'round' as const,
              strokeLinejoin: 'round' as const,
              'data-snapped-shape': stroke.shape.kind,
            };

            switch (stroke.shape.kind) {
              case 'line':
                return (
                  <line
                    key={stroke.id}
                    x1={stroke.shape.x1}
                    y1={stroke.shape.y1}
                    x2={stroke.shape.x2}
                    y2={stroke.shape.y2}
                    {...common}
                  />
                );
              case 'circle':
                return (
                  <circle
                    key={stroke.id}
                    cx={stroke.shape.cx}
                    cy={stroke.shape.cy}
                    r={stroke.shape.r}
                    {...common}
                  />
                );
              case 'ellipse':
                return (
                  <ellipse
                    key={stroke.id}
                    cx={stroke.shape.cx}
                    cy={stroke.shape.cy}
                    rx={stroke.shape.rx}
                    ry={stroke.shape.ry}
                    {...common}
                  />
                );
              case 'square':
                return (
                  <rect
                    key={stroke.id}
                    x={stroke.shape.x}
                    y={stroke.shape.y}
                    width={stroke.shape.size}
                    height={stroke.shape.size}
                    {...common}
                  />
                );
              case 'rectangle':
                return (
                  <rect
                    key={stroke.id}
                    x={stroke.shape.x}
                    y={stroke.shape.y}
                    width={stroke.shape.width}
                    height={stroke.shape.height}
                    {...common}
                  />
                );
              case 'triangle':
              case 'polygon':
                return (
                  <polygon
                    key={stroke.id}
                    points={stroke.shape.vertices.map((v) => `${v.x},${v.y}`).join(' ')}
                    {...common}
                  />
                );
            }
          }

          const outline = getStroke(stroke.points, {
            size: stroke.size * 2.2,
            thinning: 0.58,
            smoothing: 0.55,
            streamline: 0.45,
            simulatePressure: true,
          });
          const pathData = getSvgPathFromStroke(outline);
          return (
            <path
              key={stroke.id}
              d={pathData}
              fill={hex}
              fillOpacity={opacity}
            />
          );
        })}

        {/* Organic curved connections with flowing fountain-ink reveal & hand-drawn arrowheads */}
        {connections.map((conn) => {
          const source = thoughtMap.get(conn.sourceId);
          const target = thoughtMap.get(conn.targetId);
          if (!source || !target) return null;
          const geo = buildOrganicConnectionPath(
            getRect(source),
            getRect(target),
            conn.id
          );
          const isSuggested = conn.status === 'suggested';
          const isSelected = selectedConnectionId === conn.id;
          const isFocusRelated =
            !focusThoughtId ||
            conn.sourceId === focusThoughtId ||
            conn.targetId === focusThoughtId;
          const isSearchVisible =
            !searchFilterIds ||
            (searchFilterIds.has(conn.sourceId) && searchFilterIds.has(conn.targetId));

          const strokeHex = isSuggested
            ? INK_HEX.sienna
            : INK_HEX[conn.inkColor ?? 'blue'] ?? INK_HEX.blue;

          const baseWidth = isSelected ? 2.45 : isSuggested ? 1.55 : 1.85;
          const isFreshInk = conn.createdAt >= sessionMountTs - 500;
          const inkDuration = isFreshInk ? 0.88 : 0.48;
          const arrowDelay = isFreshInk ? 0.68 : 0.32;

          return (
            <g
              key={conn.id}
              data-connection-id={conn.id}
              data-ink-reveal={isFreshInk ? 'flowing' : 'settled'}
              opacity={
                !isSearchVisible
                  ? 0
                  : isFocusRelated
                  ? isSuggested
                    ? 0.82
                    : 0.92
                  : 0.14
              }
              style={{ pointerEvents: isSearchVisible ? 'auto' : 'none' }}
              className="cursor-pointer"
              onPointerDown={(e) => {
                e.stopPropagation();
                onSelectConnection(conn.id);
              }}
            >
              {/* Wide invisible hit target for easy click/tap selection */}
              <path
                d={geo.pathD}
                fill="none"
                stroke="transparent"
                strokeWidth={18}
              />

              {/* Wet-ink capillary bleed halo soaking into cotton paper as the line flows */}
              {isFreshInk && (
                <motion.path
                  d={geo.pathD}
                  fill="none"
                  stroke={strokeHex}
                  strokeWidth={baseWidth + 5}
                  strokeLinecap="round"
                  initial={{ pathLength: 0, strokeOpacity: 0.28 }}
                  animate={{ pathLength: 1, strokeOpacity: 0 }}
                  transition={{
                    pathLength: { duration: inkDuration, ease: [0.22, 0.85, 0.36, 1] },
                    strokeOpacity: { duration: inkDuration + 0.35, ease: 'easeOut' },
                  }}
                />
              )}

              {/* Origin fountain-pen nib touch-down ink bloom */}
              {isFreshInk && (
                <motion.circle
                  cx={geo.start.x}
                  cy={geo.start.y}
                  fill={strokeHex}
                  initial={{ r: 4.5, opacity: 0.55 }}
                  animate={{ r: 0.5, opacity: 0 }}
                  transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                />
              )}

              {/* Primary organic ink-flowing stroke */}
              <motion.path
                d={geo.pathD}
                fill="none"
                stroke={strokeHex}
                strokeDasharray={isSuggested ? '6 5' : undefined}
                strokeLinecap="round"
                initial={{
                  pathLength: 0,
                  strokeWidth: isFreshInk ? baseWidth * 1.45 : baseWidth,
                  opacity: 0.4,
                }}
                animate={{
                  pathLength: 1,
                  strokeWidth: baseWidth,
                  opacity: 1,
                }}
                transition={{
                  pathLength: { duration: inkDuration, ease: [0.22, 0.85, 0.36, 1] },
                  strokeWidth: { duration: inkDuration + 0.2, ease: 'easeOut' },
                  opacity: { duration: 0.22, ease: 'easeOut' },
                }}
              />

              {/* Hand-drawn open-V arrowhead sketching in right as ink arrives */}
              <motion.path
                d={geo.arrowD}
                fill="none"
                stroke={strokeHex}
                strokeWidth={isSelected ? 2.2 : 1.65}
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={{ pathLength: 0, opacity: 0 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{
                  delay: arrowDelay,
                  duration: 0.24,
                  ease: [0.22, 1, 0.36, 1],
                }}
              />

              {/* Destination nib settle bloom when ink reaches the target thought */}
              {isFreshInk && (
                <motion.circle
                  cx={geo.end.x}
                  cy={geo.end.y}
                  fill={strokeHex}
                  initial={{ r: 0, opacity: 0 }}
                  animate={{ r: [0, 4.5, 0], opacity: [0, 0.48, 0] }}
                  transition={{
                    delay: arrowDelay + 0.04,
                    duration: 0.46,
                    ease: 'easeOut',
                  }}
                />
              )}
            </g>
          );
        })}

        {/* Live preview stroke while connecting two thoughts */}
        {connectPreview && (
          <path
            d={`M ${connectPreview.from.x} ${connectPreview.from.y} Q ${(connectPreview.from.x + connectPreview.to.x) / 2} ${(connectPreview.from.y + connectPreview.to.y) / 2 - 24} ${connectPreview.to.x} ${connectPreview.to.y}`}
            fill="none"
            stroke={INK_HEX.sienna}
            strokeWidth={1.7}
            strokeDasharray="5 5"
            strokeLinecap="round"
          />
        )}
      </svg>

      {/* Handwritten loose-group labels */}
      {groups.map((group) => {
        const memberRects = group.thoughtIds
          .map((id) => thoughtMap.get(id))
          .filter((t): t is Thought => Boolean(t))
          .map(getRect);
        const geo = buildLooseGroupPath(memberRects, group.id);
        if (!geo) return null;
        const hasMatchedMember =
          !searchFilterIds || group.thoughtIds.some((id) => searchFilterIds.has(id));
        if (!hasMatchedMember) return null;
        return (
          <div
            key={`label_${group.id}`}
            style={{
              position: 'absolute',
              left: geo.bounds.x + 14,
              top: geo.bounds.y - 22,
            }}
            className="group/grp flex items-center gap-1.5 text-[#68635A] select-none"
          >
            <span className="font-handwritten text-[18px] tracking-wide whitespace-nowrap">
              {group.label}
            </span>
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => onDeleteGroup(group.id)}
              aria-label={`Remove loose group ${group.label}`}
              className="opacity-0 group-hover/grp:opacity-100 rounded p-0.5 text-[#868074] hover:text-[#A64B2A] transition-opacity"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        );
      })}

      {/* Relationship labels & AI suggestion accept/dismiss controls positioned at curve midpoints */}
      {connections.map((conn) => {
        const source = thoughtMap.get(conn.sourceId);
        const target = thoughtMap.get(conn.targetId);
        if (!source || !target) return null;
        const geo = buildOrganicConnectionPath(
          getRect(source),
          getRect(target),
          conn.id
        );
        const isSuggested = conn.status === 'suggested';
        const isSelected = selectedConnectionId === conn.id;
        const isFocusRelated =
          !focusThoughtId ||
          conn.sourceId === focusThoughtId ||
          conn.targetId === focusThoughtId;
        const isSearchVisible =
          !searchFilterIds ||
          (searchFilterIds.has(conn.sourceId) && searchFilterIds.has(conn.targetId));

        if (!conn.label && !isSuggested) return null;
        if (!isSearchVisible) return null;

        const dir = detectTextDirection(conn.label || '');
        const isFreshInk = conn.createdAt >= sessionMountTs - 500;

        return (
          <motion.div
            key={`mid_${conn.id}`}
            initial={isFreshInk ? { opacity: 0, scale: 0.9 } : false}
            animate={{ opacity: isFocusRelated ? 1 : 0.14, scale: 1 }}
            transition={{
              delay: isFreshInk ? 0.48 : 0,
              duration: 0.34,
              ease: [0.22, 1, 0.36, 1],
            }}
            style={{
              position: 'absolute',
              left: geo.midpoint.x,
              top: geo.midpoint.y,
              x: '-50%',
              y: '-50%',
            }}
            onPointerDown={(e) => {
              e.stopPropagation();
              onSelectConnection(conn.id);
            }}
            className="pointer-events-auto cursor-pointer select-none"
          >
            <div
              dir={dir}
              className={[
                'flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#F8F5EE]/92 transition-colors',
                isSelected ? 'ring-1 ring-[#274878]/50' : '',
                isSuggested ? 'border border-dashed border-[#A64B2A]/45' : '',
              ].join(' ')}
            >
              <span
                className={[
                  dir === 'rtl' ? 'font-editorial text-[14px]' : 'font-handwritten text-[17px]',
                  'leading-none whitespace-nowrap',
                  isSuggested ? 'text-[#A64B2A]' : 'text-[#5B574F]',
                ].join(' ')}
              >
                {conn.label || 'related'}
              </span>

              {isSuggested && (
                <span className="inline-flex items-center gap-0.5 pl-1 border-l border-[#E3DCCD]">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onAcceptConnection(conn.id);
                    }}
                    aria-label={`Accept connection ${conn.label}`}
                    className="inline-flex h-5 w-5 items-center justify-center rounded text-[#2E5A44] hover:bg-[#2E5A44]/12"
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDismissConnection(conn.id);
                    }}
                    aria-label={`Dismiss connection ${conn.label}`}
                    className="inline-flex h-5 w-5 items-center justify-center rounded text-[#868074] hover:text-[#A64B2A] hover:bg-[#A64B2A]/12"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </span>
              )}
            </div>
          </motion.div>
        );
      })}
    </>
  );
}
