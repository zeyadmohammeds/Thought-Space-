'use client';

import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Check, ExternalLink, X } from 'lucide-react';
import {
  buildHandDrawnOvalPath,
  buildHandDrawnUnderlinePath,
  detectTextDirection,
  isUrlString,
} from '@/lib/canvas-math';
import { INK_HEX, type Thought } from '@/lib/types';

interface ThoughtItemProps {
  thought: Thought;
  isSelected: boolean;
  isSearchMatch: boolean;
  isFilteredOut?: boolean;
  semanticScore?: number;
  isDimmed: boolean;
  isConnectSource: boolean;
  isEditing: boolean;
  toolMode: string;
  onPointerDown: (e: React.PointerEvent, thought: Thought) => void;
  onDoubleClick: (thought: Thought) => void;
  onCommitEdit: (id: string, nextText: string) => void;
  onCancelEdit: () => void;
  onAcceptAi: (id: string) => void;
  onDiscardAi: (id: string) => void;
  onMeasure?: (id: string, width: number, height: number) => void;
}

export function ThoughtItem({
  thought,
  isSelected,
  isSearchMatch,
  isFilteredOut = false,
  semanticScore,
  isDimmed,
  isConnectSource,
  isEditing,
  toolMode,
  onPointerDown,
  onDoubleClick,
  onCommitEdit,
  onCancelEdit,
  onAcceptAi,
  onDiscardAi,
  onMeasure,
}: ThoughtItemProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const activeDraft = draft ?? thought.text;
  const [measured, setMeasured] = useState<{ w: number; h: number }>({
    w: 160,
    h: 54,
  });
  const containerRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (isEditing && textareaRef.current) {
      textareaRef.current.focus();
      const len = textareaRef.current.value.length;
      textareaRef.current.setSelectionRange(len, len);
    }
  }, [isEditing]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const w = Math.max(76, el.offsetWidth);
      const h = Math.max(42, el.offsetHeight);
      setMeasured({ w, h });
      onMeasure?.(thought.id, w, h);
    };
    updateSize();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateSize);
      ro.observe(el);
      return () => ro.disconnect();
    }
  }, [thought.id, thought.text, thought.style, isEditing, onMeasure]);

  const dir = detectTextDirection(isEditing ? activeDraft : thought.text);
  const inkColor = INK_HEX[thought.inkColor] ?? INK_HEX.charcoal;
  const isUrl = thought.style !== 'image' && thought.style !== 'code' && isUrlString(thought.text);

  const fontClass =
    thought.style === 'heading'
      ? 'font-editorial text-[26px] leading-[1.22] font-medium tracking-[-0.015em]'
      : thought.style === 'question'
      ? 'font-editorial italic text-[20px] leading-[1.4]'
      : thought.style === 'handwritten'
      ? dir === 'rtl'
        ? 'font-handwritten text-[23px] leading-[1.58]'
        : 'font-handwritten text-[25px] leading-[1.28]'
      : thought.style === 'margin'
      ? dir === 'rtl'
        ? 'font-handwritten text-[21px] leading-[1.55]'
        : 'font-handwritten text-[24px] leading-[1.25]'
      : thought.style === 'circled'
      ? dir === 'rtl'
        ? 'font-handwritten text-[21px] font-medium leading-[1.45]'
        : 'font-handwritten text-[25px] font-medium leading-[1.2]'
      : thought.style === 'code'
      ? 'font-code text-[13.5px] leading-[1.55]'
      : 'font-body text-[16.5px] leading-[1.55]';

  const rotation = thought.rotation ?? 0;

  return (
    <motion.div
      ref={containerRef}
      data-testid={`thought-${thought.id}`}
      data-thought-id={thought.id}
      data-thought-style={thought.style}
      data-search-match={isSearchMatch ? 'true' : 'false'}
      data-filtered-out={isFilteredOut ? 'true' : 'false'}
      data-ai-suggested={thought.isAiSuggested ? 'true' : 'false'}
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{
        opacity: isFilteredOut
          ? 0
          : isDimmed
          ? 0.22
          : thought.isAiSuggested
          ? 0.88
          : 1,
        scale: isFilteredOut ? 0.94 : 1,
      }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      style={{
        position: 'absolute',
        left: thought.x,
        top: thought.y,
        transform: `rotate(${rotation}deg)`,
        width: thought.width ? `${thought.width}px` : 'max-content',
        maxWidth: thought.width ?? (thought.style === 'code' ? 400 : 310),
        minWidth: thought.style === 'circled' ? 96 : 64,
        color: inkColor,
        pointerEvents: isFilteredOut ? 'none' : 'auto',
      }}
      onPointerDown={(e) => onPointerDown(e, thought)}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onDoubleClick(thought);
      }}
      className={[
        'group select-none transition-opacity duration-200',
        toolMode === 'connect' ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing',
        thought.style === 'circled' ? 'px-6 py-3.5' : 'px-2.5 py-1.5',
        thought.style === 'code'
          ? 'bg-[#EFEAE0]/70 rounded-md px-3.5 py-2.5 border border-[#DDD5C5]'
          : '',
        thought.isAiSuggested
          ? 'border border-dashed border-[#A64B2A]/55 rounded-lg bg-[#FBF6EE]/80 px-3.5 py-2.5'
          : '',
        isSearchMatch
          ? 'bg-[#F4DF92]/60 ring-1 ring-[#C99B3B]/45 rounded-md'
          : '',
        isSelected && !thought.isAiSuggested
          ? 'outline outline-1 outline-dashed outline-[#274878]/55 outline-offset-4 rounded-sm'
          : '',
        isConnectSource
          ? 'outline outline-2 outline-[#A64B2A]/70 outline-offset-4 rounded-sm'
          : '',
      ].join(' ')}
    >
      {/* Subtle semantic relevance tag when matched by live semantic search */}
      {isSearchMatch && semanticScore !== undefined && semanticScore > 0 && !isFilteredOut && (
        <span className="pointer-events-none absolute -top-5 left-0 rounded bg-[#274878] px-1.5 py-0.5 font-code text-[10px] leading-none text-[#F8F5EE] shadow-xs whitespace-nowrap">
          {Math.round(semanticScore * 100)}% match
        </span>
      )}
      {/* Hand-drawn organic oval around circled thoughts (inspired by user's notepad) */}
      {thought.style === 'circled' && !thought.isAiSuggested && (
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-visible"
          width={measured.w}
          height={measured.h}
          viewBox={`0 0 ${measured.w} ${measured.h}`}
        >
          <motion.path
            d={buildHandDrawnOvalPath(measured.w, measured.h, thought.id)}
            fill="none"
            stroke={inkColor}
            strokeWidth={1.65}
            strokeLinecap="round"
            strokeOpacity={0.78}
            initial={{ pathLength: 0.2 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          />
        </svg>
      )}

      {/* AI Suggestion whisper header */}
      {thought.isAiSuggested && (
        <div className="mb-1 flex items-center justify-between gap-3 text-[11px] font-body text-[#A64B2A]">
          <span className="italic">Suggested branch</span>
          <div
            className="flex items-center gap-1"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => onAcceptAi(thought.id)}
              aria-label={`Accept suggested thought ${thought.text.slice(0, 24)}`}
              className="inline-flex h-6 items-center gap-1 rounded px-1.5 text-[11px] font-medium text-[#2E5A44] hover:bg-[#2E5A44]/10 transition-colors"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Keep</span>
            </button>
            <button
              type="button"
              onClick={() => onDiscardAi(thought.id)}
              aria-label={`Discard suggested thought ${thought.text.slice(0, 24)}`}
              className="inline-flex h-6 items-center gap-0.5 rounded px-1.5 text-[11px] font-medium text-[#868074] hover:text-[#A64B2A] hover:bg-[#A64B2A]/10 transition-colors"
            >
              <X className="h-3.5 w-3.5" />
              <span>Dismiss</span>
            </button>
          </div>
        </div>
      )}

      {/* Image clipping / AI reference visual plate */}
      {thought.style === 'image' && thought.imageDataUrl && (
        <div className="mb-1.5 overflow-hidden rounded-[4px] border border-[#DDD5C5] bg-[#FBF9F4] p-1.5 shadow-[0_3px_14px_rgba(31,35,43,0.07)]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={thought.imageDataUrl}
            alt={thought.text || 'Mounted visual note'}
            referrerPolicy="no-referrer"
            draggable={false}
            className="max-h-[240px] min-w-[220px] max-w-[320px] w-full object-contain rounded-[2px]"
          />
        </div>
      )}

      {/* Main inline text or editor */}
      {isEditing ? (
        <textarea
          ref={textareaRef}
          dir={dir}
          aria-label="Edit thought"
          value={activeDraft}
          onChange={(e) => setDraft(e.target.value)}
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              setDraft(null);
              onCancelEdit();
            } else if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              const val = activeDraft;
              setDraft(null);
              onCommitEdit(thought.id, val);
            }
          }}
          onBlur={() => {
            const val = activeDraft;
            setDraft(null);
            onCommitEdit(thought.id, val);
          }}
          rows={Math.max(1, activeDraft.split('\n').length)}
          className={`w-full min-w-[160px] resize-none bg-transparent outline-none ${fontClass}`}
          style={{ color: inkColor }}
        />
      ) : (
        <div
          dir={dir}
          className={`whitespace-pre-wrap break-words ${fontClass}`}
        >
          {thought.style === 'question' && (
            <span
              aria-hidden="true"
              className="mr-1.5 inline-block font-editorial not-italic text-[#A64B2A]/80"
            >
              ?
            </span>
          )}
          {thought.text}
          {isUrl && (
            <a
              href={
                thought.text.trim().startsWith('http')
                  ? thought.text.trim()
                  : `https://${thought.text.trim()}`
              }
              target="_blank"
              rel="noopener noreferrer"
              onPointerDown={(e) => e.stopPropagation()}
              aria-label={`Open link ${thought.text.trim()}`}
              className="ml-1.5 inline-flex align-middle text-[#274878] opacity-75 hover:opacity-100"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      )}

      {/* Hand-drawn underline treatment */}
      {thought.style === 'underlined' && !isEditing && (
        <svg
          aria-hidden="true"
          className="pointer-events-none mt-0.5 block w-full overflow-visible"
          height={12}
          viewBox={`0 0 ${Math.max(60, measured.w - 16)} 12`}
          preserveAspectRatio="none"
        >
          <motion.path
            d={buildHandDrawnUnderlinePath(
              Math.max(60, measured.w - 16),
              thought.id,
              true
            )}
            fill="none"
            stroke={inkColor}
            strokeWidth={1.6}
            strokeLinecap="round"
            strokeOpacity={0.76}
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          />
        </svg>
      )}

      {/* AI rationale whisper footnote */}
      {thought.isAiSuggested && thought.aiRationale && (
        <p className="mt-1.5 text-[11.5px] leading-snug text-[#68635A] font-body">
          {thought.aiRationale}
        </p>
      )}
    </motion.div>
  );
}
