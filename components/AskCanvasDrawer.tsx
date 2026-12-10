'use client';

import React, { useEffect, useRef, useState } from 'react';
import Markdown from 'react-markdown';
import {
  AlertCircle,
  Loader2,
  Pin,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { ChatMessage, Thought } from '@/lib/types';

interface AskCanvasDrawerProps {
  open: boolean;
  onClose: () => void;
  workspaceTitle: string;
  selectedThoughts: Thought[];
  messages: ChatMessage[];
  aiConfigured: boolean | null;
  isLoading: boolean;
  errorText: string | null;
  onAsk: (question: string) => void;
  onClearHistory: () => void;
  onPlaceInsightOnCanvas: (text: string) => void;
}

const QUICK_PROMPTS = [
  'What are my strongest ideas here?',
  'Which ideas connect in unexpected ways?',
  'What am I missing or overlooking?',
  'Find contradictions or tension.',
  'Challenge my core assumption.',
  'What should I explore next?',
];

export function AskCanvasDrawer({
  open,
  onClose,
  workspaceTitle,
  selectedThoughts,
  messages,
  aiConfigured,
  isLoading,
  errorText,
  onAsk,
  onClearHistory,
  onPlaceInsightOnCanvas,
}: AskCanvasDrawerProps) {
  const [input, setInput] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages.length, isLoading]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = input.trim();
    if (!q || isLoading) return;
    setInput('');
    onAsk(q);
  };

  return (
    <aside
      aria-label="Ask Your Canvas AI partner"
      className="fixed inset-y-0 right-0 z-40 flex w-full max-w-[420px] flex-col border-l border-[#DDD5C5] bg-[#FBF9F4] shadow-[-12px_0_32px_rgba(31,35,43,0.08)]"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 border-b border-[#E3DCCD] px-5 py-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#274878]" />
            <h2 className="font-editorial text-lg font-medium text-[#1F232B] truncate">
              Ask Your Canvas
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-[#68635A] truncate">
            Reading “{workspaceTitle}”
            {selectedThoughts.length > 0
              ? ` · Focused on ${selectedThoughts.length} selected`
              : ''}
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              aria-label="Clear conversation history"
              title="Clear conversation"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#68635A] hover:bg-[#EFEAE0] hover:text-[#1F232B]"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Ask Your Canvas"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#68635A] hover:bg-[#EFEAE0] hover:text-[#1F232B]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Honest AI availability notice when server key is missing */}
      {aiConfigured === false && (
        <div className="mx-5 mt-4 rounded-lg border border-[#A64B2A]/30 bg-[#A64B2A]/6 p-3.5 text-xs leading-relaxed text-[#7A351C]">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#A64B2A]" />
            <div>
              <p className="font-medium text-[#1F232B]">
                Gemini connection unavailable
              </p>
              <p className="mt-1">
                Configure <span className="font-code">GEMINI_API_KEY</span> in the server environment (Settings &gt; Secrets) to enable live canvas reasoning. Thoughtspace never fabricates AI answers.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Conversation thread */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
        {messages.length === 0 ? (
          <div>
            <p className="text-sm leading-relaxed text-[#5B574F]">
              Ask anything about the thoughts scattered across this sheet—in English or Arabic. Gemini reads your notes and connections without altering your layout.
            </p>
            <div className="mt-4 flex flex-col gap-1.5">
              {QUICK_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={isLoading}
                  onClick={() => onAsk(prompt)}
                  className="rounded-lg border border-[#E3DCCD] bg-[#F8F5EE] px-3.5 py-2.5 text-left text-[13.5px] text-[#1F232B] hover:border-[#274878]/50 hover:bg-[#F2EDE2] transition-colors disabled:opacity-50"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              dir="auto"
              className={
                msg.role === 'user'
                  ? 'ml-6 rounded-xl bg-[#EFEAE0] px-4 py-3 text-sm text-[#1F232B]'
                  : 'border-b border-[#E3DCCD]/80 pb-4 text-sm text-[#1F232B]'
              }
            >
              {msg.role === 'assistant' ? (
                <>
                  <div className="canvas-prose">
                    <Markdown>{msg.text}</Markdown>
                  </div>
                  <div className="mt-3 flex items-center justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        const distilled = msg.text
                          .replace(/[#*_`>-]/g, '')
                          .split('\n')
                          .map((s) => s.trim())
                          .filter(Boolean)[0]
                          ?.slice(0, 180);
                        if (distilled) onPlaceInsightOnCanvas(distilled);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-[#274878] hover:bg-[#274878]/10 transition-colors"
                    >
                      <Pin className="h-3.5 w-3.5" />
                      <span>Place takeaway on canvas</span>
                    </button>
                  </div>
                </>
              ) : (
                <p className="whitespace-pre-wrap">{msg.text}</p>
              )}
            </div>
          ))
        )}

        {isLoading && (
          <div className="flex items-center gap-2 text-xs text-[#68635A]">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#274878]" />
            <span>Reading your sheet and thinking…</span>
          </div>
        )}

        {errorText && (
          <div className="rounded-lg border border-[#A64B2A]/35 bg-[#A64B2A]/8 px-3.5 py-2.5 text-xs text-[#8A3B1E]">
            {errorText}
          </div>
        )}
      </div>

      {/* Prompt input */}
      <form
        onSubmit={handleSubmit}
        className="border-t border-[#E3DCCD] bg-[#F8F5EE] p-4"
      >
        <div className="flex items-end gap-2 rounded-xl border border-[#DDD5C5] bg-[#FBF9F4] p-2 focus-within:border-[#274878]">
          <textarea
            aria-label="Ask a question about your canvas"
            dir="auto"
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSubmit(e);
              }
            }}
            placeholder="Ask about patterns, blind spots, or next steps…"
            className="flex-1 resize-none bg-transparent px-2 py-1 text-sm text-[#1F232B] outline-none placeholder:text-[#868074]"
          />
          <button
            type="submit"
            disabled={!input.trim() || isLoading}
            aria-label="Send question"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#274878] text-[#F8F5EE] hover:bg-[#1E3961] disabled:opacity-40 transition-colors"
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
      </form>
    </aside>
  );
}
