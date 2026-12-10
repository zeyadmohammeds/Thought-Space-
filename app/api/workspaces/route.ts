import { NextResponse } from 'next/server';
import { verifyBearerRequest } from '../../../src/lib/auth-server.ts';
import {
  getOrCreateUser,
  listWorkspacesForFirebaseUid,
  upsertWorkspaceForUser,
} from '../../../src/db/workspaces.ts';
import { normalizeWorkspacePayload } from '../../../lib/workspace-sync.ts';
import type { Workspace } from '../../../lib/types.ts';

export async function GET(req: Request) {
  const decoded = await verifyBearerRequest(req);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const user = await getOrCreateUser({
      uid: decoded.uid,
      email: decoded.email ?? `${decoded.uid}@users.local`,
      displayName: decoded.name ?? null,
      photoUrl: decoded.picture ?? null,
    });
    const rows = await listWorkspacesForFirebaseUid(decoded.uid);
    return NextResponse.json({
      user: {
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        photoUrl: user.photoUrl,
      },
      workspaces: rows,
    });
  } catch (error) {
    console.error('GET /api/workspaces error:', error);
    const message =
      error instanceof Error ? error.message : 'Failed to load saved workspaces.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const decoded = await verifyBearerRequest(req);
  if (!decoded) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const user = await getOrCreateUser({
      uid: decoded.uid,
      email: decoded.email ?? `${decoded.uid}@users.local`,
      displayName: decoded.name ?? null,
      photoUrl: decoded.picture ?? null,
    });

    const body = (await req.json()) as {
      workspace?: Partial<Workspace>;
      workspaces?: Partial<Workspace>[];
    };

    const incomingList = Array.isArray(body.workspaces)
      ? body.workspaces
      : body.workspace
      ? [body.workspace]
      : [];

    if (incomingList.length === 0) {
      return NextResponse.json(
        { error: 'At least one workspace payload is required.' },
        { status: 400 }
      );
    }

    const saved: Workspace[] = [];
    for (const raw of incomingList.slice(0, 40)) {
      const clean = normalizeWorkspacePayload(raw);
      if (clean) {
        const upserted = await upsertWorkspaceForUser(user.id, clean);
        saved.push(upserted);
      }
    }

    return NextResponse.json({ workspaces: saved });
  } catch (error) {
    console.error('POST /api/workspaces error:', error);
    const message =
      error instanceof Error ? error.message : 'Failed to save workspaces.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
