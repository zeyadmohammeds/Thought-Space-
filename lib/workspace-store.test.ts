import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createBlankWorkspace,
  createHistoryState,
  duplicateWorkspace,
  inferStyleFromText,
  workspaceReducer,
} from './workspace-store';

test('adding, editing, undoing, and redoing thoughts preserves revision history and coordinates', () => {
  let state = createHistoryState(createBlankWorkspace('Test Sheet'));

  state = workspaceReducer(state, {
    type: 'ADD_THOUGHT',
    thought: {
      id: 't1',
      x: 120,
      y: 240,
      text: 'Initial idea',
      style: 'plain',
      inkColor: 'charcoal',
    },
  });
  assert.equal(state.present.thoughts.length, 1);
  assert.equal(state.past.length, 1);

  state = workspaceReducer(state, {
    type: 'UPDATE_THOUGHT',
    id: 't1',
    patch: { text: 'Refined idea' },
  });
  assert.equal(state.present.thoughts[0].text, 'Refined idea');
  assert.equal(state.present.thoughts[0].revisions.length, 2);

  state = workspaceReducer(state, { type: 'UNDO' });
  assert.equal(state.present.thoughts[0].text, 'Initial idea');
  assert.equal(state.future.length, 1);

  state = workspaceReducer(state, { type: 'REDO' });
  assert.equal(state.present.thoughts[0].text, 'Refined idea');
});

test('moving a thought never moves other thoughts', () => {
  let state = createHistoryState(createBlankWorkspace('Spatial Test'));
  state = workspaceReducer(state, {
    type: 'ADD_THOUGHT',
    thought: { id: 'a', x: 50, y: 60, text: 'A', style: 'plain', inkColor: 'blue' },
  });
  state = workspaceReducer(state, {
    type: 'ADD_THOUGHT',
    thought: { id: 'b', x: 400, y: 300, text: 'B', style: 'circled', inkColor: 'charcoal' },
  });

  state = workspaceReducer(state, {
    type: 'MOVE_THOUGHTS',
    positions: { a: { x: 180, y: 190 } },
    recordHistory: true,
  });

  const a = state.present.thoughts.find((t) => t.id === 'a')!;
  const b = state.present.thoughts.find((t) => t.id === 'b')!;
  assert.deepEqual({ x: a.x, y: a.y }, { x: 180, y: 190 });
  assert.deepEqual({ x: b.x, y: b.y }, { x: 400, y: 300 });
});

test('AI suggested thoughts and connections require explicit acceptance or can be discarded cleanly', () => {
  let state = createHistoryState(createBlankWorkspace('AI Consent Test'));
  state = workspaceReducer(state, {
    type: 'ADD_THOUGHT',
    thought: { id: 'src', x: 100, y: 100, text: 'Core idea', style: 'plain', inkColor: 'charcoal' },
  });

  state = workspaceReducer(state, {
    type: 'ADD_AI_THOUGHTS',
    thoughts: [
      {
        id: 'ai1',
        x: 360,
        y: 120,
        text: 'Counter perspective',
        style: 'margin',
        inkColor: 'sienna',
        createdAt: 1,
        updatedAt: 1,
        revisions: [{ text: 'Counter perspective', timestamp: 1 }],
        isAiSuggested: true,
      },
      {
        id: 'ai2',
        x: 360,
        y: 240,
        text: 'Experiment to run',
        style: 'margin',
        inkColor: 'blue',
        createdAt: 2,
        updatedAt: 2,
        revisions: [{ text: 'Experiment to run', timestamp: 2 }],
        isAiSuggested: true,
      },
    ],
    connections: [
      {
        id: 'c1',
        sourceId: 'src',
        targetId: 'ai1',
        label: 'challenges',
        relationshipType: 'contradiction',
        status: 'suggested',
        createdAt: 1,
      },
      {
        id: 'c2',
        sourceId: 'src',
        targetId: 'ai2',
        label: 'tests',
        relationshipType: 'opportunity',
        status: 'suggested',
        createdAt: 2,
      },
    ],
  });

  // Accept ai1, discard ai2
  state = workspaceReducer(state, { type: 'ACCEPT_AI_THOUGHT', id: 'ai1' });
  state = workspaceReducer(state, { type: 'DISCARD_AI_THOUGHT', id: 'ai2' });

  assert.equal(state.present.thoughts.length, 2);
  const kept = state.present.thoughts.find((t) => t.id === 'ai1')!;
  assert.equal(kept.isAiSuggested, false);
  assert.equal(state.present.connections.length, 1);
  assert.equal(state.present.connections[0].status, 'confirmed');
});

test('inferStyleFromText detects questions (English & Arabic) and code snippets', () => {
  assert.equal(inferStyleFromText('What am I missing?'), 'question');
  assert.equal(inferStyleFromText('ما هي الخطوة الأولى؟'), 'question');
  assert.equal(inferStyleFromText('const x = 42;'), 'code');
  assert.equal(inferStyleFromText('Just a clear thought'), 'plain');
});

test('duplicateWorkspace creates an independent copy with a new ID', () => {
  const ws = createBlankWorkspace('Original');
  const copy = duplicateWorkspace(ws);
  assert.notEqual(copy.id, ws.id);
  assert.equal(copy.title, 'Original (Copy)');
});
