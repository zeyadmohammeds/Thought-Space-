import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mergeCloudAndLocalWorkspaces,
  normalizeWorkspacePayload,
} from './workspace-sync';
import { createSeedWorkspaces } from './seed-workspaces';

test('normalizeWorkspacePayload sanitizes bounds, texture, and defaults safely', () => {
  assert.equal(normalizeWorkspacePayload({}), null);

  const normalized = normalizeWorkspacePayload({
    id: 'ws_custom',
    title: '  Studio Notes  ',
    paperTexture: 'invalid' as unknown as 'blank',
    camera: { x: 40, y: -20, zoom: 99 },
    thoughts: [],
  });

  assert.ok(normalized);
  assert.equal(normalized.title, 'Studio Notes');
  assert.equal(normalized.paperTexture, 'blank');
  assert.equal(normalized.camera.zoom, 2.5);
});

test('mergeCloudAndLocalWorkspaces keeps newest version per ID and sorts by updatedAt desc', () => {
  const [wsA, wsB] = createSeedWorkspaces();
  const olderA = { ...wsA, title: 'Older A', updatedAt: 1000 };
  const newerA = { ...wsA, title: 'Newer A', updatedAt: 2000 };
  const localOnlyB = { ...wsB, title: 'Local B', updatedAt: 1500 };

  const merged = mergeCloudAndLocalWorkspaces([newerA], [olderA, localOnlyB]);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].title, 'Newer A');
  assert.equal(merged[1].title, 'Local B');
});
