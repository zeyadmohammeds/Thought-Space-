'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import {
  clampThoughtScale,
  computeContentBounds,
  computeCornerResizeScale,
  computePinchThoughtScale,
  computeViewportCenterPlacement,
  detectTextDirection,
  distancePointToStroke,
  estimateThoughtRect,
  fitCameraToBounds,
  normalizeSelectionRect,
  rectsIntersect,
  screenToWorld,
  zoomCameraAtPoint,
} from '@/lib/canvas-math';
import { recognizeHeldShape } from '@/lib/shape-recognition';
import {
  buildExportFilename,
  renderWorkspaceToPngBlob,
  renderWorkspaceToVectorPdfBlob,
  triggerBlobDownload,
  type ExportFormat,
  type ExportScope,
} from '@/lib/canvas-export';
import { useVoiceCapture } from '@/hooks/use-voice-capture';
import {
  createId,
  inferStyleFromText,
  type WorkspaceAction,
} from '@/lib/workspace-store';
import {
  INK_HEX,
  type Camera,
  type ExpandMode,
  type InkColor,
  type InkStroke,
  type Point,
  type Rect,
  type Thought,
  type ToolMode,
  type Workspace,
} from '@/lib/types';
import { ThoughtItem, type ResizeCorner } from './ThoughtItem';
import { InkCanvasLayer } from './InkCanvasLayer';
import { FloatingToolbar } from './FloatingToolbar';
import { ContextualMenu } from './ContextualMenu';
import { Minimap } from './Minimap';
import { DriveFileEditorModal } from './DriveFileEditorModal';
import type { AccountSummary } from './EntryDesk';
import { classifyDriveMimeType } from '@/lib/drive-files';
import { openGoogleDrivePicker } from '@/lib/google-picker';
import { ensureWorkspaceAccessToken } from '@/src/lib/firebase';

const INK_SHORTCUT_COLORS: InkColor[] = [
  'charcoal',
  'blue',
  'sienna',
  'forest',
  'graphite',
];

const HOLD_SNAP_DELAY_MS = 420;
const HOLD_STILL_RADIUS_PX = 8;

interface InfiniteCanvasProps {
  workspace: Workspace;
  canUndo: boolean;
  canRedo: boolean;
  dispatch: React.Dispatch<WorkspaceAction>;
  searchHighlightIds: Set<string>;
  searchFilterActive: boolean;
  searchScores: Record<string, number>;
  focusThoughtId: string | null;
  onSetFocusThoughtId: (id: string | null) => void;
  aiBusyAction: string | null;
  onFindConnections: (thought: Thought) => void;
  onExpandThoughts: (thoughts: Thought[], mode: ExpandMode) => void;
  onOpenAskPanel: (selectedIds: string[]) => void;
  onInspectHistory: (thoughtId: string) => void;
  onFocusSearch: () => void;
  onOpenShortcuts: () => void;
  onCyclePaperTexture: () => void;
  onOpenTimeline: () => void;
  account?: AccountSummary | null;
  authBusy?: boolean;
  onSignIn?: () => void;
  onSignOut?: () => void;
  onExportNotice?: (notice: { tone: 'info' | 'error'; text: string }) => void;
  onRegisterCanvasHandle?: (handle: {
    fitAll: () => void;
    focusBounds: (bounds: Rect, rightInsetPx?: number) => void;
    jumpToThought: (thoughtId: string) => void;
    startQuickCapture: () => void;
  }) => void;
}

