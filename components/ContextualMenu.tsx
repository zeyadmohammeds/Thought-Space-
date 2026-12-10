'use client';

import React, { useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  Circle,
  Code2,
  Eye,
  GitBranch,
  History,
  Lasso,
  Loader2,
  Minus,
  Pencil,
  PenLine,
  Plus,
  Sparkles,
  Trash2,
  Underline,
  X,
} from 'lucide-react';
import { clampThoughtScale } from '@/lib/canvas-math';
import {
  INK_HEX,
  INK_LABELS,
  type Connection,
  type ExpandMode,
  type InkColor,
  type Thought,
  type ThoughtStyle,
} from '@/lib/types';

interface ContextualMenuProps {
  selectedThoughts: Thought[];
  selectedConnection: Connection | null;
  focusThoughtId: string | null;
  aiBusyAction: string | null;
  onUpdateThought: (
    id: string,
    patch: Partial<Pick<Thought, 'style' | 'inkColor'>>
  ) => void;
  onScaleThought?: (id: string, nextScale: number) => void;
  onOpenFileEditor?: (thought: Thought) => void;
  onDeleteSelectedThoughts: () => void;
  onToggleFocus: (thoughtId: string) => void;
  onFindConnections: (thought: Thought) => void;
  onExpandThoughts: (thoughts: Thought[], mode: ExpandMode) => void;
  onCreateGroup: (label: string, thoughtIds: string[]) => void;
  onInspectHistory: (thoughtId: string) => void;
  onUpdateConnectionLabel: (id: string, label: string) => void;
  onFlipConnection: (id: string) => void;
  onAcceptConnection: (id: string) => void;
  onDeleteConnection: (id: string) => void;
}

const EXPAND_OPTIONS: { mode: ExpandMode; label: string }[] = [
  { mode: 'expand', label: 'Expand idea' },
  { mode: 'challenge', label: 'Challenge assumption' },
  { mode: 'questions', label: 'Generate questions' },
  { mode: 'alternatives', label: 'Alternatives' },
  { mode: 'perspectives', label: 'New perspectives' },
  { mode: 'missing', label: 'What is missing?' },
  { mode: 'experiments', label: 'Suggest experiments' },
  { mode: 'applications', label: 'Real applications' },
  { mode: 'action_plan', label: 'Turn into action plan' },
];

const STYLE_OPTIONS: { id: ThoughtStyle; label: string; shortcut?: string }[] = [
  { id: 'plain', label: 'Plain' },
  { id: 'handwritten', label: 'Handwriting', shortcut: 'H' },
  { id: 'circled', label: 'Circled', shortcut: 'O' },
  { id: 'underlined', label: 'Underlined', shortcut: 'K' },
  { id: 'margin', label: 'Margin' },
  { id: 'question', label: 'Question', shortcut: 'Q' },
  { id: 'heading', label: 'Title' },
  { id: 'code', label: 'Code' },
];

const INK_OPTIONS: InkColor[] = ['charcoal', 'blue', 'sienna', 'forest', 'graphite'];

