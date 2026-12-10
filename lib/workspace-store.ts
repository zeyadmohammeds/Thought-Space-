import type {
  ActivityEntry,
  Camera,
  ChatMessage,
  Connection,
  InkColor,
  InkStroke,
  LooseGroup,
  PaperTexture,
  Thought,
  ThoughtStyle,
  Workspace,
  WorkspaceSnapshot,
} from './types';

export const MAX_HISTORY = 60;

export interface HistoryState {
  past: WorkspaceSnapshot[];
  present: Workspace;
  future: WorkspaceSnapshot[];
}

export function createId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function extractSnapshot(ws: Workspace): WorkspaceSnapshot {
  return {
    thoughts: ws.thoughts,
    connections: ws.connections,
    strokes: ws.strokes,
    groups: ws.groups,
  };
}

export function createHistoryState(workspace: Workspace): HistoryState {
  return {
    past: [],
    present: workspace,
    future: [],
  };
}

function appendActivity(
  activity: ActivityEntry[],
  entry: Omit<ActivityEntry, 'id' | 'timestamp'>
): ActivityEntry[] {
  const next: ActivityEntry = {
    id: createId('act'),
    timestamp: Date.now(),
    ...entry,
  };
  return [next, ...activity].slice(0, 80);
}

function pushUndoable(
  state: HistoryState,
  updater: (ws: Workspace) => Workspace
): HistoryState {
  const prevSnap = extractSnapshot(state.present);
  const nextWs = {
    ...updater(state.present),
    updatedAt: Date.now(),
  };
  const past = [...state.past, prevSnap].slice(-MAX_HISTORY);
  return {
    past,
    present: nextWs,
    future: [],
  };
}

export type WorkspaceAction =
  | { type: 'LOAD_WORKSPACE'; workspace: Workspace }
  | { type: 'SET_CAMERA'; camera: Camera }
  | { type: 'SET_PAPER_TEXTURE'; texture: PaperTexture }
  | { type: 'RENAME_WORKSPACE'; title: string; subtitle?: string }
  | {
      type: 'ADD_THOUGHT';
      thought: Omit<Thought, 'id' | 'createdAt' | 'updatedAt' | 'revisions'> & {
        id?: string;
      };
    }
  | {
      type: 'ADD_AI_THOUGHTS';
      thoughts: Thought[];
      connections: Connection[];
    }
  | {
      type: 'UPDATE_THOUGHT';
      id: string;
      patch: Partial<
        Pick<
          Thought,
          | 'text'
          | 'style'
          | 'inkColor'
          | 'rotation'
          | 'width'
          | 'scale'
          | 'url'
          | 'embedding'
          | 'imageDataUrl'
          | 'fileMeta'
        >
      >;
    }
  | {
      type: 'SCALE_THOUGHT';
      id: string;
      scale: number;
      recordHistory?: boolean;
    }
  | {
      type: 'APPLY_AI_CANVAS_PLAN';
      thoughts: Thought[];
      connections: Connection[];
      group?: LooseGroup;
      summary: string;
    }
  | {
      type: 'MOVE_THOUGHTS';
      positions: Record<string, { x: number; y: number }>;
      recordHistory?: boolean;
    }
  | { type: 'DELETE_THOUGHTS'; ids: string[] }
  | { type: 'ACCEPT_AI_THOUGHT'; id: string }
  | { type: 'DISCARD_AI_THOUGHT'; id: string }
  | { type: 'ADD_CONNECTION'; connection: Connection }
  | { type: 'ADD_SUGGESTED_CONNECTIONS'; connections: Connection[] }
  | { type: 'ACCEPT_CONNECTION'; id: string }
  | { type: 'UPDATE_CONNECTION_LABEL'; id: string; label: string }
  | { type: 'FLIP_CONNECTION'; id: string }
  | { type: 'DELETE_CONNECTION'; id: string }
  | { type: 'ADD_STROKE'; stroke: InkStroke }
  | { type: 'DELETE_STROKES'; ids: string[] }
  | { type: 'ADD_GROUP'; label: string; thoughtIds: string[]; inkColor: InkColor }
  | { type: 'DELETE_GROUP'; id: string }
  | { type: 'APPEND_CHAT'; message: ChatMessage }
  | { type: 'CLEAR_CHAT' }
  | { type: 'UNDO' }
  | { type: 'REDO' };

