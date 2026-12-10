'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CloudUpload,
  ExternalLink,
  FileText,
  Highlighter,
  Image as ImageIcon,
  Loader2,
  PenTool,
  RotateCw,
  Sparkles,
  Type,
  Undo2,
  X,
} from 'lucide-react';
import {
  computeDriveSaveStrategy,
  extractDocumentSnippets,
} from '@/lib/drive-files';
import { detectTextDirection } from '@/lib/canvas-math';
import { INK_HEX, type DriveAttachmentMeta, type InkColor, type Thought } from '@/lib/types';

interface DriveFileEditorModalProps {
  thought: Thought | null;
  onClose: () => void;
  onSaveToCanvas: (
    thoughtId: string,
    patch: {
      text?: string;
      imageDataUrl?: string;
      fileMeta?: DriveAttachmentMeta;
    }
  ) => void;
  onSaveToDrive: (params: {
    thoughtId: string;
    mode: 'update' | 'create_copy';
    fileId?: string;
    name: string;
    mimeType: string;
    targetDriveMimeType?: string;
    textContent?: string;
    base64Data?: string;
  }) => Promise<{ webViewLink?: string; id?: string; name?: string } | null>;
  onExtractThoughts: (sourceThought: Thought, snippets: string[]) => void;
}

type ImageDrawTool = 'pen' | 'highlighter' | 'stamp';

const INK_CHOICES: InkColor[] = ['charcoal', 'blue', 'sienna', 'forest', 'graphite'];

