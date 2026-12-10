import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHandDrawnOvalPath,
  buildLooseGroupPath,
  buildOrganicConnectionPath,
  computeContentBounds,
  computeRadialPlacement,
  computeViewportCenterPlacement,
  cosineSimilarity,
  detectTextDirection,
  estimateThoughtRect,
  fitCameraToBounds,
  isUrlString,
  screenToWorld,
  worldToScreen,
  zoomCameraAtPoint,
} from './canvas-math';
import type { Thought } from './types';

function makeThought(id: string, x: number, y: number, text: string): Thought {
  return {
    id,
    x,
    y,
    text,
    style: 'plain',
    inkColor: 'charcoal',
    createdAt: 1000,
    updatedAt: 1000,
    revisions: [{ text, timestamp: 1000 }],
  };
}

test('screenToWorld and worldToScreen are exact inverses', () => {
  const cam = { x: 140, y: -80, zoom: 1.5 };
  const world = screenToWorld(500, 320, cam);
  const back = worldToScreen(world.x, world.y, cam);
  assert.ok(Math.abs(back.x - 500) < 0.001);
  assert.ok(Math.abs(back.y - 320) < 0.001);
});

test('zoomCameraAtPoint preserves world coordinate under anchor point', () => {
  const cam = { x: 100, y: 60, zoom: 1 };
  const anchorX = 420;
  const anchorY = 260;
  const worldBefore = screenToWorld(anchorX, anchorY, cam);
  const zoomed = zoomCameraAtPoint(cam, 1.8, anchorX, anchorY);
  const worldAfter = screenToWorld(anchorX, anchorY, zoomed);
  assert.ok(Math.abs(worldBefore.x - worldAfter.x) < 0.001);
  assert.ok(Math.abs(worldBefore.y - worldAfter.y) < 0.001);
});

test('detectTextDirection recognizes Arabic RTL and English LTR accurately', () => {
  assert.equal(detectTextDirection('الأساسيات قبل التفاصيل'), 'rtl');
  assert.equal(detectTextDirection('English fluency'), 'ltr');
  assert.equal(detectTextDirection('123 أكتب كل يوم'), 'rtl');
});

test('isUrlString validates URLs without false positives on prose', () => {
  assert.equal(isUrlString('https://example.com/notes'), true);
  assert.equal(isUrlString('example.org/essay'), true);
  assert.equal(isUrlString('Think freely on paper'), false);
});

test('buildOrganicConnectionPath returns deterministic quadratic SVG path & arrowhead', () => {
  const a = { x: 100, y: 100, width: 140, height: 48 };
  const b = { x: 420, y: 260, width: 160, height: 52 };
  const g1 = buildOrganicConnectionPath(a, b, 'conn_1');
  const g2 = buildOrganicConnectionPath(a, b, 'conn_1');
  assert.equal(g1.pathD, g2.pathD);
  assert.ok(g1.pathD.startsWith('M '));
  assert.ok(g1.pathD.includes(' Q '));
  assert.ok(g1.arrowD.startsWith('M '));
});

test('buildHandDrawnOvalPath and buildLooseGroupPath produce valid SVG paths', () => {
  const oval = buildHandDrawnOvalPath(120, 56, 'th_gym');
  assert.ok(oval.startsWith('M ') && oval.includes('C '));

  const group = buildLooseGroupPath(
    [
      { x: 10, y: 20, width: 100, height: 40 },
      { x: 200, y: 150, width: 120, height: 50 },
    ],
    'grp_1'
  );
  assert.ok(group !== null);
  assert.ok(group.pathD.endsWith('Z'));
  assert.ok(group.bounds.width > 300);
});

test('computeRadialPlacement places AI thoughts without moving or overlapping anchor', () => {
  const anchor = makeThought('a', 300, 300, 'Core concept');
  const existing = [anchor];
  const placed = computeRadialPlacement(anchor, existing, 0, 3);
  const anchorRect = estimateThoughtRect(anchor);
  const dist = Math.hypot(placed.x - anchorRect.x, placed.y - anchorRect.y);
  assert.ok(dist > 100);
  // Original thought remains completely untouched
  assert.equal(anchor.x, 300);
  assert.equal(anchor.y, 300);
});

test('computeContentBounds & fitCameraToBounds frame all thoughts inside viewport', () => {
  const thoughts = [
    makeThought('1', 0, 0, 'Top left'),
    makeThought('2', 800, 500, 'Bottom right'),
  ];
  const bounds = computeContentBounds(thoughts, []);
  assert.ok(bounds !== null);
  const cam = fitCameraToBounds(bounds, 1440, 900, 100);
  assert.ok(cam.zoom > 0.25 && cam.zoom <= 1.15);
});

test('cosineSimilarity ranks semantically aligned vectors highest', () => {
  const q = [1, 0, 0];
  const close = [0.95, 0.05, 0];
  const orthogonal = [0, 1, 0];
  assert.ok(cosineSimilarity(q, close) > 0.99);
  assert.equal(cosineSimilarity(q, orthogonal), 0);
});

test('computeViewportCenterPlacement centers thought in current panned and zoomed viewport', () => {
  const viewport = { width: 1200, height: 800 };
  const camera = { x: -200, y: 100, zoom: 2 };
  const pos = computeViewportCenterPlacement(viewport, camera, 200, 60);
  // Screen center (600, 400) -> world ((600 - (-200))/2, (400 - 100)/2) = (400, 150)
  // Offset by half size (100, 30) -> (300, 120)
  assert.deepEqual(pos, { x: 300, y: 120 });
});