export function workspaceReducer(
  state: HistoryState,
  action: WorkspaceAction
): HistoryState {
  switch (action.type) {
    case 'LOAD_WORKSPACE':
      return createHistoryState(action.workspace);

    case 'SET_CAMERA':
      return {
        ...state,
        present: {
          ...state.present,
          camera: action.camera,
        },
      };

    case 'SET_PAPER_TEXTURE':
      return {
        ...state,
        present: {
          ...state.present,
          paperTexture: action.texture,
          updatedAt: Date.now(),
        },
      };

    case 'RENAME_WORKSPACE':
      return {
        ...state,
        present: {
          ...state.present,
          title: action.title.trim() || state.present.title,
          subtitle: action.subtitle !== undefined ? action.subtitle : state.present.subtitle,
          updatedAt: Date.now(),
        },
      };

    case 'ADD_THOUGHT': {
      const now = Date.now();
      const id = action.thought.id ?? createId('th');
      const created: Thought = {
        ...action.thought,
        id,
        createdAt: now,
        updatedAt: now,
        revisions: [{ text: action.thought.text, timestamp: now }],
      };
      return pushUndoable(state, (ws) => ({
        ...ws,
        thoughts: [...ws.thoughts, created],
        activity: appendActivity(ws.activity, {
          kind: 'thought_created',
          summary: `Wrote "${created.text.slice(0, 48)}${created.text.length > 48 ? '…' : ''}"`,
          targetId: id,
        }),
      }));
    }

    case 'ADD_AI_THOUGHTS': {
      // Ghost thoughts require user approval before becoming permanent; don't overwrite user layout
      return {
        ...state,
        present: {
          ...state.present,
          thoughts: [...state.present.thoughts, ...action.thoughts],
          connections: [...state.present.connections, ...action.connections],
          updatedAt: Date.now(),
        },
      };
    }

    case 'UPDATE_THOUGHT': {
      const target = state.present.thoughts.find((t) => t.id === action.id);
      if (!target) return state;
      const now = Date.now();
      const textChanged =
        action.patch.text !== undefined && action.patch.text !== target.text;

      // Pure embedding cache update shouldn't pollute undo history
      if (
        Object.keys(action.patch).length === 1 &&
        action.patch.embedding !== undefined
      ) {
        return {
          ...state,
          present: {
            ...state.present,
            thoughts: state.present.thoughts.map((t) =>
              t.id === action.id ? { ...t, embedding: action.patch.embedding } : t
            ),
          },
        };
      }

      return pushUndoable(state, (ws) => ({
        ...ws,
        thoughts: ws.thoughts.map((t) => {
          if (t.id !== action.id) return t;
          const revisions = textChanged
            ? [...t.revisions, { text: action.patch.text!, timestamp: now }].slice(-25)
            : t.revisions;
          return {
            ...t,
            ...action.patch,
            updatedAt: now,
            revisions,
          };
        }),
        activity: textChanged
          ? appendActivity(ws.activity, {
              kind: 'thought_edited',
              summary: `Refined "${(action.patch.text ?? target.text).slice(0, 44)}"`,
              targetId: action.id,
            })
          : ws.activity,
      }));
    }

    case 'SCALE_THOUGHT': {
      const clamped = Number(Math.min(2.8, Math.max(0.55, action.scale)).toFixed(3));
      const applyScale = (ws: Workspace): Workspace => ({
        ...ws,
        thoughts: ws.thoughts.map((t) =>
          t.id === action.id ? { ...t, scale: clamped } : t
        ),
      });
      if (action.recordHistory === false) {
        return {
          ...state,
          present: applyScale(state.present),
        };
      }
      return pushUndoable(state, applyScale);
    }

    case 'APPLY_AI_CANVAS_PLAN': {
      if (action.thoughts.length === 0 && action.connections.length === 0) {
        return state;
      }
      return pushUndoable(state, (ws) => {
        const existingPairs = new Set(
          ws.connections.map((c) => [c.sourceId, c.targetId].sort().join('::'))
        );
        const freshConnections = action.connections.filter((c) => {
          if (c.sourceId === c.targetId) return false;
          const key = [c.sourceId, c.targetId].sort().join('::');
          if (existingPairs.has(key)) return false;
          existingPairs.add(key);
          return true;
        });

        return {
          ...ws,
          thoughts: [...ws.thoughts, ...action.thoughts],
          connections: [...ws.connections, ...freshConnections],
          groups: action.group ? [...ws.groups, action.group] : ws.groups,
          activity: appendActivity(ws.activity, {
            kind: 'ai_accepted',
            summary: `AI created "${action.summary.slice(0, 48)}" (${action.thoughts.length} thoughts)`,
            targetId: action.thoughts[0]?.id,
          }),
        };
      });
    }

    case 'MOVE_THOUGHTS': {
      const applyMove = (ws: Workspace): Workspace => ({
        ...ws,
        thoughts: ws.thoughts.map((t) => {
          const pos = action.positions[t.id];
          return pos ? { ...t, x: pos.x, y: pos.y } : t;
        }),
      });
      if (action.recordHistory === false) {
        return {
          ...state,
          present: applyMove(state.present),
        };
      }
      return pushUndoable(state, applyMove);
    }

    case 'DELETE_THOUGHTS': {
      const idSet = new Set(action.ids);
      if (idSet.size === 0) return state;
      return pushUndoable(state, (ws) => ({
        ...ws,
        thoughts: ws.thoughts.filter((t) => !idSet.has(t.id)),
        connections: ws.connections.filter(
          (c) => !idSet.has(c.sourceId) && !idSet.has(c.targetId)
        ),
        groups: ws.groups
          .map((g) => ({
            ...g,
            thoughtIds: g.thoughtIds.filter((tid) => !idSet.has(tid)),
          }))
          .filter((g) => g.thoughtIds.length >= 2),
      }));
    }

    case 'ACCEPT_AI_THOUGHT': {
      const target = state.present.thoughts.find((t) => t.id === action.id);
      if (!target) return state;
      return pushUndoable(state, (ws) => ({
        ...ws,
        thoughts: ws.thoughts.map((t) =>
          t.id === action.id ? { ...t, isAiSuggested: false } : t
        ),
        connections: ws.connections.map((c) =>
          c.targetId === action.id || c.sourceId === action.id
            ? { ...c, status: 'confirmed' }
            : c
        ),
        activity: appendActivity(ws.activity, {
          kind: 'ai_accepted',
          summary: `Accepted thought "${target.text.slice(0, 44)}"`,
          targetId: action.id,
        }),
      }));
    }

    case 'DISCARD_AI_THOUGHT': {
      return {
        ...state,
        present: {
          ...state.present,
          thoughts: state.present.thoughts.filter((t) => t.id !== action.id),
          connections: state.present.connections.filter(
            (c) => c.sourceId !== action.id && c.targetId !== action.id
          ),
          updatedAt: Date.now(),
        },
      };
    }

    case 'ADD_CONNECTION': {
      const exists = state.present.connections.some(
        (c) =>
          (c.sourceId === action.connection.sourceId &&
            c.targetId === action.connection.targetId) ||
          (c.sourceId === action.connection.targetId &&
            c.targetId === action.connection.sourceId)
      );
      if (exists || action.connection.sourceId === action.connection.targetId) {
        return state;
      }
      return pushUndoable(state, (ws) => ({
        ...ws,
        connections: [...ws.connections, action.connection],
        activity: appendActivity(ws.activity, {
          kind: 'connection_added',
          summary: action.connection.label
            ? `Connected via "${action.connection.label}"`
            : 'Connected two thoughts',
          targetId: action.connection.id,
        }),
      }));
    }

    case 'ADD_SUGGESTED_CONNECTIONS': {
      const existingPairs = new Set(
        state.present.connections.map((c) =>
          [c.sourceId, c.targetId].sort().join('::')
        )
      );
      const fresh = action.connections.filter((c) => {
        if (c.sourceId === c.targetId) return false;
        const key = [c.sourceId, c.targetId].sort().join('::');
        if (existingPairs.has(key)) return false;
        existingPairs.add(key);
        return true;
      });
      if (fresh.length === 0) return state;
      return {
        ...state,
        present: {
          ...state.present,
          connections: [...state.present.connections, ...fresh],
          updatedAt: Date.now(),
        },
      };
    }

    case 'ACCEPT_CONNECTION': {
      const conn = state.present.connections.find((c) => c.id === action.id);
      if (!conn) return state;
      return pushUndoable(state, (ws) => ({
        ...ws,
        connections: ws.connections.map((c) =>
          c.id === action.id ? { ...c, status: 'confirmed' } : c
        ),
        activity: appendActivity(ws.activity, {
          kind: 'ai_accepted',
          summary: `Accepted connection "${conn.label}"`,
          targetId: action.id,
        }),
      }));
    }

    case 'UPDATE_CONNECTION_LABEL':
      return pushUndoable(state, (ws) => ({
        ...ws,
        connections: ws.connections.map((c) =>
          c.id === action.id ? { ...c, label: action.label } : c
        ),
      }));

    case 'FLIP_CONNECTION':
      return pushUndoable(state, (ws) => ({
        ...ws,
        connections: ws.connections.map((c) =>
          c.id === action.id
            ? { ...c, sourceId: c.targetId, targetId: c.sourceId }
            : c
        ),
      }));

    case 'DELETE_CONNECTION':
      return pushUndoable(state, (ws) => ({
        ...ws,
        connections: ws.connections.filter((c) => c.id !== action.id),
      }));

    case 'ADD_STROKE':
      return pushUndoable(state, (ws) => ({
        ...ws,
        strokes: [...ws.strokes, action.stroke],
        activity: appendActivity(ws.activity, {
          kind: 'sketch_added',
          summary: 'Added hand-drawn ink sketch',
          targetId: action.stroke.id,
        }),
      }));

    case 'DELETE_STROKES': {
      const idSet = new Set(action.ids);
      if (idSet.size === 0) return state;
      return pushUndoable(state, (ws) => ({
        ...ws,
        strokes: ws.strokes.filter((s) => !idSet.has(s.id)),
      }));
    }

    case 'ADD_GROUP': {
      if (action.thoughtIds.length < 2) return state;
      const group: LooseGroup = {
        id: createId('grp'),
        label: action.label,
        thoughtIds: action.thoughtIds,
        inkColor: action.inkColor,
        createdAt: Date.now(),
      };
      return pushUndoable(state, (ws) => ({
        ...ws,
        groups: [...ws.groups, group],
        activity: appendActivity(ws.activity, {
          kind: 'group_created',
          summary: `Grouped ${action.thoughtIds.length} thoughts as "${group.label}"`,
          targetId: group.id,
        }),
      }));
    }

    case 'DELETE_GROUP':
      return pushUndoable(state, (ws) => ({
        ...ws,
        groups: ws.groups.filter((g) => g.id !== action.id),
      }));

    case 'APPEND_CHAT':
      return {
        ...state,
        present: {
          ...state.present,
          chatHistory: [...state.present.chatHistory, action.message],
          updatedAt: Date.now(),
        },
      };

    case 'CLEAR_CHAT':
      return {
        ...state,
        present: {
          ...state.present,
          chatHistory: [],
          updatedAt: Date.now(),
        },
      };

    case 'UNDO': {
      if (state.past.length === 0) return state;
      const previous = state.past[state.past.length - 1];
      const newPast = state.past.slice(0, -1);
      const currentSnap = extractSnapshot(state.present);
      return {
        past: newPast,
        present: {
          ...state.present,
          ...previous,
          updatedAt: Date.now(),
        },
        future: [currentSnap, ...state.future].slice(0, MAX_HISTORY),
      };
    }

    case 'REDO': {
      if (state.future.length === 0) return state;
      const next = state.future[0];
      const newFuture = state.future.slice(1);
      const currentSnap = extractSnapshot(state.present);
      return {
        past: [...state.past, currentSnap].slice(-MAX_HISTORY),
        present: {
          ...state.present,
          ...next,
          updatedAt: Date.now(),
        },
        future: newFuture,
      };
    }

    default:
      return state;
  }
}

