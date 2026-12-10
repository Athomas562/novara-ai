export type AiProviderId = 'gemini' | 'openai' | 'custom';
export type MemoryCategory = 'conversational' | 'user' | 'technical' | 'error';
export type MemoryImportance = 'low' | 'medium' | 'high';
export type ThemeMode = 'dark' | 'midnight' | 'light';
export type ResponseStyle = 'concise' | 'balanced' | 'detailed';
export type AppLanguage = 'fr' | 'en';

export const BLUEPRINT_LIMITS = {
  ID_MAX: 128,
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  DISPLAY_NAME_MAX: 100,
  PHOTO_URL_MAX: 2048,
  CONV_TITLE_MAX: 160,
  PREVIEW_MAX: 300,
  MESSAGE_CONTENT_MAX: 60000,
  MEMORY_TITLE_MAX: 180,
  MEMORY_CONTENT_MAX: 4000,
  CORRECTION_NOTE_MAX: 2000,
  FEEDBACK_ORIGINAL_MAX: 8000,
  FEEDBACK_CORRECTION_MAX: 4000,
  SYSTEM_NOTE_MAX: 2000,
} as const;

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoUrl?: string;
  role: 'user' | 'admin';
  theme: ThemeMode;
  preferredProvider: AiProviderId;
  preferredModel: string;
  responseStyle: ResponseStyle;
  language: AppLanguage;
  autoMemoryEnabled: boolean;
  messageCount: number;
  conversationCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface Conversation {
  id: string;
  userId: string;
  title: string;
  provider: AiProviderId;
  model: string;
  messageCount: number;
  lastMessagePreview: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  userId: string;
  role: 'user' | 'assistant';
  content: string;
  provider: AiProviderId;
  model: string;
  usedMemoryIds: string[];
  feedbackStatus: 'none' | 'positive' | 'corrected';
  edited: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface MemoryItem {
  id: string;
  userId: string;
  category: MemoryCategory;
  title: string;
  content: string;
  correctionNote: string;
  sourceConversationId: string;
  importance: MemoryImportance;
  embedding: number[];
  usageCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface FeedbackReport {
  id: string;
  userId: string;
  conversationId: string;
  messageId: string;
  originalResponse: string;
  userCorrection: string;
  aiAnalysis: string;
  learnedRule: string;
  status: 'analyzed' | 'resolved';
  model: string;
  createdAt: Date;
}

export interface AiUsageLog {
  id: string;
  userId: string;
  userEmail: string;
  action:
    | 'chat_completion'
    | 'memory_extraction'
    | 'error_correction'
    | 'model_config'
    | 'admin_action'
    | 'api_error';
  provider: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  latencyMs: number;
  status: 'success' | 'error';
  errorMessage: string;
  createdAt: Date;
}

export interface SystemConfig {
  defaultProvider: AiProviderId;
  defaultModel: string;
  enabledModels: string[];
  ragEnabled: boolean;
  autoExtractMemories: boolean;
  maxMemoryInjection: number;
  rateLimitPerMinute: number;
  systemPersonaNote: string;
  updatedBy: string;
  updatedAt: Date;
}

export interface ProviderModelInfo {
  id: string;
  label: string;
  provider: AiProviderId;
  tier: 'standard' | 'advanced' | 'reasoning';
  description: string;
  paidRecommended?: boolean;
}

export interface ProviderStatus {
  id: AiProviderId;
  name: string;
  configured: boolean;
  setupInstruction: string;
  endpointLabel: string;
  models: ProviderModelInfo[];
}

export interface ServerSessionInfo {
  uid: string;
  email: string;
  emailVerified: boolean;
  isAdmin: boolean;
}
