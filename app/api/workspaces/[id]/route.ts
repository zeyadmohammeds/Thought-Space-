import { NextResponse } from 'next/server';
import { verifyBearerRequest } from '../../../../src/lib/auth-server.ts';
import {
  deleteWorkspaceForUser,
  getOrCreateUser,
  upsertWorkspaceForUser,
} from '../../../../src/db/workspaces.ts';
import { normalizeWorkspacePayload } from '../../../../lib/workspace-sync.ts';
import type { Workspace } from '../../../../lib/types.ts';

export async function PUT(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const decoded = await verifyBearerRequest(req);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const user = await getOrCreateUser({
      uid: decoded.uid,
      email: decoded.email ?? `${decoded.uid}@users.local`,
      displayName: decoded.name ?? null,
      photoUrl: decoded.picture ?? null,
    });

    const body = (await req.json()) as { workspace?: Partial<Workspace> };
    const clean = normalizeWorkspacePayload({
      ...(body.workspace ?? {}),
      id,
    });
    if (!clean) {
      return NextResponse.json({ error: 'Invalid workspace payload.' }, { status: 400 });
    }

    const saved = await upsertWorkspaceForUser(user.id, clean);
    return NextResponse.json({ workspace: saved });
  } catch (error) {
    console.error('PUT /api/workspaces/[id] error:', error);
    const message =
      error instanceof Error ? error.message : 'Failed to save workspace.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const decoded = await verifyBearerRequest(req);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const user = await getOrCreateUser({
      uid: decoded.uid,
      email: decoded.email ?? `${decoded.uid}@users.local`,
      displayName: decoded.name ?? null,
      photoUrl: decoded.picture ?? null,
    });

    await deleteWorkspaceForUser(user.id, id);
    return NextResponse.json({ deleted: true, id });
  } catch (error) {
    console.error('DELETE /api/workspaces/[id] error:', error);
    const message =
      error instanceof Error ? error.message : 'Failed to delete workspace.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
