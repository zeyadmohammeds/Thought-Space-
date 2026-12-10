import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildExportFilename,
  buildVectorPdfBytes,
  computeExportRegion,
} from './canvas-export';
import { createSeedWorkspaces } from './seed-workspaces';

test('computeExportRegion returns exact world rect for viewport scope and full bounds for full scope', () => {
  const ws = createSeedWorkspaces()[0];
  ws.camera = { x: -200, y: 100, zoom: 2 };
  const vpRegion = computeExportRegion(ws, { width: 1200, height: 800 }, 'viewport');
  assert.deepEqual(vpRegion, { x: 100, y: -50, width: 600, height: 400 });

  const fullRegion = computeExportRegion(ws, { width: 1200, height: 800 }, 'full');
  assert.ok(fullRegion.width > 500);
  assert.ok(fullRegion.height > 300);
});

test('buildVectorPdfBytes produces a valid PDF 1.4 document with vector paths and xref table', () => {
  const ws = createSeedWorkspaces()[0];
  // Add a snapped perfect square stroke to verify geometric vector export
  ws.strokes.push({
    id: 'str_sq',
    color: 'blue',
    size: 2.5,
    createdAt: Date.now(),
    points: [
      [100, 100, 0.5],
      [200, 100, 0.5],
      [200, 200, 0.5],
      [100, 200, 0.5],
    ],
    shape: { kind: 'square', x: 100, y: 100, size: 100 },
  });

  const region = computeExportRegion(ws, { width: 1440, height: 900 }, 'full');
  const bytes = buildVectorPdfBytes(ws, region);
  const text = new TextDecoder('latin1').decode(bytes);

  assert.ok(text.startsWith('%PDF-1.4\n'), 'PDF header present');
  assert.ok(text.includes('xref\n'), 'xref table present');
  assert.ok(text.includes('%%EOF'), 'PDF EOF marker present');
  assert.ok(text.includes(' re\nS'), 'Vector rectangle stroke emitted');
  assert.ok(text.includes(' c\n'), 'Vector cubic Bezier curves emitted for organic connections');
  assert.ok(text.includes('gym & movement'), 'Vector Latin text emitted');
});

test('buildExportFilename builds clean filenames for PNG and PDF', () => {
  assert.equal(
    buildExportFilename('Morning Desk — Life & Craft', 'viewport', 'png'),
    'morning-desk-life-craft-viewport.png'
  );
  assert.equal(
    buildExportFilename('Quiet Software', 'full', 'pdf'),
    'quiet-software-full.pdf'
  );
});
