import type {
  ActivityEntry,
  Camera,
  ChatMessage,
  Connection,
  InkStroke,
  LooseGroup,
  PaperTexture,
  Thought,
  Workspace,
} from './types';

const VALID_TEXTURES: PaperTexture[] = ['blank', 'dots', 'ruled', 'grid'];

export function normalizeWorkspacePayload(raw: Partial<Workspace>): Workspace | null {
  if (!raw || typeof raw.id !== 'string' || !raw.id.trim()) {
    return null;
  }

  const now = Date.now();
  const title =
    typeof raw.title === 'string' && raw.title.trim().length > 0
      ? raw.title.trim().slice(0, 140)
      : 'Untitled Sheet';

  const paperTexture: PaperTexture = VALID_TEXTURES.includes(
    raw.paperTexture as PaperTexture
  )
    ? (raw.paperTexture as PaperTexture)
    : 'blank';

  const cam = raw.camera as Partial<Camera> | undefined;
  const camera: Camera = {
    x: typeof cam?.x === 'number' && Number.isFinite(cam.x) ? cam.x : 0,
    y: typeof cam?.y === 'number' && Number.isFinite(cam.y) ? cam.y : 0,
    zoom:
      typeof cam?.zoom === 'number' && Number.isFinite(cam.zoom)
        ? Math.min(2.5, Math.max(0.25, cam.zoom))
        : 1,
  };

  return {
    id: raw.id.trim().slice(0, 100),
    title,
    subtitle:
      typeof raw.subtitle === 'string' && raw.subtitle.trim().length > 0
        ? raw.subtitle.trim().slice(0, 240)
        : undefined,
    paperTexture,
    camera,
    thoughts: Array.isArray(raw.thoughts) ? (raw.thoughts as Thought[]) : [],
    connections: Array.isArray(raw.connections) ? (raw.connections as Connection[]) : [],
    strokes: Array.isArray(raw.strokes) ? (raw.strokes as InkStroke[]) : [],
    groups: Array.isArray(raw.groups) ? (raw.groups as LooseGroup[]) : [],
    activity: Array.isArray(raw.activity)
      ? (raw.activity as ActivityEntry[]).slice(0, 120)
      : [],
    chatHistory: Array.isArray(raw.chatHistory)
      ? (raw.chatHistory as ChatMessage[]).slice(-40)
      : [],
    createdAt:
      typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt)
        ? raw.createdAt
        : now,
    updatedAt:
      typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt)
        ? raw.updatedAt
        : now,
  };
}

/**
 * Merges remote cloud workspaces with local workspaces deterministically,
 * preferring the newest `updatedAt` timestamp per workspace ID.
 */
export function mergeCloudAndLocalWorkspaces(
  remote: Workspace[],
  local: Workspace[]
): Workspace[] {
  const byId = new Map<string, Workspace>();
  for (const ws of local) {
    byId.set(ws.id, ws);
  }
  for (const ws of remote) {
    const existing = byId.get(ws.id);
    if (!existing || ws.updatedAt >= existing.updatedAt) {
      byId.set(ws.id, ws);
    }
  }
  return Array.from(byId.values()).sort((a, b) => b.updatedAt - a.updatedAt);
}
