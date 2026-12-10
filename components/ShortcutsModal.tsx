'use client';

import React, { useEffect } from 'react';
import { Keyboard, X } from 'lucide-react';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUT_GROUPS: Array<{
  heading: string;
  items: Array<{ key: string; label: string }>;
}> = [
  {
    heading: 'Tools',
    items: [
      { key: 'V', label: 'Select & Pan' },
      { key: 'T', label: 'Write anywhere' },
      { key: 'D', label: 'Draw ink (hold to snap shape)' },
      { key: 'E', label: 'Erase ink' },
      { key: 'C', label: 'Connect thoughts' },
      { key: 'M', label: 'Speak (voice thought)' },
      { key: 'J', label: 'AI Reference Image' },
      { key: 'B', label: 'Google Picker (Drive images, PDFs, Docs)' },
      { key: 'N', label: 'New thought at center' },
    ],
  },
  {
    heading: 'Handwriting & Styles',
    items: [
      { key: 'H', label: 'Toggle Handwriting font' },
      { key: 'O', label: 'Circle selected thought' },
      { key: 'K', label: 'Underline selected thought' },
      { key: 'Q', label: 'Question style' },
      { key: '1–5', label: 'Switch ink color' },
    ],
  },
  {
    heading: 'AI & Memory',
    items: [
      { key: 'S', label: 'Live Semantic Search' },
      { key: 'A', label: 'Ask Your Canvas (AI)' },
      { key: 'L', label: 'Find AI links on selection' },
      { key: 'I', label: 'Explore / Expand selection with AI' },
      { key: 'G', label: 'Focus mode / Group selection' },
    ],
  },
  {
    heading: 'Sheet, Export & History',
    items: [
      { key: 'X', label: 'Export PNG or Vector PDF' },
      { key: 'F', label: 'Fit entire sheet in view' },
      { key: 'P', label: 'Cycle paper texture' },
      { key: 'U / Y', label: 'Undo / Redo' },
      { key: 'R', label: 'Activity & Revision History' },
      { key: '+ / - / 0', label: 'Zoom in / out / 100%' },
      { key: '?', label: 'Show or hide shortcuts' },
    ],
  },
];

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard shortcuts"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F232B]/25 px-4 backdrop-blur-[2px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-[#DDD5C5] bg-[#FBF9F4] shadow-[0_20px_50px_rgba(31,35,43,0.16)]"
      >
        <div className="flex items-center justify-between border-b border-[#E3DCCD] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Keyboard className="h-4 w-4 text-[#274878]" />
            <h2 className="font-editorial text-lg font-medium text-[#1F232B]">
              Single-Letter Shortcuts
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close keyboard shortcuts"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#68635A] hover:bg-[#EFEAE0]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid gap-5 p-5 sm:grid-cols-2 max-h-[72vh] overflow-y-auto">
          {SHORTCUT_GROUPS.map((group) => (
            <div key={group.heading}>
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#868074]">
                {group.heading}
              </h3>
              <ul className="mt-2.5 space-y-1.5">
                {group.items.map((item) => (
                  <li
                    key={item.key}
                    className="flex items-center justify-between gap-3 text-[13px] text-[#1F232B]"
                  >
                    <span className="text-[#5B574F]">{item.label}</span>
                    <kbd className="rounded-md border border-[#DDD5C5] bg-[#F2EDE2] px-2 py-0.5 font-code text-[11px] font-medium text-[#1F232B] whitespace-nowrap">
                      {item.key}
                    </kbd>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="border-t border-[#E3DCCD] bg-[#F8F5EE] px-5 py-2.5 text-xs text-[#68635A]">
          Tip: Hold still while drawing with the pen (<kbd className="font-code text-[#1F232B]">D</kbd>) to snap lines, circles, squares, rectangles, or triangles cleanly.
        </div>
      </div>
    </div>
  );
}
