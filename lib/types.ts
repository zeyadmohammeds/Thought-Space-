export type ThoughtStyle =
  | 'plain'
  | 'handwritten'
  | 'circled'
  | 'underlined'
  | 'margin'
  | 'question'
  | 'heading'
  | 'code'
  | 'image';

export type InkColor = 'charcoal' | 'blue' | 'sienna' | 'forest' | 'graphite';

export type PaperTexture = 'blank' | 'dots' | 'ruled' | 'grid';

export type ToolMode = 'select' | 'write' | 'draw' | 'erase' | 'connect';

export type SnappedShape =
  | { kind: 'line'; x1: number; y1: number; x2: number; y2: number }
  | { kind: 'circle'; cx: number; cy: number; r: number }
  | { kind: 'ellipse'; cx: number; cy: number; rx: number; ry: number }
  | { kind: 'square'; x: number; y: number; size: number }
  | { kind: 'rectangle'; x: number; y: number; width: number; height: number }
  | { kind: 'triangle'; vertices: Point[] }
  | { kind: 'polygon'; vertices: Point[] };

export type RelationshipType =
  | 'semantic'
  | 'shared_concept'
  | 'dependency'
  | 'contradiction'
  | 'opportunity'
  | 'question'
  | 'manual';

export type ExpandMode =
  | 'expand'
  | 'alternatives'
  | 'perspectives'
  | 'missing'
  | 'questions'
  | 'experiments'
  | 'applications'
  | 'challenge'
  | 'action_plan';

export interface Camera {
  x: number;
  y: number;
  zoom: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ThoughtRevision {
  text: string;
  timestamp: number;
}

export interface Thought {
  id: string;
  x: number;
  y: number;
  width?: number;
  text: string;
  style: ThoughtStyle;
  inkColor: InkColor;
  rotation?: number;
  createdAt: number;
  updatedAt: number;
  url?: string;
  imageDataUrl?: string;
  revisions: ThoughtRevision[];
  isAiSuggested?: boolean;
  aiRationale?: string;
  sourceThoughtId?: string;
  embedding?: number[];
}

export interface Connection {
  id: string;
  sourceId: string;
  targetId: string;
  label: string;
  explanation?: string;
  relationshipType: RelationshipType;
  confidence?: number;
  status: 'confirmed' | 'suggested';
  inkColor?: InkColor;
  createdAt: number;
}

export interface InkStroke {
  id: string;
  /** [x, y, pressure] in world coordinates */
  points: [number, number, number][];
  color: InkColor;
  size: number;
  createdAt: number;
  /** Present when the user held the pen still to snap into a clean geometric shape */
  shape?: SnappedShape;
}

export interface LooseGroup {
  id: string;
  label: string;
  thoughtIds: string[];
  inkColor: InkColor;
  createdAt: number;
}

export interface ActivityEntry {
  id: string;
  timestamp: number;
  kind:
    | 'thought_created'
    | 'thought_edited'
    | 'connection_added'
    | 'ai_accepted'
    | 'group_created'
    | 'sketch_added';
  summary: string;
  targetId?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: number;
  pinCandidates?: { text: string; style: ThoughtStyle }[];
}

export interface WorkspaceSnapshot {
  thoughts: Thought[];
  connections: Connection[];
  strokes: InkStroke[];
  groups: LooseGroup[];
}

export interface Workspace extends WorkspaceSnapshot {
  id: string;
  title: string;
  subtitle?: string;
  createdAt: number;
  updatedAt: number;
  paperTexture: PaperTexture;
  camera: Camera;
  activity: ActivityEntry[];
  chatHistory: ChatMessage[];
}

export interface CrossCanvasMatch {
  workspaceId: string;
  workspaceTitle: string;
  thoughtId: string;
  text: string;
  score: number;
  mode: 'semantic' | 'keyword';
}

export const INK_HEX: Record<InkColor, string> = {
  charcoal: '#1F232B',
  blue: '#274878',
  sienna: '#A64B2A',
  forest: '#2E5A44',
  graphite: '#5B574F',
};

export const INK_LABELS: Record<InkColor, string> = {
  charcoal: 'Charcoal Ink',
  blue: 'Fountain Blue',
  sienna: 'Margin Sienna',
  forest: 'Pine Ink',
  graphite: 'Pencil Graphite',
};
