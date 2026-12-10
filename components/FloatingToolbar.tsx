'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Download,
  Eraser,
  FileImage,
  FileText,
  FolderOpen,
  GitBranch,
  ImagePlus,
  Keyboard,
  LayoutGrid,
  Layers,
  Loader2,
  LogIn,
  LogOut,
  Maximize2,
  Mic,
  Minus,
  MousePointer2,
  PenLine,
  PenTool,
  Plus,
  Redo2,
  Sparkles,
  Square,
  Type,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import {
  INK_HEX,
  INK_LABELS,
  type InkColor,
  type PaperTexture,
  type ToolMode,
} from '@/lib/types';
import type { ExportFormat, ExportScope } from '@/lib/canvas-export';
import type { VoiceCaptureStatus } from '@/hooks/use-voice-capture';
import type { AccountSummary } from './EntryDesk';

interface FloatingToolbarProps {
  tool: ToolMode;
  onSelectTool: (tool: ToolMode) => void;
  inkColor: InkColor;
  onSelectInkColor: (color: InkColor) => void;
  penSize: number;
  onSelectPenSize: (size: number) => void;
  writeHandwriting: boolean;
  onToggleWriteHandwriting: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFitView: () => void;
  onOpenAskPanel: () => void;
  onQuickAddThought: () => void;
  onInsertImage: (file: File) => void;
  driveMenuOpen: boolean;
  onToggleDriveMenu: () => void;
  onCloseDriveMenu: () => void;
  driveLoading: boolean;
  onOpenGooglePicker: () => void;
  onUploadAnyFile: (file: File) => void;
  exportOpen: boolean;
  onToggleExportOpen: () => void;
  onCloseExport: () => void;
  exportBusy: ExportFormat | null;
  onExport: (scope: ExportScope, format: ExportFormat) => void;
  imageStudioOpen: boolean;
  onToggleImageStudio: () => void;
  onCloseImageStudio: () => void;
  imageGenerating: boolean;
  imageGenError: string | null;
  onGenerateReferenceImage: (params: {
    prompt: string;
    aspectRatio: '4:3' | '1:1' | '16:9';
    palette: 'editorial' | 'sepia' | 'blueprint';
  }) => void;
  snapToast: string | null;
  voiceStatus: VoiceCaptureStatus;
  voiceElapsedSec: number;
  voiceLivePreview: string;
  voiceError: string | null;
  onToggleVoice: () => void;
  onCancelVoice: () => void;
  onClearVoiceError: () => void;
  paperTexture?: PaperTexture;
  onCyclePaperTexture?: () => void;
  onOpenTimeline?: () => void;
  onOpenShortcuts?: () => void;
  account?: AccountSummary | null;
  authBusy?: boolean;
  onSignIn?: () => void;
  onSignOut?: () => void;
}

const INK_OPTIONS: InkColor[] = ['charcoal', 'blue', 'sienna', 'forest', 'graphite'];