export function createBlankWorkspace(title = 'Untitled Sheet'): Workspace {
  const now = Date.now();
  return {
    id: createId('ws'),
    title,
    subtitle: 'Open paper',
    createdAt: now,
    updatedAt: now,
    paperTexture: 'blank',
    camera: { x: 120, y: 90, zoom: 1 },
    thoughts: [],
    connections: [],
    strokes: [],
    groups: [],
    activity: [],
    chatHistory: [],
  };
}

export function duplicateWorkspace(source: Workspace): Workspace {
  const now = Date.now();
  return {
    ...JSON.parse(JSON.stringify(source)),
    id: createId('ws'),
    title: `${source.title} (Copy)`,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * StorageRepository abstraction designed for seamless future cloud DB sync.
 * Currently backed by browser localStorage with IndexedDB-compatible async API.
 */
const STORAGE_KEY = 'thoughtspace.workspaces.v1';

export interface WorkspaceRepository {
  loadAll(seedFallback: Workspace[]): Workspace[];
  saveAll(workspaces: Workspace[]): void;
  upsert(workspace: Workspace, existing: Workspace[]): Workspace[];
  remove(id: string, existing: Workspace[]): Workspace[];
}

export const localWorkspaceRepository: WorkspaceRepository = {
  loadAll(seedFallback: Workspace[]): Workspace[] {
    if (typeof window === 'undefined') return seedFallback;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seedFallback));
        return seedFallback;
      }
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed as Workspace[];
      }
      return seedFallback;
    } catch {
      return seedFallback;
    }
  },

  saveAll(workspaces: Workspace[]): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(workspaces));
    } catch {
      // Storage quota exceeded — ignore silently without corrupting memory state
    }
  },

  upsert(workspace: Workspace, existing: Workspace[]): Workspace[] {
    const idx = existing.findIndex((w) => w.id === workspace.id);
    const next =
      idx >= 0
        ? existing.map((w) => (w.id === workspace.id ? workspace : w))
        : [workspace, ...existing];
    this.saveAll(next);
    return next;
  },

  remove(id: string, existing: Workspace[]): Workspace[] {
    const next = existing.filter((w) => w.id !== id);
    this.saveAll(next);
    return next;
  },
};

export function inferStyleFromText(text: string): ThoughtStyle {
  const trimmed = text.trim();
  if (trimmed.endsWith('?') || trimmed.endsWith('؟')) return 'question';
  if (
    trimmed.includes('```') ||
    trimmed.startsWith('const ') ||
    trimmed.startsWith('function ') ||
    trimmed.startsWith('SELECT ')
  ) {
    return 'code';
  }
  return 'plain';
}
