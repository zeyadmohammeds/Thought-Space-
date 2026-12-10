'use client';

import React, { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  ArrowLeft,
  Clock,
  Keyboard,
  LogIn,
  LogOut,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { computeRadialPlacement, screenToWorld } from '@/lib/canvas-math';
import { buildCanvasPlanLayout, type AiCanvasPlan } from '@/lib/mindmap-layout';
import { createSeedWorkspaces } from '@/lib/seed-workspaces';
import {
  createBlankWorkspace,
  createHistoryState,
  createId,
  duplicateWorkspace,
  localWorkspaceRepository,
  workspaceReducer,
} from '@/lib/workspace-store';
import { mergeCloudAndLocalWorkspaces } from '@/lib/workspace-sync';
import type {
  ChatAppliedCanvasSummary,
  Connection,
  ExpandMode,
  PaperTexture,
  Rect,
  RelationshipType,
  Thought,
  ThoughtStyle,
  Workspace,
} from '@/lib/types';
import {
  auth,
  authFetch,
  logOut,
  signInWithGoogle,
} from '../src/lib/firebase.ts';
import { EntryDesk, type AccountSummary } from './EntryDesk';
import { InfiniteCanvas } from './InfiniteCanvas';
import { AskCanvasDrawer } from './AskCanvasDrawer';
import { SearchMemoryModal } from './SearchMemoryModal';
import { ActivityDrawer } from './ActivityDrawer';
import {
  SemanticSearchBar,
  type LiveSemanticSearchState,
} from './SemanticSearchBar';
import { ShortcutsModal } from './ShortcutsModal';

const PAPER_TEXTURE_ORDER: PaperTexture[] = ['blank', 'dots', 'ruled', 'grid'];

interface CanvasHandle {
  fitAll: () => void;
  focusBounds: (bounds: Rect, rightInsetPx?: number) => void;
  jumpToThought: (thoughtId: string) => void;
  startQuickCapture: () => void;
}

export function ThoughtspaceApp() {
  const [hydrated, setHydrated] = useState(false);
  const [workspaces, setWorkspaces] = useState<Workspace[]>(() => createSeedWorkspaces());
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(null);

  const [historyState, dispatch] = useReducer(
    workspaceReducer,
    workspaces[0],
    createHistoryState
  );

  // Overlays & AI state
  const [aiConfigured, setAiConfigured] = useState<boolean | null>(null);
  const [aiBusyAction, setAiBusyAction] = useState<string | null>(null);
  const [aiNotice, setAiNotice] = useState<{ tone: 'info' | 'error'; text: string } | null>(
    null
  );

  const [askOpen, setAskOpen] = useState(false);
  const [askSelectedIds, setAskSelectedIds] = useState<string[]>([]);
  const [askLoading, setAskLoading] = useState(false);
  const [askError, setAskError] = useState<string | null>(null);

  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [liveSearch, setLiveSearch] = useState<LiveSemanticSearchState>({
    query: '',
    filterUnrelated: true,
    matchIds: new Set(),
    scores: {},
    isSemantic: false,
    isLoading: false,
  });
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [ledgerOpen, setLedgerOpen] = useState(false);
  const [ledgerTab, setLedgerTab] = useState<'timeline' | 'thought' | 'settings'>('timeline');
  const [inspectedThoughtId, setInspectedThoughtId] = useState<string | null>(null);

  const [focusThoughtId, setFocusThoughtId] = useState<string | null>(null);
  const canvasHandleRef = useRef<CanvasHandle | null>(null);

  // Google account & cloud sync state
  const [account, setAccount] = useState<AccountSummary | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [cloudSyncedOnce, setCloudSyncedOnce] = useState(false);
  const lastSyncedUpdatedAtRef = useRef<Record<string, number>>({});
  const workspacesRef = useRef<Workspace[]>(workspaces);
  const activeWorkspaceIdRef = useRef<string | null>(activeWorkspaceId);
  const cloudHydratedUidRef = useRef<string | null>(null);

  // Derived workspaces list always reflects the latest edits in the open workspace
  const allWorkspaces = React.useMemo(() => {
    if (!activeWorkspaceId || historyState.present.id !== activeWorkspaceId) {
      return workspaces;
    }
    const exists = workspaces.some((w) => w.id === activeWorkspaceId);
    return exists
      ? workspaces.map((w) => (w.id === activeWorkspaceId ? historyState.present : w))
      : [historyState.present, ...workspaces];
  }, [workspaces, activeWorkspaceId, historyState.present]);

  // Keep latest refs accessible inside async auth callbacks without re-subscribing
  useEffect(() => {
    workspacesRef.current = allWorkspaces;
  }, [allWorkspaces]);

  useEffect(() => {
    activeWorkspaceIdRef.current = activeWorkspaceId;
  }, [activeWorkspaceId]);

  // Hydrate persisted workspaces from local storage & honor ?autostart=1
  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      const seeds = createSeedWorkspaces();
      const loaded = localWorkspaceRepository.loadAll(seeds);
      setWorkspaces(loaded);
      workspacesRef.current = loaded;
      if (loaded[0]) {
        dispatch({ type: 'LOAD_WORKSPACE', workspace: loaded[0] });
      }
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1' && loaded[0]) {
        setActiveWorkspaceId(loaded[0].id);
      }
      setHydrated(true);
    });

    // Check server-side Gemini configuration status
    fetch('/api/ai/status')
      .then((r) => r.json())
      .then((data: { configured?: boolean }) => {
        if (!cancelled) setAiConfigured(Boolean(data.configured));
      })
      .catch(() => {
        if (!cancelled) setAiConfigured(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Subscribe to Firebase Google Auth state & synchronize all workspaces on sign-in
  useEffect(() => {
    let cancelled = false;

    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      if (cancelled) return;

      if (!fbUser) {
        setAccount(null);
        setCloudSyncedOnce(false);
        setCloudSyncing(false);
        cloudHydratedUidRef.current = null;
        lastSyncedUpdatedAtRef.current = {};
        return;
      }

      const nextAccount: AccountSummary = {
        uid: fbUser.uid,
        displayName: fbUser.displayName,
        email: fbUser.email,
        photoURL: fbUser.photoURL,
      };
      setAccount(nextAccount);

      if (cloudHydratedUidRef.current === fbUser.uid) return;
      cloudHydratedUidRef.current = fbUser.uid;

      setCloudSyncing(true);
      void (async () => {
        try {
          const res = await authFetch('/api/workspaces');
          if (!res.ok) {
            throw new Error('Could not load saved sheets.');
          }
          const data = (await res.json()) as { workspaces?: Workspace[] };
          if (cancelled) return;

          const cloudList = Array.isArray(data.workspaces) ? data.workspaces : [];
          const localList = workspacesRef.current;
          const merged = mergeCloudAndLocalWorkspaces(cloudList, localList);

          const cloudUpdatedById = new Map(
            cloudList.map((w) => [w.id, w.updatedAt])
          );
          const toPush = merged.filter((ws) => {
            const cloudTs = cloudUpdatedById.get(ws.id);
            return cloudTs === undefined || ws.updatedAt > cloudTs;
          });

          if (toPush.length > 0) {
            await authFetch('/api/workspaces', {
              method: 'POST',
              body: JSON.stringify({ workspaces: toPush }),
            });
          }

          if (cancelled) return;

          const syncedMap: Record<string, number> = {};
          for (const ws of merged) {
            syncedMap[ws.id] = ws.updatedAt;
          }
          lastSyncedUpdatedAtRef.current = syncedMap;

          localWorkspaceRepository.saveAll(merged);
          setWorkspaces(merged);
          workspacesRef.current = merged;

          const currentActiveId = activeWorkspaceIdRef.current;
          if (currentActiveId) {
            const updatedActive = merged.find((w) => w.id === currentActiveId);
            if (updatedActive) {
              dispatch({ type: 'LOAD_WORKSPACE', workspace: updatedActive });
            }
          }

          setCloudSyncedOnce(true);
        } catch {
          if (!cancelled) {
            setAiNotice({
              tone: 'error',
              text: 'Signed in, but could not sync sheets right now. Your work remains saved locally.',
            });
          }
        } finally {
          if (!cancelled) {
            setCloudSyncing(false);
          }
        }
      })();
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  const syncWorkspaceToCloud = useCallback(async (ws: Workspace) => {
    if (!auth.currentUser) return;
    setCloudSyncing(true);
    try {
      const res = await authFetch(`/api/workspaces/${encodeURIComponent(ws.id)}`, {
        method: 'PUT',
        body: JSON.stringify({ workspace: ws }),
      });
      if (res.ok) {
        lastSyncedUpdatedAtRef.current[ws.id] = ws.updatedAt;
        setCloudSyncedOnce(true);
      }
    } catch {
      // Quietly keep local copy; next edit will retry automatically
    } finally {
      setCloudSyncing(false);
    }
  }, []);

  const deleteWorkspaceFromCloud = useCallback(async (id: string) => {
    if (!auth.currentUser) return;
    setCloudSyncing(true);
    try {
      await authFetch(`/api/workspaces/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      delete lastSyncedUpdatedAtRef.current[id];
    } catch {
      // Quiet fallback
    } finally {
      setCloudSyncing(false);
    }
  }, []);

  // Persist active workspace changes automatically to local storage
  useEffect(() => {
    if (!hydrated || !activeWorkspaceId) return;
    if (historyState.present.id !== activeWorkspaceId) return;
    localWorkspaceRepository.saveAll(allWorkspaces);
  }, [allWorkspaces, activeWorkspaceId, historyState.present.id, hydrated]);

  // Debounced auto-save to Google account database whenever the active sheet changes
  useEffect(() => {
    if (!hydrated || !account || !cloudSyncedOnce || !activeWorkspaceId) return;
    const current = historyState.present;
    if (current.id !== activeWorkspaceId) return;
    if (lastSyncedUpdatedAtRef.current[current.id] === current.updatedAt) return;

    const timer = window.setTimeout(() => {
      void syncWorkspaceToCloud(current);
    }, 900);

    return () => window.clearTimeout(timer);
  }, [
    hydrated,
    account,
    cloudSyncedOnce,
    activeWorkspaceId,
    historyState.present,
    syncWorkspaceToCloud,
  ]);

  const handleGoogleSignIn = useCallback(async () => {
    setAuthBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code ?? '')
          : '';
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        setAiNotice({
          tone: 'error',
          text:
            code === 'auth/popup-blocked'
              ? 'Please allow the Google sign-in popup in your browser.'
              : 'Could not complete Google sign-in. Please try again.',
        });
      }
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const handleGoogleSignOut = useCallback(async () => {
    setAuthBusy(true);
    try {
      await logOut();
      setAiNotice({
        tone: 'info',
        text: 'Signed out. Your sheets remain saved locally on this device.',
      });
    } catch {
      setAiNotice({
        tone: 'error',
        text: 'Could not sign out right now.',
      });
    } finally {
      setAuthBusy(false);
    }
  }, []);

  // Global Cmd/Ctrl+K shortcut for Search & Cross-Canvas Memory
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Auto-clear info notices after 5 seconds
  useEffect(() => {
    if (!aiNotice) return;
    const timer = window.setTimeout(() => setAiNotice(null), 5500);
    return () => window.clearTimeout(timer);
  }, [aiNotice]);

  const openWorkspace = useCallback(
    (id: string) => {
      // Flush any edits from current workspace into base workspaces array before switching
      setWorkspaces(allWorkspaces);
      const target = allWorkspaces.find((w) => w.id === id);
      if (!target) return;
      dispatch({ type: 'LOAD_WORKSPACE', workspace: target });
      setActiveWorkspaceId(id);
      setFocusThoughtId(null);
      setLiveSearch({
        query: '',
        filterUnrelated: true,
        matchIds: new Set(),
        scores: {},
        isSemantic: false,
        isLoading: false,
      });
      setAskOpen(false);
      setLedgerOpen(false);
    },
    [allWorkspaces]
  );

  const handleCreateWorkspace = useCallback(
    (title?: string) => {
      const fresh = createBlankWorkspace(title || 'Untitled Sheet');
      setWorkspaces(localWorkspaceRepository.upsert(fresh, allWorkspaces));
      dispatch({ type: 'LOAD_WORKSPACE', workspace: fresh });
      setActiveWorkspaceId(fresh.id);
      setFocusThoughtId(null);
      if (auth.currentUser) {
        void syncWorkspaceToCloud(fresh);
      }
    },
    [allWorkspaces, syncWorkspaceToCloud]
  );

  const handleRenameWorkspaceById = useCallback(
    (id: string, title: string) => {
      const next = allWorkspaces.map((w) =>
        w.id === id ? { ...w, title, updatedAt: Date.now() } : w
      );
      localWorkspaceRepository.saveAll(next);
      setWorkspaces(next);
      if (activeWorkspaceId === id) {
        dispatch({ type: 'RENAME_WORKSPACE', title });
      }
      const updated = next.find((w) => w.id === id);
      if (updated && auth.currentUser) {
        void syncWorkspaceToCloud(updated);
      }
    },
    [allWorkspaces, activeWorkspaceId, syncWorkspaceToCloud]
  );

  const handleDuplicateWorkspace = useCallback(
    (id: string) => {
      const src = allWorkspaces.find((w) => w.id === id);
      if (!src) return;
      const copy = duplicateWorkspace(src);
      setWorkspaces(localWorkspaceRepository.upsert(copy, allWorkspaces));
      if (auth.currentUser) {
        void syncWorkspaceToCloud(copy);
      }
    },
    [allWorkspaces, syncWorkspaceToCloud]
  );

  const handleDeleteWorkspace = useCallback(
    (id: string) => {
      setWorkspaces(localWorkspaceRepository.remove(id, allWorkspaces));
      if (activeWorkspaceId === id) {
        setActiveWorkspaceId(null);
      }
      if (auth.currentUser) {
        void deleteWorkspaceFromCloud(id);
      }
    },
    [allWorkspaces, activeWorkspaceId, deleteWorkspaceFromCloud]
  );

  // AI Capability A: Find Semantic Connections for a Selected Thought
  const handleFindConnections = useCallback(
    async (thought: Thought) => {
      const ws = historyState.present;
      const others = ws.thoughts.filter((t) => t.id !== thought.id && !t.isAiSuggested);
      if (others.length === 0) {
        setAiNotice({
          tone: 'info',
          text: 'Write at least one more thought on this sheet to discover connections.',
        });
        return;
      }

      setAiBusyAction('connect');
      setAiNotice(null);

      try {
        const existingPairs = ws.connections.map((c) =>
          [c.sourceId, c.targetId].sort().join('::')
        );
        const res = await fetch('/api/ai/connect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sourceThought: { id: thought.id, text: thought.text, style: thought.style },
            otherThoughts: others.map((t) => ({
              id: t.id,
              text: t.text,
              style: t.style,
            })),
            existingPairs,
          }),
        });

        const data = (await res.json()) as {
          suggestions?: Array<{
            targetId: string;
            relationshipType: RelationshipType;
            label: string;
            explanation: string;
            confidence: number;
          }>;
          error?: string;
        };

        if (!res.ok) {
          setAiNotice({
            tone: 'error',
            text: data.error || 'Could not analyze connections right now.',
          });
          return;
        }

        const suggestions = data.suggestions ?? [];
        if (suggestions.length === 0) {
          setAiNotice({
            tone: 'info',
            text: 'No strong new connections surfaced for this thought yet.',
          });
          return;
        }

        const newConns: Connection[] = suggestions.map((s) => ({
          id: createId('sconn'),
          sourceId: thought.id,
          targetId: s.targetId,
          label: s.label,
          explanation: s.explanation,
          relationshipType: s.relationshipType,
          confidence: s.confidence,
          status: 'suggested',
          inkColor: 'sienna',
          createdAt: Date.now(),
        }));

        dispatch({ type: 'ADD_SUGGESTED_CONNECTIONS', connections: newConns });
        setAiNotice({
          tone: 'info',
          text: `Proposed ${newConns.length} dashed connection${newConns.length > 1 ? 's' : ''}. Click ✓ to keep or × to dismiss.`,
        });
      } catch {
        setAiNotice({
          tone: 'error',
          text: 'Network error contacting the Gemini connection engine.',
        });
      } finally {
        setAiBusyAction(null);
      }
    },
    [historyState.present]
  );

  // AI Capability B & E: Expand Thought / Challenge Assumptions / Turn Group into Action Plan
  const handleExpandThoughts = useCallback(
    async (selected: Thought[], mode: ExpandMode) => {
      if (selected.length === 0) return;
      const ws = historyState.present;
      setAiBusyAction('expand');
      setAiNotice(null);

      try {
        const res = await fetch('/api/ai/expand', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            selectedThoughts: selected.map((t) => ({ id: t.id, text: t.text })),
            canvasContext: ws.thoughts
              .filter((t) => !t.isAiSuggested)
              .map((t) => ({ id: t.id, text: t.text })),
            mode,
          }),
        });

        const data = (await res.json()) as {
          branches?: Array<{
            text: string;
            relationLabel: string;
            style: ThoughtStyle;
            rationale: string;
          }>;
          error?: string;
        };

        if (!res.ok) {
          setAiNotice({
            tone: 'error',
            text: data.error || 'Could not expand thought right now.',
          });
          return;
        }

        const branches = data.branches ?? [];
        if (branches.length === 0) {
          setAiNotice({ tone: 'info', text: 'No new branches were generated.' });
          return;
        }

        const anchor = selected[0];
        const accumulatedThoughts = [...ws.thoughts];
        const newThoughts: Thought[] = [];
        const newConns: Connection[] = [];
        const now = Date.now();

        branches.forEach((b, idx) => {
          const pos = computeRadialPlacement(
            anchor,
            accumulatedThoughts,
            idx,
            branches.length
          );
          const id = createId('ai_th');
          const created: Thought = {
            id,
            x: pos.x,
            y: pos.y,
            text: b.text,
            style: b.style || 'margin',
            inkColor: mode === 'challenge' ? 'sienna' : 'blue',
            rotation: Number(((Math.random() - 0.5) * 1.4).toFixed(2)),
            createdAt: now + idx,
            updatedAt: now + idx,
            revisions: [{ text: b.text, timestamp: now + idx }],
            isAiSuggested: true,
            aiRationale: b.rationale,
            sourceThoughtId: anchor.id,
          };
          newThoughts.push(created);
          accumulatedThoughts.push(created);

          newConns.push({
            id: createId('ai_conn'),
            sourceId: anchor.id,
            targetId: id,
            label: b.relationLabel,
            explanation: b.rationale,
            relationshipType: mode === 'challenge' ? 'contradiction' : 'opportunity',
            status: 'suggested',
            inkColor: 'sienna',
            createdAt: now + idx,
          });
        });

        dispatch({
          type: 'ADD_AI_THOUGHTS',
          thoughts: newThoughts,
          connections: newConns,
        });
        setAiNotice({
          tone: 'info',
          text: `Placed ${newThoughts.length} draft branch${newThoughts.length > 1 ? 'es' : ''} in pencil ink. Keep the ones you like.`,
        });
      } catch {
        setAiNotice({
          tone: 'error',
          text: 'Network error contacting the Gemini expansion engine.',
        });
      } finally {
        setAiBusyAction(null);
      }
    },
    [historyState.present]
  );

  // AI Capability C: Ask Your Canvas
  const handleAskCanvas = useCallback(
    async (question: string) => {
      const ws = historyState.present;
      setAskError(null);
      setAskLoading(true);

      dispatch({
        type: 'APPEND_CHAT',
        message: {
          id: createId('msg'),
          role: 'user',
          text: question,
          timestamp: Date.now(),
        },
      });

      try {
        const thoughtById = new Map(ws.thoughts.map((t) => [t.id, t]));
        const confirmedConns = ws.connections
          .filter((c) => c.status === 'confirmed')
          .map((c) => ({
            sourceText: thoughtById.get(c.sourceId)?.text ?? '',
            targetText: thoughtById.get(c.targetId)?.text ?? '',
            label: c.label,
          }))
          .filter((c) => c.sourceText && c.targetText);

        const selectedTexts = ws.thoughts
          .filter((t) => askSelectedIds.includes(t.id))
          .map((t) => t.text);

        const res = await fetch('/api/ai/ask', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            question,
            workspaceTitle: ws.title,
            thoughts: ws.thoughts
              .filter((t) => !t.isAiSuggested)
              .map((t) => ({
                id: t.id,
                text: t.text,
                style: t.style,
                x: t.x,
                y: t.y,
              })),
            connections: confirmedConns,
            selectedTexts,
            history: ws.chatHistory.slice(-8).map((m) => ({
              role: m.role,
              text: m.text,
            })),
          }),
        });

        const data = (await res.json()) as {
          answer?: string;
          canvasAction?: AiCanvasPlan;
          error?: string;
        };
        if (!res.ok || !data.answer) {
          setAskError(data.error || 'Unable to answer right now.');
          return;
        }

        let appliedCanvas: ChatAppliedCanvasSummary | undefined;
        const plan = data.canvasAction;

        if (plan && plan.kind && plan.kind !== 'none') {
          const preferredCenter = screenToWorld(
            window.innerWidth / 2,
            window.innerHeight / 2,
            ws.camera
          );
          const built = buildCanvasPlanLayout(
            plan,
            preferredCenter,
            ws.thoughts.filter((t) => !t.isAiSuggested)
          );

          if (built.thoughts.length > 0 || built.connections.length > 0) {
            const summaryTitle =
              plan.title?.trim() ||
              plan.centerNode?.text?.trim() ||
              'Canvas update';

            dispatch({
              type: 'APPLY_AI_CANVAS_PLAN',
              thoughts: built.thoughts,
              connections: built.connections,
              group: built.group,
              summary: `AI created “${summaryTitle}” (${built.thoughts.length} thoughts, ${built.connections.length} links)`,
            });

            appliedCanvas = {
              title: summaryTitle,
              thoughtCount: built.thoughts.length,
              connectionCount: built.connections.length,
              focusThoughtId: built.centerThoughtId,
            };

            const targetBounds = built.bounds;
            const anchorId = built.centerThoughtId;
            const drawerInset = window.innerWidth >= 640 ? 404 : 0;
            window.setTimeout(() => {
              if (targetBounds) {
                canvasHandleRef.current?.focusBounds(targetBounds, drawerInset);
              } else if (anchorId) {
                canvasHandleRef.current?.jumpToThought(anchorId);
              }
            }, 60);

            setAiNotice({
              tone: 'info',
              text: `Applied “${summaryTitle}” directly onto your sheet (${built.thoughts.length} thoughts, ${built.connections.length} connections).`,
            });
          }
        }

        dispatch({
          type: 'APPEND_CHAT',
          message: {
            id: createId('msg'),
            role: 'assistant',
            text: data.answer,
            timestamp: Date.now(),
            appliedCanvas,
          },
        });
      } catch {
        setAskError('Network error while contacting Gemini.');
      } finally {
        setAskLoading(false);
      }
    },
    [historyState.present, askSelectedIds]
  );

  // Jump from Cross-Canvas Search (may switch workspace first)
  const handleJumpFromSearch = useCallback(
    (workspaceId: string, thoughtId: string) => {
      if (workspaceId !== activeWorkspaceId) {
        openWorkspace(workspaceId);
        window.setTimeout(() => {
          canvasHandleRef.current?.jumpToThought(thoughtId);
        }, 80);
      } else {
        canvasHandleRef.current?.jumpToThought(thoughtId);
      }
    },
    [activeWorkspaceId, openWorkspace]
  );

  // Entry Desk view when no workspace is open
  if (!activeWorkspaceId) {
    return (
      <>
        <EntryDesk
          workspaces={allWorkspaces}
          user={account}
          authBusy={authBusy}
          onSignIn={() => void handleGoogleSignIn()}
          onSignOut={() => void handleGoogleSignOut()}
          onOpenWorkspace={openWorkspace}
          onCreateWorkspace={handleCreateWorkspace}
          onRenameWorkspace={handleRenameWorkspaceById}
          onDuplicateWorkspace={handleDuplicateWorkspace}
          onDeleteWorkspace={handleDeleteWorkspace}
          onOpenSearch={() => setSearchOpen(true)}
        />
        <SearchMemoryModal
          open={searchOpen}
          onClose={() => setSearchOpen(false)}
          workspaces={allWorkspaces}
          activeWorkspaceId={null}
          onJumpToThought={handleJumpFromSearch}
          onHighlightQueryChange={() => {}}
        />
      </>
    );
  }

  const activeWs = historyState.present;
  const inspectedThought =
    activeWs.thoughts.find((t) => t.id === inspectedThoughtId) ?? null;

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#F8F5EE]">
      {/* Compact floating top navigation bar (52px on mobile so sticky chrome stays <= 15%) */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-30 flex h-[52px] sm:h-auto items-center justify-between gap-2 sm:gap-3 px-2.5 py-1.5 sm:px-5 sm:py-3">
        {mobileSearchOpen ? (
          <div className="pointer-events-auto flex w-full items-center gap-1.5 sm:hidden">
            <div className="min-w-0 flex-1">
              <SemanticSearchBar
                thoughts={activeWs.thoughts}
                inputRef={searchInputRef}
                state={liveSearch}
                onChangeState={setLiveSearch}
                onOpenCrossCanvas={() => {
                  setMobileSearchOpen(false);
                  setSearchOpen(true);
                }}
                onJumpToFirstMatch={(tid) => {
                  canvasHandleRef.current?.jumpToThought(tid);
                  setMobileSearchOpen(false);
                }}
              />
            </div>
            <button
              type="button"
              onClick={() => setMobileSearchOpen(false)}
              aria-label="Close mobile search"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#DDD5C5] bg-[#FBF9F4]/95 text-[#5B574F]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <>
            {/* Top-left: Return to Desk + Sheet title */}
            <div className="pointer-events-auto flex min-w-0 items-center gap-1 sm:gap-1.5 rounded-xl border border-[#DDD5C5] bg-[#FBF9F4]/92 px-1.5 sm:px-2 py-0.5 sm:py-1 shadow-[0_2px_12px_rgba(31,35,43,0.05)] backdrop-blur-sm">
              <button
                type="button"
                onClick={() => {
                  setWorkspaces(allWorkspaces);
                  setActiveWorkspaceId(null);
                }}
                aria-label="Back to desk and all sheets"
                className="flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-[#5B574F] hover:bg-[#EFEAE0] hover:text-[#1F232B] transition-colors shrink-0"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setLedgerTab('settings');
                  setLedgerOpen(true);
                }}
                className="min-w-0 px-1 sm:px-1.5 text-left"
              >
                <span className="block max-w-[155px] sm:max-w-[260px] truncate font-editorial text-[14.5px] sm:text-[15px] font-medium text-[#1F232B]">
                  {activeWs.title}
                </span>
              </button>

              <span className="hidden md:inline pl-1 pr-2 text-[11px] text-[#868074] whitespace-nowrap">
                {account
                  ? cloudSyncing
                    ? '· Syncing…'
                    : '· Saved to Google'
                  : '· Saved locally'}
              </span>
            </div>

            {/* Center: Live real-time Semantic Search & Filter bar (desktop & tablet) */}
            <div className="hidden sm:block">
              <SemanticSearchBar
                thoughts={activeWs.thoughts}
                inputRef={searchInputRef}
                state={liveSearch}
                onChangeState={setLiveSearch}
                onOpenCrossCanvas={() => setSearchOpen(true)}
                onJumpToFirstMatch={(tid) => canvasHandleRef.current?.jumpToThought(tid)}
              />
            </div>

            {/* Top-right: Quiet utility actions + Google Account */}
            <div className="pointer-events-auto flex items-center gap-0.5 sm:gap-1 rounded-xl border border-[#DDD5C5] bg-[#FBF9F4]/92 p-0.5 sm:p-1 shadow-[0_2px_12px_rgba(31,35,43,0.05)] backdrop-blur-sm shrink-0">
              {/* Mobile collapsible search trigger */}
              <button
                type="button"
                onClick={() => {
                  setMobileSearchOpen(true);
                  window.setTimeout(() => searchInputRef.current?.focus(), 60);
                }}
                aria-label="Search thoughts on sheet"
                className={[
                  'flex sm:hidden h-9 w-9 items-center justify-center rounded-lg transition-colors',
                  liveSearch.query.trim()
                    ? 'bg-[#274878] text-[#F8F5EE]'
                    : 'text-[#5B574F] hover:bg-[#EFEAE0]',
                ].join(' ')}
              >
                <Search className="h-4 w-4" />
              </button>

              <div className="hidden sm:flex items-center gap-1">
                {account ? (
                  <div className="flex items-center gap-1.5 pl-1 pr-0.5">
                    {account.photoURL ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={account.photoURL}
                        alt={account.displayName || account.email || 'Google account'}
                        referrerPolicy="no-referrer"
                        className="h-6 w-6 rounded-full object-cover"
                      />
                    ) : (
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#274878] text-[10px] font-medium text-[#F8F5EE]">
                        {(account.displayName || account.email || 'U').charAt(0).toUpperCase()}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleGoogleSignOut()}
                      disabled={authBusy}
                      aria-label="Sign out of Google account"
                      title={`Signed in as ${account.email || account.displayName || 'Google user'} · Click to sign out`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-[#5B574F] hover:bg-[#EFEAE0] hover:text-[#1F232B] transition-colors"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleGoogleSignIn()}
                    disabled={authBusy}
                    data-testid="google-signin-canvas"
                    aria-label="Sign in with Google to save your sheets"
                    title="Sign in with Google to save your sheets"
                    className="flex h-8 items-center gap-1.5 rounded-lg bg-[#274878]/10 px-2.5 text-xs font-medium text-[#274878] hover:bg-[#274878]/16 transition-colors whitespace-nowrap"
                  >
                    <LogIn className="h-3.5 w-3.5" />
                    <span className="hidden lg:inline">
                      {authBusy ? 'Signing in…' : 'Sign in'}
                    </span>
                  </button>
                )}

                <span className="h-4 w-px bg-[#E3DCCD]" aria-hidden="true" />

                <button
                  type="button"
                  onClick={() => setShortcutsOpen(true)}
                  aria-label="Keyboard shortcuts (?)"
                  title="Keyboard shortcuts (?)"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[#5B574F] hover:bg-[#EFEAE0] hover:text-[#1F232B] transition-colors"
                >
                  <Keyboard className="h-3.5 w-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setLedgerTab('timeline');
                    setLedgerOpen(true);
                  }}
                  aria-label="Open activity timeline (R)"
                  title="Activity timeline (R)"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[#5B574F] hover:bg-[#EFEAE0] hover:text-[#1F232B] transition-colors"
                >
                  <Clock className="h-3.5 w-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setLedgerTab('settings');
                  setLedgerOpen(true);
                }}
                aria-label="Paper texture and sheet settings (P)"
                title="Paper & settings (P cycles texture)"
                className="flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-[#5B574F] hover:bg-[#EFEAE0] hover:text-[#1F232B] transition-colors"
              >
                <SlidersHorizontal className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
              </button>
            </div>
          </>
        )}
      </header>

      {/* Subtle transient notice banner for AI operations or errors */}
      {aiNotice && (
        <div
          role="status"
          className={[
            'pointer-events-auto fixed left-1/2 top-16 z-40 flex max-w-md -translate-x-1/2 items-center gap-2.5 rounded-xl border px-3.5 py-2 text-xs shadow-md',
            aiNotice.tone === 'error'
              ? 'border-[#A64B2A]/40 bg-[#FBF4F0] text-[#8A3B1E]'
              : 'border-[#DDD5C5] bg-[#FBF9F4] text-[#1F232B]',
          ].join(' ')}
        >
          <span>{aiNotice.text}</span>
          <button
            type="button"
            onClick={() => setAiNotice(null)}
            aria-label="Dismiss notice"
            className="rounded p-0.5 opacity-65 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main Infinite Spatial Canvas */}
      <InfiniteCanvas
        workspace={activeWs}
        canUndo={historyState.past.length > 0}
        canRedo={historyState.future.length > 0}
        dispatch={dispatch}
        searchHighlightIds={liveSearch.matchIds}
        searchFilterActive={
          liveSearch.query.trim().length > 0 && liveSearch.filterUnrelated
        }
        searchScores={liveSearch.scores}
        focusThoughtId={focusThoughtId}
        onSetFocusThoughtId={setFocusThoughtId}
        aiBusyAction={aiBusyAction}
        onFindConnections={handleFindConnections}
        onExpandThoughts={handleExpandThoughts}
        onOpenAskPanel={(selIds) => {
          setAskSelectedIds(selIds);
          setLedgerOpen(false);
          setAskOpen(true);
        }}
        onInspectHistory={(tid) => {
          setInspectedThoughtId(tid);
          setLedgerTab('thought');
          setAskOpen(false);
          setLedgerOpen(true);
        }}
        onFocusSearch={() => {
          if (window.innerWidth < 640) {
            setMobileSearchOpen(true);
            window.setTimeout(() => {
              searchInputRef.current?.focus();
              searchInputRef.current?.select();
            }, 60);
          } else {
            searchInputRef.current?.focus();
            searchInputRef.current?.select();
          }
        }}
        onOpenShortcuts={() => setShortcutsOpen((prev) => !prev)}
        onCyclePaperTexture={() => {
          const idx = PAPER_TEXTURE_ORDER.indexOf(activeWs.paperTexture);
          const next = PAPER_TEXTURE_ORDER[(idx + 1) % PAPER_TEXTURE_ORDER.length];
          dispatch({ type: 'SET_PAPER_TEXTURE', texture: next });
          setAiNotice({ tone: 'info', text: `Paper surface: ${next}` });
        }}
        onOpenTimeline={() => {
          setLedgerTab('timeline');
          setAskOpen(false);
          setLedgerOpen(true);
        }}
        account={account}
        authBusy={authBusy}
        onSignIn={() => void handleGoogleSignIn()}
        onSignOut={() => void handleGoogleSignOut()}
        onExportNotice={(notice) => setAiNotice(notice)}
        onRegisterCanvasHandle={(handle) => {
          canvasHandleRef.current = handle;
        }}
      />

      {/* Contextual Ask Your Canvas Drawer / Mobile Bottom Sheet */}
      <AskCanvasDrawer
        open={askOpen}
        onClose={() => setAskOpen(false)}
        workspaceTitle={activeWs.title}
        selectedThoughts={activeWs.thoughts.filter((t) =>
          askSelectedIds.includes(t.id)
        )}
        messages={activeWs.chatHistory}
        aiConfigured={aiConfigured}
        isLoading={askLoading}
        errorText={askError}
        onAsk={handleAskCanvas}
        onClearHistory={() => dispatch({ type: 'CLEAR_CHAT' })}
        onUndoCanvas={() => dispatch({ type: 'UNDO' })}
        onJumpToThought={(tid) => canvasHandleRef.current?.jumpToThought(tid)}
        onPlaceInsightOnCanvas={(text) => {
          const cam = activeWs.camera;
          const worldX = Math.round((window.innerWidth * 0.35 - cam.x) / cam.zoom);
          const worldY = Math.round((window.innerHeight * 0.42 - cam.y) / cam.zoom);
          dispatch({
            type: 'ADD_THOUGHT',
            thought: {
              x: worldX,
              y: worldY,
              text,
              style: 'margin',
              inkColor: 'blue',
              rotation: -0.6,
            },
          });
          setAiNotice({
            tone: 'info',
            text: 'Placed takeaway as a margin note on your sheet.',
          });
        }}
      />

      {/* Search & Cross-Canvas Semantic Memory */}
      <SearchMemoryModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        workspaces={allWorkspaces}
        activeWorkspaceId={activeWorkspaceId}
        onJumpToThought={handleJumpFromSearch}
        onHighlightQueryChange={(ids) =>
          setLiveSearch((prev) => ({
            ...prev,
            matchIds: new Set(ids),
          }))
        }
      />

      {/* Single-Letter Keyboard Shortcuts Reference */}
      <ShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />

      {/* Activity Timeline, Thought Revision History & Paper Settings */}
      <ActivityDrawer
        key={`${activeWs.id}-${ledgerTab}-${inspectedThoughtId ?? ''}-${ledgerOpen ? '1' : '0'}`}
        open={ledgerOpen}
        initialTab={ledgerTab}
        inspectedThought={inspectedThought}
        workspace={activeWs}
        onClose={() => setLedgerOpen(false)}
        onSetPaperTexture={(texture) =>
          dispatch({ type: 'SET_PAPER_TEXTURE', texture })
        }
        onRenameWorkspace={(title, subtitle) =>
          dispatch({ type: 'RENAME_WORKSPACE', title, subtitle })
        }
        onRestoreThoughtRevision={(thoughtId, text) => {
          dispatch({ type: 'UPDATE_THOUGHT', id: thoughtId, patch: { text } });
          setAiNotice({ tone: 'info', text: 'Restored earlier wording.' });
        }}
        onJumpToThought={(tid) => {
          canvasHandleRef.current?.jumpToThought(tid);
        }}
      />
    </div>
  );
}