function dataUrlToBlobUrl(dataUrl: string): string | null {
  try {
    const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (!match) return null;
    const mime = match[1];
    const binary = atob(match[2]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: mime });
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

export function DriveFileEditorModal(props: DriveFileEditorModalProps) {
  if (!props.thought) return null;
  return (
    <DriveFileEditorModalInner
      key={props.thought.id}
      {...props}
      thought={props.thought}
    />
  );
}

function DriveFileEditorModalInner({
  thought,
  onClose,
  onSaveToCanvas,
  onSaveToDrive,
  onExtractThoughts,
}: Omit<DriveFileEditorModalProps, 'thought'> & { thought: Thought }) {
  const kind = useMemo(() => {
    if (thought.fileMeta?.kind) return thought.fileMeta.kind;
    if (thought.style === 'image') return 'image';
    if (thought.style === 'pdf') return 'pdf';
    return 'doc';
  }, [thought]);

  const [titleDraft, setTitleDraft] = useState(
    () => thought.fileMeta?.fileName || thought.text || 'Untitled'
  );
  const [textDraft, setTextDraft] = useState(
    () => thought.fileMeta?.contentText ?? (kind === 'doc' ? thought.text : '')
  );
  const [inkColor, setInkColor] = useState<InkColor>('sienna');
  const [imageTool, setImageTool] = useState<ImageDrawTool>('pen');
  const [stampText, setStampText] = useState('');
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [rotationDeg, setRotationDeg] = useState(0);
  const [pdfAnnotateMode, setPdfAnnotateMode] = useState(false);

  // Explicit confirmation dialog state before any Drive mutation
  const [confirmSaveMode, setConfirmSaveMode] = useState<'update' | 'create_copy' | null>(null);
  const [savingToDrive, setSavingToDrive] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ tone: 'info' | 'error'; text: string } | null>(
    null
  );

  // Image editor canvas refs
  const imgCanvasRef = useRef<HTMLCanvasElement>(null);
  const baseImageRef = useRef<HTMLImageElement | null>(null);
  const imgHistoryRef = useRef<string[]>([]);
  const [imgUndoCount, setImgUndoCount] = useState(0);
  const isDrawingRef = useRef(false);
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);

  // PDF ink overlay canvas ref
  const pdfCanvasRef = useRef<HTMLCanvasElement>(null);
  const pdfDrawingRef = useRef(false);

  // Escape closes confirmation first, then modal
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (confirmSaveMode) {
          setConfirmSaveMode(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [confirmSaveMode, onClose]);

  // Create safe Blob URL for PDF iframe viewing
  const pdfBlobUrl = useMemo(() => {
    if (kind !== 'pdf' || !thought.fileMeta?.pdfDataUrl) return null;
    return dataUrlToBlobUrl(thought.fileMeta.pdfDataUrl);
  }, [thought, kind]);

  useEffect(() => {
    return () => {
      if (pdfBlobUrl) URL.revokeObjectURL(pdfBlobUrl);
    };
  }, [pdfBlobUrl]);

  // Load image into HTML5 canvas editor
  const renderBaseImageToCanvas = (
    img: HTMLImageElement,
    deg: number,
    bright: number,
    contr: number
  ) => {
    const canvas = imgCanvasRef.current;
    if (!canvas) return;
    const maxW = 920;
    const maxH = 580;
    const swap = deg % 180 !== 0;
    const natW = swap ? img.naturalHeight : img.naturalWidth;
    const natH = swap ? img.naturalWidth : img.naturalHeight;
    const scale = Math.min(1, maxW / Math.max(1, natW), maxH / Math.max(1, natH));
    canvas.width = Math.max(240, Math.round(natW * scale));
    canvas.height = Math.max(180, Math.round(natH * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.filter = `brightness(${bright}%) contrast(${contr}%)`;
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((deg * Math.PI) / 180);
    const drawW = swap ? canvas.height : canvas.width;
    const drawH = swap ? canvas.width : canvas.height;
    ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();
  };

  useEffect(() => {
    if (kind !== 'image' || !thought.imageDataUrl) return;
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      baseImageRef.current = img;
      renderBaseImageToCanvas(img, 0, 100, 100);
    };
    img.src = thought.imageDataUrl;
  }, [thought, kind]);

  // Load saved PDF ink overlay when opening a PDF
  useEffect(() => {
    if (kind !== 'pdf') return;
    const canvas = pdfCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (thought.fileMeta?.annotationDataUrl) {
      const overlay = new window.Image();
      overlay.onload = () => ctx.drawImage(overlay, 0, 0, canvas.width, canvas.height);
      overlay.src = thought.fileMeta.annotationDataUrl;
    }
  }, [thought, kind]);

  const isFromDrive = thought.fileMeta?.source === 'google-drive';
  const saveStrategyUpdate = computeDriveSaveStrategy({
    kind,
    fileName: titleDraft,
    originalMimeType: thought.fileMeta?.mimeType || 'text/plain',
    driveFileId: thought.fileMeta?.driveFileId,
    preferOverwrite: true,
  });
  const saveStrategyCopy = computeDriveSaveStrategy({
    kind,
    fileName: titleDraft,
    originalMimeType: thought.fileMeta?.mimeType || 'text/plain',
    driveFileId: thought.fileMeta?.driveFileId,
    preferOverwrite: false,
  });

  const canOverwriteOriginal = Boolean(
    isFromDrive && thought.fileMeta?.driveFileId && saveStrategyUpdate.mode === 'update'
  );

  // Image canvas helpers
  const pushImgUndo = () => {
    const canvas = imgCanvasRef.current;
    if (!canvas) return;
    imgHistoryRef.current = [...imgHistoryRef.current.slice(-14), canvas.toDataURL('image/png')];
    setImgUndoCount(imgHistoryRef.current.length);
  };

  const handleImgUndo = () => {
    const prev = imgHistoryRef.current.pop();
    setImgUndoCount(imgHistoryRef.current.length);
    if (!prev || !imgCanvasRef.current) return;
    const img = new window.Image();
    img.onload = () => {
      const c = imgCanvasRef.current;
      if (!c) return;
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext('2d');
      ctx?.clearRect(0, 0, c.width, c.height);
      ctx?.drawImage(img, 0, 0);
    };
    img.src = prev;
  };

  const getCanvasPoint = (
    e: React.PointerEvent<HTMLCanvasElement>,
    canvas: HTMLCanvasElement
  ) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * canvas.width,
      y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * canvas.height,
    };
  };

  const handleImagePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = imgCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pt = getCanvasPoint(e, canvas);

    if (imageTool === 'stamp') {
      const label = stampText.trim() || 'Note';
      pushImgUndo();
      ctx.save();
      ctx.font = '600 22px Georgia, serif';
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = 'rgba(248, 245, 238, 0.92)';
      ctx.strokeStyle = INK_HEX[inkColor];
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(pt.x - 10, pt.y - 24, tw + 20, 34, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK_HEX[inkColor];
      ctx.fillText(label, pt.x, pt.y);
      ctx.restore();
      return;
    }

    canvas.setPointerCapture(e.pointerId);
    pushImgUndo();
    isDrawingRef.current = true;
    lastPtRef.current = pt;
  };

  const handleImagePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !imgCanvasRef.current || !lastPtRef.current) return;
    const canvas = imgCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pt = getCanvasPoint(e, canvas);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(lastPtRef.current.x, lastPtRef.current.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (imageTool === 'highlighter') {
      ctx.strokeStyle = 'rgba(244, 223, 146, 0.52)';
      ctx.lineWidth = 18;
    } else {
      ctx.strokeStyle = INK_HEX[inkColor];
      ctx.lineWidth = 3.2;
    }
    ctx.stroke();
    ctx.restore();
    lastPtRef.current = pt;
  };

  const handleImagePointerUp = () => {
    isDrawingRef.current = false;
    lastPtRef.current = null;
  };

  const handleApplyImageFilters = (nextDeg: number, nextBright: number, nextContr: number) => {
    if (!baseImageRef.current) return;
    pushImgUndo();
    renderBaseImageToCanvas(baseImageRef.current, nextDeg, nextBright, nextContr);
  };

  // PDF ink overlay pointer handlers
  const handlePdfOverlayDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!pdfAnnotateMode || !pdfCanvasRef.current) return;
    pdfCanvasRef.current.setPointerCapture(e.pointerId);
    pdfDrawingRef.current = true;
    lastPtRef.current = getCanvasPoint(e, pdfCanvasRef.current);
  };

  const handlePdfOverlayMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!pdfDrawingRef.current || !pdfCanvasRef.current || !lastPtRef.current) return;
    const ctx = pdfCanvasRef.current.getContext('2d');
    if (!ctx) return;
    const pt = getCanvasPoint(e, pdfCanvasRef.current);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(lastPtRef.current.x, lastPtRef.current.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.strokeStyle = INK_HEX[inkColor];
    ctx.lineWidth = 2.8;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
    lastPtRef.current = pt;
  };

  const handlePdfOverlayUp = () => {
    pdfDrawingRef.current = false;
    lastPtRef.current = null;
  };

  const buildCurrentPatch = () => {
    const cleanTitle = titleDraft.trim() || thought.text || 'Untitled';
    const existingMeta: DriveAttachmentMeta = thought.fileMeta ?? {
      fileName: cleanTitle,
      mimeType:
        kind === 'image'
          ? 'image/png'
          : kind === 'pdf'
          ? 'application/pdf'
          : 'text/plain',
      kind,
      source: 'local',
    };

    if (kind === 'image') {
      const editedDataUrl = imgCanvasRef.current?.toDataURL('image/png') || thought.imageDataUrl;
      return {
        text: cleanTitle,
        imageDataUrl: editedDataUrl,
        fileMeta: {
          ...existingMeta,
          fileName: cleanTitle,
        },
      };
    }

    if (kind === 'pdf') {
      const overlayUrl = pdfCanvasRef.current?.toDataURL('image/png');
      return {
        text: cleanTitle,
        fileMeta: {
          ...existingMeta,
          fileName: cleanTitle,
          contentText: textDraft,
          annotationDataUrl: overlayUrl,
        },
      };
    }

    return {
      text: cleanTitle,
      fileMeta: {
        ...existingMeta,
        fileName: cleanTitle,
        contentText: textDraft,
      },
    };
  };

  const handleSaveCanvasOnly = () => {
    const patch = buildCurrentPatch();
    onSaveToCanvas(thought.id, patch);
    setStatusMsg({ tone: 'info', text: 'Saved edits directly to your canvas sheet.' });
  };

  const handleConfirmDriveSave = async () => {
    if (!confirmSaveMode) return;
    const mode = confirmSaveMode;
    setConfirmSaveMode(null);
    setSavingToDrive(true);
    setStatusMsg(null);

    try {
      const patch = buildCurrentPatch();
      onSaveToCanvas(thought.id, patch);

      const strategy = mode === 'update' ? saveStrategyUpdate : saveStrategyCopy;
      const result = await onSaveToDrive({
        thoughtId: thought.id,
        mode,
        fileId: mode === 'update' ? thought.fileMeta?.driveFileId : undefined,
        name: strategy.suggestedName,
        mimeType: strategy.uploadMimeType,
        targetDriveMimeType: strategy.targetDriveMimeType,
        textContent:
          kind === 'image'
            ? undefined
            : kind === 'pdf'
            ? `# ${titleDraft}\n\n${textDraft || '(Annotated in Thoughtspace)'}`
            : textDraft,
        base64Data: kind === 'image' ? patch.imageDataUrl : undefined,
      });

      if (result) {
        onSaveToCanvas(thought.id, {
          ...patch,
          fileMeta: {
            ...patch.fileMeta,
            driveFileId: result.id || patch.fileMeta.driveFileId,
            webViewLink: result.webViewLink || patch.fileMeta.webViewLink,
            source: 'google-drive',
            lastSyncedAt: Date.now(),
          },
        });
        setStatusMsg({
          tone: 'info',
          text:
            mode === 'update'
              ? `Updated “${result.name || strategy.suggestedName}” in Google Drive.`
              : `Saved new copy “${result.name || strategy.suggestedName}” to Google Drive.`,
        });
      }
    } catch (err) {
      setStatusMsg({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Could not save changes to Google Drive.',
      });
    } finally {
      setSavingToDrive(false);
    }
  };

  const handleExtractToCanvas = () => {
    const snippets = extractDocumentSnippets(textDraft, 6);
    if (snippets.length === 0) {
      setStatusMsg({
        tone: 'error',
        text: 'Add at least one line of notes or text first to extract thoughts onto the canvas.',
      });
      return;
    }
    const patch = buildCurrentPatch();
    onSaveToCanvas(thought.id, patch);
    onExtractThoughts(thought, snippets);
    onClose();
  };

  const activeDir = detectTextDirection(textDraft || titleDraft);
  const wordCount = textDraft.trim() ? textDraft.trim().split(/\s+/).length : 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Edit ${kind === 'image' ? 'image' : kind === 'pdf' ? 'PDF document' : 'document'}`}
      data-testid="drive-file-editor-modal"
      onClick={onClose}
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F232B]/35 p-3 sm:p-5 backdrop-blur-[2px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[#DDD5C5] bg-[#FBF9F4] shadow-[0_24px_64px_rgba(31,35,43,0.22)]"
      >
        {/* Editorial Studio Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E3DCCD] bg-[#F8F5EE] px-5 py-3.5">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EFEAE0] text-[#274878]">
              {kind === 'image' ? (
                <ImageIcon className="h-4 w-4" />
              ) : (
                <FileText className="h-4 w-4" />
              )}
            </span>
            <input
              type="text"
              dir="auto"
              aria-label="File title"
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              className="min-w-0 flex-1 bg-transparent font-editorial text-lg font-medium text-[#1F232B] outline-none focus:border-b focus:border-[#274878]"
            />
            <span className="hidden sm:inline rounded-md border border-[#DDD5C5] bg-[#FBF9F4] px-2 py-0.5 font-code text-[11px] uppercase text-[#68635A]">
              {kind === 'image' ? 'Image' : kind === 'pdf' ? 'PDF' : 'Doc'}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {thought.fileMeta?.webViewLink && (
              <a
                href={thought.fileMeta.webViewLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#DDD5C5] bg-[#FBF9F4] px-2.5 text-xs font-medium text-[#5B574F] hover:border-[#274878] hover:text-[#274878] transition-colors"
              >
                <span>Open in Drive</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close file editor"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#68635A] hover:bg-[#EFEAE0]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Status feedback strip */}
        {statusMsg && (
          <div
            role={statusMsg.tone === 'error' ? 'alert' : 'status'}
            className={[
              'flex items-center justify-between border-b px-5 py-2 text-xs',
              statusMsg.tone === 'error'
                ? 'border-[#A64B2A]/25 bg-[#FBF4F0] text-[#8A3B1E]'
                : 'border-[#2E5A44]/25 bg-[#F1F7F4] text-[#2E5A44]',
            ].join(' ')}
          >
            <span>{statusMsg.text}</span>
            <button
              type="button"
              onClick={() => setStatusMsg(null)}
              aria-label="Dismiss status message"
              className="opacity-70 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Main Studio Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {kind === 'image' && (
            <div className="flex flex-col gap-3">
              {/* Image editing controls */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E3DCCD] bg-[#F8F5EE] px-3 py-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setImageTool('pen')}
                    aria-pressed={imageTool === 'pen'}
                    className={[
                      'inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors',
                      imageTool === 'pen'
                        ? 'bg-[#1F232B] text-[#F8F5EE]'
                        : 'text-[#5B574F] hover:bg-[#EFEAE0]',
                    ].join(' ')}
                  >
                    <PenTool className="h-3.5 w-3.5" />
                    <span>Ink Pen</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setImageTool('highlighter')}
                    aria-pressed={imageTool === 'highlighter'}
                    className={[
                      'inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors',
                      imageTool === 'highlighter'
                        ? 'bg-[#1F232B] text-[#F8F5EE]'
                        : 'text-[#5B574F] hover:bg-[#EFEAE0]',
                    ].join(' ')}
                  >
                    <Highlighter className="h-3.5 w-3.5" />
                    <span>Highlight</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setImageTool('stamp')}
                    aria-pressed={imageTool === 'stamp'}
                    className={[
                      'inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors',
                      imageTool === 'stamp'
                        ? 'bg-[#1F232B] text-[#F8F5EE]'
                        : 'text-[#5B574F] hover:bg-[#EFEAE0]',
                    ].join(' ')}
                  >
                    <Type className="h-3.5 w-3.5" />
                    <span>Text Stamp</span>
                  </button>
                  {imageTool === 'stamp' && (
                    <input
                      type="text"
                      dir="auto"
                      value={stampText}
                      onChange={(e) => setStampText(e.target.value)}
                      placeholder="Click image to stamp…"
                      className="h-8 w-40 rounded-lg border border-[#DDD5C5] bg-[#FBF9F4] px-2.5 text-xs text-[#1F232B] outline-none focus:border-[#274878]"
                    />
                  )}
                  <span aria-hidden="true" className="mx-1 h-4 w-px bg-[#DDD5C5]" />
                  {INK_CHOICES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setInkColor(c)}
                      aria-label={`Ink ${c}`}
                      aria-pressed={inkColor === c}
                      className={[
                        'flex h-6 w-6 items-center justify-center rounded-full',
                        inkColor === c ? 'ring-2 ring-[#274878]' : '',
                      ].join(' ')}
                    >
                      <span
                        className="h-3.5 w-3.5 rounded-full"
                        style={{ backgroundColor: INK_HEX[c] }}
                      />
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs text-[#5B574F]">
                  <label className="flex items-center gap-1.5">
                    <span>Light</span>
                    <input
                      type="range"
                      min={60}
                      max={150}
                      value={brightness}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setBrightness(val);
                        handleApplyImageFilters(rotationDeg, val, contrast);
                      }}
                      className="w-16 accent-[#274878]"
                    />
                  </label>
                  <label className="flex items-center gap-1.5">
                    <span>Contrast</span>
                    <input
                      type="range"
                      min={60}
                      max={160}
                      value={contrast}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setContrast(val);
                        handleApplyImageFilters(rotationDeg, brightness, val);
                      }}
                      className="w-16 accent-[#274878]"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const nextDeg = (rotationDeg + 90) % 360;
                      setRotationDeg(nextDeg);
                      handleApplyImageFilters(nextDeg, brightness, contrast);
                    }}
                    aria-label="Rotate image 90 degrees"
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#DDD5C5] bg-[#FBF9F4] px-2 text-xs text-[#1F232B] hover:bg-[#EFEAE0]"
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                    <span>90°</span>
                  </button>
                  <button
                    type="button"
                    disabled={imgUndoCount === 0}
                    onClick={handleImgUndo}
                    aria-label="Undo image edit"
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#DDD5C5] bg-[#FBF9F4] px-2 text-xs text-[#1F232B] hover:bg-[#EFEAE0] disabled:opacity-40"
                  >
                    <Undo2 className="h-3.5 w-3.5" />
                    <span>Undo</span>
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-center overflow-auto rounded-xl border border-[#DDD5C5] bg-[#EFEAE0]/70 p-3 min-h-[340px]">
                <canvas
                  ref={imgCanvasRef}
                  data-testid="image-editor-canvas"
                  onPointerDown={handleImagePointerDown}
                  onPointerMove={handleImagePointerMove}
                  onPointerUp={handleImagePointerUp}
                  onPointerCancel={handleImagePointerUp}
                  className="max-h-[55vh] max-w-full cursor-crosshair rounded bg-[#FBF9F4] shadow-sm touch-none"
                />
              </div>
            </div>
          )}

          {kind === 'pdf' && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="flex flex-col gap-2 lg:col-span-8">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#68635A]">
                    PDF Viewer &amp; Ink Markup
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPdfAnnotateMode((prev) => !prev)}
                      aria-pressed={pdfAnnotateMode}
                      className={[
                        'inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors',
                        pdfAnnotateMode
                          ? 'bg-[#A64B2A] text-[#F8F5EE]'
                          : 'border border-[#DDD5C5] bg-[#F8F5EE] text-[#1F232B] hover:bg-[#EFEAE0]',
                      ].join(' ')}
                    >
                      <PenTool className="h-3.5 w-3.5" />
                      <span>{pdfAnnotateMode ? 'Sketching Over PDF' : 'Sketch Over PDF'}</span>
                    </button>
                    {pdfAnnotateMode && (
                      <button
                        type="button"
                        onClick={() => {
                          const c = pdfCanvasRef.current;
                          c?.getContext('2d')?.clearRect(0, 0, c.width, c.height);
                        }}
                        className="rounded-lg border border-[#DDD5C5] px-2 py-1 text-xs text-[#68635A] hover:bg-[#EFEAE0]"
                      >
                        Clear Ink
                      </button>
                    )}
                  </div>
                </div>

                <div className="relative h-[52vh] min-h-[340px] w-full overflow-hidden rounded-xl border border-[#DDD5C5] bg-[#EFEAE0]">
                  {pdfBlobUrl ? (
                    <iframe
                      title={titleDraft}
                      src={pdfBlobUrl}
                      className="h-full w-full border-0"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center p-6 text-center text-sm text-[#68635A]">
                      PDF preview unavailable inline — add margin notes on the right or open directly in Google Drive.
                    </div>
                  )}
                  <canvas
                    ref={pdfCanvasRef}
                    width={840}
                    height={560}
                    onPointerDown={handlePdfOverlayDown}
                    onPointerMove={handlePdfOverlayMove}
                    onPointerUp={handlePdfOverlayUp}
                    onPointerCancel={handlePdfOverlayUp}
                    className={[
                      'absolute inset-0 h-full w-full touch-none',
                      pdfAnnotateMode
                        ? 'pointer-events-auto cursor-crosshair'
                        : 'pointer-events-none',
                    ].join(' ')}
                  />
                </div>
              </div>

              <div className="flex flex-col gap-2 lg:col-span-4">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="pdf-margin-notes"
                    className="text-xs font-semibold uppercase tracking-[0.12em] text-[#68635A]"
                  >
                    Margin Notes &amp; Highlights
                  </label>
                  <span className="font-code text-[11px] text-[#868074]">{wordCount} words</span>
                </div>
                <textarea
                  id="pdf-margin-notes"
                  dir={activeDir}
                  value={textDraft}
                  onChange={(e) => setTextDraft(e.target.value)}
                  placeholder="Write annotations, quotes, or action items from this PDF (Arabic or English)…"
                  className="min-h-[340px] flex-1 resize-none rounded-xl border border-[#DDD5C5] bg-[#F8F5EE] p-3.5 font-body text-sm leading-relaxed text-[#1F232B] outline-none focus:border-[#274878]"
                />
              </div>
            </div>
          )}

          {kind !== 'image' && kind !== 'pdf' && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between text-xs text-[#68635A]">
                <span>Direct Manuscript Editor (English &amp; العربية)</span>
                <span className="font-code text-[11px] tabular-nums">{wordCount} words</span>
              </div>
              <textarea
                aria-label="Document content"
                data-testid="doc-editor-textarea"
                dir={activeDir}
                value={textDraft}
                onChange={(e) => setTextDraft(e.target.value)}
                placeholder="Write or edit your Google Doc / text notes here…"
                className="min-h-[48vh] w-full resize-y rounded-xl border border-[#DDD5C5] bg-[#F8F5EE] p-4 font-body text-[15.5px] leading-[1.7] text-[#1F232B] outline-none focus:border-[#274878]"
              />
            </div>
          )}
        </div>

        {/* Studio Action Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[#E3DCCD] bg-[#F8F5EE] px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-2">
            {kind !== 'image' && (
              <button
                type="button"
                onClick={handleExtractToCanvas}
                data-testid="extract-doc-thoughts-btn"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DDD5C5] bg-[#FBF9F4] px-3 text-xs font-medium text-[#274878] hover:border-[#274878] hover:bg-[#EFEAE0] transition-colors"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Extract Lines to Canvas</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSaveCanvasOnly}
              data-testid="save-file-canvas-btn"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DDD5C5] bg-[#FBF9F4] px-3.5 text-xs font-medium text-[#1F232B] hover:bg-[#EFEAE0] transition-colors"
            >
              <Check className="h-3.5 w-3.5 text-[#2E5A44]" />
              <span>Save to Canvas</span>
            </button>

            {canOverwriteOriginal && (
              <button
                type="button"
                disabled={savingToDrive}
                onClick={() => setConfirmSaveMode('update')}
                data-testid="drive-update-trigger"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#274878] bg-[#FBF9F4] px-3.5 text-xs font-medium text-[#274878] hover:bg-[#274878]/10 disabled:opacity-50 transition-colors"
              >
                <CloudUpload className="h-3.5 w-3.5" />
                <span>Update Original in Drive</span>
              </button>
            )}

            <button
              type="button"
              disabled={savingToDrive}
              onClick={() => setConfirmSaveMode('create_copy')}
              data-testid="drive-save-trigger"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#274878] px-3.5 text-xs font-medium text-[#F8F5EE] hover:bg-[#1E3961] disabled:opacity-50 transition-colors"
            >
              {savingToDrive ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CloudUpload className="h-3.5 w-3.5" />
              )}
              <span>
                {kind === 'pdf' ? 'Save Notes to Drive' : 'Save Copy to Drive'}
              </span>
            </button>
          </div>
        </div>

        {/* Mandatory explicit confirmation dialog before any Google Drive write/update */}
        {confirmSaveMode && (
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-drive-save-title"
            data-testid="drive-save-confirm-dialog"
            className="absolute inset-0 z-20 flex items-center justify-center bg-[#1F232B]/40 p-4 backdrop-blur-[1px]"
          >
            <div className="w-full max-w-md rounded-xl border border-[#DDD5C5] bg-[#FBF9F4] p-5 shadow-xl">
              <h3
                id="confirm-drive-save-title"
                className="font-editorial text-lg font-medium text-[#1F232B]"
              >
                {confirmSaveMode === 'update'
                  ? `Update “${titleDraft}” in Google Drive?`
                  : `Save “${saveStrategyCopy.suggestedName}” to Google Drive?`}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#5B574F]">
                {confirmSaveMode === 'update'
                  ? 'This will overwrite the existing file content in your Google Drive with your edits from Thoughtspace.'
                  : 'This will create a new file in your Google Drive containing your edited work. Your original file will remain untouched.'}
              </p>
              <div className="mt-5 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmSaveMode(null)}
                  className="h-9 rounded-lg border border-[#DDD5C5] bg-[#F8F5EE] px-3.5 text-xs font-medium text-[#5B574F] hover:bg-[#EFEAE0]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDriveSave}
                  data-testid="drive-save-confirm-btn"
                  className="h-9 rounded-lg bg-[#274878] px-4 text-xs font-medium text-[#F8F5EE] hover:bg-[#1E3961]"
                >
                  {confirmSaveMode === 'update' ? 'Confirm Update' : 'Confirm Save'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
