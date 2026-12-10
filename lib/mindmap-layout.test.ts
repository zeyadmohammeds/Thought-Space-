import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  clampThoughtScale,
  computeCornerResizeScale,
  computePinchThoughtScale,
  estimateThoughtRect,
  MAX_THOUGHT_SCALE,
  MIN_THOUGHT_SCALE,
  rectsIntersect,
} from './canvas-math';
import { buildCanvasPlanLayout } from './mindmap-layout';
import {
  createBlankWorkspace,
  createHistoryState,
  workspaceReducer,
} from './workspace-store';
import type { Thought } from './types';

describe('resize math and AI direct mind-map layout', () => {
  it('computes corner-drag and two-finger pinch scaling within safe bounds', () => {
    assert.equal(clampThoughtScale(0.1), MIN_THOUGHT_SCALE);
    assert.equal(clampThoughtScale(10), MAX_THOUGHT_SCALE);

    const grown = computeCornerResizeScale(200, 100, 100, 50, 1);
    assert.ok(grown > 1.4 && grown <= 1.6, `expected ~1.5x growth, got ${grown}`);

    const shrunk = computeCornerResizeScale(200, 100, -160, -80, 1);
    assert.equal(shrunk, MIN_THOUGHT_SCALE);

    const pinchedUp = computePinchThoughtScale(1, 100, 180);
    assert.equal(pinchedUp, 1.8);

    const pinchedDown = computePinchThoughtScale(1, 200, 40);
    assert.equal(pinchedDown, MIN_THOUGHT_SCALE);
  });

  it('scales estimated thought bounding rects proportionally with thought.scale', () => {
    const base: Thought = {
      id: 't1',
      x: 100,
      y: 120,
      text: 'Spatial note',
      style: 'plain',
      inkColor: 'charcoal',
      createdAt: 1,
      updatedAt: 1,
      revisions: [],
    };
    const r1 = estimateThoughtRect(base);
    const r2 = estimateThoughtRect({ ...base, scale: 2 });
    assert.ok(Math.abs(r2.width - r1.width * 2) <= 2);
    assert.ok(Math.abs(r2.height - r1.height * 2) <= 2);
  });

  it('builds a non-overlapping radial mind map with connected branches and children', () => {
    const existing: Thought[] = [
      {
        id: 'existing_1',
        x: 100,
        y: 100,
        text: 'Existing anchor note',
        style: 'circled',
        inkColor: 'blue',
        createdAt: 1,
        updatedAt: 1,
        revisions: [],
      },
    ];

    const built = buildCanvasPlanLayout(
      {
        kind: 'mind_map',
        title: 'Coffee Roastery Launch',
        centerNode: { text: 'Coffee Roastery', style: 'circled', inkColor: 'blue' },
        branches: [
          {
            text: 'Sourcing Beans',
            relationLabel: 'supply',
            children: [{ text: 'Direct trade farms' }, { text: 'Sample roasting' }],
          },
          {
            text: 'Brand & Packaging',
            relationLabel: 'identity',
            children: [{ text: 'Compostable bags' }, { text: 'Tasting notes cards' }],
          },
          {
            text: 'Direct Sales',
            relationLabel: 'channels',
            children: [{ text: 'Subscription box' }, { text: 'Local cafes' }],
          },
        ],
      },
      { x: 140, y: 120 },
      existing
    );

    assert.equal(built.thoughts.length, 10);
    assert.equal(built.connections.length, 9);
    assert.ok(built.bounds !== null);

    const existingRect = estimateThoughtRect(existing[0]);
    for (const node of built.thoughts) {
      assert.equal(
        rectsIntersect(existingRect, estimateThoughtRect(node)),
        false,
        `AI node "${node.text}" overlapped existing thought`
      );
    }
  });

  it('applies AI canvas plan atomically in workspaceReducer and supports single-step undo', () => {
    const ws = createBlankWorkspace('Test Sheet');
    const history = createHistoryState(ws);
    const built = buildCanvasPlanLayout(
      {
        kind: 'mind_map',
        title: 'Study Plan',
        centerNode: { text: 'AI Study Plan' },
        branches: [{ text: 'Foundations' }, { text: 'Projects' }],
      },
      { x: 300, y: 300 },
      ws.thoughts
    );

    const afterApply = workspaceReducer(history, {
      type: 'APPLY_AI_CANVAS_PLAN',
      thoughts: built.thoughts,
      connections: built.connections,
      summary: 'AI Study Plan',
    });
    assert.equal(afterApply.present.thoughts.length, 3);
    assert.equal(afterApply.present.connections.length, 2);

    const afterUndo = workspaceReducer(afterApply, { type: 'UNDO' });
    assert.equal(afterUndo.present.thoughts.length, 0);
    assert.equal(afterUndo.present.connections.length, 0);
  });
});
