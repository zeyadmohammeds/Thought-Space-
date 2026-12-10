'use client';

import React, { useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Copy,
  LogOut,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { Workspace } from '@/lib/types';

export interface AccountSummary {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
}

interface EntryDeskProps {
  workspaces: Workspace[];
  user?: AccountSummary | null;
  authBusy?: boolean;
  onSignIn?: () => void;
  onSignOut?: () => void;
  onOpenWorkspace: (id: string) => void;
  onCreateWorkspace: (title?: string) => void;
  onRenameWorkspace: (id: string, title: string) => void;
  onDuplicateWorkspace: (id: string) => void;
  onDeleteWorkspace: (id: string) => void;
  onOpenSearch: () => void;
}

function formatRelativeDate(ts: number): string {
  const diff = Date.now() - ts;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(ts).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

export function EntryDesk({
  workspaces,
  user = null,
  authBusy = false,
  onSignIn,
  onSignOut,
  onOpenWorkspace,
  onCreateWorkspace,
  onRenameWorkspace,
  onDuplicateWorkspace,
  onDeleteWorkspace,
  onOpenSearch,
}: EntryDeskProps) {
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const sorted = [...workspaces].sort((a, b) => b.updatedAt - a.updatedAt);
  const latest = sorted[0];

  return (
    <div className="min-h-screen bg-[#F8F5EE] text-[#1F232B] paper-grain">
      {/* Clean 3-zone editorial top bar */}
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-3 sm:gap-8 px-4 py-4 sm:px-6 sm:py-6 border-b border-[#E3DCCD]">
        <a
          href="#desk"
          className="font-editorial text-lg sm:text-xl font-medium tracking-[-0.02em] text-[#1F232B] whitespace-nowrap shrink-0"
        >
          Thoughtspace
        </a>

        <nav
          aria-label="Desk navigation"
          className="hidden sm:flex items-center gap-6 text-sm text-[#5B574F]"
        >
          <a
            href="#spaces"
            className="hover:text-[#1F232B] transition-colors whitespace-nowrap shrink-0"
          >
            Recent Sheets
          </a>
          <button
            type="button"
            onClick={onOpenSearch}
            className="hover:text-[#1F232B] transition-colors whitespace-nowrap shrink-0"
          >
            Cross-Canvas Memory
          </button>
          <button
            type="button"
            onClick={() => onCreateWorkspace()}
            className="hover:text-[#1F232B] transition-colors whitespace-nowrap shrink-0"
          >
            New Blank Sheet
          </button>
        </nav>

        <div className="flex items-center gap-2.5 shrink-0">
          {user ? (
            <div className="flex items-center gap-2 rounded-lg border border-[#DDD5C5] bg-[#FBF9F4] pl-2 pr-1.5 py-1">
              {user.photoURL ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={user.photoURL}
                  alt={user.displayName || user.email || 'Google account'}
                  referrerPolicy="no-referrer"
                  className="h-6 w-6 rounded-full object-cover"
                />
              ) : (
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#274878] text-[11px] font-medium text-[#F8F5EE]">
                  {(user.displayName || user.email || 'U').charAt(0).toUpperCase()}
                </span>
              )}
              <span className="hidden md:inline max-w-[140px] truncate text-xs font-medium text-[#1F232B]">
                {user.displayName || user.email}
              </span>
              {onSignOut && (
                <button
                  type="button"
                  onClick={onSignOut}
                  disabled={authBusy}
                  aria-label="Sign out of Google account"
                  title="Sign out"
                  className="flex h-7 w-7 items-center justify-center rounded-md text-[#68635A] hover:bg-[#EFEAE0] hover:text-[#1F232B] transition-colors"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ) : (
            onSignIn && (
              <button
                type="button"
                onClick={onSignIn}
                disabled={authBusy}
                data-testid="google-signin-desk"
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#D8D0C0] bg-white px-2.5 sm:px-3.5 text-xs sm:text-sm font-medium text-[#1F232B] shadow-[0_1px_2px_rgba(31,35,43,0.06)] hover:border-[#274878]/50 hover:bg-[#FBF9F4] transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 48 48"
                  className="h-4 w-4 shrink-0"
                >
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                </svg>
                <span className="sm:hidden">{authBusy ? '…' : 'Sign in'}</span>
                <span className="hidden sm:inline">
                  {authBusy ? 'Signing in…' : 'Sign in with Google'}
                </span>
              </button>
            )
          )}

          {latest ? (
            <button
              type="button"
              onClick={() => onOpenWorkspace(latest.id)}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#1F232B] px-3 sm:px-4 text-xs sm:text-sm font-medium text-[#F8F5EE] hover:bg-[#2F3541] transition-colors whitespace-nowrap shrink-0"
            >
              <span className="sm:hidden">Open</span>
              <span className="hidden sm:inline">Continue Writing</span>
              <ArrowUpRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onCreateWorkspace()}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#1F232B] px-3 sm:px-4 text-xs sm:text-sm font-medium text-[#F8F5EE] hover:bg-[#2F3541] transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              <span>New Sheet</span>
            </button>
          )}
        </div>
      </header>

      <main id="desk" className="mx-auto max-w-6xl px-6 py-12 lg:py-16">
        {/* Split editorial hero */}
        <section className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-stretch">
          <div className="flex flex-col justify-center lg:col-span-7">
            <p className="font-handwritten text-[22px] text-[#274878]">
              An infinite sheet of paper that thinks alongside you
            </p>
            <h1 className="mt-3 max-w-xl font-editorial text-[clamp(2.35rem,4.4vw,3.65rem)] font-medium leading-[1.08] tracking-[-0.025em] text-[#1F232B] [text-wrap:balance]">
              Think freely. Connect naturally. Discover unexpectedly.
            </h1>
            <p className="mt-5 max-w-lg text-[16px] leading-[1.65] text-[#5B574F]">
              Write anywhere in English or Arabic, sketch in fountain ink, loop related ideas together, and ask Gemini to surface hidden connections or challenge your assumptions—without forcing your thoughts into rigid boxes.
            </p>

            <div className="mt-8 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3">
              <button
                type="button"
                onClick={() => onCreateWorkspace()}
                className="inline-flex h-12 sm:h-11 items-center justify-center gap-2 rounded-lg bg-[#274878] px-5 text-sm font-medium text-[#F8F5EE] hover:bg-[#1E3961] transition-colors whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                <span>Open a Blank Sheet</span>
              </button>

              {latest && (
                <button
                  type="button"
                  onClick={() => onOpenWorkspace(latest.id)}
                  className="inline-flex h-12 sm:h-11 items-center justify-center gap-2 rounded-lg border border-[#D8D0C0] bg-[#FBF9F4] px-5 text-sm font-medium text-[#1F232B] hover:bg-[#EFEAE0] transition-colors"
                >
                  <span className="truncate">Resume “{latest.title}”</span>
                </button>
              )}
            </div>
          </div>

          {/* Right side: Physical notebook inspiration visual */}
          <div className="flex items-center lg:col-span-5">
            <figure className="w-full overflow-hidden rounded-xl border border-[#DDD5C5] bg-[#F2EDE2] p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/assets/aistudio/image_00a72e25.png"
                alt="Handwritten Arabic and English notes with hand-drawn circles and curved arrows on warm ivory paper"
                referrerPolicy="no-referrer"
                className="aspect-[4/3] w-full rounded-lg object-cover"
              />
              <figcaption className="mt-2.5 flex items-center justify-between text-xs text-[#68635A]">
                <span className="font-handwritten text-[17px] text-[#274878]">
                  Paper first, never boxed
                </span>
                <span>English &amp; العربية · Freehand ink</span>
              </figcaption>
            </figure>
          </div>
        </section>

        {/* Recent Thinking Spaces Ledger */}
        <section id="spaces" className="mt-16 border-t border-[#E3DCCD] pt-10">
          <div className="flex flex-wrap items-baseline justify-between gap-4">
            <div>
              <h2 className="font-editorial text-2xl font-medium text-[#1F232B]">
                Recent Thinking Spaces
              </h2>
              <p className="mt-1 text-sm text-[#68635A]">
                {user
                  ? `Automatically saved to your Google account (${user.email || user.displayName || 'signed in'})`
                  : 'Saved locally on this device · Sign in with Google to save and sync everywhere'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onCreateWorkspace()}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[#274878] hover:underline whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              <span>Create new space</span>
            </button>
          </div>

          {sorted.length === 0 ? (
            <div className="mt-8 border border-dashed border-[#D8D0C0] rounded-xl p-10 text-center">
              <p className="font-editorial text-lg text-[#1F232B]">
                No sheets on your desk yet.
              </p>
              <button
                type="button"
                onClick={() => onCreateWorkspace('First Sheet')}
                className="mt-4 inline-flex h-10 items-center gap-2 rounded-lg bg-[#274878] px-4 text-sm font-medium text-[#F8F5EE]"
              >
                <Plus className="h-4 w-4" />
                <span>Start your first sheet</span>
              </button>
            </div>
          ) : (
            <ul className="mt-6 divide-y divide-[#E3DCCD] border-t border-b border-[#E3DCCD]">
              {sorted.map((ws) => {
                const isRenaming = renamingId === ws.id;
                const previewSnippets = ws.thoughts
                  .filter((t) => !t.isAiSuggested && t.text.trim())
                  .slice(0, 3)
                  .map((t) => t.text.trim())
                  .join(' · ');

                return (
                  <li
                    key={ws.id}
                    className="group flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1">
                      {isRenaming ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (renameDraft.trim()) {
                              onRenameWorkspace(ws.id, renameDraft.trim());
                            }
                            setRenamingId(null);
                          }}
                          className="flex items-center gap-2 max-w-md"
                        >
                          <input
                            type="text"
                            autoFocus
                            aria-label="Workspace title"
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            className="h-9 flex-1 rounded-md border border-[#274878] bg-[#FBF9F4] px-3 text-base font-medium text-[#1F232B] outline-none"
                          />
                          <button
                            type="submit"
                            aria-label="Save workspace name"
                            className="flex h-9 w-9 items-center justify-center rounded-md bg-[#274878] text-[#F8F5EE]"
                          >
                            <Check className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            aria-label="Cancel rename"
                            onClick={() => setRenamingId(null)}
                            className="flex h-9 w-9 items-center justify-center rounded-md text-[#5B574F] hover:bg-[#EFEAE0]"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </form>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onOpenWorkspace(ws.id)}
                          className="block w-full text-left"
                        >
                          <span className="font-editorial text-xl font-medium text-[#1F232B] group-hover:text-[#274878] transition-colors">
                            {ws.title}
                          </span>
                          {previewSnippets && (
                            <p
                              dir="auto"
                              className="mt-1 truncate text-sm text-[#68635A]"
                            >
                              {previewSnippets}
                            </p>
                          )}
                          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-[#868074] tabular-nums">
                            <span>{ws.thoughts.length} thoughts</span>
                            <span aria-hidden="true">·</span>
                            <span>{ws.connections.length} connections</span>
                            {ws.strokes.length > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{ws.strokes.length} ink strokes</span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <span>Edited {formatRelativeDate(ws.updatedAt)}</span>
                          </div>
                        </button>
                      )}
                    </div>

                    {!isRenaming && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onOpenWorkspace(ws.id)}
                          className="inline-flex h-9 items-center gap-1 rounded-lg border border-[#DDD5C5] bg-[#FBF9F4] px-3 text-xs font-medium text-[#1F232B] hover:border-[#274878] hover:text-[#274878] transition-colors whitespace-nowrap"
                        >
                          <span>Open</span>
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingId(ws.id);
                            setRenameDraft(ws.title);
                          }}
                          aria-label={`Rename ${ws.title}`}
                          title="Rename space"
                          className="flex h-9 w-9 items-center justify-center rounded-lg text-[#68635A] hover:bg-[#EFEAE0] hover:text-[#1F232B] transition-colors"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDuplicateWorkspace(ws.id)}
                          aria-label={`Duplicate ${ws.title}`}
                          title="Duplicate space"
                          className="flex h-9 w-9 items-center justify-center rounded-lg text-[#68635A] hover:bg-[#EFEAE0] hover:text-[#1F232B] transition-colors"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteWorkspace(ws.id)}
                          aria-label={`Delete ${ws.title}`}
                          title="Delete space"
                          className="flex h-9 w-9 items-center justify-center rounded-lg text-[#68635A] hover:bg-[#A64B2A]/10 hover:text-[#A64B2A] transition-colors"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