export function ContextualMenu({
  selectedThoughts,
  selectedConnection,
  focusThoughtId,
  aiBusyAction,
  onUpdateThought,
  onScaleThought,
  onOpenFileEditor,
  onDeleteSelectedThoughts,
  onToggleFocus,
  onFindConnections,
  onExpandThoughts,
  onCreateGroup,
  onInspectHistory,
  onUpdateConnectionLabel,
  onFlipConnection,
  onAcceptConnection,
  onDeleteConnection,
}: ContextualMenuProps) {
  const [expandOpen, setExpandOpen] = useState(false);
  const [styleOpen, setStyleOpen] = useState(false);
  const [groupPromptOpen, setGroupPromptOpen] = useState(false);
  const [groupLabel, setGroupLabel] = useState('');
  const [editingConnLabel, setEditingConnLabel] = useState<string | null>(null);

  if (selectedThoughts.length === 0 && !selectedConnection) {
    return null;
  }

  // Connection contextual bar (thumb-zone on mobile, top-center on desktop)
  if (selectedConnection) {
    const isEditing = editingConnLabel !== null;
    return (
      <div
        role="region"
        aria-label="Selected connection actions"
        onPointerDown={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
        className="pointer-events-auto fixed left-1/2 bottom-[74px] sm:bottom-auto sm:top-16 z-30 flex max-w-[94vw] -translate-x-1/2 flex-col-reverse sm:flex-col items-center gap-1.5"
      >
        <div className="flex flex-wrap items-center justify-center gap-1.5 rounded-xl border border-[#DDD5C5] bg-[#FBF9F4]/96 px-2.5 py-1.5 shadow-[0_6px_22px_rgba(31,35,43,0.1)] backdrop-blur-sm">
          {isEditing ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onUpdateConnectionLabel(selectedConnection.id, editingConnLabel.trim());
                setEditingConnLabel(null);
              }}
              className="flex items-center gap-1"
            >
              <input
                type="text"
                autoFocus
                aria-label="Connection label"
                value={editingConnLabel}
                onChange={(e) => setEditingConnLabel(e.target.value)}
                placeholder="Relationship label…"
                className="h-9 sm:h-7 w-40 rounded border border-[#DDD5C5] bg-[#F8F5EE] px-2 text-xs text-[#1F232B] outline-none focus:border-[#274878]"
              />
              <button
                type="submit"
                aria-label="Save label"
                className="flex h-9 w-9 sm:h-7 sm:w-7 items-center justify-center rounded bg-[#274878] text-[#F8F5EE]"
              >
                <Check className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="Cancel label edit"
                onClick={() => setEditingConnLabel(null)}
                className="flex h-9 w-9 sm:h-7 sm:w-7 items-center justify-center rounded text-[#5B574F] hover:bg-[#EFEAE0]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setEditingConnLabel(selectedConnection.label)}
              className="h-9 sm:h-7 rounded-md px-2.5 text-xs font-medium text-[#1F232B] hover:bg-[#EFEAE0] whitespace-nowrap"
            >
              {selectedConnection.label ? `“${selectedConnection.label}”` : 'Add label'}
            </button>
          )}

          {selectedConnection.status === 'suggested' && (
            <button
              type="button"
              onClick={() => onAcceptConnection(selectedConnection.id)}
              className="inline-flex h-9 sm:h-7 items-center gap-1 rounded-md bg-[#2E5A44] px-2.5 text-xs font-medium text-[#F8F5EE] hover:bg-[#234735] whitespace-nowrap"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Accept link</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onFlipConnection(selectedConnection.id)}
            aria-label="Reverse connection arrow"
            className="inline-flex h-9 sm:h-7 items-center gap-1 rounded-md px-2.5 text-xs text-[#5B574F] hover:bg-[#EFEAE0] hover:text-[#1F232B] whitespace-nowrap"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            <span>Flip</span>
          </button>

          <button
            type="button"
            onClick={() => onDeleteConnection(selectedConnection.id)}
            aria-label="Delete connection"
            className="inline-flex h-9 sm:h-7 items-center gap-1 rounded-md px-2.5 text-xs text-[#A64B2A] hover:bg-[#A64B2A]/10 whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Remove</span>
          </button>
        </div>

        {selectedConnection.explanation && (
          <div className="max-w-md rounded-lg border border-[#E3DCCD] bg-[#FBF9F4]/95 px-3 py-2 text-center text-xs leading-relaxed text-[#5B574F] shadow-sm">
            <span>{selectedConnection.explanation}</span>
            {selectedConnection.confidence !== undefined && (
              <span className="ml-2 font-code text-[11px] tabular-nums text-[#868074]">
                · {Math.round(selectedConnection.confidence * 100)}% fit
              </span>
            )}
          </div>
        )}
      </div>
    );
  }

  // Multi-thought selection contextual bar
  if (selectedThoughts.length > 1) {
    return (
      <div
        role="region"
        aria-label="Selected thoughts actions"
        onPointerDown={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
        className="pointer-events-auto fixed left-1/2 bottom-[74px] sm:bottom-auto sm:top-16 z-30 flex max-w-[94vw] -translate-x-1/2 flex-col items-center gap-1.5"
      >
        <div className="flex flex-wrap items-center justify-center gap-1.5 rounded-xl border border-[#DDD5C5] bg-[#FBF9F4]/96 px-3 py-1.5 shadow-[0_6px_22px_rgba(31,35,43,0.1)] backdrop-blur-sm">
          <span className="px-1 text-xs font-medium tabular-nums text-[#5B574F] whitespace-nowrap">
            {selectedThoughts.length} thoughts
          </span>
          <span aria-hidden="true" className="h-4 w-px bg-[#E3DCCD]" />

          {groupPromptOpen ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onCreateGroup(
                  groupLabel.trim() || 'Cluster',
                  selectedThoughts.map((t) => t.id)
                );
                setGroupLabel('');
                setGroupPromptOpen(false);
              }}
              className="flex items-center gap-1"
            >
              <input
                type="text"
                autoFocus
                aria-label="Loose group label"
                value={groupLabel}
                onChange={(e) => setGroupLabel(e.target.value)}
                placeholder="Name this cluster…"
                className="h-9 sm:h-7 w-36 rounded border border-[#DDD5C5] bg-[#F8F5EE] px-2 text-xs text-[#1F232B] outline-none focus:border-[#274878]"
              />
              <button
                type="submit"
                className="h-9 sm:h-7 rounded bg-[#1F232B] px-2.5 text-xs font-medium text-[#F8F5EE]"
              >
                Loop
              </button>
              <button
                type="button"
                aria-label="Cancel grouping"
                onClick={() => setGroupPromptOpen(false)}
                className="flex h-9 w-9 sm:h-7 sm:w-7 items-center justify-center rounded text-[#5B574F] hover:bg-[#EFEAE0]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setGroupPromptOpen(true)}
              className="inline-flex h-9 sm:h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[#1F232B] hover:bg-[#EFEAE0] whitespace-nowrap"
            >
              <Lasso className="h-3.5 w-3.5" />
              <span>Group loosely</span>
            </button>
          )}

          <button
            type="button"
            disabled={Boolean(aiBusyAction)}
            onClick={() => onExpandThoughts(selectedThoughts, 'action_plan')}
            className="inline-flex h-9 sm:h-8 items-center gap-1.5 rounded-lg bg-[#274878] px-2.5 text-xs font-medium text-[#F8F5EE] hover:bg-[#1E3961] disabled:opacity-60 whitespace-nowrap"
          >
            {aiBusyAction ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            <span>Turn into project</span>
          </button>

          <button
            type="button"
            disabled={Boolean(aiBusyAction)}
            onClick={() => onExpandThoughts(selectedThoughts, 'challenge')}
            className="inline-flex h-9 sm:h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[#5B574F] hover:bg-[#EFEAE0] hover:text-[#1F232B] disabled:opacity-60 whitespace-nowrap"
          >
            <span>Challenge group</span>
          </button>

          <button
            type="button"
            onClick={onDeleteSelectedThoughts}
            aria-label="Delete selected thoughts"
            className="inline-flex h-9 w-9 sm:h-8 sm:w-auto items-center justify-center gap-1 rounded-lg px-2 text-xs text-[#A64B2A] hover:bg-[#A64B2A]/10 whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    );
  }

  // Single thought compact single-row contextual bar (thumb-zone on mobile, top-center on desktop)
  const thought = selectedThoughts[0];
  const isFocused = focusThoughtId === thought.id;
  const activeStyleLabel =
    STYLE_OPTIONS.find((s) => s.id === thought.style)?.label ?? 'Plain';
  const currentScale = clampThoughtScale(thought.scale ?? 1);
  const isFileThought =
    thought.style === 'image' ||
    thought.style === 'document' ||
    thought.style === 'pdf';

  return (
    <div
      role="region"
      aria-label="Selected thought actions"
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      className="pointer-events-auto fixed left-1/2 bottom-[74px] sm:bottom-auto sm:top-16 z-30 flex max-w-[95vw] -translate-x-1/2 flex-col-reverse sm:flex-col items-center gap-1.5"
    >
      <div className="flex max-w-[94vw] items-center gap-1 overflow-x-auto rounded-xl border border-[#DDD5C5] bg-[#FBF9F4]/96 px-2 py-1.5 shadow-[0_6px_22px_rgba(31,35,43,0.1)] backdrop-blur-sm">
        {/* Compact Style selector trigger (for non-file thoughts) */}
        {!isFileThought ? (
          <button
            type="button"
            onClick={() => {
              setStyleOpen((prev) => !prev);
              setExpandOpen(false);
            }}
            aria-expanded={styleOpen}
            aria-label={`Change thought style, currently ${activeStyleLabel}`}
            className={[
              'inline-flex h-9 sm:h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0',
              styleOpen
                ? 'bg-[#1F232B] text-[#F8F5EE]'
                : 'bg-[#EFEAE0] text-[#1F232B] hover:bg-[#E6DFD1]',
            ].join(' ')}
          >
            {thought.style === 'handwritten' && <PenLine className="h-3 w-3" />}
            {thought.style === 'circled' && <Circle className="h-3 w-3" />}
            {thought.style === 'underlined' && <Underline className="h-3 w-3" />}
            {thought.style === 'code' && <Code2 className="h-3 w-3" />}
            <span>{activeStyleLabel}</span>
          </button>
        ) : (
          onOpenFileEditor && (
            <button
              type="button"
              onClick={() => onOpenFileEditor(thought)}
              className="inline-flex h-9 sm:h-7 items-center gap-1.5 rounded-md bg-[#EFEAE0] px-2.5 text-xs font-medium text-[#274878] hover:bg-[#E6DFD1] transition-colors whitespace-nowrap shrink-0"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>Edit file</span>
            </button>
          )
        )}

        {/* Quick Scale Steppers (- / 100% / +) */}
        {onScaleThought && (
          <>
            <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-[#E3DCCD] shrink-0" />
            <div
              className="flex items-center gap-0.5 shrink-0"
              role="group"
              aria-label="Resize thought"
            >
              <button
                type="button"
                data-testid="scale-thought-down"
                onClick={() =>
                  onScaleThought(thought.id, clampThoughtScale(currentScale - 0.15))
                }
                aria-label="Decrease size"
                title="Decrease size (or drag corner / pinch)"
                className="flex h-9 w-8 sm:h-7 sm:w-6 items-center justify-center rounded-md text-[#5B574F] hover:bg-[#EFEAE0] hover:text-[#1F232B]"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onScaleThought(thought.id, 1)}
                aria-label="Reset size to 100%"
                title="Reset size to 100%"
                className="h-9 sm:h-7 min-w-[40px] rounded-md px-1 font-code text-[11px] tabular-nums text-[#5B574F] hover:bg-[#EFEAE0] hover:text-[#1F232B]"
              >
                {Math.round(currentScale * 100)}%
              </button>
              <button
                type="button"
                data-testid="scale-thought-up"
                onClick={() =>
                  onScaleThought(thought.id, clampThoughtScale(currentScale + 0.15))
                }
                aria-label="Increase size"
                title="Increase size (or drag corner / pinch)"
                className="flex h-9 w-8 sm:h-7 sm:w-6 items-center justify-center rounded-md text-[#5B574F] hover:bg-[#EFEAE0] hover:text-[#1F232B]"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </>
        )}

        <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-[#E3DCCD] shrink-0" />

        {/* Ink tint dots */}
        <div
          className="flex items-center gap-1 px-0.5 shrink-0"
          role="group"
          aria-label="Thought ink color"
        >
          {INK_OPTIONS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => onUpdateThought(thought.id, { inkColor: c })}
              aria-label={`Set ink to ${INK_LABELS[c]}`}
              aria-pressed={thought.inkColor === c}
              className={[
                'flex h-7 w-7 sm:h-5 sm:w-5 items-center justify-center rounded-full',
                thought.inkColor === c
                  ? 'ring-1.5 ring-[#274878] ring-offset-1 ring-offset-[#FBF9F4]'
                  : '',
              ].join(' ')}
            >
              <span
                className="h-3.5 w-3.5 sm:h-3 sm:w-3 rounded-full"
                style={{ backgroundColor: INK_HEX[c] }}
              />
            </button>
          ))}
        </div>

        <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-[#E3DCCD] shrink-0" />

        {/* AI Find Connections */}
        <button
          type="button"
          disabled={Boolean(aiBusyAction)}
          onClick={() => onFindConnections(thought)}
          title="Find semantic links (L)"
          className="inline-flex h-9 sm:h-7 items-center gap-1 rounded-md px-2 text-xs font-medium text-[#274878] hover:bg-[#274878]/10 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {aiBusyAction === 'connect' ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <GitBranch className="h-3.5 w-3.5" />
          )}
          <span>Links</span>
        </button>

        {/* AI Expand / Challenge Popover Trigger */}
        <button
          type="button"
          disabled={Boolean(aiBusyAction)}
          onClick={() => {
            setExpandOpen((prev) => !prev);
            setStyleOpen(false);
          }}
          aria-expanded={expandOpen}
          title="Explore with AI (I)"
          className="inline-flex h-9 sm:h-7 items-center gap-1 rounded-md bg-[#274878] px-2.5 text-xs font-medium text-[#F8F5EE] hover:bg-[#1E3961] disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {aiBusyAction === 'expand' ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Sparkles className="h-3.5 w-3.5" />
          )}
          <span>Explore AI</span>
        </button>

        {/* Focus Mode on this thought */}
        <button
          type="button"
          onClick={() => onToggleFocus(thought.id)}
          aria-label={isFocused ? 'Exit focus mode' : 'Focus on this thought'}
          aria-pressed={isFocused}
          title="Focus mode (G)"
          className={[
            'inline-flex h-9 w-9 sm:h-7 sm:w-7 items-center justify-center rounded-md transition-colors shrink-0',
            isFocused
              ? 'bg-[#A64B2A]/15 text-[#A64B2A]'
              : 'text-[#5B574F] hover:bg-[#EFEAE0] hover:text-[#1F232B]',
          ].join(' ')}
        >
          <Eye className="h-3.5 w-3.5" />
        </button>

        {/* Revision History */}
        <button
          type="button"
          onClick={() => onInspectHistory(thought.id)}
          aria-label="Inspect thought revision history"
          title="Thought history (R)"
          className="inline-flex h-9 w-9 sm:h-7 sm:w-7 items-center justify-center rounded-md text-[#5B574F] hover:bg-[#EFEAE0] hover:text-[#1F232B] transition-colors shrink-0"
        >
          <History className="h-3.5 w-3.5" />
        </button>

        {/* Delete */}
        <button
          type="button"
          onClick={onDeleteSelectedThoughts}
          aria-label="Delete selected thought"
          title="Delete thought (Del)"
          className="inline-flex h-9 w-9 sm:h-7 sm:w-7 items-center justify-center rounded-md text-[#A64B2A] hover:bg-[#A64B2A]/10 transition-colors shrink-0"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Style popover */}
      {styleOpen && !isFileThought && (
        <div
          role="menu"
          aria-label="Thought handwriting styles"
          className="flex flex-wrap items-center justify-center gap-1 rounded-xl border border-[#DDD5C5] bg-[#FBF9F4]/98 p-1.5 shadow-[0_8px_24px_rgba(31,35,43,0.12)]"
        >
          {STYLE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              role="menuitem"
              onClick={() => {
                onUpdateThought(thought.id, { style: opt.id });
                setStyleOpen(false);
              }}
              className={[
                'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 sm:py-1.5 text-xs font-medium transition-colors whitespace-nowrap',
                opt.id === 'handwritten' ? 'font-handwritten text-[16px] py-1' : '',
                thought.style === opt.id
                  ? 'bg-[#1F232B] text-[#F8F5EE]'
                  : 'text-[#1F232B] hover:bg-[#EFEAE0]',
              ].join(' ')}
            >
              <span>{opt.label}</span>
              {opt.shortcut && (
                <kbd className="font-code text-[10px] opacity-60">{opt.shortcut}</kbd>
              )}
            </button>
          ))}
        </div>
      )}

      {/* Contextual AI Explore options drawer */}
      {expandOpen && (
        <div
          role="menu"
          aria-label="AI exploration modes"
          className="flex flex-wrap items-center justify-center gap-1 rounded-xl border border-[#DDD5C5] bg-[#FBF9F4]/98 p-1.5 shadow-[0_8px_24px_rgba(31,35,43,0.12)] max-w-[92vw] sm:max-w-[540px]"
        >
          {EXPAND_OPTIONS.map((opt) => (
            <button
              key={opt.mode}
              type="button"
              role="menuitem"
              onClick={() => {
                setExpandOpen(false);
                onExpandThoughts([thought], opt.mode);
              }}
              className="rounded-lg px-2.5 py-2 sm:py-1.5 text-xs font-medium text-[#1F232B] hover:bg-[#EFEAE0] hover:text-[#274878] transition-colors whitespace-nowrap"
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
