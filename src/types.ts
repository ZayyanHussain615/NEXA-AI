export type AssistantMode =
  | 'auto'
  | 'search'
  | 'research'
  | 'study'
  | 'coding'
  | 'writing';

export type WritingStyle =
  | 'balanced'
  | 'professional'
  | 'friendly'
  | 'simple'
  | 'formal'
  | 'concise';

export type ResponseLength = 'concise' | 'balanced' | 'detailed';

export type ThemeMode = 'midnight' | 'indigo' | 'obsidian' | 'daylight';

export type RobotState = 'idle' | 'typing' | 'thinking' | 'responding' | 'error';

export type AttachmentKind = 'image' | 'pdf' | 'docx' | 'text';

export interface SourceCitation {
  title: string;
  url: string;
  domain: string;
  publishedDate?: string;
}

export interface AttachmentMeta {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  kind: AttachmentKind;
  previewUrl?: string;
}

export interface AttachmentPayload extends AttachmentMeta {
  dataBase64?: string;
  textContent?: string;
}

export type ProviderId = 'groq' | 'gemini' | 'openrouter';

export type ProviderStatusState =
  | 'ready'
  | 'rate_limited'
  | 'auth_error'
  | 'unavailable'
  | 'missing_key';

export interface ProviderCapabilities {
  text: boolean;
  streaming: boolean;
  docText: boolean;
  image: boolean;
  pdf: boolean;
  googleSearch: boolean;
  structuredOutput: boolean;
  toolCalling: boolean;
}

export interface ProviderStatsRecord {
  id: ProviderId;
  label: string;
  priority: number;
  model: string;
  configured: boolean;
  status: ProviderStatusState;
  capabilities: ProviderCapabilities;
  requests: number;
  successes: number;
  failures: number;
  rateLimits: number;
  approxPromptTokens: number;
  approxCompletionTokens: number;
  approxTotalTokens: number;
  cooldownUntil: number | null;
  lastError: string | null;
  lastErrorAt: number | null;
  lastUsedAt: number | null;
}

export interface ProviderSwitchEvent {
  from: ProviderId;
  to: ProviderId;
  reason: string;
  at: number;
}

export interface IndependentSearchStatus {
  available: boolean;
  engine: 'tavily' | 'brave' | 'serper' | 'none';
  label: string;
}

export interface ProvidersSnapshot {
  activeProvider: ProviderId | null;
  activeModel: string | null;
  autoFailoverEnabled: boolean;
  failoverCount: number;
  lastSwitch: ProviderSwitchEvent | null;
  providers: ProviderStatsRecord[];
  independentSearch?: IndependentSearchStatus;
  checkedAt?: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
  mode: AssistantMode;
  attachments?: AttachmentMeta[];
  sources?: SourceCitation[];
  searchUsed?: boolean;
  searchNotice?: string;
  isError?: boolean;
  modelLabel?: string;
  provider?: ProviderId;
  providerLabel?: string;
  failoverNotice?: string;
  isDemo?: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  mode: AssistantMode;
  messages: ChatMessage[];
}

export type MemoryCategory = 'preference' | 'context' | 'goal' | 'language';

export interface MemoryItem {
  id: string;
  text: string;
  category: MemoryCategory;
  enabled: boolean;
  updatedAt: number;
}

export interface AppSettings {
  theme: ThemeMode;
  fontSize: 'normal' | 'large';
  language: string;
  speechLang: string;
  autoSpeak: boolean;
  speechRate: number;
  speechPitch: number;
  voiceName: string;
  responseLength: ResponseLength;
  writingStyle: WritingStyle;
  memoryEnabled: boolean;
  allowDemoFallback?: boolean;
}

export interface HealthStatus {
  configured: boolean;
  status: 'connected' | 'missing_key' | 'error';
  model: string;
  activeProvider?: ProviderId | null;
  searchGrounding: boolean;
  searchEngine?: string;
  checkedAt: number;
  message?: string;
  providersSnapshot?: ProvidersSnapshot;
  independentSearch?: IndependentSearchStatus;
}

export interface ChatRequestAttachment {
  name: string;
  mimeType: string;
  size: number;
  kind: AttachmentKind;
  dataBase64?: string;
  textContent?: string;
}
