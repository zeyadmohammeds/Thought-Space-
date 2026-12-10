'use client';

import React, { useMemo, useState } from 'react';
import { ArrowUpRight, Loader2, Search, Sparkles, X } from 'lucide-react';
import type { CrossCanvasMatch, Workspace } from '@/lib/types';

interface SearchMemoryModalProps {
  open: boolean;
  onClose: () => void;
  workspaces: Workspace[];
  activeWorkspaceId: string | null;
  onJumpToThought: (workspaceId: string, thoughtId: string) => void;
  onHighlightQueryChange: (matchingIds: string[]) => void;
}

export function SearchMemoryModal({
  open,
  onClose,
  workspaces,
  activeWorkspaceId,
  onJumpToThought,
  onHighlightQueryChange,
}: SearchMemoryModalProps) {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<'current' | 'all'>(
    activeWorkspaceId ? 'current' : 'all'
  );
  const [semanticResults, setSemanticResults] = useState<CrossCanvasMatch[] | null>(null);
  const [semanticLoading, setSemanticLoading] = useState(false);
  const [semanticNotice, setSemanticNotice] = useState<string | null>(null);

  const activeWorkspace = workspaces.find((w) => w.id === activeWorkspaceId) ?? null;

  const keywordMatches = useMemo<CrossCanvasMatch[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const pool =
      scope === 'current' && activeWorkspace ? [activeWorkspace] : workspaces;
    const found: CrossCanvasMatch[] = [];
    for (const ws of pool) {
      for (const th of ws.thoughts) {
        if (th.text.toLowerCase().includes(q)) {
          found.push({
            workspaceId: ws.id,
            workspaceTitle: ws.title,
            thoughtId: th.id,
            text: th.text,
            score: 1,
            mode: 'keyword',
          });
        }
      }
    }
    return found;
  }, [query, scope, activeWorkspace, workspaces]);

  if (!open) return null;

  const handleQueryInput = (val: string) => {
    setQuery(val);
    setSemanticResults(null);
    setSemanticNotice(null);
    if (activeWorkspace) {
      const q = val.trim().toLowerCase();
      if (!q) {
        onHighlightQueryChange([]);
      } else {
        const ids = activeWorkspace.thoughts
          .filter((t) => t.text.toLowerCase().includes(q))
          .map((t) => t.id);
        onHighlightQueryChange(ids);
      }
    }
  };

  const runSemanticCrossCanvasSearch = async () => {
    const q = query.trim();
    if (!q) return;
    setSemanticLoading(true);
    setSemanticNotice(null);

    try {
      const allItems: Array<{
        key: string;
        workspaceId: string;
        workspaceTitle: string;
        thoughtId: string;
        text: string;
      }> = [];

      const pool =
        scope === 'current' && activeWorkspace ? [activeWorkspace] : workspaces;
      for (const ws of pool) {
        for (const th of ws.thoughts) {
          if (th.text.trim()) {
            allItems.push({
              key: `${ws.id}::${th.id}`,
              workspaceId: ws.id,
              workspaceTitle: ws.title,
              thoughtId: th.id,
              text: th.text.trim(),
            });
          }
        }
      }

      if (allItems.length === 0) {
        setSemanticResults([]);
        setSemanticLoading(false);
        return;
      }

      const poolSlice = allItems.slice(0, 60);
      const res = await fetch('/api/ai/semantic-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: q,
          thoughts: poolSlice.map((item) => ({ id: item.key, text: item.text })),
        }),
      });

      const data = (await res.json()) as {
        matches?: Array<{ id: string; score: number }>;
        error?: string;
      };

      if (!res.ok || !Array.isArray(data.matches)) {
        setSemanticNotice(
          data.error ||
            'Semantic search is unavailable right now. Showing exact keyword matches instead.'
        );
        setSemanticResults(null);
        setSemanticLoading(false);
        return;
      }

      const byKey = new Map(poolSlice.map((i) => [i.key, i]));
      const scored: CrossCanvasMatch[] = data.matches
        .flatMap((m): CrossCanvasMatch[] => {
          const item = byKey.get(m.id);
          if (!item) return [];
          return [
            {
              workspaceId: item.workspaceId,
              workspaceTitle: item.workspaceTitle,
              thoughtId: item.thoughtId,
              text: item.text,
              score: m.score,
              mode: 'semantic',
            },
          ];
        })
        .slice(0, 12);

      setSemanticResults(scored);
      if (activeWorkspace) {
        onHighlightQueryChange(
          scored
            .filter((m) => m.workspaceId === activeWorkspace.id)
            .map((m) => m.thoughtId)
        );
      }
    } catch {
      setSemanticNotice(
        'Could not reach semantic search endpoint. Showing keyword matches.'
      );
      setSemanticResults(null);
    } finally {
      setSemanticLoading(false);
    }
  };

  const results = semanticResults ?? keywordMatches;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Search and Cross-Canvas Memory"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-start justify-center bg-[#1F232B]/25 px-4 pt-16 sm:pt-24 backdrop-blur-[2px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-[#DDD5C5] bg-[#FBF9F4] shadow-[0_20px_50px_rgba(31,35,43,0.16)]"
      >
        {/* Search input bar */}
        <div className="flex items-center gap-3 border-b border-[#E3DCCD] px-4 py-3.5">
          <Search className="h-4 w-4 text-[#68635A] shrink-0" />
          <input
            type="text"
            autoFocus
            dir="auto"
            aria-label="Search thoughts and cross-canvas memory"
            value={query}
            onChange={(e) => handleQueryInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'Enter' && query.trim()) {
                runSemanticCrossCanvasSearch();
              }
            }}
            placeholder="Search words or concepts across your notebooks…"
            className="flex-1 bg-transparent text-[15px] text-[#1F232B] outline-none placeholder:text-[#868074]"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#68635A] hover:bg-[#EFEAE0]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scope & Semantic Memory bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3DCCD] bg-[#F8F5EE] px-4 py-2">
          <div className="flex items-center gap-1" role="tablist" aria-label="Search scope">
            {activeWorkspace && (
              <button
                type="button"
                role="tab"
                aria-selected={scope === 'current'}
                onClick={() => {
                  setScope('current');
                  setSemanticResults(null);
                }}
                className={[
                  'rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap',
                  scope === 'current'
                    ? 'bg-[#1F232B] text-[#F8F5EE]'
                    : 'text-[#5B574F] hover:bg-[#EFEAE0]',
                ].join(' ')}
              >
                This Sheet
              </button>
            )}
            <button
              type="button"
              role="tab"
              aria-selected={scope === 'all'}
              onClick={() => {
                setScope('all');
                setSemanticResults(null);
              }}
              className={[
                'rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap',
                scope === 'all'
                  ? 'bg-[#1F232B] text-[#F8F5EE]'
                  : 'text-[#5B574F] hover:bg-[#EFEAE0]',
              ].join(' ')}
            >
              All Spaces ({workspaces.length})
            </button>
          </div>

          <button
            type="button"
            disabled={!query.trim() || semanticLoading}
            onClick={runSemanticCrossCanvasSearch}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#274878] px-2.5 py-1 text-xs font-medium text-[#F8F5EE] hover:bg-[#1E3961] disabled:opacity-45 transition-colors whitespace-nowrap"
          >
            {semanticLoading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            <span>Semantic match</span>
          </button>
        </div>

        {semanticNotice && (
          <div className="border-b border-[#E3DCCD] bg-[#A64B2A]/6 px-4 py-2 text-xs text-[#8A3B1E]">
            {semanticNotice}
          </div>
        )}

        {/* Results list */}
        <div className="max-h-[360px] overflow-y-auto divide-y divide-[#EFEAE0]">
          {!query.trim() ? (
            <div className="px-5 py-8 text-center text-sm text-[#68635A]">
              Type to highlight matching thoughts on your sheet, or press Enter for Gemini semantic search across all thinking spaces.
            </div>
          ) : results.length === 0 ? (
            <div className="px-5 py-8 text-center text-sm text-[#68635A]">
              No matching thoughts found for “{query}”. Try clicking Semantic match to search by meaning.
            </div>
          ) : (
            results.map((match) => (
              <button
                key={`${match.workspaceId}_${match.thoughtId}`}
                type="button"
                onClick={() => {
                  onJumpToThought(match.workspaceId, match.thoughtId);
                  onClose();
                }}
                className="flex w-full items-start justify-between gap-3 px-4 py-3 text-left hover:bg-[#F2EDE2] transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <p dir="auto" className="text-sm text-[#1F232B] line-clamp-2">
                    {match.text}
                  </p>
                  <div className="mt-1 flex items-center gap-2 text-xs text-[#868074] tabular-nums">
                    <span>{match.workspaceTitle}</span>
                    {match.mode === 'semantic' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#274878]">
                          {Math.round(match.score * 100)}% semantic match
                        </span>
                      </>
                    )}
                  </div>
                </div>
                <ArrowUpRight className="mt-1 h-4 w-4 shrink-0 text-[#868074]" />
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
