import { and, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { users, workspaces } from './schema.ts';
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
} from '../../lib/types.ts';

export async function getOrCreateUser(params: {
  uid: string;
  email: string;
  displayName?: string | null;
  photoUrl?: string | null;
}) {
  try {
    const result = await db
      .insert(users)
      .values({
        uid: params.uid,
        email: params.email,
        displayName: params.displayName ?? null,
        photoUrl: params.photoUrl ?? null,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: params.email,
          displayName: params.displayName ?? null,
          photoUrl: params.photoUrl ?? null,
          updatedAt: new Date(),
        },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

function rowToWorkspace(row: typeof workspaces.$inferSelect): Workspace {
  return {
    id: row.workspaceKey,
    title: row.title,
    subtitle: row.subtitle ?? undefined,
    paperTexture: (row.paperTexture as PaperTexture) || 'blank',
    camera: row.cameraJson as Camera,
    thoughts: (row.thoughtsJson as Thought[]) ?? [],
    connections: (row.connectionsJson as Connection[]) ?? [],
    strokes: (row.strokesJson as InkStroke[]) ?? [],
    groups: (row.groupsJson as LooseGroup[]) ?? [],
    activity: (row.historyJson as ActivityEntry[]) ?? [],
    chatHistory: (row.chatHistoryJson as ChatMessage[]) ?? [],
    createdAt: Number(row.createdAtMs),
    updatedAt: Number(row.updatedAtMs),
  };
}

export async function listWorkspacesForFirebaseUid(uid: string): Promise<Workspace[]> {
  try {
    const rows = await db
      .select({ workspace: workspaces })
      .from(workspaces)
      .innerJoin(users, eq(workspaces.userId, users.id))
      .where(eq(users.uid, uid))
      .orderBy(desc(workspaces.updatedAtMs));

    return rows.map((r) => rowToWorkspace(r.workspace));
  } catch (error) {
    console.error('Failed to list user workspaces:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function upsertWorkspaceForUser(
  userId: number,
  ws: Workspace
): Promise<Workspace> {
  try {
    const result = await db
      .insert(workspaces)
      .values({
        workspaceKey: ws.id,
        userId,
        title: ws.title,
        subtitle: ws.subtitle ?? null,
        paperTexture: ws.paperTexture,
        cameraJson: ws.camera,
        thoughtsJson: ws.thoughts,
        connectionsJson: ws.connections,
        strokesJson: ws.strokes,
        groupsJson: ws.groups,
        historyJson: ws.activity,
        chatHistoryJson: ws.chatHistory,
        thoughtCount: ws.thoughts.length,
        connectionCount: ws.connections.length,
        createdAtMs: ws.createdAt,
        updatedAtMs: ws.updatedAt,
      })
      .onConflictDoUpdate({
        target: [workspaces.userId, workspaces.workspaceKey],
        set: {
          title: ws.title,
          subtitle: ws.subtitle ?? null,
          paperTexture: ws.paperTexture,
          cameraJson: ws.camera,
          thoughtsJson: ws.thoughts,
          connectionsJson: ws.connections,
          strokesJson: ws.strokes,
          groupsJson: ws.groups,
          historyJson: ws.activity,
          chatHistoryJson: ws.chatHistory,
          thoughtCount: ws.thoughts.length,
          connectionCount: ws.connections.length,
          updatedAtMs: ws.updatedAt,
        },
      })
      .returning();

    return rowToWorkspace(result[0]);
  } catch (error) {
    console.error('Failed to upsert workspace:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function deleteWorkspaceForUser(
  userId: number,
  workspaceKey: string
): Promise<void> {
  try {
    await db
      .delete(workspaces)
      .where(
        and(
          eq(workspaces.userId, userId),
          eq(workspaces.workspaceKey, workspaceKey)
        )
      );
  } catch (error) {
    console.error('Failed to delete workspace:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}
