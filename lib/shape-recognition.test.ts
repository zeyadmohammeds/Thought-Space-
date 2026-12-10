import test from 'node:test';
import assert from 'node:assert/strict';
import { recognizeHeldShape } from './shape-recognition';

test('recognizeHeldShape snaps a wobbly horizontal stroke to a perfectly flat straight line', () => {
  const wobblyLine: [number, number, number][] = [];
  for (let i = 0; i <= 24; i++) {
    const x = 100 + i * 10;
    const y = 200 + Math.sin(i * 0.9) * 5; // hand wobble
    wobblyLine.push([x, y, 0.5]);
  }
  const result = recognizeHeldShape(wobblyLine);
  assert.ok(result !== null);
  assert.equal(result.shape.kind, 'line');
  if (result.shape.kind === 'line') {
    assert.equal(result.shape.y1, result.shape.y2); // snapped flat
    assert.ok(Math.abs(result.shape.x2 - result.shape.x1) > 200);
  }
});

test('recognizeHeldShape snaps a hand-drawn circle to a perfect circle', () => {
  const circlePts: [number, number, number][] = [];
  const cx = 300;
  const cy = 240;
  const r = 80;
  for (let i = 0; i <= 40; i++) {
    const angle = (i / 40) * Math.PI * 2;
    const jitter = Math.sin(i * 2.1) * 4;
    circlePts.push([
      cx + Math.cos(angle) * (r + jitter),
      cy + Math.sin(angle) * (r - jitter * 0.5),
      0.5,
    ]);
  }
  const result = recognizeHeldShape(circlePts);
  assert.ok(result !== null);
  assert.equal(result.shape.kind, 'circle');
  if (result.shape.kind === 'circle') {
    assert.ok(Math.abs(result.shape.cx - cx) < 10);
    assert.ok(Math.abs(result.shape.cy - cy) < 10);
    assert.ok(Math.abs(result.shape.r - r) < 12);
  }
});

test('recognizeHeldShape snaps a hand-drawn square to a right-angled perfect square', () => {
  const squarePts: [number, number, number][] = [];
  const addEdge = (x1: number, y1: number, x2: number, y2: number) => {
    for (let i = 0; i < 12; i++) {
      const t = i / 12;
      const wobble = Math.sin(i * 1.4) * 3;
      squarePts.push([x1 + (x2 - x1) * t + wobble, y1 + (y2 - y1) * t - wobble, 0.5]);
    }
  };
  addEdge(100, 100, 260, 100);
  addEdge(260, 100, 260, 255);
  addEdge(260, 255, 100, 255);
  addEdge(100, 255, 100, 102);
  const result = recognizeHeldShape(squarePts);
  assert.ok(result !== null);
  assert.equal(result.shape.kind, 'square');
  if (result.shape.kind === 'square') {
    assert.ok(Math.abs(result.shape.size - 160) < 14);
  }
});

test('recognizeHeldShape snaps an elongated box to a crisp rectangle', () => {
  const rectPts: [number, number, number][] = [];
  const addEdge = (x1: number, y1: number, x2: number, y2: number) => {
    for (let i = 0; i < 12; i++) {
      const t = i / 12;
      rectPts.push([x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, 0.5]);
    }
  };
  addEdge(50, 80, 350, 80);
  addEdge(350, 80, 350, 180);
  addEdge(350, 180, 50, 180);
  addEdge(50, 180, 50, 80);
  const result = recognizeHeldShape(rectPts);
  assert.ok(result !== null);
  assert.equal(result.shape.kind, 'rectangle');
  if (result.shape.kind === 'rectangle') {
    assert.ok(result.shape.width > result.shape.height * 2);
  }
});

test('recognizeHeldShape snaps a 3-sided closed stroke to a triangle', () => {
  const triPts: [number, number, number][] = [];
  const addEdge = (x1: number, y1: number, x2: number, y2: number) => {
    for (let i = 0; i < 14; i++) {
      const t = i / 14;
      triPts.push([x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, 0.5]);
    }
  };
  addEdge(200, 60, 340, 260);
  addEdge(340, 260, 60, 260);
  addEdge(60, 260, 200, 62);
  const result = recognizeHeldShape(triPts);
  assert.ok(result !== null);
  assert.equal(result.shape.kind, 'triangle');
  if (result.shape.kind === 'triangle') {
    assert.equal(result.shape.vertices.length, 3);
  }
});
