import { useMemo, useState } from 'react';
import {
  Brain,
  Check,
  MessageSquare,
  PanelLeftClose,
  Pencil,
  Plus,
  Search,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import type { Conversation } from '../types';
import { filterConversations, groupConversationsByDate } from '../utils/chatLogic';

interface SidebarProps {
  conversations: Conversation[];
  activeId: string | null;
  isOpen: boolean;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
  onToggleCollapse: () => void;
  onNewChat: () => void;
  onSelectConversation: (id: string) => void;
  onRenameConversation: (id: string, title: string) => void;
  onDeleteConversation: (id: string) => void;
  onOpenSettings: (tab?: 'general' | 'voice' | 'memory' | 'history' | 'connection') => void;
}

export function Sidebar({
  conversations,
  activeId,
  isOpen,
  isMobileOpen,
  onCloseMobile,
  onToggleCollapse,
  onNewChat,
  onSelectConversation,
  onRenameConversation,
  onDeleteConversation,
  onOpenSettings,
}: SidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const grouped = useMemo(() => {
    const filtered = filterConversations(conversations, searchQuery);
    return groupConversationsByDate(filtered);
  }, [conversations, searchQuery]);

  const startRename = (conv: Conversation) => {
    setEditingId(conv.id);
    setEditingValue(conv.title);
    setConfirmDeleteId(null);
  };

  const commitRename = (id: string) => {
    const trimmed = editingValue.trim();
    if (trimmed) {
      onRenameConversation(id, trimmed);
    }
    setEditingId(null);
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[var(--bg-sidebar)] text-[var(--text-primary)]">
      {/* Sidebar header */}
      <div className="flex items-center justify-between gap-2 px-4 pt-4 pb-3">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-secondary)] rounded-lg cursor-pointer"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-gradient-to-br from-indigo-500/30 via-violet-500/20 to-sky-500/25 text-sky-300">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" aria-hidden="true">
              <path
                d="M12 3L19.8 7.5V16.5L12 21L4.2 16.5V7.5L12 3Z"
                stroke="currentColor"
                strokeWidth="1.8"
              />
              <circle cx="12" cy="12" r="2.6" fill="currentColor" />
            </svg>
          </span>
          <span className="font-display text-sm font-bold tracking-tight text-[var(--text-primary)] whitespace-nowrap">
            NEXUS AI
          </span>
        </button>

        <button
          type="button"
          onClick={isMobileOpen ? onCloseMobile : onToggleCollapse}
          aria-label="Close sidebar"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          {isMobileOpen ? (
            <X className="h-4 w-4" />
          ) : (
            <PanelLeftClose className="h-4 w-4" />
          )}
        </button>
      </div>

      {/* New Chat button */}
      <div className="px-3 pb-3">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--accent-soft)] px-3.5 py-2.5 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--accent-primary)]/28 cursor-pointer whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          <span>New Chat</span>
        </button>
      </div>

      {/* Search box */}
      <div className="px-3 pb-3">
        <label className="relative flex items-center">
          <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[var(--text-muted)]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search conversations"
            aria-label="Search conversations"
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-2 pr-8 pl-9 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </label>
      </div>

      {/* Conversation list */}
      <nav
        aria-label="Conversation history"
        className="nexus-scroll flex-1 overflow-y-auto px-2.5 pb-3"
      >
        {grouped.length === 0 ? (
          <div className="px-3 py-8 text-center text-xs leading-relaxed text-[var(--text-muted)]">
            {searchQuery
              ? 'No conversations match your search.'
              : 'Your conversations will appear here.'}
          </div>
        ) : (
          <div className="space-y-4">
            {grouped.map((group) => (
              <div key={group.label}>
                <div className="px-2.5 pb-1.5 text-[11px] font-medium text-[var(--text-muted)]">
                  {group.label}
                </div>
                <div className="space-y-0.5">
                  {group.items.map((conv) => {
                    const isActive = conv.id === activeId;
                    const isEditing = editingId === conv.id;
                    const isDeleting = confirmDeleteId === conv.id;

                    return (
                      <div
                        key={conv.id}
                        className={`group relative flex items-center rounded-xl transition-colors ${
                          isActive
                            ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)]'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {isEditing ? (
                          <form
                            className="flex w-full items-center gap-1 px-2 py-1.5"
                            onSubmit={(e) => {
                              e.preventDefault();
                              commitRename(conv.id);
                            }}
                          >
                            <input
                              type="text"
                              value={editingValue}
                              onChange={(e) => setEditingValue(e.target.value)}
                              autoFocus
                              aria-label="Rename conversation"
                              className="min-w-0 flex-1 rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2 py-1 text-xs text-[var(--text-primary)] focus:outline-none"
                              onKeyDown={(e) => {
                                if (e.key === 'Escape') setEditingId(null);
                              }}
                            />
                            <button
                              type="submit"
                              aria-label="Save title"
                              className="flex h-6 w-6 items-center justify-center rounded-md text-sky-400 hover:bg-white/10 cursor-pointer"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              aria-label="Cancel rename"
                              className="flex h-6 w-6 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-white/10 cursor-pointer"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </form>
                        ) : isDeleting ? (
                          <div className="flex w-full items-center justify-between gap-2 px-2.5 py-2 text-xs">
                            <span className="truncate text-rose-300">Delete chat?</span>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteConversation(conv.id);
                                  setConfirmDeleteId(null);
                                }}
                                aria-label={`Confirm delete ${conv.title}`}
                                className="rounded-md bg-rose-500/20 px-2 py-1 text-[11px] font-medium text-rose-200 hover:bg-rose-500/35 cursor-pointer"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                aria-label="Cancel delete"
                                className="rounded-md px-2 py-1 text-[11px] text-[var(--text-muted)] hover:bg-white/10 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                onSelectConversation(conv.id);
                                onCloseMobile();
                              }}
                              className="flex min-w-0 flex-1 items-center gap-2.5 px-2.5 py-2 text-left text-[13px] cursor-pointer"
                            >
                              <MessageSquare className="h-3.5 w-3.5 shrink-0 opacity-65" />
                              <span className="truncate">{conv.title}</span>
                            </button>
                            <div
                              className={`flex items-center gap-0.5 pr-1.5 transition-opacity ${
                                isActive
                                  ? 'opacity-100'
                                  : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => startRename(conv)}
                                aria-label={`Rename '${conv.title}'`}
                                className="flex h-6 w-6 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-white/10 hover:text-[var(--text-primary)] cursor-pointer"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(conv.id)}
                                aria-label={`Delete '${conv.title}'`}
                                className="flex h-6 w-6 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-rose-500/20 hover:text-rose-300 cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </nav>

      {/* Bottom footer actions */}
      <div className="border-t border-[var(--border-subtle)] p-2.5 space-y-1">
        <button
          type="button"
          onClick={() => {
            onOpenSettings('memory');
            onCloseMobile();
          }}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] cursor-pointer whitespace-nowrap"
        >
          <Brain className="h-4 w-4 text-[var(--accent-primary)]" />
          <span>Memory</span>
        </button>
        <button
          type="button"
          onClick={() => {
            onOpenSettings('general');
            onCloseMobile();
          }}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] cursor-pointer whitespace-nowrap"
        >
          <Settings className="h-4 w-4 text-[var(--text-muted)]" />
          <span>Settings</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop collapsible sidebar */}
      <aside
        className={`hidden md:block h-full shrink-0 border-r border-[var(--border-subtle)] transition-[width] duration-200 ${
          isOpen ? 'w-[268px]' : 'w-0 overflow-hidden border-r-0'
        }`}
      >
        {isOpen && sidebarContent}
      </aside>

      {/* Mobile slide-over drawer */}
      {isMobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full w-[280px] max-w-[85vw] border-r border-[var(--border-subtle)] shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
