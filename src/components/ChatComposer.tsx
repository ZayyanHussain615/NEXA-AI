import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type KeyboardEvent,
} from 'react';
import {
  ArrowUp,
  FileText,
  Mic,
  MicOff,
  Paperclip,
  Square,
  X,
} from 'lucide-react';
import type {
  AssistantMode,
  AttachmentPayload,
  RobotState,
} from '../types';
import {
  ASSISTANT_MODES,
  classifyFile,
  formatFileSize,
  generateId,
  MAX_ATTACHMENTS,
  MODE_MAP,
} from '../utils/chatLogic';
import { RobotMascot } from './RobotMascot';

interface ChatComposerProps {
  value: string;
  onChange: (value: string) => void;
  mode: AssistantMode;
  onModeChange: (mode: AssistantMode) => void;
  attachments: AttachmentPayload[];
  onAddAttachments: (items: AttachmentPayload[]) => void;
  onRemoveAttachment: (id: string) => void;
  isStreaming: boolean;
  robotState: RobotState;
  speechLang: string;
  onSend: () => void;
  onStop: () => void;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read text file.'));
    reader.readAsText(file);
  });
}

export function ChatComposer({
  value,
  onChange,
  mode,
  onModeChange,
  attachments,
  onAddAttachments,
  onRemoveAttachment,
  isStreaming,
  robotState,
  speechLang,
  onSend,
  onStop,
  fileInputRef,
}: ChatComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const baseTextRef = useRef('');
  const [isRecording, setIsRecording] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Auto-grow textarea height smoothly up to 200px
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [value]);

  // Cleanup speech recognition on unmount
  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const showNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((prev) => (prev === msg ? null : prev));
    }, 4500);
  };

  const processFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (!files.length) return;

    const remaining = MAX_ATTACHMENTS - attachments.length;
    if (remaining <= 0) {
      showNotice(`You can attach up to ${MAX_ATTACHMENTS} files per message.`);
      return;
    }

    const toProcess = files.slice(0, remaining);
    if (files.length > remaining) {
      showNotice(`Only the first ${remaining} file(s) were added (max ${MAX_ATTACHMENTS}).`);
    }

    const prepared: AttachmentPayload[] = [];
    for (const file of toProcess) {
      const check = classifyFile(file);
      if (!check.ok) {
        showNotice(check.error);
        continue;
      }
      try {
        if (check.kind === 'text') {
          const textContent = await readFileAsText(file);
          prepared.push({
            id: generateId('att'),
            name: file.name,
            mimeType: check.mimeType,
            size: file.size,
            kind: 'text',
            textContent,
          });
        } else {
          const dataBase64 = await readFileAsBase64(file);
          const previewUrl =
            check.kind === 'image'
              ? `data:${check.mimeType};base64,${dataBase64}`
              : undefined;
          prepared.push({
            id: generateId('att'),
            name: file.name,
            mimeType: check.mimeType,
            size: file.size,
            kind: check.kind,
            dataBase64,
            previewUrl,
          });
        }
      } catch {
        showNotice(`Could not read "${file.name}". Please try another file.`);
      }
    }

    if (prepared.length > 0) {
      onAddAttachments(prepared);
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      await processFiles(e.target.files);
      e.target.value = '';
    }
  };

  const handleDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files?.length) {
      await processFiles(e.dataTransfer.files);
    }
  };

  const toggleVoiceInput = () => {
    if (isRecording && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      setIsRecording(false);
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      showNotice(
        'Voice input is not supported in this browser. Try Chrome, Edge, or Safari.'
      );
      return;
    }

    try {
      const recognition = new Ctor();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = speechLang || 'en-US';
      baseTextRef.current = value ? `${value.trimEnd()} ` : '';

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        let finalChunk = '';
        let interimChunk = '';
        for (let i = 0; i < event.results.length; i += 1) {
          const result = event.results[i];
          const transcript = result[0]?.transcript || '';
          if (result.isFinal) {
            finalChunk += transcript;
          } else {
            interimChunk += transcript;
          }
        }
        onChange(`${baseTextRef.current}${finalChunk}${interimChunk}`.trimStart());
      };

      recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
        setIsRecording(false);
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          showNotice('Microphone access was blocked. Allow microphone permission to dictate.');
        } else if (event.error === 'no-speech') {
          showNotice('No speech was detected. Please try speaking again.');
        } else if (event.error !== 'aborted') {
          showNotice('Voice recognition stopped unexpectedly. Please try again.');
        }
      };

      recognition.onend = () => {
        setIsRecording(false);
      };

      recognitionRef.current = recognition;
      setIsRecording(true);
      recognition.start();
    } catch {
      setIsRecording(false);
      showNotice('Could not start voice recording in this browser.');
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!isStreaming && (value.trim() || attachments.length > 0)) {
        if (isRecording && recognitionRef.current) {
          try {
            recognitionRef.current.stop();
          } catch {
            // ignore
          }
          setIsRecording(false);
        }
        onSend();
      }
    }
  };

  const canSend = !isStreaming && (value.trim().length > 0 || attachments.length > 0);
  const activeMeta = MODE_MAP[mode] ?? ASSISTANT_MODES[0];

  return (
    <div className="relative mx-auto w-full max-w-3xl px-3 pt-12 pb-3 md:px-5 md:pt-14 md:pb-4">
      {/* Input card with the 3D robot mascot seated directly on its top rim */}
      <div
        className="relative"
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
      >
        <RobotMascot state={robotState} />

        <div
          className={`relative rounded-2xl border bg-[var(--bg-composer)] backdrop-blur-xl transition-shadow ${
            isDragging
              ? 'border-[var(--accent-secondary)] ring-2 ring-sky-400/25'
              : 'border-[var(--border-subtle)] focus-within:border-[var(--border-strong)]'
          }`}
          style={{ boxShadow: 'var(--shadow-composer)' }}
        >
          {/* Attachment preview strip */}
          {attachments.length > 0 && (
            <div className="flex flex-wrap gap-2 px-4 pt-4 pb-1 pr-20 md:pr-24">
              {attachments.map((att) => (
                <div
                  key={att.id}
                  className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-1.5 pr-1.5 pl-2 text-xs"
                >
                  {att.kind === 'image' && att.previewUrl ? (
                    <img
                      src={att.previewUrl}
                      alt={att.name}
                      referrerPolicy="no-referrer"
                      className="h-8 w-8 rounded-lg object-cover"
                    />
                  ) : (
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent-secondary)]">
                      <FileText className="h-4 w-4" />
                    </div>
                  )}
                  <div className="max-w-[140px] min-w-0">
                    <div className="truncate font-medium text-[var(--text-primary)]">
                      {att.name}
                    </div>
                    <div className="tabular-nums text-[11px] text-[var(--text-muted)]">
                      {formatFileSize(att.size)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveAttachment(att.id)}
                    aria-label={`Remove ${att.name}`}
                    className="flex h-6 w-6 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors hover:bg-white/10 hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Textarea — generous top padding + slight right pad keeps typed text clear of hanging boots */}
          <div className="px-4 pt-4 pb-1 md:pt-4">
            <textarea
              ref={textareaRef}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={handleKeyDown}
              rows={1}
              placeholder={isRecording ? 'Listening... speak now' : activeMeta.placeholder}
              aria-label="Message NEXUS AI"
              className="nexus-scroll block max-h-[200px] min-h-[30px] w-full resize-none bg-transparent pr-14 md:pr-20 text-[15px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />
          </div>

          {/* Bottom composer controls */}
          <div className="flex items-center justify-between gap-2 px-3 pb-2.5 pt-1">
            <div className="flex items-center gap-1">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/*,.pdf,.docx,.txt,.md,.csv,.json,.js,.jsx,.ts,.tsx,.py,.java,.c,.cpp,.h,.cs,.go,.rs,.sql,.html,.css,.xml,.yaml,.yml,.log"
                onChange={handleFileChange}
                className="hidden"
                aria-hidden="true"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                aria-label="Attach file"
                title="Attach image, PDF, Word doc, or text file"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <Paperclip className="h-[18px] w-[18px]" />
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={toggleVoiceInput}
                aria-label={isRecording ? 'Stop voice input' : 'Start voice input'}
                title={isRecording ? 'Stop recording' : 'Dictate with microphone'}
                className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors cursor-pointer ${
                  isRecording
                    ? 'bg-rose-500/20 text-rose-300 ring-1 ring-rose-400/50'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                {isRecording ? (
                  <MicOff className="h-[18px] w-[18px]" />
                ) : (
                  <Mic className="h-[18px] w-[18px]" />
                )}
              </button>

              {isStreaming ? (
                <button
                  type="button"
                  onClick={onStop}
                  aria-label="Stop generating"
                  title="Stop generating"
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--text-primary)] text-[var(--bg-canvas)] transition-opacity hover:opacity-90 cursor-pointer"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onSend}
                  disabled={!canSend}
                  aria-label="Send message"
                  title="Send message"
                  className={`flex h-9 w-9 items-center justify-center rounded-xl transition-all ${
                    canSend
                      ? 'bg-gradient-to-br from-indigo-500 to-sky-500 text-white shadow-[0_4px_14px_rgba(99,102,241,0.4)] hover:brightness-110 cursor-pointer'
                      : 'bg-[var(--bg-surface-hover)] text-[var(--text-muted)] cursor-not-allowed opacity-60'
                  }`}
                >
                  <ArrowUp className="h-[18px] w-[18px]" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Mode selector strip neatly underneath input box so robot stays completely unobstructed */}
      <div
        role="tablist"
        aria-label="Assistant modes"
        className="mt-2.5 flex items-center justify-center gap-0.5 pb-0.5 sm:gap-1"
      >
        {ASSISTANT_MODES.map((m) => {
          const active = m.id === mode;
          return (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={active}
              title={m.shortDesc}
              onClick={() => onModeChange(m.id)}
              className={`rounded-lg px-2 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer sm:px-3 sm:text-xs ${
                active
                  ? 'bg-[var(--accent-soft)] text-[var(--text-primary)] ring-1 ring-[var(--border-strong)]'
                  : 'text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-secondary)]'
              }`}
            >
              {m.label}
            </button>
          );
        })}
      </div>

      {/* Honest inline notice (voice unsupported / upload validation) */}
      {notice ? (
        <p
          role="alert"
          className="mt-1.5 text-center text-xs text-amber-300"
        >
          {notice}
        </p>
      ) : (
        <p className="mt-1.5 text-center text-[11px] text-[var(--text-muted)]">
          NEXUS AI can make mistakes. Verify important details from cited sources.
        </p>
      )}
    </div>
  );
}
