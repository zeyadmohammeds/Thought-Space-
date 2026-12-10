'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Filter,
  Globe2,
  Loader2,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type { Thought } from '@/lib/types';

export interface LiveSemanticSearchState {
  query: string;
  filterUnrelated: boolean;
  matchIds: Set<string>;
  scores: Record<string, number>;
  isSemantic: boolean;
  isLoading: boolean;
}

interface SemanticSearchBarProps {
  thoughts: Thought[];
  inputRef: React.RefObject<HTMLInputElement | null>;
  state: LiveSemanticSearchState;
  onChangeState: (next: LiveSemanticSearchState) => void;
  onOpenCrossCanvas: () => void;
  onJumpToFirstMatch: (thoughtId: string) => void;
}

export function SemanticSearchBar({
  thoughts,
  inputRef,
  state,
  onChangeState,
  onOpenCrossCanvas,
  onJumpToFirstMatch,
}: SemanticSearchBarProps) {
  const [errorNote, setErrorNote] = useState<string | null>(null);
  // In-memory query result cache keyed by query + current thoughts fingerprint
  const queryCacheRef = useRef<Map<string, { matchIds: string[]; scores: Record<string, number> }>>(
    new Map()
  );
  const requestSeqRef = useRef(0);

  const runInstantKeywordMatch = (rawQuery: string): Set<string> => {
    const q = rawQuery.trim().toLowerCase();
    if (!q) return new Set();
    const tokens = q.split(/\s+/).filter(Boolean);
    const hits = new Set<string>();
    for (const t of thoughts) {
      const lower = t.text.toLowerCase();
      if (lower.includes(q) || (tokens.length > 1 && tokens.every((tok) => lower.includes(tok)))) {
        hits.add(t.id);
      }
    }
    return hits;
  };

  // Debounced real-time Gemini semantic search
  useEffect(() => {
    const q = state.query.trim();
    if (!q) {
      return;
    }

    const seq = ++requestSeqRef.current;
    const timer = window.setTimeout(async () => {
      const searchable = thoughts.filter((t) => t.text.trim().length > 0 && !t.isAiSuggested);
      if (searchable.length === 0) return;

      const fingerprint = searchable.map((t) => `${t.id}:${t.text.length}`).join('|');
      const cacheKey = `${q.toLowerCase()}@@${fingerprint}`;
      const cached = queryCacheRef.current.get(cacheKey);
      if (cached) {
        onChangeState({
          ...state,
          matchIds: new Set(cached.matchIds),
          scores: cached.scores,
          isSemantic: true,
          isLoading: false,
        });
        return;
      }

      onChangeState({
        ...state,
        isLoading: true,
      });

      try {
        const res = await fetch('/api/ai/semantic-search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: q,
            thoughts: searchable.slice(0, 60).map((t) => ({ id: t.id, text: t.text })),
          }),
        });

        if (seq !== requestSeqRef.current) return;

        const data = (await res.json()) as {
          matches?: Array<{ id: string; score: number }>;
          error?: string;
        };

        if (!res.ok || !Array.isArray(data.matches)) {
          setErrorNote(data.error || null);
          onChangeState({
            ...state,
            isLoading: false,
            isSemantic: false,
          });
          return;
        }

        setErrorNote(null);
        const keywordHits = runInstantKeywordMatch(q);
        const matchIds = new Set<string>();
        const scores: Record<string, number> = {};

        for (const item of data.matches) {
          matchIds.add(item.id);
          scores[item.id] = item.score;
        }
        for (const hitId of keywordHits) {
          matchIds.add(hitId);
          scores[hitId] = Math.max(scores[hitId] ?? 0, 0.96);
        }

        queryCacheRef.current.set(cacheKey, {
          matchIds: Array.from(matchIds),
          scores,
        });

        onChangeState({
          ...state,
          matchIds,
          scores,
          isSemantic: true,
          isLoading: false,
        });
      } catch {
        if (seq !== requestSeqRef.current) return;
        onChangeState({
          ...state,
          isLoading: false,
          isSemantic: false,
        });
      }
    }, 280);

    return () => window.clearTimeout(timer);
    // Intentionally triggered on query text and thought count changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.query, thoughts.length]);

  const handleInputChange = (val: string) => {
    setErrorNote(null);
    if (!val.trim()) {
      requestSeqRef.current++;
      onChangeState({
        query: '',
        filterUnrelated: state.filterUnrelated,
        matchIds: new Set(),
        scores: {},
        isSemantic: false,
        isLoading: false,
      });
      return;
    }

    const immediateHits = runInstantKeywordMatch(val);
    onChangeState({
      query: val,
      filterUnrelated: state.filterUnrelated,
      matchIds: immediateHits,
      scores: {},
      isSemantic: false,
      isLoading: true,
    });
  };

  const clearSearch = () => {
    requestSeqRef.current++;
    setErrorNote(null);
    onChangeState({
      query: '',
      filterUnrelated: state.filterUnrelated,
      matchIds: new Set(),
      scores: {},
      isSemantic: false,
      isLoading: false,
    });
    inputRef.current?.blur();
  };

  const hasQuery = state.query.trim().length > 0;
  const matchCount = state.matchIds.size;

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      className="pointer-events-auto relative flex items-center gap-1.5 rounded-xl border border-[#DDD5C5] bg-[#FBF9F4]/94 px-2.5 py-1 shadow-[0_2px_12px_rgba(31,35,43,0.05)] backdrop-blur-sm focus-within:border-[#274878]/70 transition-colors"
    >
      {state.isLoading ? (
        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#274878]" />
      ) : state.isSemantic && hasQuery ? (
        <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#274878]" />
      ) : (
        <Search className="h-3.5 w-3.5 shrink-0 text-[#68635A]" />
      )}

      <input
        ref={inputRef}
        type="text"
        dir="auto"
        aria-label="Live semantic search and filter canvas"
        value={state.query}
        onChange={(e) => handleInputChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            clearSearch();
          } else if (e.key === 'Enter' && matchCount > 0) {
            e.preventDefault();
            const firstId = Array.from(state.matchIds)[0];
            if (firstId) onJumpToFirstMatch(firstId);
          }
        }}
        placeholder="Semantic search… (S)"
        className="h-9 sm:h-7 min-w-0 flex-1 sm:flex-none sm:w-[215px] md:w-[260px] bg-transparent text-sm sm:text-[13px] text-[#1F232B] outline-none placeholder:text-[#868074]"
      />

      {hasQuery && (
        <>
          <span
            aria-live="polite"
            className="hidden sm:inline-flex items-center rounded-md bg-[#EFEAE0] px-1.5 py-0.5 font-code text-[11px] tabular-nums text-[#5B574F] whitespace-nowrap"
          >
            {matchCount} {matchCount === 1 ? 'match' : 'matches'}
          </span>

          <button
            type="button"
            onClick={() =>
              onChangeState({
                ...state,
                filterUnrelated: !state.filterUnrelated,
              })
            }
            aria-label={
              state.filterUnrelated
                ? 'Filtering out unrelated notes — click to show all'
                : 'Showing all notes — click to filter out unrelated notes'
            }
            aria-pressed={state.filterUnrelated}
            title={
              state.filterUnrelated
                ? 'Filtering unrelated notes (click to show all)'
                : 'Click to filter out unrelated notes'
            }
            className={[
              'inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-medium transition-colors whitespace-nowrap',
              state.filterUnrelated
                ? 'bg-[#274878] text-[#F8F5EE]'
                : 'text-[#5B574F] hover:bg-[#EFEAE0] hover:text-[#1F232B]',
            ].join(' ')}
          >
            <Filter className="h-3 w-3" />
            <span className="hidden md:inline">Filter</span>
          </button>

          <button
            type="button"
            onClick={clearSearch}
            aria-label="Clear semantic search"
            className="flex h-6 w-6 items-center justify-center rounded-md text-[#68635A] hover:bg-[#EFEAE0] hover:text-[#1F232B]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </>
      )}

      <span aria-hidden="true" className="hidden sm:block h-4 w-px bg-[#E3DCCD]" />

      <button
        type="button"
        onClick={onOpenCrossCanvas}
        aria-label="Search across all workspaces"
        title="Cross-Canvas Memory (Ctrl+K)"
        className="hidden sm:inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-[11px] font-medium text-[#5B574F] hover:bg-[#EFEAE0] hover:text-[#1F232B] transition-colors whitespace-nowrap"
      >
        <Globe2 className="h-3.5 w-3.5" />
        <span className="hidden lg:inline">All</span>
      </button>

      {errorNote && hasQuery && (
        <span className="sr-only">{errorNote}</span>
      )}
    </div>
  );
}
