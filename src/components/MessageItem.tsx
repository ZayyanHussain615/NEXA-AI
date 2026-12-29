import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  AlertCircle,
  Check,
  Copy,
  ExternalLink,
  FileText,
  Globe,
  Pause,
  Play,
  RotateCcw,
  Square,
  Volume2,
} from 'lucide-react';
import type { ChatMessage } from '../types';
import { CodeBlock } from './CodeBlock';
import { formatFileSize, isSafeHttpUrl, MODE_MAP } from '../utils/chatLogic';

interface MessageItemProps {
  message: ChatMessage;
  isStreaming?: boolean;
  isLastAssistant?: boolean;
  ttsStatus: 'idle' | 'playing' | 'paused';
  activeTtsId: string | null;
  onSpeak: (message: ChatMessage) => void;
  onPauseToggle: () => void;
  onStopSpeech: () => void;
  onRegenerate?: () => void;
  onRetry?: () => void;
}

export function MessageItem({
  message,
  isStreaming = false,
  isLastAssistant = false,
  ttsStatus,
  activeTtsId,
  onSpeak,
  onPauseToggle,
  onStopSpeech,
  onRegenerate,
  onRetry,
}: MessageItemProps) {
  const [copied, setCopied] = useState(false);

  const isThisSpeaking = activeTtsId === message.id && ttsStatus !== 'idle';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  if (message.role === 'user') {
    return (
      <div className="nexus-msg-enter flex justify-end px-4 py-2.5 md:px-6">
        <div className="max-w-[86%] md:max-w-[74%]">
          {message.attachments && message.attachments.length > 0 && (
            <div className="mb-2 flex flex-wrap justify-end gap-2">
              {message.attachments.map((att) => (
                <div
                  key={att.id}
                  className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)]"
                >
                  {att.kind === 'image' && att.previewUrl ? (
                    <img
                      src={att.previewUrl}
                      alt={att.name}
                      referrerPolicy="no-referrer"
                      className="h-9 w-9 rounded-lg object-cover"
                    />
                  ) : (
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent-secondary)]">
                      <FileText className="h-4 w-4" />
                    </div>
                  )}
                  <div className="max-w-[160px] min-w-0">
                    <div className="truncate font-medium text-[var(--text-primary)]">
                      {att.name}
                    </div>
                    <div className="tabular-nums text-[11px] text-[var(--text-muted)]">
                      {formatFileSize(att.size)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {message.content && (
            <div className="rounded-2xl rounded-tr-md border border-[var(--border-subtle)] bg-[var(--bg-user-msg)] px-4 py-3 text-[15px] leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap break-words">
              {message.content}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <article
      className="nexus-msg-enter group px-4 py-4 md:px-6"
      data-testid="assistant-message"
    >
      <div className="flex items-start gap-3.5">
        {/* Compact NEXUS geometric emblem */}
        <div
          className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${
            message.isError
              ? 'border-amber-400/35 bg-amber-500/12 text-amber-300'
              : 'border-[var(--border-strong)] bg-gradient-to-br from-indigo-500/25 via-violet-500/20 to-sky-500/20 text-sky-300'
          }`}
          aria-hidden="true"
        >
          {message.isError ? (
            <AlertCircle className="h-4 w-4" />
          ) : (
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none">
              <path
                d="M12 3.2L19.6 7.6V16.4L12 20.8L4.4 16.4V7.6L12 3.2Z"
                stroke="currentColor"
                strokeWidth="1.7"
              />
              <circle cx="12" cy="12" r="2.6" fill="currentColor" />
            </svg>
          )}
        </div>

        <div className="min-w-0 flex-1">
          {/* Quiet unboxed metadata line */}
          <div className="mb-1.5 flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
            <span className="font-display font-semibold text-[var(--text-primary)]">
              NEXUS AI
            </span>
            <span aria-hidden="true">·</span>
            <span>{MODE_MAP[message.mode]?.label ?? 'Auto'} Mode</span>
            {message.providerLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span className={message.isDemo ? 'text-amber-300' : ''}>
                  {message.providerLabel}
                </span>
              </>
            )}
            {message.isDemo && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-300/85">Sample data</span>
              </>
            )}
            {!message.isDemo && message.failoverNotice && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-300/90">{message.failoverNotice}</span>
              </>
            )}
            {message.searchUsed && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-[var(--accent-secondary)]">
                  <Globe className="h-3 w-3" />
                  Web grounded
                </span>
              </>
            )}
          </div>

          {message.isError ? (
            <div className="rounded-xl border border-amber-400/25 bg-amber-500/8 px-4 py-3 text-sm text-[var(--text-primary)]">
              <p className="leading-relaxed">{message.content}</p>
              {onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-amber-300/30 bg-amber-500/12 px-3 py-1.5 text-xs font-medium text-amber-200 transition-colors hover:bg-amber-500/20 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Try again
                </button>
              )}
            </div>
          ) : (
            <div className="nexus-prose text-[15px]">
              {!message.content && isStreaming ? (
                <div className="flex items-center gap-2 py-2 text-sm text-[var(--text-secondary)]">
                  <span className="inline-flex items-center gap-1" aria-hidden="true">
                    <span className="nexus-typing-dot h-1.5 w-1.5 rounded-full bg-sky-400" />
                    <span className="nexus-typing-dot h-1.5 w-1.5 rounded-full bg-violet-400" />
                    <span className="nexus-typing-dot h-1.5 w-1.5 rounded-full bg-sky-400" />
                  </span>
                  <span>
                    {message.mode === 'research'
                      ? 'Researching across multiple sources...'
                      : message.mode === 'search'
                      ? 'Searching the web...'
                      : 'Thinking...'}
                  </span>
                </div>
              ) : (
                <ReactMarkdown
                  remarkPlugins={[remarkGfm]}
                  components={{
                    pre({ children }) {
                      return <>{children}</>;
                    },
                    code({ className, children, ...props }) {
                      const match = /language-([\w-]+)/.exec(className || '');
                      const text = String(children ?? '');
                      const isBlock = Boolean(match) || text.includes('\n');
                      if (isBlock) {
                        return <CodeBlock language={match?.[1]} code={text} />;
                      }
                      return (
                        <code className={className} {...props}>
                          {children}
                        </code>
                      );
                    },
                    a({ href, children }) {
                      if (!href || !isSafeHttpUrl(href)) {
                        return <span>{children}</span>;
                      }
                      return (
                        <a
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-baseline gap-0.5"
                        >
                          {children}
                        </a>
                      );
                    },
                    table({ children }) {
                      return (
                        <div className="nexus-scroll my-4 overflow-x-auto rounded-xl border border-[var(--border-subtle)]">
                          <table className="w-full border-collapse text-left text-sm">
                            {children}
                          </table>
                        </div>
                      );
                    },
                    thead({ children }) {
                      return (
                        <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-secondary)]">
                          {children}
                        </thead>
                      );
                    },
                    th({ children }) {
                      return <th className="px-3.5 py-2.5 whitespace-nowrap">{children}</th>;
                    },
                    td({ children }) {
                      return (
                        <td className="border-t border-[var(--border-subtle)] px-3.5 py-2.5 text-[var(--text-primary)]">
                          {children}
                        </td>
                      );
                    },
                  }}
                >
                  {message.content}
                </ReactMarkdown>
              )}
            </div>
          )}

          {/* Honest notice when search mode returned no citations */}
          {!isStreaming && message.searchNotice && (
            <p className="mt-3 text-xs text-[var(--text-muted)]">
              {message.searchNotice}
            </p>
          )}

          {/* Grounded Sources section */}
          {message.sources && message.sources.length > 0 && (
            <section
              aria-label="Sources"
              className="mt-4 border-t border-[var(--border-subtle)] pt-3.5"
              data-testid="sources-section"
            >
              <div className="mb-2.5 flex items-center gap-2 text-xs text-[var(--text-muted)]">
                <Globe className="h-3.5 w-3.5 text-[var(--accent-secondary)]" />
                <span className="font-display font-semibold text-[var(--text-secondary)]">
                  Sources
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {message.sources.length}{' '}
                  {message.sources.length === 1 ? 'reference' : 'references'}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {message.sources.map((src, idx) => (
                  <a
                    key={src.url}
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group/src flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5 transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)]"
                  >
                    <div className="line-clamp-2 text-xs font-medium leading-snug text-[var(--text-primary)] group-hover/src:text-sky-300">
                      {src.title}
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                      <span className="truncate tabular-nums">
                        {idx + 1}. {src.domain}
                        {src.publishedDate ? ` · ${src.publishedDate}` : ''}
                      </span>
                      <ExternalLink className="h-3 w-3 shrink-0 opacity-70" />
                    </div>
                  </a>
                ))}
              </div>
            </section>
          )}

          {/* Action toolbar (Copy, Read Aloud / Pause / Stop, Regenerate) */}
          {!isStreaming && !message.isError && message.content && (
            <div className="mt-3 flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={handleCopy}
                aria-label={copied ? 'Response copied' : 'Copy response'}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] cursor-pointer whitespace-nowrap"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-sky-400" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy</span>
                  </>
                )}
              </button>

              {isThisSpeaking ? (
                <div className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1 py-0.5">
                  <button
                    type="button"
                    onClick={onPauseToggle}
                    aria-label={ttsStatus === 'paused' ? 'Resume speech' : 'Pause speech'}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-[var(--accent-secondary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer whitespace-nowrap"
                  >
                    {ttsStatus === 'paused' ? (
                      <>
                        <Play className="h-3.5 w-3.5" />
                        <span>Resume</span>
                      </>
                    ) : (
                      <>
                        <Pause className="h-3.5 w-3.5" />
                        <span>Pause</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={onStopSpeech}
                    aria-label="Stop speech"
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer whitespace-nowrap"
                  >
                    <Square className="h-3 w-3" />
                    <span>Stop</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => onSpeak(message)}
                  aria-label="Read response aloud"
                  className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] cursor-pointer whitespace-nowrap"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  <span>Read aloud</span>
                </button>
              )}

              {isLastAssistant && onRegenerate && (
                <button
                  type="button"
                  onClick={onRegenerate}
                  aria-label="Regenerate response"
                  className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Regenerate</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
