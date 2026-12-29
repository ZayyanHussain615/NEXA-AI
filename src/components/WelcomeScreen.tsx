import type { AssistantMode } from '../types';

interface SuggestedPrompt {
  label: string;
  mode: AssistantMode;
  prompt: string;
  kind?: 'upload';
}

const SUGGESTIONS: SuggestedPrompt[] = [
  {
    label: 'Study Mode',
    mode: 'study',
    prompt: 'Explain a complex topic in simple words.',
  },
  {
    label: 'Research Mode',
    mode: 'research',
    prompt: 'Research the latest AI developments.',
  },
  {
    label: 'Coding Mode',
    mode: 'coding',
    prompt: 'Help me build a web application.',
  },
  {
    label: 'Files & Docs',
    mode: 'auto',
    prompt: 'Summarize an uploaded document.',
    kind: 'upload',
  },
  {
    label: 'Auto Mode',
    mode: 'auto',
    prompt: 'Help me plan my day.',
  },
];

interface WelcomeScreenProps {
  onSelectPrompt: (prompt: string, mode: AssistantMode) => void;
  onTriggerUpload: () => void;
}

export function WelcomeScreen({
  onSelectPrompt,
  onTriggerUpload,
}: WelcomeScreenProps) {
  return (
    <div className="nexus-scroll relative flex flex-1 flex-col items-center justify-start overflow-y-auto px-4 pt-6 pb-8 sm:justify-center sm:pt-10 sm:pb-16 md:px-8">
      <div className="relative z-10 flex w-full max-w-2xl flex-col items-center text-center">
        {/* Clean brand mark */}
        <div
          className="mb-3.5 flex h-11 w-11 items-center justify-center rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)]/80 shadow-[0_8px_32px_rgba(56,189,248,0.16)] backdrop-blur-md sm:mb-5 sm:h-12 sm:w-12"
          aria-hidden="true"
        >
          <svg viewBox="0 0 28 28" className="h-5 w-5 text-sky-300 sm:h-6 sm:w-6" fill="none">
            <path
              d="M14 3.5L23.1 8.75V19.25L14 24.5L4.9 19.25V8.75L14 3.5Z"
              stroke="currentColor"
              strokeWidth="1.7"
            />
            <path
              d="M9.5 14L14 9.5L18.5 14L14 18.5L9.5 14Z"
              stroke="#a78bfa"
              strokeWidth="1.4"
            />
            <circle cx="14" cy="14" r="1.9" fill="currentColor" />
          </svg>
        </div>

        <h1 className="font-display text-3xl font-bold tracking-tight text-[var(--text-primary)] sm:text-5xl text-balance">
          NEXUS AI
        </h1>
        <p className="mt-1.5 font-display text-base font-medium text-[var(--accent-secondary)] sm:mt-2 sm:text-xl">
          Your Personal Assistant
        </p>
        <p className="mt-1.5 max-w-md text-sm leading-relaxed text-[var(--text-secondary)] sm:mt-2 sm:text-[15px]">
          Ask anything. Explore everything. Get things done.
        </p>

        {/* Suggested prompt cards — balanced 3 + 2 centered rows */}
        <div className="mt-6 flex w-full flex-wrap justify-center gap-2 text-left sm:mt-9 sm:gap-2.5">
          {SUGGESTIONS.map((item) => (
            <button
              key={item.prompt}
              type="button"
              onClick={() => {
                if (item.kind === 'upload') {
                  onTriggerUpload();
                } else {
                  onSelectPrompt(item.prompt, item.mode);
                }
              }}
              className="group flex min-h-[58px] w-full flex-col items-start justify-start rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 px-3.5 py-2.5 text-left backdrop-blur-md transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)]/92 cursor-pointer sm:min-h-[82px] sm:w-[calc(50%-0.35rem)] sm:px-4 sm:py-3.5 lg:w-[calc(33.333%-0.45rem)]"
            >
              <span className="text-[11px] font-medium text-[var(--text-muted)] transition-colors group-hover:text-[var(--accent-secondary)]">
                {item.label}
              </span>
              <span className="mt-1 text-[13px] font-medium leading-snug text-[var(--text-primary)] sm:mt-1.5 sm:text-[13.5px]">
                {item.prompt}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