export function InfiniteCanvas({
  workspace,
  canUndo,
  canRedo,
  dispatch,
  searchHighlightIds,
  searchFilterActive,
  searchScores,
  focusThoughtId,
  onSetFocusThoughtId,
  aiBusyAction,
  onFindConnections,
  onExpandThoughts,
  onOpenAskPanel,
  onInspectHistory,
  onFocusSearch,
  onOpenShortcuts,
  onCyclePaperTexture,
  onOpenTimeline,
  account = null,
  authBusy = false,
  onSignIn,
  onSignOut,
  onExportNotice,
  onRegisterCanvasHandle,
}: InfiniteCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ width: 1440, height: 900 });
  const [tool, setTool] = useState<ToolMode>('select');
  const [inkColor, setInkColor] = useState<InkColor>('charcoal');
  const [penSize, setPenSize] = useState<number>(2.5);
  const [writeHandwriting, setWriteHandwriting] = useState<boolean>(false);
  const [spacePressed, setSpacePressed] = useState(false);

  const [exportOpen, setExportOpen] = useState(false);
  const [exportBusy, setExportBusy] = useState<ExportFormat | null>(null);
  const [imageStudioOpen, setImageStudioOpen] = useState(false);
  const [imageGenerating, setImageGenerating] = useState(false);
  const [imageGenError, setImageGenError] = useState<string | null>(null);
  const [driveMenuOpen, setDriveMenuOpen] = useState(false);
  const [driveLoading, setDriveLoading] = useState(false);
  const [editingFileThoughtId, setEditingFileThoughtId] = useState<string | null>(null);
  const [snapToast, setSnapToast] = useState<string | null>(null);

  const [selectedThoughtIds, setSelectedThoughtIds] = useState<string[]>([]);
  const [selectedConnectionId, setSelectedConnectionId] = useState<string | null>(null);
  const [editingThoughtId, setEditingThoughtId] = useState<string | null>(null);
  const [thoughtSizes, setThoughtSizes] = useState<
    Record<string, { w: number; h: number }>
  >({});

  const handleMeasureThought = useCallback((id: string, w: number, h: number) => {
    setThoughtSizes((prev) => {
      const curr = prev[id];
      if (curr && Math.abs(curr.w - w) < 1 && Math.abs(curr.h - h) < 1) {
        return prev;
      }
      return { ...prev, [id]: { w, h } };
    });
  }, []);

  // Instant inline writer state (click anywhere -> type immediately)
  const [quickDraft, setQuickDraft] = useState<{
    x: number;
    y: number;
    text: string;
    openedAt: number;
  } | null>(null);
  const quickInputRef = useRef<HTMLTextAreaElement>(null);

  // Freehand drawing live stroke + hold-to-snap geometric correction refs
  const [activeStroke, setActiveStroke] = useState<InkStroke | null>(null);
  const activeStrokeRef = useRef<InkStroke | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const holdAnchorScreenRef = useRef<Point | null>(null);
  const snappedLockRef = useRef(false);

  const clearHoldTimer = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }, []);

  // Auto-hide quiet shape-snap feedback
  useEffect(() => {
    if (!snapToast) return;
    const t = window.setTimeout(() => setSnapToast(null), 2200);
    return () => window.clearTimeout(t);
  }, [snapToast]);

  // Organic connect mode
  const [connectSourceId, setConnectSourceId] = useState<string | null>(null);
  const [connectPreview, setConnectPreview] = useState<{ from: Point; to: Point } | null>(null);

  // Marquee multi-selection (Shift + drag on empty paper)
  const [marquee, setMarquee] = useState<{ start: Point; end: Point } | null>(null);

  // Refs for smooth pointer gestures (mouse + multi-touch pinch/pan + corner/pinch resize)
  const [resizingThoughtId, setResizingThoughtId] = useState<string | null>(null);
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pointerTargetThoughtRef = useRef<Map<number, string>>(new Map());
  const pinchStateRef = useRef<{
    initialDist: number;
    initialZoom: number;
    lastMidX: number;
    lastMidY: number;
  } | null>(null);

  const pinchThoughtRef = useRef<{
    thoughtId: string;
    initialDist: number;
    initialScale: number;
    currentScale: number;
    changed: boolean;
  } | null>(null);

  const resizeThoughtRef = useRef<{
    pointerId: number;
    thoughtId: string;
    corner: ResizeCorner;
    startWorld: Point;
    initialScale: number;
    baseWidth: number;
    baseHeight: number;
    currentScale: number;
    changed: boolean;
  } | null>(null);

  const panStateRef = useRef<{
    pointerId: number;
    startScreenX: number;
    startScreenY: number;
    initialCam: Camera;
  } | null>(null);

  const dragThoughtRef = useRef<{
    pointerId: number;
    startWorld: Point;
    initialPositions: Record<string, Point>;
    moved: boolean;
  } | null>(null);

  const erasingRef = useRef(false);

  const camera = workspace.camera;

  // Measure container viewport
  useEffect(() => {
    const update = () => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      setViewport({ width: rect.width, height: rect.height });
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  useEffect(() => {
    return () => clearHoldTimer();
  }, [clearHoldTimer]);

  const quickDraftOpenedAt = quickDraft?.openedAt ?? null;

  // Focus inline writer reliably on the next animation frame so pointerup never steals focus
  useEffect(() => {
    if (quickDraftOpenedAt === null) return;
    const raf = window.requestAnimationFrame(() => {
      quickInputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [quickDraftOpenedAt]);

  const focusBounds = useCallback(
    (bounds: Rect, rightInsetPx = 0) => {
      const effectiveWidth = Math.max(320, viewport.width - rightInsetPx);
      const nextCam = fitCameraToBounds(
        bounds,
        effectiveWidth,
        viewport.height,
        viewport.width < 640 ? 54 : 100
      );
      dispatch({ type: 'SET_CAMERA', camera: nextCam });
    },
    [viewport, dispatch]
  );

  const fitAll = useCallback(() => {
    const bounds = computeContentBounds(workspace.thoughts, workspace.strokes);
    if (!bounds) {
      dispatch({ type: 'SET_CAMERA', camera: { x: 100, y: 80, zoom: 1 } });
      return;
    }
    focusBounds(bounds);
  }, [workspace.thoughts, workspace.strokes, focusBounds, dispatch]);

  const jumpToWorld = useCallback(
    (worldX: number, worldY: number) => {
      dispatch({
        type: 'SET_CAMERA',
        camera: {
          ...camera,
          x: viewport.width / 2 - worldX * camera.zoom,
          y: viewport.height / 2 - worldY * camera.zoom,
        },
      });
    },
    [camera, viewport, dispatch]
  );

  const jumpToThought = useCallback(
    (thoughtId: string) => {
      const target = workspace.thoughts.find((t) => t.id === thoughtId);
      if (!target) return;
      const rect = estimateThoughtRect(target);
      const nextZoom = Math.max(camera.zoom, 0.95);
      dispatch({
        type: 'SET_CAMERA',
        camera: {
          x: viewport.width / 2 - (rect.x + rect.width / 2) * nextZoom,
          y: viewport.height / 2 - (rect.y + rect.height / 2) * nextZoom,
          zoom: nextZoom,
        },
      });
      setSelectedThoughtIds([thoughtId]);
      setSelectedConnectionId(null);
    },
    [workspace.thoughts, camera.zoom, viewport, dispatch]
  );

  const startQuickCapture = useCallback(() => {
    const center = screenToWorld(
      viewport.width / 2,
      viewport.height * 0.42,
      camera
    );
    setQuickDraft({
      x: Math.round(center.x - 100),
      y: Math.round(center.y - 24),
      text: '',
      openedAt: Date.now(),
    });
    setSelectedThoughtIds([]);
    setSelectedConnectionId(null);
  }, [viewport, camera]);

  useEffect(() => {
    onRegisterCanvasHandle?.({ fitAll, focusBounds, jumpToThought, startQuickCapture });
  }, [onRegisterCanvasHandle, fitAll, focusBounds, jumpToThought, startQuickCapture]);

  const commitQuickDraft = useCallback(() => {
    if (!quickDraft) return;
    const trimmed = quickDraft.text.trim();
    if (trimmed) {
      const inferred = inferStyleFromText(trimmed);
      dispatch({
        type: 'ADD_THOUGHT',
        thought: {
          x: quickDraft.x,
          y: quickDraft.y,
          text: trimmed,
          style: writeHandwriting && inferred === 'plain' ? 'handwritten' : inferred,
          inkColor,
          rotation: Number(((Math.random() - 0.5) * 1.4).toFixed(2)),
        },
      });
    }
    setQuickDraft(null);
  }, [quickDraft, dispatch, inkColor, writeHandwriting]);

  // Voice-to-text thought placement right at the user's current viewport center
  const handleVoiceTranscript = useCallback(
    (transcript: string) => {
      const cleaned = transcript.trim();
      if (!cleaned) return;
      const pos = computeViewportCenterPlacement(viewport, camera);
      const id = createId('th');
      const inferred = inferStyleFromText(cleaned);
      dispatch({
        type: 'ADD_THOUGHT',
        thought: {
          id,
          x: pos.x,
          y: pos.y,
          text: cleaned,
          style: writeHandwriting && inferred === 'plain' ? 'handwritten' : inferred,
          inkColor,
          rotation: Number(((Math.random() - 0.5) * 1.2).toFixed(2)),
        },
      });
      setSelectedThoughtIds([id]);
      setSelectedConnectionId(null);
    },
    [viewport, camera, dispatch, inkColor, writeHandwriting]
  );

  const voice = useVoiceCapture(handleVoiceTranscript);

  // Export PNG or Vector PDF (current viewport or full canvas)
  const handleExportCanvas = useCallback(
    async (scope: ExportScope, format: ExportFormat) => {
      setExportBusy(format);
      try {
        const blob =
          format === 'png'
            ? await renderWorkspaceToPngBlob(workspace, viewport, scope, thoughtSizes)
            : await renderWorkspaceToVectorPdfBlob(workspace, viewport, scope, thoughtSizes);
        const filename = buildExportFilename(workspace.title, scope, format);
        triggerBlobDownload(blob, filename);
        setExportOpen(false);
        onExportNotice?.({
          tone: 'info',
          text: `Exported ${scope === 'viewport' ? 'current view' : 'full canvas'} as ${format.toUpperCase()} (${filename}).`,
        });
      } catch (err) {
        onExportNotice?.({
          tone: 'error',
          text:
            err instanceof Error
              ? err.message
              : `Could not export canvas as ${format.toUpperCase()}.`,
        });
      } finally {
        setExportBusy(null);
      }
    },
    [workspace, viewport, thoughtSizes, onExportNotice]
  );

  // Generate AI reference visual via /api/ai/image and drop directly onto viewport center
  const handleGenerateReferenceImage = useCallback(
    async (params: {
      prompt: string;
      aspectRatio: '4:3' | '1:1' | '16:9';
      palette: 'editorial' | 'sepia' | 'blueprint';
    }) => {
      setImageGenerating(true);
      setImageGenError(null);
      try {
        const res = await fetch('/api/ai/image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(params),
        });
        const data = (await res.json()) as {
          imageDataUrl?: string;
          caption?: string;
          error?: string;
        };
        if (!res.ok || !data.imageDataUrl) {
          setImageGenError(data.error || 'Could not generate reference image right now.');
          return;
        }

        const center = computeViewportCenterPlacement(viewport, camera);
        const id = createId('th');
        dispatch({
          type: 'ADD_THOUGHT',
          thought: {
            id,
            x: Math.round(center.x - 40),
            y: Math.round(center.y - 70),
            text: data.caption || params.prompt,
            style: 'image',
            inkColor,
            rotation: Number(((Math.random() - 0.5) * 1.1).toFixed(2)),
            imageDataUrl: data.imageDataUrl,
          },
        });
        setSelectedThoughtIds([id]);
        setSelectedConnectionId(null);
        setImageStudioOpen(false);
        onExportNotice?.({
          tone: 'info',
          text: `Placed reference visual “${data.caption || params.prompt}” on your sheet.`,
        });
      } catch {
        setImageGenError('Network error while generating reference image.');
      } finally {
        setImageGenerating(false);
      }
    },
    [viewport, camera, dispatch, inkColor, onExportNotice]
  );

  // Google Picker: pick Images, PDFs, or Google Docs directly onto the canvas
  const handleOpenGooglePicker = useCallback(async () => {
    setDriveLoading(true);
    try {
      const accessToken = await ensureWorkspaceAccessToken();
      setDriveMenuOpen(false);
      const pickedFiles = await openGoogleDrivePicker(accessToken);
      if (pickedFiles.length === 0) return;

      const baseCenter = computeViewportCenterPlacement(viewport, camera);
      const placedIds: string[] = [];

      for (let i = 0; i < pickedFiles.length; i++) {
        const picked = pickedFiles[i];
        const res = await fetch(
          `/api/drive/file?fileId=${encodeURIComponent(picked.id)}`,
          {
            headers: { Authorization: `Bearer ${accessToken}` },
          }
        );

        const data = (await res.json()) as {
          id?: string;
          name?: string;
          mimeType?: string;
          kind?: 'image' | 'pdf' | 'doc' | 'other';
          webViewLink?: string;
          imageDataUrl?: string;
          pdfDataUrl?: string;
          contentText?: string;
          error?: string;
        };

        if (!res.ok) {
          onExportNotice?.({
            tone: 'error',
            text: data.error || `Could not open “${picked.name}” from Google Drive.`,
          });
          continue;
        }

        const kind =
          data.kind || classifyDriveMimeType(data.mimeType || picked.mimeType, picked.name);
        const fileName = data.name || picked.name;
        const offsetX = (i % 3) * 300 - 110;
        const offsetY = Math.floor(i / 3) * 240 - 90;
        const id = createId('th');

        dispatch({
          type: 'ADD_THOUGHT',
          thought: {
            id,
            x: Math.round(baseCenter.x + offsetX),
            y: Math.round(baseCenter.y + offsetY),
            width: kind === 'image' ? 280 : 284,
            text: fileName,
            style: kind === 'image' ? 'image' : kind === 'pdf' ? 'pdf' : 'document',
            inkColor: kind === 'pdf' ? 'sienna' : 'blue',
            rotation: Number(((Math.random() - 0.5) * 1.1).toFixed(2)),
            imageDataUrl: kind === 'image' ? data.imageDataUrl : undefined,
            fileMeta: {
              driveFileId: data.id || picked.id,
              fileName,
              mimeType: data.mimeType || picked.mimeType,
              kind,
              webViewLink: data.webViewLink || picked.url,
              contentText: data.contentText,
              pdfDataUrl: data.pdfDataUrl,
              source: 'google-drive',
              lastSyncedAt: Date.now(),
            },
          },
        });
        placedIds.push(id);
      }

      if (placedIds.length > 0) {
        setSelectedThoughtIds([placedIds[0]]);
        setSelectedConnectionId(null);
        onExportNotice?.({
          tone: 'info',
          text:
            placedIds.length === 1
              ? `Opened “${pickedFiles[0].name}” from Google Drive. Double-click or click Edit to modify it.`
              : `Opened ${placedIds.length} files from Google Drive onto your sheet.`,
        });
      }
    } catch (err) {
      onExportNotice?.({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Could not open Google Drive Picker.',
      });
    } finally {
      setDriveLoading(false);
    }
  }, [viewport, camera, dispatch, onExportNotice]);

  // Save edited file back to Google Drive (only called after explicit confirmation in DriveFileEditorModal)
  const handleSaveFileToDrive = useCallback(
    async (params: {
      thoughtId: string;
      mode: 'update' | 'create_copy';
      fileId?: string;
      name: string;
      mimeType: string;
      targetDriveMimeType?: string;
      textContent?: string;
      base64Data?: string;
    }) => {
      const accessToken = await ensureWorkspaceAccessToken();
      const res = await fetch('/api/drive/file', {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          mode: params.mode,
          fileId: params.fileId,
          name: params.name,
          mimeType: params.mimeType,
          targetDriveMimeType: params.targetDriveMimeType,
          textContent: params.textContent,
          base64Data: params.base64Data,
          confirmedByUser: true,
        }),
      });
      const data = (await res.json()) as {
        saved?: { id?: string; name?: string; webViewLink?: string };
        error?: string;
      };
      if (!res.ok || !data.saved) {
        throw new Error(data.error || 'Could not save edits to Google Drive.');
      }
      return data.saved;
    },
    []
  );

  // Spawn linked canvas thoughts from extracted Doc / PDF lines
  const handleExtractThoughtsFromFile = useCallback(
    (sourceThought: Thought, snippets: string[]) => {
      const createdIds: string[] = [];
      snippets.forEach((line, idx) => {
        const angle = ((idx - (snippets.length - 1) / 2) * Math.PI) / 5;
        const radius = 330;
        const newId = createId('th');
        dispatch({
          type: 'ADD_THOUGHT',
          thought: {
            id: newId,
            x: Math.round(sourceThought.x + Math.cos(angle) * radius + 120),
            y: Math.round(sourceThought.y + Math.sin(angle) * radius),
            text: line,
            style: inferStyleFromText(line),
            inkColor: 'charcoal',
            rotation: Number(((Math.random() - 0.5) * 1.4).toFixed(2)),
          },
        });
        dispatch({
          type: 'ADD_CONNECTION',
          connection: {
            id: createId('conn'),
            sourceId: sourceThought.id,
            targetId: newId,
            label: 'excerpt',
            relationshipType: 'semantic',
            status: 'confirmed',
            inkColor: 'blue',
            createdAt: Date.now(),
          },
        });
        createdIds.push(newId);
      });
      if (createdIds.length > 0) {
        setSelectedThoughtIds(createdIds);
        onExportNotice?.({
          tone: 'info',
          text: `Extracted ${createdIds.length} linked thoughts from “${sourceThought.text}”.`,
        });
      }
    },
    [dispatch, onExportNotice]
  );

  // Schedule hold-to-snap recognition whenever the user pauses while drawing
  const scheduleHoldSnap = useCallback(() => {
    clearHoldTimer();
    holdTimerRef.current = window.setTimeout(() => {
      const curr = activeStrokeRef.current;
      if (!curr || curr.shape || snappedLockRef.current) return;
      const result = recognizeHeldShape(curr.points);
      if (!result) return;
      const snapped: InkStroke = {
        ...curr,
        shape: result.shape,
        points: result.sampledPoints,
      };
      activeStrokeRef.current = snapped;
      snappedLockRef.current = true;
      setActiveStroke(snapped);
      setSnapToast(`Snapped to ${result.label}`);
    }, HOLD_SNAP_DELAY_MS);
  }, [clearHoldTimer]);

  // Complete single-letter keyboard shortcuts for every action
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        if (isTyping) return;
        e.preventDefault();
        if (e.shiftKey) {
          dispatch({ type: 'REDO' });
        } else {
          dispatch({ type: 'UNDO' });
        }
        return;
      }

      if (isTyping) return;

      if (e.code === 'Space') {
        e.preventDefault();
        setSpacePressed(true);
        return;
      }

      if (e.key === 'Escape') {
        setSelectedThoughtIds([]);
        setSelectedConnectionId(null);
        setConnectSourceId(null);
        setConnectPreview(null);
        setExportOpen(false);
        setImageStudioOpen(false);
        setDriveMenuOpen(false);
        if (focusThoughtId) onSetFocusThoughtId(null);
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedThoughtIds.length > 0) {
          e.preventDefault();
          dispatch({ type: 'DELETE_THOUGHTS', ids: selectedThoughtIds });
          setSelectedThoughtIds([]);
        } else if (selectedConnectionId) {
          e.preventDefault();
          dispatch({ type: 'DELETE_CONNECTION', id: selectedConnectionId });
          setSelectedConnectionId(null);
        }
        return;
      }

      // Skip modified combos (Cmd/Ctrl/Alt) for single-letter shortcuts
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === '?') {
        e.preventDefault();
        onOpenShortcuts();
        return;
      }

      if (e.key === '/' || e.key.toLowerCase() === 's') {
        e.preventDefault();
        onFocusSearch();
        return;
      }

      if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        dispatch({
          type: 'SET_CAMERA',
          camera: zoomCameraAtPoint(
            camera,
            camera.zoom * 1.18,
            viewport.width / 2,
            viewport.height / 2
          ),
        });
        return;
      }

      if (e.key === '-') {
        e.preventDefault();
        dispatch({
          type: 'SET_CAMERA',
          camera: zoomCameraAtPoint(
            camera,
            camera.zoom / 1.18,
            viewport.width / 2,
            viewport.height / 2
          ),
        });
        return;
      }

      if (e.key === '0') {
        e.preventDefault();
        dispatch({
          type: 'SET_CAMERA',
          camera: zoomCameraAtPoint(camera, 1, viewport.width / 2, viewport.height / 2),
        });
        return;
      }

      // Number keys 1-5 switch ink color (and update selected thoughts)
      if (/^[1-5]$/.test(e.key)) {
        const nextInk = INK_SHORTCUT_COLORS[Number(e.key) - 1];
        if (nextInk) {
          setInkColor(nextInk);
          for (const id of selectedThoughtIds) {
            dispatch({ type: 'UPDATE_THOUGHT', id, patch: { inkColor: nextInk } });
          }
        }
        return;
      }

      const lower = e.key.toLowerCase();
      const selThoughts = workspace.thoughts.filter((t) =>
        selectedThoughtIds.includes(t.id)
      );

      if (lower === 'v') {
        setTool('select');
      } else if (lower === 't') {
        setTool('write');
      } else if (lower === 'd') {
        setTool('draw');
      } else if (lower === 'e') {
        setTool('erase');
      } else if (lower === 'c') {
        setTool('connect');
      } else if (lower === 'm') {
        e.preventDefault();
        voice.toggleRecording();
      } else if (lower === 'j') {
        e.preventDefault();
        setExportOpen(false);
        setDriveMenuOpen(false);
        setImageGenError(null);
        setImageStudioOpen((prev) => !prev);
      } else if (lower === 'b') {
        e.preventDefault();
        setExportOpen(false);
        setImageStudioOpen(false);
        setDriveMenuOpen((prev) => !prev);
      } else if (lower === 'n') {
        e.preventDefault();
        startQuickCapture();
      } else if (lower === 'a') {
        e.preventDefault();
        onOpenAskPanel(selectedThoughtIds);
      } else if (lower === 'x') {
        e.preventDefault();
        setImageStudioOpen(false);
        setDriveMenuOpen(false);
        setExportOpen((prev) => !prev);
      } else if (lower === 'f' || (e.shiftKey && e.key === '!')) {
        e.preventDefault();
        fitAll();
      } else if (lower === 'u') {
        e.preventDefault();
        dispatch({ type: 'UNDO' });
      } else if (lower === 'y') {
        e.preventDefault();
        dispatch({ type: 'REDO' });
      } else if (lower === 'p') {
        e.preventDefault();
        onCyclePaperTexture();
      } else if (lower === 'r') {
        e.preventDefault();
        if (selThoughts.length === 1) {
          onInspectHistory(selThoughts[0].id);
        } else {
          onOpenTimeline();
        }
      } else if (lower === 'h') {
        e.preventDefault();
        if (selThoughts.length > 0) {
          const allHandwritten = selThoughts.every((t) => t.style === 'handwritten');
          const nextStyle = allHandwritten ? 'plain' : 'handwritten';
          for (const t of selThoughts) {
            if (t.style !== 'image') {
              dispatch({ type: 'UPDATE_THOUGHT', id: t.id, patch: { style: nextStyle } });
            }
          }
        } else {
          setWriteHandwriting((prev) => !prev);
        }
      } else if (lower === 'o' && selThoughts.length > 0) {
        e.preventDefault();
        for (const t of selThoughts) {
          if (t.style !== 'image') {
            dispatch({
              type: 'UPDATE_THOUGHT',
              id: t.id,
              patch: { style: t.style === 'circled' ? 'plain' : 'circled' },
            });
          }
        }
      } else if (lower === 'k' && selThoughts.length > 0) {
        e.preventDefault();
        for (const t of selThoughts) {
          if (t.style !== 'image') {
            dispatch({
              type: 'UPDATE_THOUGHT',
              id: t.id,
              patch: { style: t.style === 'underlined' ? 'plain' : 'underlined' },
            });
          }
        }
      } else if (lower === 'q' && selThoughts.length > 0) {
        e.preventDefault();
        for (const t of selThoughts) {
          if (t.style !== 'image') {
            dispatch({
              type: 'UPDATE_THOUGHT',
              id: t.id,
              patch: { style: t.style === 'question' ? 'plain' : 'question' },
            });
          }
        }
      } else if (lower === 'l' && selThoughts.length === 1) {
        e.preventDefault();
        onFindConnections(selThoughts[0]);
      } else if (lower === 'i' && selThoughts.length > 0) {
        e.preventDefault();
        onExpandThoughts(selThoughts, selThoughts.length > 1 ? 'action_plan' : 'expand');
      } else if (lower === 'g') {
        e.preventDefault();
        if (selThoughts.length === 1) {
          onSetFocusThoughtId(
            focusThoughtId === selThoughts[0].id ? null : selThoughts[0].id
          );
        } else if (selThoughts.length > 1) {
          dispatch({
            type: 'ADD_GROUP',
            label: 'Cluster',
            thoughtIds: selThoughts.map((t) => t.id),
            inkColor: 'graphite',
          });
        } else if (focusThoughtId) {
          onSetFocusThoughtId(null);
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    dispatch,
    camera,
    viewport,
    workspace.thoughts,
    selectedThoughtIds,
    selectedConnectionId,
    focusThoughtId,
    onSetFocusThoughtId,
    fitAll,
    startQuickCapture,
    voice,
    onOpenAskPanel,
    onFindConnections,
    onExpandThoughts,
    onFocusSearch,
    onOpenShortcuts,
    onCyclePaperTexture,
    onInspectHistory,
    onOpenTimeline,
  ]);

  // Smooth wheel pan & pinch-zoom
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) {
        const zoomFactor = Math.exp(-e.deltaY * 0.004);
        const next = zoomCameraAtPoint(
          camera,
          camera.zoom * zoomFactor,
          e.clientX - rect.left,
          e.clientY - rect.top
        );
        dispatch({ type: 'SET_CAMERA', camera: next });
      } else {
        dispatch({
          type: 'SET_CAMERA',
          camera: {
            ...camera,
            x: camera.x - e.deltaX,
            y: camera.y - e.deltaY,
          },
        });
      }
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [camera, dispatch]);

  const handleInsertImage = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = typeof reader.result === 'string' ? reader.result : '';
        if (!dataUrl) return;
        const center = screenToWorld(viewport.width / 2, viewport.height / 2, camera);
        const id = createId('th');
        const cleanName = file.name.replace(/\.[^/.]+$/, '');
        dispatch({
          type: 'ADD_THOUGHT',
          thought: {
            id,
            x: Math.round(center.x - 130),
            y: Math.round(center.y - 110),
            width: 260,
            text: cleanName,
            style: 'image',
            inkColor: 'graphite',
            imageDataUrl: dataUrl,
            fileMeta: {
              fileName: file.name,
              mimeType: file.type || 'image/png',
              kind: 'image',
              source: 'local',
            },
            rotation: Number(((Math.random() - 0.5) * 1.8).toFixed(2)),
          },
        });
        setSelectedThoughtIds([id]);
      };
      reader.readAsDataURL(file);
    },
    [viewport, camera, dispatch]
  );

  const handleUploadAnyFile = useCallback(
    (file: File) => {
      const kind = classifyDriveMimeType(file.type, file.name);
      if (kind === 'image') {
        handleInsertImage(file);
        return;
      }

      const center = screenToWorld(viewport.width / 2, viewport.height / 2, camera);
      const id = createId('th');

      if (kind === 'pdf') {
        const reader = new FileReader();
        reader.onload = () => {
          const pdfDataUrl = typeof reader.result === 'string' ? reader.result : '';
          if (!pdfDataUrl) return;
          dispatch({
            type: 'ADD_THOUGHT',
            thought: {
              id,
              x: Math.round(center.x - 135),
              y: Math.round(center.y - 90),
              width: 276,
              text: file.name,
              style: 'pdf',
              inkColor: 'sienna',
              rotation: Number(((Math.random() - 0.5) * 1.2).toFixed(2)),
              fileMeta: {
                fileName: file.name,
                mimeType: 'application/pdf',
                kind: 'pdf',
                pdfDataUrl,
                contentText: '',
                source: 'local',
              },
            },
          });
          setSelectedThoughtIds([id]);
        };
        reader.readAsDataURL(file);
        return;
      }

      // Text / Markdown / CSV / JSON / Doc manuscript
      const reader = new FileReader();
      reader.onload = () => {
        const contentText = typeof reader.result === 'string' ? reader.result : '';
        dispatch({
          type: 'ADD_THOUGHT',
          thought: {
            id,
            x: Math.round(center.x - 140),
            y: Math.round(center.y - 90),
            width: 280,
            text: file.name,
            style: 'document',
            inkColor: 'blue',
            rotation: Number(((Math.random() - 0.5) * 1.2).toFixed(2)),
            fileMeta: {
              fileName: file.name,
              mimeType: file.type || 'text/plain',
              kind: 'doc',
              contentText,
              source: 'local',
            },
          },
        });
        setSelectedThoughtIds([id]);
      };
      reader.readAsText(file);
    },
    [viewport, camera, dispatch, handleInsertImage]
  );

  // Decide whether a 2-finger touch gesture should resize a thought or pan/zoom the canvas
  const beginTwoFingerGesture = useCallback(
    (containerRect: DOMRect) => {
      const pts = Array.from(activePointersRef.current.values());
      if (pts.length < 2) return;
      const dist = Math.max(12, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;

      panStateRef.current = null;
      dragThoughtRef.current = null;
      resizeThoughtRef.current = null;
      clearHoldTimer();
      activeStrokeRef.current = null;
      snappedLockRef.current = false;
      setActiveStroke(null);

      // Priority 1: either finger landed directly on a thought
      let targetThought: Thought | undefined;
      for (const tid of pointerTargetThoughtRef.current.values()) {
        const found = workspace.thoughts.find((t) => t.id === tid && !t.isAiSuggested);
        if (found) {
          targetThought = found;
          break;
        }
      }

      // Priority 2: single selected thought whose padded rect encompasses the 2-finger midpoint
      if (!targetThought && selectedThoughtIds.length === 1) {
        const sel = workspace.thoughts.find(
          (t) => t.id === selectedThoughtIds[0] && !t.isAiSuggested
        );
        if (sel) {
          const worldMid = screenToWorld(
            midX,
            midY,
            camera,
            containerRect.left,
            containerRect.top
          );
          const measured = thoughtSizes[sel.id];
          const est = estimateThoughtRect(sel);
          const w = measured?.w ?? est.width;
          const h = measured?.h ?? est.height;
          const pad = 96 / Math.max(0.4, camera.zoom);
          if (
            worldMid.x >= sel.x - pad &&
            worldMid.x <= sel.x + w + pad &&
            worldMid.y >= sel.y - pad &&
            worldMid.y <= sel.y + h + pad
          ) {
            targetThought = sel;
          }
        }
      }

      if (targetThought) {
        const initScale = clampThoughtScale(targetThought.scale ?? 1);
        pinchStateRef.current = null;
        pinchThoughtRef.current = {
          thoughtId: targetThought.id,
          initialDist: dist,
          initialScale: initScale,
          currentScale: initScale,
          changed: false,
        };
        setSelectedThoughtIds([targetThought.id]);
        setSelectedConnectionId(null);
        setResizingThoughtId(targetThought.id);
        return;
      }

      pinchThoughtRef.current = null;
      setResizingThoughtId(null);
      pinchStateRef.current = {
        initialDist: dist,
        initialZoom: camera.zoom,
        lastMidX: midX,
        lastMidY: midY,
      };
    },
    [workspace.thoughts, selectedThoughtIds, camera, thoughtSizes, clearHoldTimer]
  );

  // Corner-handle drag resize for mouse & touch
  const handleStartResize = useCallback(
    (e: React.PointerEvent, thought: Thought, corner: ResizeCorner) => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      containerRef.current.setPointerCapture(e.pointerId);
      const startWorld = screenToWorld(e.clientX, e.clientY, camera, rect.left, rect.top);
      const initialScale = clampThoughtScale(thought.scale ?? 1);
      const measured = thoughtSizes[thought.id];
      const est = estimateThoughtRect(thought);
      const baseWidth = Math.max(48, (measured?.w ?? est.width) / initialScale);
      const baseHeight = Math.max(36, (measured?.h ?? est.height) / initialScale);

      panStateRef.current = null;
      dragThoughtRef.current = null;
      pinchStateRef.current = null;
      pinchThoughtRef.current = null;

      resizeThoughtRef.current = {
        pointerId: e.pointerId,
        thoughtId: thought.id,
        corner,
        startWorld,
        initialScale,
        baseWidth,
        baseHeight,
        currentScale: initialScale,
        changed: false,
      };
      setSelectedThoughtIds([thought.id]);
      setSelectedConnectionId(null);
      setResizingThoughtId(thought.id);
    },
    [camera, thoughtSizes]
  );

  // Canvas background pointer down
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();

    if (exportOpen) setExportOpen(false);
    if (driveMenuOpen) setDriveMenuOpen(false);

    // Track pointers for mobile two-finger pinch & pan
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2) {
      beginTwoFingerGesture(rect);
      return;
    }

    if (quickDraft) {
      commitQuickDraft();
    }

    const worldPt = screenToWorld(e.clientX, e.clientY, camera, rect.left, rect.top);

    // Middle mouse or Space+drag always pans
    if (e.button === 1 || spacePressed) {
      e.currentTarget.setPointerCapture(e.pointerId);
      panStateRef.current = {
        pointerId: e.pointerId,
        startScreenX: e.clientX,
        startScreenY: e.clientY,
        initialCam: camera,
      };
      return;
    }

    if (tool === 'write') {
      e.preventDefault();
      setSelectedThoughtIds([]);
      setSelectedConnectionId(null);
      setQuickDraft({
        x: Math.round(worldPt.x - 10),
        y: Math.round(worldPt.y - 16),
        text: '',
        openedAt: Date.now(),
      });
      return;
    }

    if (tool === 'draw') {
      e.currentTarget.setPointerCapture(e.pointerId);
      setSelectedThoughtIds([]);
      setSelectedConnectionId(null);
      snappedLockRef.current = false;
      holdAnchorScreenRef.current = { x: e.clientX, y: e.clientY };
      const freshStroke: InkStroke = {
        id: createId('str'),
        points: [[worldPt.x, worldPt.y, e.pressure || 0.5]],
        color: inkColor,
        size: penSize,
        createdAt: Date.now(),
      };
      activeStrokeRef.current = freshStroke;
      setActiveStroke(freshStroke);
      scheduleHoldSnap();
      return;
    }

    if (tool === 'erase') {
      e.currentTarget.setPointerCapture(e.pointerId);
      erasingRef.current = true;
      const hitIds = workspace.strokes
        .filter((s) => distancePointToStroke(worldPt, s) < 18 / camera.zoom)
        .map((s) => s.id);
      if (hitIds.length > 0) {
        dispatch({ type: 'DELETE_STROKES', ids: hitIds });
      }
      return;
    }

    if (tool === 'connect') {
      setConnectSourceId(null);
      setConnectPreview(null);
      return;
    }

    // Select mode on empty paper: Shift+drag = marquee multi-select, regular drag = smooth pan
    setSelectedThoughtIds([]);
    setSelectedConnectionId(null);
    e.currentTarget.setPointerCapture(e.pointerId);

    if (e.shiftKey) {
      setMarquee({ start: worldPt, end: worldPt });
    } else {
      panStateRef.current = {
        pointerId: e.pointerId,
        startScreenX: e.clientX,
        startScreenY: e.clientY,
        initialCam: camera,
      };
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();

    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    // Two-finger pinch-to-resize on a specific thought
    if (activePointersRef.current.size === 2 && pinchThoughtRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const nextScale = computePinchThoughtScale(
        pinchThoughtRef.current.initialScale,
        pinchThoughtRef.current.initialDist,
        dist
      );
      if (Math.abs(nextScale - pinchThoughtRef.current.currentScale) >= 0.005) {
        pinchThoughtRef.current.currentScale = nextScale;
        pinchThoughtRef.current.changed = true;
        dispatch({
          type: 'SCALE_THOUGHT',
          id: pinchThoughtRef.current.thoughtId,
          scale: nextScale,
          recordHistory: false,
        });
      }
      return;
    }

    // Two-finger pinch-to-zoom & pan on empty canvas
    if (activePointersRef.current.size === 2 && pinchStateRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const panDx = midX - pinchStateRef.current.lastMidX;
      const panDy = midY - pinchStateRef.current.lastMidY;
      pinchStateRef.current.lastMidX = midX;
      pinchStateRef.current.lastMidY = midY;

      const scaleRatio = dist / pinchStateRef.current.initialDist;
      const nextZoom = pinchStateRef.current.initialZoom * scaleRatio;
      const pannedCam: Camera = {
        ...camera,
        x: camera.x + panDx,
        y: camera.y + panDy,
      };
      const zoomedCam = zoomCameraAtPoint(
        pannedCam,
        nextZoom,
        midX - rect.left,
        midY - rect.top
      );
      dispatch({ type: 'SET_CAMERA', camera: zoomedCam });
      return;
    }

    const worldPt = screenToWorld(e.clientX, e.clientY, camera, rect.left, rect.top);

    // Corner-handle drag resizing (mouse / single-finger touch)
    if (resizeThoughtRef.current && resizeThoughtRef.current.pointerId === e.pointerId) {
      const r = resizeThoughtRef.current;
      const rawDx = worldPt.x - r.startWorld.x;
      const rawDy = worldPt.y - r.startWorld.y;
      const signedDx = r.corner === 'sw' ? -rawDx : rawDx;
      const signedDy = r.corner === 'ne' ? -rawDy : rawDy;
      const nextScale = computeCornerResizeScale(
        r.baseWidth,
        r.baseHeight,
        signedDx,
        signedDy,
        r.initialScale
      );
      if (Math.abs(nextScale - r.currentScale) >= 0.005) {
        r.currentScale = nextScale;
        r.changed = true;
        dispatch({
          type: 'SCALE_THOUGHT',
          id: r.thoughtId,
          scale: nextScale,
          recordHistory: false,
        });
      }
      return;
    }

    if (panStateRef.current && panStateRef.current.pointerId === e.pointerId) {
      const dx = e.clientX - panStateRef.current.startScreenX;
      const dy = e.clientY - panStateRef.current.startScreenY;
      dispatch({
        type: 'SET_CAMERA',
        camera: {
          ...panStateRef.current.initialCam,
          x: panStateRef.current.initialCam.x + dx,
          y: panStateRef.current.initialCam.y + dy,
        },
      });
      return;
    }

    if (dragThoughtRef.current && dragThoughtRef.current.pointerId === e.pointerId) {
      const dx = worldPt.x - dragThoughtRef.current.startWorld.x;
      const dy = worldPt.y - dragThoughtRef.current.startWorld.y;
      if (Math.hypot(dx, dy) > 2) {
        dragThoughtRef.current.moved = true;
      }
      const nextPositions: Record<string, Point> = {};
      for (const [id, orig] of Object.entries(dragThoughtRef.current.initialPositions)) {
        nextPositions[id] = {
          x: Math.round(orig.x + dx),
          y: Math.round(orig.y + dy),
        };
      }
      dispatch({
        type: 'MOVE_THOUGHTS',
        positions: nextPositions,
        recordHistory: false,
      });
      return;
    }

    if (activeStrokeRef.current) {
      // Once snapped by holding, lock the crisp geometry cleanly so micro-jitter on lift never ruins it
      if (snappedLockRef.current) {
        return;
      }

      const nextStroke: InkStroke = {
        ...activeStrokeRef.current,
        points: [
          ...activeStrokeRef.current.points,
          [worldPt.x, worldPt.y, e.pressure || 0.5],
        ],
      };
      activeStrokeRef.current = nextStroke;
      setActiveStroke(nextStroke);

      const anchor = holdAnchorScreenRef.current;
      if (!anchor || Math.hypot(e.clientX - anchor.x, e.clientY - anchor.y) > HOLD_STILL_RADIUS_PX) {
        holdAnchorScreenRef.current = { x: e.clientX, y: e.clientY };
        scheduleHoldSnap();
      }
      return;
    }

    if (erasingRef.current) {
      const hitIds = workspace.strokes
        .filter((s) => distancePointToStroke(worldPt, s) < 18 / camera.zoom)
        .map((s) => s.id);
      if (hitIds.length > 0) {
        dispatch({ type: 'DELETE_STROKES', ids: hitIds });
      }
      return;
    }

    if (marquee) {
      setMarquee((prev) => (prev ? { ...prev, end: worldPt } : null));
      return;
    }

    if (connectSourceId) {
      const src = workspace.thoughts.find((t) => t.id === connectSourceId);
      if (src) {
        const r = estimateThoughtRect(src);
        setConnectPreview({
          from: { x: r.x + r.width / 2, y: r.y + r.height / 2 },
          to: worldPt,
        });
      }
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId);
    pointerTargetThoughtRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchStateRef.current = null;
      if (pinchThoughtRef.current) {
        if (pinchThoughtRef.current.changed) {
          dispatch({
            type: 'SCALE_THOUGHT',
            id: pinchThoughtRef.current.thoughtId,
            scale: pinchThoughtRef.current.currentScale,
            recordHistory: true,
          });
        }
        pinchThoughtRef.current = null;
        setResizingThoughtId(null);
      }
    }

    if (resizeThoughtRef.current && resizeThoughtRef.current.pointerId === e.pointerId) {
      if (resizeThoughtRef.current.changed) {
        dispatch({
          type: 'SCALE_THOUGHT',
          id: resizeThoughtRef.current.thoughtId,
          scale: resizeThoughtRef.current.currentScale,
          recordHistory: true,
        });
      }
      resizeThoughtRef.current = null;
      setResizingThoughtId(null);
    }

    if (panStateRef.current && panStateRef.current.pointerId === e.pointerId) {
      panStateRef.current = null;
    }

    if (dragThoughtRef.current && dragThoughtRef.current.pointerId === e.pointerId) {
      if (dragThoughtRef.current.moved) {
        const currentPos: Record<string, Point> = {};
        for (const id of Object.keys(dragThoughtRef.current.initialPositions)) {
          const found = workspace.thoughts.find((t) => t.id === id);
          if (found) currentPos[id] = { x: found.x, y: found.y };
        }
        dispatch({
          type: 'MOVE_THOUGHTS',
          positions: currentPos,
          recordHistory: true,
        });
      }
      dragThoughtRef.current = null;
    }

    clearHoldTimer();
    holdAnchorScreenRef.current = null;

    if (activeStrokeRef.current) {
      const finished = activeStrokeRef.current;
      activeStrokeRef.current = null;
      snappedLockRef.current = false;
      if (finished.points.length >= 2 || finished.shape) {
        dispatch({ type: 'ADD_STROKE', stroke: finished });
      }
      setActiveStroke(null);
    }

    if (erasingRef.current) {
      erasingRef.current = false;
    }

    if (marquee) {
      const selRect: Rect = normalizeSelectionRect(marquee.start, marquee.end);
      if (selRect.width > 8 && selRect.height > 8) {
        const hits = workspace.thoughts
          .filter((t) => rectsIntersect(selRect, estimateThoughtRect(t)))
          .map((t) => t.id);
        setSelectedThoughtIds(hits);
      }
      setMarquee(null);
    }
  };

  // Double-click empty paper in Select mode -> instant thought capture
  const handleCanvasDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (tool !== 'select' && tool !== 'write') return;
    if (!containerRef.current) return;
    e.preventDefault();
    const rect = containerRef.current.getBoundingClientRect();
    const worldPt = screenToWorld(e.clientX, e.clientY, camera, rect.left, rect.top);
    setSelectedThoughtIds([]);
    setSelectedConnectionId(null);
    setQuickDraft({
      x: Math.round(worldPt.x - 10),
      y: Math.round(worldPt.y - 16),
      text: '',
      openedAt: Date.now(),
    });
  };

  // Pointer down on an individual thought
  const handleThoughtPointerDown = (e: React.PointerEvent, thought: Thought) => {
    if (tool === 'draw' || tool === 'erase' || spacePressed) return;
    e.stopPropagation();

    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    pointerTargetThoughtRef.current.set(e.pointerId, thought.id);

    if (activePointersRef.current.size === 2 && containerRef.current) {
      beginTwoFingerGesture(containerRef.current.getBoundingClientRect());
      return;
    }

    if (quickDraft) {
      commitQuickDraft();
    }

    if (tool === 'connect') {
      if (!connectSourceId) {
        setConnectSourceId(thought.id);
      } else if (connectSourceId !== thought.id) {
        dispatch({
          type: 'ADD_CONNECTION',
          connection: {
            id: createId('conn'),
            sourceId: connectSourceId,
            targetId: thought.id,
            label: '',
            relationshipType: 'manual',
            status: 'confirmed',
            inkColor: 'blue',
            createdAt: Date.now(),
          },
        });
        setConnectSourceId(null);
        setConnectPreview(null);
      }
      return;
    }

    setSelectedConnectionId(null);

    let nextSelected: string[];
    if (e.shiftKey) {
      nextSelected = selectedThoughtIds.includes(thought.id)
        ? selectedThoughtIds.filter((id) => id !== thought.id)
        : [...selectedThoughtIds, thought.id];
    } else if (selectedThoughtIds.includes(thought.id)) {
      nextSelected = selectedThoughtIds;
    } else {
      nextSelected = [thought.id];
    }
    setSelectedThoughtIds(nextSelected);

    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const startWorld = screenToWorld(e.clientX, e.clientY, camera, rect.left, rect.top);
    const initialPositions: Record<string, Point> = {};
    for (const id of nextSelected) {
      const found = workspace.thoughts.find((t) => t.id === id);
      if (found) initialPositions[id] = { x: found.x, y: found.y };
    }

    dragThoughtRef.current = {
      pointerId: e.pointerId,
      startWorld,
      initialPositions,
      moved: false,
    };
  };

  // Focus Mode: determine related thoughts
  const focusRelatedIds = React.useMemo(() => {
    if (!focusThoughtId) return null;
    const set = new Set<string>([focusThoughtId]);
    for (const c of workspace.connections) {
      if (c.sourceId === focusThoughtId) set.add(c.targetId);
      if (c.targetId === focusThoughtId) set.add(c.sourceId);
    }
    return set;
  }, [focusThoughtId, workspace.connections]);

  const selectedThoughts = workspace.thoughts.filter((t) =>
    selectedThoughtIds.includes(t.id)
  );
  const selectedConnection =
    workspace.connections.find((c) => c.id === selectedConnectionId) ?? null;

  const textureClass =
    workspace.paperTexture === 'dots'
      ? 'paper-texture-dots'
      : workspace.paperTexture === 'ruled'
      ? 'paper-texture-ruled'
      : workspace.paperTexture === 'grid'
      ? 'paper-texture-grid'
      : '';

  const cursorClass = spacePressed
    ? 'cursor-grab active:cursor-grabbing'
    : tool === 'write'
    ? 'cursor-text'
    : tool === 'draw' || tool === 'connect'
    ? 'cursor-crosshair'
    : tool === 'erase'
    ? 'cursor-cell'
    : 'cursor-default';

  const marqueeRect = marquee ? normalizeSelectionRect(marquee.start, marquee.end) : null;

  return (
    <div
      ref={containerRef}
      data-testid="infinite-canvas"
      data-tool={tool}
      data-thought-count={workspace.thoughts.length}
      data-stroke-count={workspace.strokes.length}
      data-search-filter={searchFilterActive ? 'active' : 'off'}
      onPointerDown={handleCanvasPointerDown}
      onPointerMove={handleCanvasPointerMove}
      onPointerUp={handleCanvasPointerUp}
      onPointerCancel={handleCanvasPointerUp}
      onDoubleClick={handleCanvasDoubleClick}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const file = e.dataTransfer.files?.[0];
        if (file) {
          handleUploadAnyFile(file);
        }
      }}
      className={`relative h-screen w-screen overflow-hidden bg-[#F8F5EE] paper-grain touch-none select-none ${cursorClass}`}
    >
      {/* Infinite moving paper texture layer synced to camera */}
      {textureClass && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 ${textureClass}`}
          style={{
            backgroundPosition: `${camera.x}px ${camera.y}px`,
            opacity: Math.min(1, Math.max(0.35, camera.zoom)),
          }}
        />
      )}

      {/* World-space transform layer */}
      <div
        style={{
          transform: `translate3d(${camera.x}px, ${camera.y}px, 0) scale(${camera.zoom})`,
          transformOrigin: '0 0',
        }}
        className="absolute left-0 top-0 h-0 w-0 will-change-transform"
      >
        <InkCanvasLayer
          thoughts={workspace.thoughts}
          thoughtSizes={thoughtSizes}
          connections={workspace.connections}
          strokes={workspace.strokes}
          activeStroke={activeStroke}
          groups={workspace.groups}
          selectedConnectionId={selectedConnectionId}
          focusThoughtId={focusThoughtId}
          searchFilterIds={searchFilterActive ? searchHighlightIds : null}
          connectPreview={connectPreview}
          onSelectConnection={(id) => {
            setSelectedConnectionId(id);
            setSelectedThoughtIds([]);
          }}
          onAcceptConnection={(id) => dispatch({ type: 'ACCEPT_CONNECTION', id })}
          onDismissConnection={(id) => dispatch({ type: 'DELETE_CONNECTION', id })}
          onDeleteGroup={(id) => dispatch({ type: 'DELETE_GROUP', id })}
        />

        {workspace.thoughts.map((thought) => {
          const isMatch = searchHighlightIds.has(thought.id);
          const isFilteredOut = searchFilterActive && !isMatch;
          return (
            <ThoughtItem
              key={thought.id}
              thought={thought}
              isSelected={selectedThoughtIds.includes(thought.id)}
              isResizing={resizingThoughtId === thought.id}
              isSearchMatch={isMatch}
              isFilteredOut={isFilteredOut}
              semanticScore={searchScores[thought.id]}
              isDimmed={Boolean(focusRelatedIds && !focusRelatedIds.has(thought.id))}
              isConnectSource={connectSourceId === thought.id}
              isEditing={editingThoughtId === thought.id}
              toolMode={tool}
              onPointerDown={handleThoughtPointerDown}
              onStartResize={handleStartResize}
              onDoubleClick={(t) => {
                if (t.style === 'image' || t.style === 'document' || t.style === 'pdf') {
                  setEditingFileThoughtId(t.id);
                } else {
                  setEditingThoughtId(t.id);
                }
              }}
              onOpenFileEditor={(t) => setEditingFileThoughtId(t.id)}
              onCommitEdit={(id, nextText) => {
                const trimmed = nextText.trim();
                if (trimmed) {
                  dispatch({ type: 'UPDATE_THOUGHT', id, patch: { text: trimmed } });
                }
                setEditingThoughtId(null);
              }}
              onCancelEdit={() => setEditingThoughtId(null)}
              onAcceptAi={(id) => dispatch({ type: 'ACCEPT_AI_THOUGHT', id })}
              onDiscardAi={(id) => dispatch({ type: 'DISCARD_AI_THOUGHT', id })}
              onMeasure={handleMeasureThought}
            />
          );
        })}

        {/* Instant borderless inline ink writer */}
        {quickDraft && (
          <div
            style={{
              position: 'absolute',
              left: quickDraft.x,
              top: quickDraft.y,
              width: 280,
            }}
            onPointerDown={(e) => e.stopPropagation()}
            className="z-20 border-b border-dashed border-[#274878]/50 pb-1"
          >
            <textarea
              ref={quickInputRef}
              aria-label="New thought"
              dir={detectTextDirection(quickDraft.text)}
              value={quickDraft.text}
              onChange={(e) =>
                setQuickDraft((prev) => (prev ? { ...prev, text: e.target.value } : null))
              }
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setQuickDraft(null);
                } else if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  commitQuickDraft();
                }
              }}
              onBlur={() => {
                if (Date.now() - quickDraft.openedAt > 200) {
                  commitQuickDraft();
                }
              }}
              placeholder={
                writeHandwriting
                  ? 'Write in handwriting… (Enter)'
                  : 'Write a thought… (Enter to place)'
              }
              rows={Math.max(1, quickDraft.text.split('\n').length)}
              style={{ color: INK_HEX[inkColor] }}
              className={[
                'w-full resize-none bg-transparent outline-none placeholder:text-[#868074]/75',
                writeHandwriting
                  ? 'font-handwritten text-[24px] leading-[1.3]'
                  : 'font-body text-[17px] leading-[1.55]',
              ].join(' ')}
            />
          </div>
        )}

        {/* Shift+Drag Marquee box */}
        {marqueeRect && (
          <div
            style={{
              position: 'absolute',
              left: marqueeRect.x,
              top: marqueeRect.y,
              width: marqueeRect.width,
              height: marqueeRect.height,
            }}
            className="pointer-events-none border border-dashed border-[#274878]/65 bg-[#274878]/6 rounded-sm"
          />
        )}
      </div>

      {/* Empty sheet quiet prompt (zero clutter, vanishes as soon as user writes) */}
      {workspace.thoughts.length === 0 && workspace.strokes.length === 0 && !quickDraft && (
        <div className="pointer-events-none fixed inset-0 flex items-center justify-center p-6">
          <div className="max-w-md text-center">
            <p className="font-editorial text-2xl text-[#1F232B]/75">
              A fresh sheet of paper.
            </p>
            <p className="mt-2 text-sm text-[#68635A]">
              Double-click anywhere or press T to write. Arabic and English flow naturally.
            </p>
          </div>
        </div>
      )}

      {/* Focus mode quiet exit indicator */}
      {focusThoughtId && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="pointer-events-auto fixed left-1/2 bottom-20 z-30 -translate-x-1/2"
        >
          <button
            type="button"
            onClick={() => onSetFocusThoughtId(null)}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#DDD5C5] bg-[#FBF9F4] px-3.5 py-1.5 text-xs font-medium text-[#1F232B] shadow-sm hover:bg-[#EFEAE0]"
          >
            <span>Focus mode active</span>
            <X className="h-3.5 w-3.5 text-[#5B574F]" />
          </button>
        </div>
      )}

      {/* Connect mode gentle inline instruction */}
      {tool === 'connect' && (
        <div className="pointer-events-none fixed left-1/2 bottom-20 z-20 -translate-x-1/2">
          <span className="rounded-lg border border-[#DDD5C5] bg-[#FBF9F4]/95 px-3 py-1 text-xs text-[#5B574F] shadow-sm">
            {connectSourceId
              ? 'Now click a second thought to draw an ink connection'
              : 'Click a thought to start a connection'}
          </span>
        </div>
      )}

      {/* Contextual Floating Action Strip */}
      <ContextualMenu
        selectedThoughts={selectedThoughts}
        selectedConnection={selectedConnection}
        focusThoughtId={focusThoughtId}
        aiBusyAction={aiBusyAction}
        onUpdateThought={(id, patch) => dispatch({ type: 'UPDATE_THOUGHT', id, patch })}
        onScaleThought={(id, nextScale) =>
          dispatch({ type: 'SCALE_THOUGHT', id, scale: nextScale, recordHistory: true })
        }
        onOpenFileEditor={(t) => setEditingFileThoughtId(t.id)}
        onDeleteSelectedThoughts={() => {
          dispatch({ type: 'DELETE_THOUGHTS', ids: selectedThoughtIds });
          setSelectedThoughtIds([]);
        }}
        onToggleFocus={(tid) =>
          onSetFocusThoughtId(focusThoughtId === tid ? null : tid)
        }
        onFindConnections={onFindConnections}
        onExpandThoughts={onExpandThoughts}
        onCreateGroup={(label, ids) =>
          dispatch({ type: 'ADD_GROUP', label, thoughtIds: ids, inkColor: 'graphite' })
        }
        onInspectHistory={onInspectHistory}
        onUpdateConnectionLabel={(id, label) =>
          dispatch({ type: 'UPDATE_CONNECTION_LABEL', id, label })
        }
        onFlipConnection={(id) => dispatch({ type: 'FLIP_CONNECTION', id })}
        onAcceptConnection={(id) => dispatch({ type: 'ACCEPT_CONNECTION', id })}
        onDeleteConnection={(id) => {
          dispatch({ type: 'DELETE_CONNECTION', id });
          setSelectedConnectionId(null);
        }}
      />

      {/* Spatial Minimap */}
      <Minimap
        thoughts={workspace.thoughts}
        connections={workspace.connections}
        strokes={workspace.strokes}
        camera={camera}
        viewport={viewport}
        onJumpToWorld={jumpToWorld}
      />

      {/* Minimal Floating Ink Toolbar */}
      <FloatingToolbar
        tool={tool}
        onSelectTool={(nextTool) => {
          setTool(nextTool);
          setConnectSourceId(null);
          setConnectPreview(null);
        }}
        inkColor={inkColor}
        onSelectInkColor={setInkColor}
        penSize={penSize}
        onSelectPenSize={setPenSize}
        writeHandwriting={writeHandwriting}
        onToggleWriteHandwriting={() => setWriteHandwriting((prev) => !prev)}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={() => dispatch({ type: 'UNDO' })}
        onRedo={() => dispatch({ type: 'REDO' })}
        zoom={camera.zoom}
        onZoomIn={() => {
          const next = zoomCameraAtPoint(
            camera,
            camera.zoom * 1.18,
            viewport.width / 2,
            viewport.height / 2
          );
          dispatch({ type: 'SET_CAMERA', camera: next });
        }}
        onZoomOut={() => {
          const next = zoomCameraAtPoint(
            camera,
            camera.zoom / 1.18,
            viewport.width / 2,
            viewport.height / 2
          );
          dispatch({ type: 'SET_CAMERA', camera: next });
        }}
        onFitView={fitAll}
        onOpenAskPanel={() => onOpenAskPanel(selectedThoughtIds)}
        onQuickAddThought={startQuickCapture}
        onInsertImage={handleInsertImage}
        driveMenuOpen={driveMenuOpen}
        onToggleDriveMenu={() => {
          setExportOpen(false);
          setImageStudioOpen(false);
          setDriveMenuOpen((prev) => !prev);
        }}
        onCloseDriveMenu={() => setDriveMenuOpen(false)}
        driveLoading={driveLoading}
        onOpenGooglePicker={handleOpenGooglePicker}
        onUploadAnyFile={handleUploadAnyFile}
        exportOpen={exportOpen}
        onToggleExportOpen={() => {
          setImageStudioOpen(false);
          setDriveMenuOpen(false);
          setExportOpen((prev) => !prev);
        }}
        onCloseExport={() => setExportOpen(false)}
        exportBusy={exportBusy}
        onExport={handleExportCanvas}
        imageStudioOpen={imageStudioOpen}
        onToggleImageStudio={() => {
          setExportOpen(false);
          setDriveMenuOpen(false);
          setImageGenError(null);
          setImageStudioOpen((prev) => !prev);
        }}
        onCloseImageStudio={() => setImageStudioOpen(false)}
        imageGenerating={imageGenerating}
        imageGenError={imageGenError}
        onGenerateReferenceImage={handleGenerateReferenceImage}
        snapToast={snapToast}
        voiceStatus={voice.status}
        voiceElapsedSec={voice.elapsedSec}
        voiceLivePreview={voice.livePreview}
        voiceError={voice.error}
        onToggleVoice={voice.toggleRecording}
        onCancelVoice={voice.cancelRecording}
        onClearVoiceError={voice.clearError}
        paperTexture={workspace.paperTexture}
        onCyclePaperTexture={onCyclePaperTexture}
        onOpenTimeline={onOpenTimeline}
        onOpenShortcuts={onOpenShortcuts}
        account={account}
        authBusy={authBusy}
        onSignIn={onSignIn}
        onSignOut={onSignOut}
      />

      {/* Interactive Image / PDF / Google Docs Studio */}
      <DriveFileEditorModal
        thought={
          editingFileThoughtId
            ? workspace.thoughts.find((t) => t.id === editingFileThoughtId) ?? null
            : null
        }
        onClose={() => setEditingFileThoughtId(null)}
        onSaveToCanvas={(thoughtId, patch) => {
          dispatch({
            type: 'UPDATE_THOUGHT',
            id: thoughtId,
            patch,
          });
        }}
        onSaveToDrive={handleSaveFileToDrive}
        onExtractThoughts={handleExtractThoughtsFromFile}
      />
    </div>
  );
}
