'use client';

import React, { useMemo } from 'react';
import { computeContentBounds, estimateThoughtRect } from '@/lib/canvas-math';
import {
  INK_HEX,
  type Camera,
  type Connection,
  type InkStroke,
  type Thought,
} from '@/lib/types';

interface MinimapProps {
  thoughts: Thought[];
  connections: Connection[];
  strokes: InkStroke[];
  camera: Camera;
  viewport: { width: number; height: number };
  onJumpToWorld: (worldX: number, worldY: number) => void;
}

const MAP_W = 164;
const MAP_H = 104;

export function Minimap({
  thoughts,
  connections,
  strokes,
  camera,
  viewport,
  onJumpToWorld,
}: MinimapProps) {
  const worldBox = useMemo(() => {
    const content = computeContentBounds(thoughts, strokes);
    const viewLeft = -camera.x / camera.zoom;
    const viewTop = -camera.y / camera.zoom;
    const viewW = viewport.width / camera.zoom;
    const viewH = viewport.height / camera.zoom;

    const minX = Math.min(content ? content.x - 160 : -300, viewLeft - 80);
    const minY = Math.min(content ? content.y - 160 : -200, viewTop - 80);
    const maxX = Math.max(
      content ? content.x + content.width + 160 : 900,
      viewLeft + viewW + 80
    );
    const maxY = Math.max(
      content ? content.y + content.height + 160 : 650,
      viewTop + viewH + 80
    );

    return {
      minX,
      minY,
      width: Math.max(400, maxX - minX),
      height: Math.max(300, maxY - minY),
      viewLeft,
      viewTop,
      viewW,
      viewH,
    };
  }, [thoughts, strokes, camera, viewport]);

  const scale = Math.min((MAP_W - 16) / worldBox.width, (MAP_H - 16) / worldBox.height);
  const offsetX = (MAP_W - worldBox.width * scale) / 2;
  const offsetY = (MAP_H - worldBox.height * scale) / 2;

  const toMapX = (wx: number) => offsetX + (wx - worldBox.minX) * scale;
  const toMapY = (wy: number) => offsetY + (wy - worldBox.minY) * scale;

  const handleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const wx = worldBox.minX + (mx - offsetX) / scale;
    const wy = worldBox.minY + (my - offsetY) / scale;
    onJumpToWorld(wx, wy);
  };

  const thoughtMap = new Map(thoughts.map((t) => [t.id, estimateThoughtRect(t)]));

  return (
    <div
      aria-label="Canvas spatial minimap"
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      className="hidden lg:block fixed bottom-4 right-4 z-20 rounded-xl border border-[#DDD5C5] bg-[#FBF9F4]/92 p-1.5 shadow-[0_4px_18px_rgba(31,35,43,0.07)] backdrop-blur-sm"
    >
      <svg
        width={MAP_W}
        height={MAP_H}
        onClick={handleClick}
        className="cursor-pointer rounded-lg bg-[#F8F5EE]"
      >
        {connections.map((c) => {
          const s = thoughtMap.get(c.sourceId);
          const t = thoughtMap.get(c.targetId);
          if (!s || !t) return null;
          return (
            <line
              key={c.id}
              x1={toMapX(s.x + s.width / 2)}
              y1={toMapY(s.y + s.height / 2)}
              x2={toMapX(t.x + t.width / 2)}
              y2={toMapY(t.y + t.height / 2)}
              stroke="#868074"
              strokeWidth={0.8}
              strokeOpacity={0.45}
            />
          );
        })}

        {thoughts.map((t) => {
          const r = thoughtMap.get(t.id)!;
          return (
            <rect
              key={t.id}
              x={toMapX(r.x)}
              y={toMapY(r.y)}
              width={Math.max(4, r.width * scale)}
              height={Math.max(3, r.height * scale)}
              rx={1.5}
              fill={INK_HEX[t.inkColor] ?? INK_HEX.charcoal}
              fillOpacity={t.isAiSuggested ? 0.35 : 0.72}
            />
          );
        })}

        {/* Active viewport frame */}
        <rect
          x={toMapX(worldBox.viewLeft)}
          y={toMapY(worldBox.viewTop)}
          width={Math.max(12, worldBox.viewW * scale)}
          height={Math.max(10, worldBox.viewH * scale)}
          rx={2}
          fill="#274878"
          fillOpacity={0.08}
          stroke="#274878"
          strokeWidth={1.1}
        />
      </svg>
    </div>
  );
}
