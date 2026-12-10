'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export type VoiceCaptureStatus = 'idle' | 'listening' | 'transcribing';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0?: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getBrowserSpeechRecognition(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to encode audio recording.'));
    reader.readAsDataURL(blob);
  });
}

function chooseSupportedMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return 'audio/webm';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

export function useVoiceCapture(onTranscript: (text: string) => void) {
  const [status, setStatus] = useState<VoiceCaptureStatus>('idle');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [livePreview, setLivePreview] = useState('');
  const [error, setError] = useState<string | null>(null);

  const onTranscriptRef = useRef(onTranscript);
  useEffect(() => {
    onTranscriptRef.current = onTranscript;
  }, [onTranscript]);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const speechRecRef = useRef<SpeechRecognitionLike | null>(null);
  const liveTranscriptRef = useRef('');
  const cancelledRef = useRef(false);
  const timerRef = useRef<number | null>(null);

  const cleanupHardware = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (speechRecRef.current) {
      try {
        speechRecRef.current.stop();
      } catch {
        // Ignore stop errors if already ended
      }
      speechRecRef.current = null;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      cleanupHardware();
    };
  }, [cleanupHardware]);

  const clearError = useCallback(() => setError(null), []);

  const startRecording = useCallback(async () => {
    setError(null);
    setLivePreview('');
    liveTranscriptRef.current = '';
    cancelledRef.current = false;
    chunksRef.current = [];

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setError('Voice capture requires microphone recording support in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const mimeType = chooseSupportedMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        const recordedMime = recorder.mimeType || mimeType || 'audio/webm';
        const recordedChunks = chunksRef.current;
        const browserCapturedText = liveTranscriptRef.current.trim();
        cleanupHardware();

        if (cancelledRef.current) {
          setStatus('idle');
          setElapsedSec(0);
          setLivePreview('');
          return;
        }

        const audioBlob = new Blob(recordedChunks, { type: recordedMime });
        if (audioBlob.size < 200 && !browserCapturedText) {
          setStatus('idle');
          setElapsedSec(0);
          setError('Recording was too short. Tap the mic and speak a thought.');
          return;
        }

        setStatus('transcribing');
        try {
          const audioBase64 = await blobToBase64(audioBlob);
          const res = await fetch('/api/ai/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64,
              mimeType: recordedMime,
            }),
          });
          const data = (await res.json()) as { text?: string; error?: string };

          if (res.ok && data.text?.trim()) {
            onTranscriptRef.current(data.text.trim());
            setStatus('idle');
            setElapsedSec(0);
            setLivePreview('');
            return;
          }

          // If browser SpeechRecognition natively captured real speech while server key is unconfigured, use it transparently
          if (browserCapturedText) {
            onTranscriptRef.current(browserCapturedText);
            setStatus('idle');
            setElapsedSec(0);
            setLivePreview('');
            return;
          }

          setError(data.error || 'Could not transcribe that recording.');
        } catch {
          if (browserCapturedText) {
            onTranscriptRef.current(browserCapturedText);
          } else {
            setError('Unable to reach the transcription service right now.');
          }
        } finally {
          setStatus('idle');
          setElapsedSec(0);
          setLivePreview('');
        }
      };

      // Optional live interim caption via browser Web Speech API while recording
      const SpeechCtor = getBrowserSpeechRecognition();
      if (SpeechCtor) {
        try {
          const recognition = new SpeechCtor();
          recognition.continuous = true;
          recognition.interimResults = true;
          recognition.lang = navigator.language || 'en-US';
          recognition.onresult = (ev) => {
            let combined = '';
            for (let i = 0; i < ev.results.length; i++) {
              const seg = ev.results[i]?.[0]?.transcript ?? '';
              combined += seg;
            }
            const clean = combined.trim();
            if (clean) {
              liveTranscriptRef.current = clean;
              setLivePreview(clean);
            }
          };
          recognition.onerror = () => {
            // Silent: MediaRecorder + Gemini transcription remains primary
          };
          recognition.start();
          speechRecRef.current = recognition;
        } catch {
          // Ignore optional live caption failures
        }
      }

      recorder.start(250);
      setElapsedSec(0);
      setStatus('listening');
      timerRef.current = window.setInterval(() => {
        setElapsedSec((prev) => prev + 1);
      }, 1000);
    } catch (err) {
      cleanupHardware();
      setStatus('idle');
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setError('Microphone access was blocked. Allow microphone permission to capture voice thoughts.');
      } else if (name === 'NotFoundError') {
        setError('No microphone device was detected on this device.');
      } else {
        setError('Could not access your microphone. Check device permissions and try again.');
      }
    }
  }, [cleanupHardware]);

  const stopAndTranscribe = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      cancelledRef.current = false;
      mediaRecorderRef.current.stop();
    } else {
      cleanupHardware();
      setStatus('idle');
    }
  }, [cleanupHardware]);

  const cancelRecording = useCallback(() => {
    cancelledRef.current = true;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      cleanupHardware();
      setStatus('idle');
      setElapsedSec(0);
      setLivePreview('');
    }
  }, [cleanupHardware]);

  const toggleRecording = useCallback(() => {
    if (status === 'listening') {
      stopAndTranscribe();
    } else if (status === 'idle') {
      void startRecording();
    }
  }, [status, startRecording, stopAndTranscribe]);

  return {
    status,
    elapsedSec,
    livePreview,
    error,
    clearError,
    startRecording,
    stopAndTranscribe,
    cancelRecording,
    toggleRecording,
  };
}
