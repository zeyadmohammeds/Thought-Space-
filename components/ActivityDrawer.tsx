'use client';

import React, { useState } from 'react';
import { Clock, Download, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import type { PaperTexture, Thought, Workspace } from '@/lib/types';

interface ActivityDrawerProps {
  open: boolean;
  initialTab: 'timeline' | 'thought' | 'settings';
  inspectedThought: Thought | null;
  workspace: Workspace;
  onClose: () => void;
  onSetPaperTexture: (texture: PaperTexture) => void;
  onRenameWorkspace: (title: string, subtitle?: string) => void;
  onRestoreThoughtRevision: (thoughtId: string, text: string) => void;
  onJumpToThought: (thoughtId: string) => void;
}

const PAPER_OPTIONS: { id: PaperTexture; label: string; desc: string }[] = [
  { id: 'blank', label: 'Blank Cotton Rag', desc: 'Pure warm ivory paper' },
  { id: 'dots', label: 'Notebook Dot Grid', desc: 'Faint fountain-blue dots' },
  { id: 'ruled', label: 'Ruled Sheet', desc: 'Gentle horizontal lines' },
  { id: 'grid', label: 'Drafting Grid', desc: 'Subtle architectural squares' },
];

export function ActivityDrawer({
  open,
  initialTab,
  inspectedThought,
  workspace,
  onClose,
  onSetPaperTexture,
  onRenameWorkspace,
  onRestoreThoughtRevision,
  onJumpToThought,
}: ActivityDrawerProps) {
  const [tab, setTab] = useState<'timeline' | 'thought' | 'settings'>(initialTab);
  const [titleDraft, setTitleDraft] = useState(workspace.title);
  const [subtitleDraft, setSubtitleDraft] = useState(workspace.subtitle ?? '');

  if (!open) return null;

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(workspace, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${workspace.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'thoughtspace'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <aside
      aria-label="Notebook ledger and sheet settings"
      className="fixed inset-y-0 right-0 z-40 flex w-full max-w-[380px] flex-col border-l border-[#DDD5C5] bg-[#FBF9F4] shadow-[-12px_0_32px_rgba(31,35,43,0.08)]"
    >
      <div className="flex items-center justify-between border-b border-[#E3DCCD] px-5 py-4">
        <div className="flex items-center gap-1" role="tablist" aria-label="Ledger tabs">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'timeline'}
            onClick={() => setTab('timeline')}
            className={[
              'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap',
              tab === 'timeline'
                ? 'bg-[#1F232B] text-[#F8F5EE]'
                : 'text-[#5B574F] hover:bg-[#EFEAE0]',
            ].join(' ')}
          >
            <Clock className="h-3.5 w-3.5" />
            <span>Timeline</span>
          </button>

          {inspectedThought && (
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'thought'}
              onClick={() => setTab('thought')}
              className={[
                'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap',
                tab === 'thought'
                  ? 'bg-[#1F232B] text-[#F8F5EE]'
                  : 'text-[#5B574F] hover:bg-[#EFEAE0]',
              ].join(' ')}
            >
              <span>Revisions</span>
            </button>
          )}

          <button
            type="button"
            role="tab"
            aria-selected={tab === 'settings'}
            onClick={() => setTab('settings')}
            className={[
              'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap',
              tab === 'settings'
                ? 'bg-[#1F232B] text-[#F8F5EE]'
                : 'text-[#5B574F] hover:bg-[#EFEAE0]',
            ].join(' ')}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Paper</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close ledger drawer"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-[#68635A] hover:bg-[#EFEAE0]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-5">
        {tab === 'timeline' && (
          <div>
            <h3 className="font-editorial text-lg font-medium text-[#1F232B]">
              Activity Timeline
            </h3>
            <p className="mt-1 text-xs text-[#68635A]">
              Chronological trail of how this thinking space evolved.
            </p>
            {workspace.activity.length === 0 ? (
              <p className="mt-6 text-sm text-[#868074]">
                No recorded edits on this sheet yet.
              </p>
            ) : (
              <ol className="mt-5 space-y-3 border-l border-[#E3DCCD] pl-4">
                {workspace.activity.map((entry) => (
                  <li key={entry.id} className="text-sm">
                    <button
                      type="button"
                      disabled={!entry.targetId}
                      onClick={() => {
                        if (entry.targetId) onJumpToThought(entry.targetId);
                      }}
                      className="block text-left text-[#1F232B] hover:text-[#274878] disabled:hover:text-[#1F232B]"
                    >
                      {entry.summary}
                    </button>
                    <time className="mt-0.5 block font-code text-[11px] tabular-nums text-[#868074]">
                      {new Date(entry.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}{' '}
                      ·{' '}
                      {new Date(entry.timestamp).toLocaleDateString([], {
                        month: 'short',
                        day: 'numeric',
                      })}
                    </time>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}

        {tab === 'thought' && inspectedThought && (
          <div>
            <h3 className="font-editorial text-lg font-medium text-[#1F232B]">
              Thought History
            </h3>
            <p className="mt-1 text-xs text-[#68635A]">
              Every revision captured as you refined this thought.
            </p>
            <ol className="mt-5 space-y-3">
              {[...inspectedThought.revisions].reverse().map((rev, idx) => (
                <li
                  key={`${rev.timestamp}_${idx}`}
                  className="rounded-lg border border-[#E3DCCD] bg-[#F8F5EE] p-3"
                >
                  <p dir="auto" className="text-sm text-[#1F232B] whitespace-pre-wrap">
                    {rev.text}
                  </p>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-[#868074]">
                    <span className="font-code tabular-nums">
                      {new Date(rev.timestamp).toLocaleString()}
                    </span>
                    {idx > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          onRestoreThoughtRevision(inspectedThought.id, rev.text)
                        }
                        className="inline-flex items-center gap-1 font-medium text-[#274878] hover:underline"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>Restore</span>
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </div>
        )}

        {tab === 'settings' && (
          <div className="space-y-6">
            <div>
              <h3 className="font-editorial text-lg font-medium text-[#1F232B]">
                Sheet Settings
              </h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  onRenameWorkspace(titleDraft, subtitleDraft);
                }}
                className="mt-4 space-y-3"
              >
                <div>
                  <label
                    htmlFor="ws-title-input"
                    className="block text-xs font-medium text-[#5B574F]"
                  >
                    Sheet Title
                  </label>
                  <input
                    id="ws-title-input"
                    type="text"
                    value={titleDraft}
                    onChange={(e) => setTitleDraft(e.target.value)}
                    onBlur={() => onRenameWorkspace(titleDraft, subtitleDraft)}
                    className="mt-1 h-9 w-full rounded-lg border border-[#DDD5C5] bg-[#F8F5EE] px-3 text-sm text-[#1F232B] outline-none focus:border-[#274878]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="ws-subtitle-input"
                    className="block text-xs font-medium text-[#5B574F]"
                  >
                    Subtitle / Margin Note
                  </label>
                  <input
                    id="ws-subtitle-input"
                    type="text"
                    value={subtitleDraft}
                    onChange={(e) => setSubtitleDraft(e.target.value)}
                    onBlur={() => onRenameWorkspace(titleDraft, subtitleDraft)}
                    placeholder="Optional note about this session…"
                    className="mt-1 h-9 w-full rounded-lg border border-[#DDD5C5] bg-[#F8F5EE] px-3 text-sm text-[#1F232B] outline-none focus:border-[#274878]"
                  />
                </div>
              </form>
            </div>

            <div className="border-t border-[#E3DCCD] pt-5">
              <p className="text-xs font-medium text-[#5B574F]">Paper Texture</p>
              <div className="mt-2.5 grid grid-cols-1 gap-2">
                {PAPER_OPTIONS.map((opt) => {
                  const active = workspace.paperTexture === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onSetPaperTexture(opt.id)}
                      aria-pressed={active}
                      className={[
                        'rounded-lg border px-3.5 py-2.5 text-left transition-colors',
                        active
                          ? 'border-[#274878] bg-[#274878]/6'
                          : 'border-[#E3DCCD] bg-[#F8F5EE] hover:border-[#C8BFA9]',
                      ].join(' ')}
                    >
                      <span className="block text-sm font-medium text-[#1F232B]">
                        {opt.label}
                      </span>
                      <span className="block text-xs text-[#68635A]">
                        {opt.desc}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-[#E3DCCD] pt-5">
              <p className="text-xs font-medium text-[#5B574F]">Local Storage &amp; Backup</p>
              <p className="mt-1.5 text-xs leading-relaxed text-[#68635A]">
                All thoughts, sketches, and connections are automatically saved locally in this browser. Cloud sync is not active in this version.
              </p>
              <button
                type="button"
                onClick={handleExportJson}
                className="mt-3 inline-flex h-9 items-center gap-2 rounded-lg border border-[#DDD5C5] bg-[#F8F5EE] px-3.5 text-xs font-medium text-[#1F232B] hover:bg-[#EFEAE0] transition-colors"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export sheet as JSON</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