function formatVoiceTimer(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export function FloatingToolbar({
  tool,
  onSelectTool,
  inkColor,
  onSelectInkColor,
  penSize,
  onSelectPenSize,
  writeHandwriting,
  onToggleWriteHandwriting,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  zoom,
  onZoomIn,
  onZoomOut,
  onFitView,
  onOpenAskPanel,
  onQuickAddThought,
  onInsertImage,
  driveMenuOpen,
  onToggleDriveMenu,
  onCloseDriveMenu,
  driveLoading,
  onOpenGooglePicker,
  onUploadAnyFile,
  exportOpen,
  onToggleExportOpen,
  onCloseExport,
  exportBusy,
  onExport,
  imageStudioOpen,
  onToggleImageStudio,
  onCloseImageStudio,
  imageGenerating,
  imageGenError,
  onGenerateReferenceImage,
  snapToast,
  voiceStatus,
  voiceElapsedSec,
  voiceLivePreview,
  voiceError,
  onToggleVoice,
  onCancelVoice,
  onClearVoiceError,
  paperTexture = 'blank',
  onCyclePaperTexture,
  onOpenTimeline,
  onOpenShortcuts,
  account = null,
  authBusy = false,
  onSignIn,
  onSignOut,
}: FloatingToolbarProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const anyFileInputRef = useRef<HTMLInputElement>(null);
  const [exportScope, setExportScope] = useState<ExportScope>('viewport');
  const [imgPrompt, setImgPrompt] = useState('');
  const [imgAspect, setImgAspect] = useState<'4:3' | '1:1' | '16:9'>('4:3');
  const [imgPalette, setImgPalette] = useState<'editorial' | 'sepia' | 'blueprint'>('editorial');
  const [mobileStudioOpen, setMobileStudioOpen] = useState(false);

  useEffect(() => {
    if (!mobileStudioOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setMobileStudioOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileStudioOpen]);

  const tools: { id: ToolMode; label: string; shortcut: string; icon: React.ReactNode }[] = [
    { id: 'select', label: 'Select', shortcut: 'V', icon: <MousePointer2 className="h-4 w-4" /> },
    { id: 'write', label: 'Write', shortcut: 'T', icon: <Type className="h-4 w-4" /> },
    { id: 'draw', label: 'Draw', shortcut: 'D', icon: <PenTool className="h-4 w-4" /> },
    { id: 'erase', label: 'Erase', shortcut: 'E', icon: <Eraser className="h-4 w-4" /> },
    { id: 'connect', label: 'Connect', shortcut: 'C', icon: <GitBranch className="h-4 w-4" /> },
  ];

  const isListening = voiceStatus === 'listening';
  const isTranscribing = voiceStatus === 'transcribing';

  return (
    <>
      {/* Hidden file inputs */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            onInsertImage(file);
            onCloseImageStudio();
            setMobileStudioOpen(false);
          }
          e.target.value = '';
        }}
      />
      <input
        ref={anyFileInputRef}
        type="file"
        data-testid="drive-local-file-input"
        accept="image/*,.pdf,.txt,.md,.markdown,.csv,.json,application/pdf,text/plain,text/markdown"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            onUploadAnyFile(file);
            onCloseDriveMenu();
            setMobileStudioOpen(false);
          }
          e.target.value = '';
        }}
      />

      {/* Popovers, contextual draw/write sub-strip, voice bar & desktop floating tray */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
        className="pointer-events-none fixed inset-x-0 bottom-[72px] sm:bottom-3 z-30 flex flex-col items-center gap-2 px-3"
      >
        {/* Shape snap feedback strip */}
        {snapToast && !isListening && !isTranscribing && (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-auto rounded-lg border border-[#274878]/35 bg-[#FBF9F4]/96 px-3 py-1 text-xs font-medium text-[#274878] shadow-sm backdrop-blur-sm"
          >
            {snapToast}
          </div>
        )}

        {/* Google Drive Picker & Files popover */}
        {driveMenuOpen && !isListening && !isTranscribing && (
          <div
            role="dialog"
            aria-label="Google Drive Picker and file import"
            data-testid="drive-picker-popover"
            className="pointer-events-auto flex w-[328px] max-w-[92vw] flex-col gap-2.5 rounded-xl border border-[#DDD5C5] bg-[#FBF9F4]/98 p-3.5 shadow-[0_12px_34px_rgba(31,35,43,0.14)] backdrop-blur-sm"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <FolderOpen className="h-3.5 w-3.5 text-[#274878]" />
                <span className="text-xs font-semibold uppercase tracking-[0.12em] text-[#68635A]">
                  Google Drive &amp; Files
                </span>
              </div>
              <button
                type="button"
                onClick={onCloseDriveMenu}
                aria-label="Close Google Drive menu"
                className="flex h-7 w-7 items-center justify-center rounded-md text-[#68635A] hover:bg-[#EFEAE0]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <p className="text-xs leading-relaxed text-[#5B574F]">
              Bring images, PDFs, or Google Docs straight onto your sheet—annotate, edit, and save updates back to Drive.
            </p>

            <button
              type="button"
              disabled={driveLoading}
              onClick={onOpenGooglePicker}
              data-testid="open-google-picker-btn"
              className="inline-flex h-10 sm:h-9 w-full items-center justify-center gap-2 rounded-lg bg-[#274878] px-3 text-xs font-medium text-[#F8F5EE] hover:bg-[#1E3961] disabled:opacity-55 transition-colors"
            >
              {driveLoading ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Opening Google Picker…</span>
                </>
              ) : (
                <>
                  <FolderOpen className="h-3.5 w-3.5" />
                  <span>Pick from Google Drive</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={driveLoading}
              onClick={() => anyFileInputRef.current?.click()}
              data-testid="upload-local-file-btn"
              className="inline-flex h-10 sm:h-9 w-full items-center justify-center gap-2 rounded-lg border border-[#DDD5C5] bg-[#F8F5EE] px-3 text-xs font-medium text-[#1F232B] hover:border-[#274878]/50 hover:bg-[#EFEAE0] transition-colors"
            >
              <Upload className="h-3.5 w-3.5 text-[#5B574F]" />
              <span>Upload Image, PDF, or Text/Doc</span>
            </button>
          </div>
        )}

        {/* AI Reference Image Studio popover */}
        {imageStudioOpen && !driveMenuOpen && !isListening && !isTranscribing && (
          <div
            role="dialog"
            aria-label="Generate AI reference image"
            className="pointer-events-auto flex w-[348px] max-w-[92vw] flex-col gap-2.5 rounded-xl border border-[#DDD5C5] bg-[#FBF9F4]/98 p-3.5 shadow-[0_12px_34px_rgba(31,35,43,0.14)] backdrop-blur-sm"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <ImagePlus className="h-3.5 w-3.5 text-[#274878]" />
                <span className="text-xs font-semibold uppercase tracking-[0.12em] text-[#68635A]">
                  AI Reference Image
                </span>
              </div>
              <button
                type="button"
                onClick={onCloseImageStudio}
                aria-label="Close AI image studio"
                className="flex h-7 w-7 items-center justify-center rounded-md text-[#68635A] hover:bg-[#EFEAE0]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!imgPrompt.trim() || imageGenerating) return;
                onGenerateReferenceImage({
                  prompt: imgPrompt.trim(),
                  aspectRatio: imgAspect,
                  palette: imgPalette,
                });
              }}
              className="flex flex-col gap-2.5"
            >
              <input
                type="text"
                autoFocus
                dir="auto"
                value={imgPrompt}
                onChange={(e) => setImgPrompt(e.target.value)}
                placeholder="Describe a visual reference, diagram, or sketch…"
                aria-label="Reference image prompt"
                className="w-full rounded-lg border border-[#DDD5C5] bg-[#F8F5EE] px-2.5 py-2 text-xs text-[#1F232B] outline-none placeholder:text-[#868074] focus:border-[#274878]"
              />

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1" role="group" aria-label="Aspect ratio">
                  {(['4:3', '1:1', '16:9'] as const).map((ratio) => (
                    <button
                      key={ratio}
                      type="button"
                      onClick={() => setImgAspect(ratio)}
                      aria-pressed={imgAspect === ratio}
                      className={[
                        'rounded-md px-2 py-1 font-code text-[11px] transition-colors',
                        imgAspect === ratio
                          ? 'bg-[#1F232B] text-[#F8F5EE]'
                          : 'bg-[#EFEAE0] text-[#5B574F] hover:text-[#1F232B]',
                      ].join(' ')}
                    >
                      {ratio}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1" role="group" aria-label="Ink palette">
                  {(
                    [
                      { id: 'editorial', label: 'Ink' },
                      { id: 'sepia', label: 'Sepia' },
                      { id: 'blueprint', label: 'Blue' },
                    ] as const
                  ).map((pal) => (
                    <button
                      key={pal.id}
                      type="button"
                      onClick={() => setImgPalette(pal.id)}
                      aria-pressed={imgPalette === pal.id}
                      className={[
                        'rounded-md px-2 py-1 text-[11px] font-medium transition-colors',
                        imgPalette === pal.id
                          ? 'bg-[#274878] text-[#F8F5EE]'
                          : 'bg-[#EFEAE0] text-[#5B574F] hover:text-[#1F232B]',
                      ].join(' ')}
                    >
                      {pal.label}
                    </button>
                  ))}
                </div>
              </div>

              {imageGenError && (
                <p role="alert" className="text-[11px] text-[#A64B2A]">
                  {imageGenError}
                </p>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={!imgPrompt.trim() || imageGenerating}
                  className="inline-flex h-10 sm:h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#274878] px-3 text-xs font-medium text-[#F8F5EE] hover:bg-[#1E3961] disabled:opacity-45 transition-colors"
                >
                  {imageGenerating ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Composing plate…</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Generate &amp; Drop</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-10 sm:h-9 items-center justify-center rounded-lg border border-[#DDD5C5] bg-[#F8F5EE] px-2.5 text-xs font-medium text-[#5B574F] hover:bg-[#EFEAE0] hover:text-[#1F232B] transition-colors whitespace-nowrap"
                >
                  Upload
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Export PNG / Vector PDF popover */}
        {exportOpen && !imageStudioOpen && !driveMenuOpen && !isListening && !isTranscribing && (
          <div
            role="dialog"
            aria-label="Export canvas as PNG or Vector PDF"
            className="pointer-events-auto flex w-[300px] max-w-[92vw] flex-col gap-2.5 rounded-xl border border-[#DDD5C5] bg-[#FBF9F4]/98 p-3 shadow-[0_10px_30px_rgba(31,35,43,0.12)] backdrop-blur-sm"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-[0.12em] text-[#68635A]">
                Export Canvas
              </span>
              <button
                type="button"
                onClick={onCloseExport}
                aria-label="Close export menu"
                className="flex h-7 w-7 items-center justify-center rounded-md text-[#68635A] hover:bg-[#EFEAE0]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div
              role="radiogroup"
              aria-label="Export scope"
              className="grid grid-cols-2 gap-1 rounded-lg bg-[#EFEAE0] p-1"
            >
              {(
                [
                  { id: 'viewport', label: 'Current View' },
                  { id: 'full', label: 'Full Canvas' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={exportScope === opt.id}
                  onClick={() => setExportScope(opt.id)}
                  className={[
                    'rounded-md py-1.5 text-xs font-medium transition-colors',
                    exportScope === opt.id
                      ? 'bg-[#FBF9F4] text-[#1F232B] shadow-xs'
                      : 'text-[#68635A] hover:text-[#1F232B]',
                  ].join(' ')}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={Boolean(exportBusy)}
                onClick={() => onExport(exportScope, 'png')}
                className="inline-flex h-10 sm:h-9 items-center justify-center gap-1.5 rounded-lg border border-[#DDD5C5] bg-[#F8F5EE] px-3 text-xs font-medium text-[#1F232B] hover:border-[#274878]/50 hover:bg-[#EFEAE0] disabled:opacity-50 transition-colors"
              >
                {exportBusy === 'png' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#274878]" />
                ) : (
                  <FileImage className="h-3.5 w-3.5 text-[#274878]" />
                )}
                <span>PNG Image</span>
              </button>

              <button
                type="button"
                disabled={Boolean(exportBusy)}
                onClick={() => onExport(exportScope, 'pdf')}
                className="inline-flex h-10 sm:h-9 items-center justify-center gap-1.5 rounded-lg bg-[#1F232B] px-3 text-xs font-medium text-[#F8F5EE] hover:bg-[#2F3541] disabled:opacity-50 transition-colors"
              >
                {exportBusy === 'pdf' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileText className="h-3.5 w-3.5" />
                )}
                <span>Vector PDF</span>
              </button>
            </div>
          </div>
        )}

        {/* Voice capture live feedback strip */}
        {(isListening || isTranscribing) && (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-auto flex max-w-[92vw] sm:max-w-md items-center gap-2.5 rounded-xl border border-[#A64B2A]/40 bg-[#FBF9F4]/98 px-3.5 py-2 shadow-[0_6px_22px_rgba(31,35,43,0.1)] backdrop-blur-sm"
          >
            {isTranscribing ? (
              <>
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#274878]" />
                <span className="text-xs font-medium text-[#1F232B] whitespace-nowrap">
                  Transcribing spoken thought…
                </span>
              </>
            ) : (
              <>
                <Mic className="h-4 w-4 shrink-0 text-[#A64B2A]" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-xs font-medium text-[#1F232B]">
                    <span>Listening</span>
                    <span className="font-code text-[11px] tabular-nums text-[#868074]">
                      {formatVoiceTimer(voiceElapsedSec)}
                    </span>
                  </div>
                  {voiceLivePreview && (
                    <p dir="auto" className="mt-0.5 truncate text-xs text-[#5B574F]">
                      “{voiceLivePreview}”
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={onToggleVoice}
                  aria-label="Stop recording and place thought"
                  className="inline-flex h-8 sm:h-7 items-center gap-1 rounded-lg bg-[#274878] px-2.5 text-xs font-medium text-[#F8F5EE] hover:bg-[#1E3961] transition-colors whitespace-nowrap shrink-0"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>Place</span>
                </button>
                <button
                  type="button"
                  onClick={onCancelVoice}
                  aria-label="Cancel voice recording"
                  className="flex h-8 w-8 sm:h-7 sm:w-7 items-center justify-center rounded-lg text-[#68635A] hover:bg-[#EFEAE0] hover:text-[#1F232B] shrink-0"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </>
            )}
          </div>
        )}

        {/* Honest voice capture error banner */}
        {voiceError && !isListening && !isTranscribing && (
          <div
            role="alert"
            className="pointer-events-auto flex max-w-[92vw] sm:max-w-md items-center gap-2 rounded-xl border border-[#A64B2A]/35 bg-[#FBF4F0] px-3.5 py-2 text-xs text-[#8A3B1E] shadow-sm"
          >
            <span>{voiceError}</span>
            <button
              type="button"
              onClick={onClearVoiceError}
              aria-label="Dismiss voice capture error"
              className="rounded p-0.5 opacity-70 hover:opacity-100 shrink-0"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Contextual pen ink, handwriting font & nib sub-strip when Draw or Write tool is active */}
        {(tool === 'draw' || tool === 'write') &&
          !exportOpen &&
          !imageStudioOpen &&
          !driveMenuOpen &&
          !mobileStudioOpen &&
          !isListening &&
          !isTranscribing && (
            <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2 rounded-xl border border-[#DDD5C5] bg-[#FBF9F4]/95 px-3 py-1.5 shadow-[0_4px_18px_rgba(31,35,43,0.08)] backdrop-blur-sm">
              <div className="flex items-center gap-1.5" role="group" aria-label="Ink color">
                {INK_OPTIONS.map((color, idx) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => onSelectInkColor(color)}
                    aria-label={`${INK_LABELS[color]} (${idx + 1})`}
                    title={`${INK_LABELS[color]} (${idx + 1})`}
                    aria-pressed={inkColor === color}
                    className={[
                      'flex h-7 w-7 sm:h-6 sm:w-6 items-center justify-center rounded-full transition-transform',
                      inkColor === color
                        ? 'ring-2 ring-[#274878] ring-offset-1 ring-offset-[#FBF9F4] scale-105'
                        : 'hover:scale-105',
                    ].join(' ')}
                  >
                    <span
                      className="h-3.5 w-3.5 rounded-full"
                      style={{ backgroundColor: INK_HEX[color] }}
                    />
                  </button>
                ))}
              </div>

              {tool === 'draw' && (
                <>
                  <span aria-hidden="true" className="h-4 w-px bg-[#E3DCCD]" />
                  <div className="flex items-center gap-1" role="group" aria-label="Pen thickness">
                    {[
                      { label: 'Fine pen', val: 2 },
                      { label: 'Medium pen', val: 3.5 },
                      { label: 'Broad nib', val: 6 },
                    ].map((nib) => (
                      <button
                        key={nib.val}
                        type="button"
                        onClick={() => onSelectPenSize(nib.val)}
                        aria-label={nib.label}
                        aria-pressed={penSize === nib.val}
                        className={[
                          'flex h-8 w-8 sm:h-7 sm:w-7 items-center justify-center rounded-md transition-colors',
                          penSize === nib.val
                            ? 'bg-[#274878]/12 text-[#274878]'
                            : 'text-[#5B574F] hover:bg-[#EFEAE0]',
                        ].join(' ')}
                      >
                        <span
                          className="rounded-full bg-current"
                          style={{
                            width: Math.max(4, nib.val * 1.9),
                            height: Math.max(4, nib.val * 1.9),
                          }}
                        />
                      </button>
                    ))}
                  </div>
                  <span aria-hidden="true" className="hidden sm:inline h-4 w-px bg-[#E3DCCD]" />
                  <span className="hidden sm:inline text-[11px] text-[#868074] whitespace-nowrap">
                    Hold still to snap lines &amp; shapes
                  </span>
                </>
              )}

              {tool === 'write' && (
                <>
                  <span aria-hidden="true" className="h-4 w-px bg-[#E3DCCD]" />
                  <button
                    type="button"
                    onClick={onToggleWriteHandwriting}
                    aria-pressed={writeHandwriting}
                    aria-label="Toggle handwriting font (H)"
                    title="Handwriting font (H)"
                    className={[
                      'inline-flex h-8 sm:h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors whitespace-nowrap',
                      writeHandwriting
                        ? 'bg-[#1F232B] text-[#F8F5EE]'
                        : 'text-[#5B574F] hover:bg-[#EFEAE0] hover:text-[#1F232B]',
                    ].join(' ')}
                  >
                    <PenLine className="h-3.5 w-3.5" />
                    <span className="font-handwritten text-[16px] leading-none">
                      Handwriting
                    </span>
                  </button>

                  <span aria-hidden="true" className="hidden sm:inline h-4 w-px bg-[#E3DCCD]" />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="hidden sm:inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-[#5B574F] hover:bg-[#EFEAE0] hover:text-[#1F232B] transition-colors whitespace-nowrap"
                  >
                    <ImagePlus className="h-3.5 w-3.5" />
                    <span>Clip image</span>
                  </button>
                </>
              )}
            </div>
          )}

        {/* Desktop floating tray (sm+) */}
        <nav
          aria-label="Canvas tools"
          className="pointer-events-auto hidden sm:flex max-w-full items-center gap-1 overflow-x-auto rounded-2xl border border-[#DDD5C5] bg-[#FBF9F4]/96 p-1.5 shadow-[0_8px_28px_rgba(31,35,43,0.09)] backdrop-blur-sm"
        >
          {tools.map((item) => {
            const active = tool === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTool(item.id)}
                aria-label={`${item.label} tool (${item.shortcut})`}
                aria-pressed={active}
                title={`${item.label} (${item.shortcut})`}
                className={[
                  'flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl px-3 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0',
                  active
                    ? 'bg-[#1F232B] text-[#F8F5EE]'
                    : 'text-[#5B574F] hover:bg-[#EFEAE0] hover:text-[#1F232B]',
                ].join(' ')}
              >
                {item.icon}
                <span className="hidden md:inline">{item.label}</span>
              </button>
            );
          })}

          {/* Voice-to-text thought capture microphone trigger */}
          <button
            type="button"
            onClick={onToggleVoice}
            disabled={isTranscribing}
            aria-label={
              isListening
                ? 'Stop voice recording and place thought'
                : isTranscribing
                ? 'Transcribing voice thought'
                : 'Voice thought capture (M)'
            }
            aria-pressed={isListening}
            title={isListening ? 'Stop & place thought (M)' : 'Speak a thought (M)'}
            className={[
              'flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl px-3 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-60',
              isListening
                ? 'bg-[#A64B2A] text-[#F8F5EE]'
                : 'text-[#5B574F] hover:bg-[#EFEAE0] hover:text-[#1F232B]',
            ].join(' ')}
          >
            {isTranscribing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : isListening ? (
              <Square className="h-3.5 w-3.5 fill-current" />
            ) : (
              <Mic className="h-4 w-4" />
            )}
            <span className="hidden xl:inline">
              {isListening ? 'Stop' : isTranscribing ? 'Transcribing' : 'Speak'}
            </span>
          </button>

          {/* AI Reference Image generator trigger */}
          <button
            type="button"
            onClick={onToggleImageStudio}
            aria-expanded={imageStudioOpen}
            aria-label="Generate AI reference image (J)"
            title="AI Reference Image (J)"
            className={[
              'flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl px-3 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0',
              imageStudioOpen
                ? 'bg-[#1F232B] text-[#F8F5EE]'
                : 'text-[#5B574F] hover:bg-[#EFEAE0] hover:text-[#1F232B]',
            ].join(' ')}
          >
            {imageGenerating ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ImagePlus className="h-4 w-4" />
            )}
            <span className="hidden xl:inline">Image</span>
          </button>

          {/* Google Drive Picker & Files trigger */}
          <button
            type="button"
            onClick={onToggleDriveMenu}
            aria-expanded={driveMenuOpen}
            aria-label="Google Drive Picker and file import (B)"
            title="Google Drive Picker & Files (B)"
            data-testid="toolbar-drive-btn"
            className={[
              'flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl px-3 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0',
              driveMenuOpen
                ? 'bg-[#1F232B] text-[#F8F5EE]'
                : 'text-[#5B574F] hover:bg-[#EFEAE0] hover:text-[#1F232B]',
            ].join(' ')}
          >
            {driveLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FolderOpen className="h-4 w-4" />
            )}
            <span className="hidden xl:inline">Drive</span>
          </button>

          <span aria-hidden="true" className="mx-0.5 h-5 w-px bg-[#E3DCCD]" />

          {/* Undo / Redo */}
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label="Undo (U)"
            title="Undo (U or Ctrl+Z)"
            className="flex min-h-[38px] min-w-[36px] items-center justify-center rounded-xl text-[#5B574F] hover:bg-[#EFEAE0] hover:text-[#1F232B] disabled:opacity-35 disabled:hover:bg-transparent transition-colors shrink-0"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            aria-label="Redo (Y)"
            title="Redo (Y or Ctrl+Shift+Z)"
            className="flex min-h-[38px] min-w-[36px] items-center justify-center rounded-xl text-[#5B574F] hover:bg-[#EFEAE0] hover:text-[#1F232B] disabled:opacity-35 disabled:hover:bg-transparent transition-colors shrink-0"
          >
            <Redo2 className="h-4 w-4" />
          </button>

          <span aria-hidden="true" className="mx-0.5 hidden h-5 w-px bg-[#E3DCCD] md:block" />

          {/* Zoom controls */}
          <div className="hidden md:flex items-center gap-0.5">
            <button
              type="button"
              onClick={onZoomOut}
              aria-label="Zoom out (-)"
              title="Zoom out (-)"
              className="flex h-9 w-8 items-center justify-center rounded-lg text-[#5B574F] hover:bg-[#EFEAE0] hover:text-[#1F232B] transition-colors"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onFitView}
              aria-label="Fit entire canvas in view (F)"
              title="Overview: Fit all thoughts (F)"
              className="h-9 min-w-[46px] rounded-lg px-1.5 text-center font-code text-xs tabular-nums text-[#5B574F] hover:bg-[#EFEAE0] hover:text-[#1F232B] transition-colors"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={onZoomIn}
              aria-label="Zoom in (+)"
              title="Zoom in (+)"
              className="flex h-9 w-8 items-center justify-center rounded-lg text-[#5B574F] hover:bg-[#EFEAE0] hover:text-[#1F232B] transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onFitView}
              aria-label="Overview mode (F)"
              title="Fit all (F)"
              className="flex h-9 w-8 items-center justify-center rounded-lg text-[#5B574F] hover:bg-[#EFEAE0] hover:text-[#1F232B] transition-colors"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>

          <span aria-hidden="true" className="mx-0.5 h-5 w-px bg-[#E3DCCD]" />

          {/* Export PNG / Vector PDF trigger */}
          <button
            type="button"
            onClick={onToggleExportOpen}
            aria-expanded={exportOpen}
            aria-label="Export canvas to PNG or Vector PDF (X)"
            title="Export PNG or Vector PDF (X)"
            className={[
              'flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl px-2.5 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0',
              exportOpen
                ? 'bg-[#1F232B] text-[#F8F5EE]'
                : 'text-[#5B574F] hover:bg-[#EFEAE0] hover:text-[#1F232B]',
            ].join(' ')}
          >
            {exportBusy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            <span className="hidden lg:inline">Export</span>
          </button>

          {/* Contextual Ask Canvas trigger */}
          <button
            type="button"
            onClick={onOpenAskPanel}
            aria-label="Ask your canvas with AI (A)"
            title="Ask Your Canvas (A)"
            className="flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#274878] px-3.5 text-[13px] font-medium text-[#F8F5EE] hover:bg-[#1E3961] transition-colors whitespace-nowrap shrink-0"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Ask Canvas</span>
          </button>
        </nav>
      </div>

      {/* Mobile Tactile Studio Bottom Sheet (< sm) */}
      {mobileStudioOpen && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          className="fixed inset-0 z-40 sm:hidden"
        >
          <div
            aria-hidden="true"
            onClick={() => setMobileStudioOpen(false)}
            className="absolute inset-0 bg-[#1F232B]/28 backdrop-blur-[1px]"
          />
          <div
            role="dialog"
            aria-label="Mobile Studio tools"
            data-testid="mobile-studio-sheet"
            className="absolute inset-x-0 bottom-0 flex max-h-[80dvh] flex-col rounded-t-3xl border-t border-[#DDD5C5] bg-[#FBF9F4] px-4 pt-2.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-[0_-16px_40px_rgba(31,35,43,0.18)]"
          >
            <div
              aria-hidden="true"
              className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#D8D0C0]"
            />

            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="font-editorial text-lg font-medium text-[#1F232B]">
                  Studio Tools
                </h2>
                <p className="text-[11px] text-[#68635A]">
                  Pinch any note with 2 fingers to resize · {Math.round(zoom * 100)}% zoom
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMobileStudioOpen(false)}
                aria-label="Close mobile studio"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[#5B574F] hover:bg-[#EFEAE0]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto pb-2">
              {/* Row 1: Undo / Redo / New Note / Fit */}
              <div className="grid grid-cols-4 gap-2">
                <button
                  type="button"
                  disabled={!canUndo}
                  onClick={() => {
                    onUndo();
                    setMobileStudioOpen(false);
                  }}
                  className="flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-xl border border-[#E3DCCD] bg-[#F8F5EE] text-[11px] font-medium text-[#1F232B] disabled:opacity-40"
                >
                  <Undo2 className="h-4 w-4 text-[#5B574F]" />
                  <span>Undo</span>
                </button>
                <button
                  type="button"
                  disabled={!canRedo}
                  onClick={() => {
                    onRedo();
                    setMobileStudioOpen(false);
                  }}
                  className="flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-xl border border-[#E3DCCD] bg-[#F8F5EE] text-[11px] font-medium text-[#1F232B] disabled:opacity-40"
                >
                  <Redo2 className="h-4 w-4 text-[#5B574F]" />
                  <span>Redo</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileStudioOpen(false);
                    onQuickAddThought();
                  }}
                  className="flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-xl border border-[#274878]/30 bg-[#274878]/8 text-[11px] font-medium text-[#274878]"
                >
                  <Plus className="h-4 w-4" />
                  <span>New Note</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onFitView();
                    setMobileStudioOpen(false);
                  }}
                  className="flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-xl border border-[#E3DCCD] bg-[#F8F5EE] text-[11px] font-medium text-[#1F232B]"
                >
                  <Maximize2 className="h-4 w-4 text-[#5B574F]" />
                  <span>Fit Sheet</span>
                </button>
              </div>

              {/* Row 2: Create & Capture */}
              <div>
                <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#868074]">
                  Capture &amp; Connect
                </p>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileStudioOpen(false);
                      onToggleVoice();
                    }}
                    className={[
                      'flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-xl border text-xs font-medium',
                      isListening
                        ? 'border-[#A64B2A] bg-[#A64B2A] text-[#F8F5EE]'
                        : 'border-[#E3DCCD] bg-[#F8F5EE] text-[#1F232B]',
                    ].join(' ')}
                  >
                    <Mic className="h-4 w-4" />
                    <span>{isListening ? 'Stop Voice' : 'Speak'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectTool('connect');
                      setMobileStudioOpen(false);
                    }}
                    className={[
                      'flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-xl border text-xs font-medium',
                      tool === 'connect'
                        ? 'border-[#1F232B] bg-[#1F232B] text-[#F8F5EE]'
                        : 'border-[#E3DCCD] bg-[#F8F5EE] text-[#1F232B]',
                    ].join(' ')}
                  >
                    <GitBranch className="h-4 w-4" />
                    <span>Connect</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectTool('erase');
                      setMobileStudioOpen(false);
                    }}
                    className={[
                      'flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-xl border text-xs font-medium',
                      tool === 'erase'
                        ? 'border-[#1F232B] bg-[#1F232B] text-[#F8F5EE]'
                        : 'border-[#E3DCCD] bg-[#F8F5EE] text-[#1F232B]',
                    ].join(' ')}
                  >
                    <Eraser className="h-4 w-4" />
                    <span>Erase Ink</span>
                  </button>
                </div>
              </div>

              {/* Row 3: Files, Drive & Visuals */}
              <div>
                <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#868074]">
                  Media, Drive &amp; Export
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileStudioOpen(false);
                      onOpenGooglePicker();
                    }}
                    className="flex min-h-[48px] items-center gap-2.5 rounded-xl border border-[#274878]/30 bg-[#274878]/8 px-3 text-xs font-medium text-[#274878]"
                  >
                    <FolderOpen className="h-4 w-4 shrink-0" />
                    <span className="truncate">Google Drive Picker</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => anyFileInputRef.current?.click()}
                    className="flex min-h-[48px] items-center gap-2.5 rounded-xl border border-[#E3DCCD] bg-[#F8F5EE] px-3 text-xs font-medium text-[#1F232B]"
                  >
                    <Upload className="h-4 w-4 shrink-0 text-[#5B574F]" />
                    <span className="truncate">Upload File / PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileStudioOpen(false);
                      onToggleImageStudio();
                    }}
                    className="flex min-h-[48px] items-center gap-2.5 rounded-xl border border-[#E3DCCD] bg-[#F8F5EE] px-3 text-xs font-medium text-[#1F232B]"
                  >
                    <ImagePlus className="h-4 w-4 shrink-0 text-[#274878]" />
                    <span className="truncate">AI Reference Image</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileStudioOpen(false);
                      onToggleExportOpen();
                    }}
                    className="flex min-h-[48px] items-center gap-2.5 rounded-xl border border-[#E3DCCD] bg-[#F8F5EE] px-3 text-xs font-medium text-[#1F232B]"
                  >
                    <Download className="h-4 w-4 shrink-0 text-[#5B574F]" />
                    <span className="truncate">Export PNG / PDF</span>
                  </button>
                </div>
              </div>

              {/* Row 4: Sheet Surface, History & Google Account */}
              <div className="grid grid-cols-2 gap-2">
                {onCyclePaperTexture && (
                  <button
                    type="button"
                    onClick={() => onCyclePaperTexture()}
                    className="flex min-h-[46px] items-center justify-between gap-2 rounded-xl border border-[#E3DCCD] bg-[#F8F5EE] px-3 text-xs font-medium text-[#1F232B]"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Layers className="h-4 w-4 text-[#5B574F]" />
                      <span>Paper</span>
                    </span>
                    <span className="font-code text-[11px] capitalize text-[#68635A]">
                      {paperTexture}
                    </span>
                  </button>
                )}
                {onOpenTimeline && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileStudioOpen(false);
                      onOpenTimeline();
                    }}
                    className="flex min-h-[46px] items-center gap-2 rounded-xl border border-[#E3DCCD] bg-[#F8F5EE] px-3 text-xs font-medium text-[#1F232B]"
                  >
                    <Clock className="h-4 w-4 text-[#5B574F]" />
                    <span>Activity History</span>
                  </button>
                )}
                {onOpenShortcuts && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileStudioOpen(false);
                      onOpenShortcuts();
                    }}
                    className="flex min-h-[46px] items-center gap-2 rounded-xl border border-[#E3DCCD] bg-[#F8F5EE] px-3 text-xs font-medium text-[#1F232B]"
                  >
                    <Keyboard className="h-4 w-4 text-[#5B574F]" />
                    <span>Shortcuts</span>
                  </button>
                )}
                {account && onSignOut ? (
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => {
                      setMobileStudioOpen(false);
                      onSignOut();
                    }}
                    className="flex min-h-[46px] items-center gap-2 rounded-xl border border-[#E3DCCD] bg-[#F8F5EE] px-3 text-xs font-medium text-[#A64B2A]"
                  >
                    <LogOut className="h-4 w-4" />
                    <span className="truncate">Sign out</span>
                  </button>
                ) : (
                  onSignIn && (
                    <button
                      type="button"
                      disabled={authBusy}
                      onClick={() => {
                        setMobileStudioOpen(false);
                        onSignIn();
                      }}
                      className="flex min-h-[46px] items-center gap-2 rounded-xl border border-[#274878]/35 bg-[#274878]/10 px-3 text-xs font-medium text-[#274878]"
                    >
                      <LogIn className="h-4 w-4" />
                      <span className="truncate">
                        {authBusy ? 'Signing in…' : 'Google Sync'}
                      </span>
                    </button>
                  )
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Fixed 5-tab Ergonomic Mobile Thumb Dock (< sm, height 64px) */}
      <nav
        aria-label="Mobile canvas navigation"
        data-testid="mobile-thumb-dock"
        onPointerDown={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
        className="pointer-events-auto fixed inset-x-0 bottom-0 z-30 flex h-16 items-center justify-around border-t border-[#DDD5C5] bg-[#FBF9F4]/96 px-1.5 backdrop-blur-md sm:hidden"
      >
        <button
          type="button"
          onClick={() => {
            setMobileStudioOpen(false);
            onSelectTool('select');
          }}
          aria-pressed={tool === 'select'}
          className={[
            'flex h-12 min-w-[60px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 text-[11px] font-medium transition-colors',
            tool === 'select'
              ? 'bg-[#1F232B] text-[#F8F5EE]'
              : 'text-[#5B574F]',
          ].join(' ')}
        >
          <MousePointer2 className="h-4 w-4" />
          <span>Select</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setMobileStudioOpen(false);
            onSelectTool('write');
          }}
          aria-pressed={tool === 'write'}
          className={[
            'flex h-12 min-w-[60px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 text-[11px] font-medium transition-colors',
            tool === 'write'
              ? 'bg-[#1F232B] text-[#F8F5EE]'
              : 'text-[#5B574F]',
          ].join(' ')}
        >
          <Type className="h-4 w-4" />
          <span>Write</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setMobileStudioOpen(false);
            onSelectTool('draw');
          }}
          aria-pressed={tool === 'draw'}
          className={[
            'flex h-12 min-w-[60px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 text-[11px] font-medium transition-colors',
            tool === 'draw'
              ? 'bg-[#1F232B] text-[#F8F5EE]'
              : 'text-[#5B574F]',
          ].join(' ')}
        >
          <PenTool className="h-4 w-4" />
          <span>Draw</span>
        </button>

        <button
          type="button"
          data-testid="mobile-ask-btn"
          onClick={() => {
            setMobileStudioOpen(false);
            onOpenAskPanel();
          }}
          className="flex h-12 min-w-[66px] flex-col items-center justify-center gap-0.5 rounded-xl bg-[#274878] px-2.5 text-[11px] font-medium text-[#F8F5EE] shadow-xs"
        >
          <Sparkles className="h-4 w-4" />
          <span>Ask AI</span>
        </button>

        <button
          type="button"
          data-testid="mobile-studio-btn"
          aria-expanded={mobileStudioOpen}
          onClick={() => {
            onCloseDriveMenu();
            onCloseExport();
            onCloseImageStudio();
            setMobileStudioOpen((prev) => !prev);
          }}
          className={[
            'flex h-12 min-w-[60px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 text-[11px] font-medium transition-colors',
            mobileStudioOpen
              ? 'bg-[#EFEAE0] text-[#1F232B]'
              : 'text-[#5B574F]',
          ].join(' ')}
        >
          <LayoutGrid className="h-4 w-4" />
          <span>Studio</span>
        </button>
      </nav>
    </>
  );
}
