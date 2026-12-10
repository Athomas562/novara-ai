import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AiProviderId,
  AiUsageLog,
  BLUEPRINT_LIMITS,
  ChatMessage,
  Conversation,
  FeedbackReport,
  MemoryCategory,
  MemoryImportance,
  MemoryItem,
  SystemConfig,
  UserProfile,
} from '../types/novara';
import { db, handleFirestoreError, OperationType } from './firebase';

function toDate(val: unknown): Date {
  if (val instanceof Timestamp) return val.toDate();
  if (val instanceof Date) return val;
  return new Date();
}

export function sanitizeId(raw?: string): string {
  const id = (raw ?? crypto.randomUUID()).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, BLUEPRINT_LIMITS.ID_MAX);
  return id || crypto.randomUUID();
}

export const DEFAULT_SYSTEM_CONFIG: SystemConfig = {
  defaultProvider: 'gemini',
  defaultModel: 'gemini-4-hydrogen',
  enabledModels: [
    'gemini-4-hydrogen',
    'gemini-3.5-flash-lite',
  ],
  ragEnabled: true,
  autoExtractMemories: true,
  maxMemoryInjection: 6,
  rateLimitPerMinute: 30,
  systemPersonaNote: '',
  updatedBy: 'system',
  updatedAt: new Date(),
};

export async function getOrCreateUserProfile(params: {
  uid: string;
  email: string;
  displayName: string;
  photoUrl?: string;
  isAdmin: boolean;
}): Promise<UserProfile> {
  const path = `users/${params.uid}`;
  try {
    const ref = doc(db, 'users', params.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        uid: data.uid,
        email: data.email,
        displayName: data.displayName,
        photoUrl: data.photoUrl ?? '',
        role: data.role ?? 'user',
        theme: data.theme ?? 'dark',
        preferredProvider: data.preferredProvider ?? 'gemini',
        preferredModel: data.preferredModel ?? 'gemini-4-hydrogen',
        responseStyle: data.responseStyle ?? 'balanced',
        language: data.language ?? 'fr',
        autoMemoryEnabled: data.autoMemoryEnabled ?? true,
        messageCount: Number(data.messageCount ?? 0),
        conversationCount: Number(data.conversationCount ?? 0),
        createdAt: toDate(data.createdAt),
        updatedAt: toDate(data.updatedAt),
      };
    }

    const safeName = (params.displayName || params.email.split('@')[0] || 'Utilisateur')
      .trim()
      .slice(0, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX);
    const safePhoto = (params.photoUrl ?? '').slice(0, BLUEPRINT_LIMITS.PHOTO_URL_MAX);

    const payload = {
      uid: params.uid,
      email: params.email.slice(0, 320),
      displayName: safeName,
      photoUrl: safePhoto,
      role: params.isAdmin ? 'admin' : 'user',
      theme: 'dark',
      preferredProvider: 'gemini',
      preferredModel: 'gemini-4-hydrogen',
      responseStyle: 'balanced',
      language: 'fr',
      autoMemoryEnabled: true,
      messageCount: 0,
      conversationCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(ref, payload);
    return {
      ...payload,
      role: params.isAdmin ? 'admin' : 'user',
      theme: 'dark',
      preferredProvider: 'gemini',
      responseStyle: 'balanced',
      language: 'fr',
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserProfile(
  uid: string,
  updates: Partial<
    Pick<
      UserProfile,
      | 'displayName'
      | 'photoUrl'
      | 'theme'
      | 'preferredProvider'
      | 'preferredModel'
      | 'responseStyle'
      | 'language'
      | 'autoMemoryEnabled'
    >
  >,
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.displayName !== undefined) {
      clean.displayName = updates.displayName.trim().slice(0, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX) || 'Utilisateur';
    }
    if (updates.photoUrl !== undefined) {
      clean.photoUrl = updates.photoUrl.trim().slice(0, BLUEPRINT_LIMITS.PHOTO_URL_MAX);
    }
    if (updates.theme !== undefined) clean.theme = updates.theme;
    if (updates.preferredProvider !== undefined) clean.preferredProvider = updates.preferredProvider;
    if (updates.preferredModel !== undefined) clean.preferredModel = updates.preferredModel.slice(0, 100);
    if (updates.responseStyle !== undefined) clean.responseStyle = updates.responseStyle;
    if (updates.language !== undefined) clean.language = updates.language;
    if (updates.autoMemoryEnabled !== undefined) clean.autoMemoryEnabled = updates.autoMemoryEnabled;

    await updateDoc(doc(db, 'users', uid), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function listUserConversations(uid: string): Promise<Conversation[]> {
  const path = 'conversations';
  try {
    const q = query(collection(db, 'conversations'), where('userId', '==', uid), limit(100));
    const snap = await getDocs(q);
    const items: Conversation[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: data.id,
        userId: data.userId,
        title: data.title,
        provider: data.provider,
        model: data.model,
        messageCount: Number(data.messageCount ?? 0),
        lastMessagePreview: data.lastMessagePreview ?? '',
        createdAt: toDate(data.createdAt),
        updatedAt: toDate(data.updatedAt),
      };
    });
    return items.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createConversation(params: {
  userId: string;
  title: string;
  provider: AiProviderId;
  model: string;
}): Promise<Conversation> {
  const id = sanitizeId();
  const path = `conversations/${id}`;
  try {
    const cleanTitle = params.title.trim().slice(0, BLUEPRINT_LIMITS.CONV_TITLE_MAX) || 'Nouvelle conversation';
    const ref = doc(db, 'conversations', id);
    await setDoc(ref, {
      id,
      userId: params.userId,
      title: cleanTitle,
      provider: params.provider,
      model: params.model.slice(0, 100),
      messageCount: 0,
      lastMessagePreview: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'users', params.userId), {
      conversationCount: increment(1),
      updatedAt: serverTimestamp(),
    }).catch(() => {});

    return {
      id,
      userId: params.userId,
      title: cleanTitle,
      provider: params.provider,
      model: params.model,
      messageCount: 0,
      lastMessagePreview: '',
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function renameConversation(conversationId: string, title: string): Promise<void> {
  const path = `conversations/${conversationId}`;
  try {
    const cleanTitle = title.trim().slice(0, BLUEPRINT_LIMITS.CONV_TITLE_MAX);
    if (!cleanTitle) return;
    await updateDoc(doc(db, 'conversations', conversationId), {
      title: cleanTitle,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteConversationWithMessages(conversationId: string): Promise<void> {
  const path = `conversations/${conversationId}`;
  try {
    const msgsSnap = await getDocs(
      query(collection(db, 'conversations', conversationId, 'messages'), limit(200)),
    );
    const batch = writeBatch(db);
    msgsSnap.docs.forEach((m) => batch.delete(m.ref));
    batch.delete(doc(db, 'conversations', conversationId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listConversationMessages(conversationId: string): Promise<ChatMessage[]> {
  const path = `conversations/${conversationId}/messages`;
  try {
    const q = query(
      collection(db, 'conversations', conversationId, 'messages'),
      orderBy('createdAt', 'asc'),
      limit(200),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: data.id,
        conversationId: data.conversationId,
        userId: data.userId,
        role: data.role,
        content: data.content,
        provider: data.provider,
        model: data.model,
        usedMemoryIds: Array.isArray(data.usedMemoryIds) ? data.usedMemoryIds : [],
        feedbackStatus: data.feedbackStatus ?? 'none',
        edited: Boolean(data.edited),
        createdAt: toDate(data.createdAt),
        updatedAt: toDate(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveMessageToConversation(params: {
  id?: string;
  conversationId: string;
  userId: string;
  role: 'user' | 'assistant';
  content: string;
  provider: AiProviderId;
  model: string;
  usedMemoryIds?: string[];
}): Promise<ChatMessage> {
  const id = sanitizeId(params.id);
  const path = `conversations/${params.conversationId}/messages/${id}`;
  try {
    const safeContent = params.content.slice(0, BLUEPRINT_LIMITS.MESSAGE_CONTENT_MAX);
    const safeUsed = (params.usedMemoryIds ?? []).slice(0, 20);
    await setDoc(doc(db, 'conversations', params.conversationId, 'messages', id), {
      id,
      conversationId: params.conversationId,
      userId: params.userId,
      role: params.role,
      content: safeContent,
      provider: params.provider,
      model: params.model.slice(0, 100),
      usedMemoryIds: safeUsed,
      feedbackStatus: 'none',
      edited: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await updateDoc(doc(db, 'conversations', params.conversationId), {
      messageCount: increment(1),
      provider: params.provider,
      model: params.model.slice(0, 100),
      lastMessagePreview: safeContent.replace(/\s+/g, ' ').slice(0, BLUEPRINT_LIMITS.PREVIEW_MAX),
      updatedAt: serverTimestamp(),
    });

    if (params.role === 'user') {
      await updateDoc(doc(db, 'users', params.userId), {
        messageCount: increment(1),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }

    return {
      id,
      conversationId: params.conversationId,
      userId: params.userId,
      role: params.role,
      content: safeContent,
      provider: params.provider,
      model: params.model,
      usedMemoryIds: safeUsed,
      feedbackStatus: 'none',
      edited: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateMessageContent(
  conversationId: string,
  messageId: string,
  newContent: string,
): Promise<void> {
  const path = `conversations/${conversationId}/messages/${messageId}`;
  try {
    await updateDoc(doc(db, 'conversations', conversationId, 'messages', messageId), {
      content: newContent.slice(0, BLUEPRINT_LIMITS.MESSAGE_CONTENT_MAX),
      edited: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateMessageFeedbackStatus(
  conversationId: string,
  messageId: string,
  status: 'none' | 'positive' | 'corrected',
): Promise<void> {
  const path = `conversations/${conversationId}/messages/${messageId}`;
  try {
    await updateDoc(doc(db, 'conversations', conversationId, 'messages', messageId), {
      feedbackStatus: status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function listUserMemories(uid: string): Promise<MemoryItem[]> {
  const path = 'memories';
  try {
    const q = query(collection(db, 'memories'), where('userId', '==', uid), limit(150));
    const snap = await getDocs(q);
    const items: MemoryItem[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: data.id,
        userId: data.userId,
        category: data.category,
        title: data.title,
        content: data.content,
        correctionNote: data.correctionNote ?? '',
        sourceConversationId: data.sourceConversationId ?? '',
        importance: data.importance ?? 'medium',
        embedding: Array.isArray(data.embedding) ? data.embedding : [],
        usageCount: Number(data.usageCount ?? 0),
        createdAt: toDate(data.createdAt),
        updatedAt: toDate(data.updatedAt),
      };
    });
    return items.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createMemoryItem(params: {
  userId: string;
  category: MemoryCategory;
  title: string;
  content: string;
  correctionNote?: string;
  sourceConversationId?: string;
  importance?: MemoryImportance;
  embedding?: number[];
}): Promise<MemoryItem> {
  const id = sanitizeId();
  const path = `memories/${id}`;
  try {
    const title = params.title.trim().slice(0, BLUEPRINT_LIMITS.MEMORY_TITLE_MAX) || 'Souvenir';
    const content = params.content.trim().slice(0, BLUEPRINT_LIMITS.MEMORY_CONTENT_MAX);
    const correctionNote = (params.correctionNote ?? '').trim().slice(0, BLUEPRINT_LIMITS.CORRECTION_NOTE_MAX);
    const sourceConversationId = (params.sourceConversationId ?? '').slice(0, BLUEPRINT_LIMITS.ID_MAX);
    const importance = params.importance ?? 'medium';
    const embedding = (params.embedding ?? []).slice(0, 768);

    await setDoc(doc(db, 'memories', id), {
      id,
      userId: params.userId,
      category: params.category,
      title,
      content,
      correctionNote,
      sourceConversationId,
      importance,
      embedding,
      usageCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      id,
      userId: params.userId,
      category: params.category,
      title,
      content,
      correctionNote,
      sourceConversationId,
      importance,
      embedding,
      usageCount: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateMemoryItem(
  memoryId: string,
  updates: Partial<
    Pick<MemoryItem, 'category' | 'title' | 'content' | 'correctionNote' | 'importance' | 'embedding'>
  >,
): Promise<void> {
  const path = `memories/${memoryId}`;
  try {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.category !== undefined) clean.category = updates.category;
    if (updates.title !== undefined) clean.title = updates.title.trim().slice(0, BLUEPRINT_LIMITS.MEMORY_TITLE_MAX);
    if (updates.content !== undefined) clean.content = updates.content.trim().slice(0, BLUEPRINT_LIMITS.MEMORY_CONTENT_MAX);
    if (updates.correctionNote !== undefined) {
      clean.correctionNote = updates.correctionNote.trim().slice(0, BLUEPRINT_LIMITS.CORRECTION_NOTE_MAX);
    }
    if (updates.importance !== undefined) clean.importance = updates.importance;
    if (updates.embedding !== undefined) clean.embedding = updates.embedding.slice(0, 768);

    await updateDoc(doc(db, 'memories', memoryId), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function incrementMemoriesUsage(memoryIds: string[]): Promise<void> {
  if (!memoryIds.length) return;
  try {
    await Promise.all(
      memoryIds.slice(0, 10).map((id) =>
        updateDoc(doc(db, 'memories', id), {
          usageCount: increment(1),
          updatedAt: serverTimestamp(),
        }).catch(() => {}),
      ),
    );
  } catch {
    // Non-blocking usage telemetry update
  }
}

export async function deleteMemoryItem(memoryId: string): Promise<void> {
  const path = `memories/${memoryId}`;
  try {
    await deleteDoc(doc(db, 'memories', memoryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createFeedbackReport(params: {
  userId: string;
  conversationId: string;
  messageId: string;
  originalResponse: string;
  userCorrection: string;
  aiAnalysis: string;
  learnedRule: string;
  model: string;
}): Promise<FeedbackReport> {
  const id = sanitizeId();
  const path = `feedbacks/${id}`;
  try {
    await setDoc(doc(db, 'feedbacks', id), {
      id,
      userId: params.userId,
      conversationId: params.conversationId,
      messageId: params.messageId,
      originalResponse: params.originalResponse.slice(0, BLUEPRINT_LIMITS.FEEDBACK_ORIGINAL_MAX),
      userCorrection: params.userCorrection.slice(0, BLUEPRINT_LIMITS.FEEDBACK_CORRECTION_MAX),
      aiAnalysis: params.aiAnalysis.slice(0, 4000),
      learnedRule: params.learnedRule.slice(0, 2000),
      status: 'analyzed',
      model: params.model.slice(0, 100),
      createdAt: serverTimestamp(),
    });

    return {
      id,
      userId: params.userId,
      conversationId: params.conversationId,
      messageId: params.messageId,
      originalResponse: params.originalResponse,
      userCorrection: params.userCorrection,
      aiAnalysis: params.aiAnalysis,
      learnedRule: params.learnedRule,
      status: 'analyzed',
      model: params.model,
      createdAt: new Date(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function logAiUsage(params: {
  userId: string;
  userEmail: string;
  action: AiUsageLog['action'];
  provider: string;
  model: string;
  promptTokens?: number;
  completionTokens?: number;
  latencyMs?: number;
  status: 'success' | 'error';
  errorMessage?: string;
}): Promise<void> {
  const id = sanitizeId();
  const path = `aiUsageLogs/${id}`;
  try {
    await setDoc(doc(db, 'aiUsageLogs', id), {
      id,
      userId: params.userId,
      userEmail: params.userEmail.slice(0, 320),
      action: params.action,
      provider: params.provider.slice(0, 50),
      model: params.model.slice(0, 100),
      promptTokens: Math.max(0, Math.round(params.promptTokens ?? 0)),
      completionTokens: Math.max(0, Math.round(params.completionTokens ?? 0)),
      latencyMs: Math.max(0, Math.round(params.latencyMs ?? 0)),
      status: params.status,
      errorMessage: (params.errorMessage ?? '').slice(0, 1000),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('Audit log skipped:', path, error);
  }
}

export async function loadSystemConfig(): Promise<SystemConfig> {
  const path = 'systemConfig/ai_settings';
  try {
    const snap = await getDoc(doc(db, 'systemConfig', 'ai_settings'));
    if (!snap.exists()) {
      return DEFAULT_SYSTEM_CONFIG;
    }
    const d = snap.data();
    return {
      defaultProvider: d.defaultProvider ?? 'gemini',
      defaultModel: d.defaultModel ?? 'gemini-4-hydrogen',
      enabledModels: Array.isArray(d.enabledModels) ? d.enabledModels : DEFAULT_SYSTEM_CONFIG.enabledModels,
      ragEnabled: d.ragEnabled ?? true,
      autoExtractMemories: d.autoExtractMemories ?? true,
      maxMemoryInjection: Number(d.maxMemoryInjection ?? 6),
      rateLimitPerMinute: Number(d.rateLimitPerMinute ?? 30),
      systemPersonaNote: d.systemPersonaNote ?? '',
      updatedBy: d.updatedBy ?? 'admin',
      updatedAt: toDate(d.updatedAt),
    };
  } catch {
    return DEFAULT_SYSTEM_CONFIG;
  }
}

// ==========================================
// ADMIN FIRESTORE OPERATIONS (Rules-Enforced)
// ==========================================

export async function adminSaveSystemConfig(
  adminEmail: string,
  config: Omit<SystemConfig, 'updatedBy' | 'updatedAt'>,
): Promise<void> {
  const path = 'systemConfig/ai_settings';
  try {
    await setDoc(doc(db, 'systemConfig', 'ai_settings'), {
      defaultProvider: config.defaultProvider,
      defaultModel: config.defaultModel.slice(0, 100),
      enabledModels: config.enabledModels.slice(0, 20),
      ragEnabled: config.ragEnabled,
      autoExtractMemories: config.autoExtractMemories,
      maxMemoryInjection: Math.max(0, Math.min(15, Math.round(config.maxMemoryInjection))),
      rateLimitPerMinute: Math.max(5, Math.min(200, Math.round(config.rateLimitPerMinute))),
      systemPersonaNote: config.systemPersonaNote.slice(0, BLUEPRINT_LIMITS.SYSTEM_NOTE_MAX),
      updatedBy: adminEmail.slice(0, 320),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adminFetchDashboardData(): Promise<{
  users: UserProfile[];
  conversations: Conversation[];
  memories: MemoryItem[];
  feedbacks: FeedbackReport[];
  logs: AiUsageLog[];
}> {
  try {
    const [usersSnap, convsSnap, memsSnap, fbSnap, logsSnap] = await Promise.all([
      getDocs(query(collection(db, 'users'), limit(100))),
      getDocs(query(collection(db, 'conversations'), orderBy('updatedAt', 'desc'), limit(100))),
      getDocs(query(collection(db, 'memories'), orderBy('updatedAt', 'desc'), limit(150))),
      getDocs(query(collection(db, 'feedbacks'), orderBy('createdAt', 'desc'), limit(100))),
      getDocs(query(collection(db, 'aiUsageLogs'), orderBy('createdAt', 'desc'), limit(150))),
    ]);

    return {
      users: usersSnap.docs.map((d) => {
        const data = d.data();
        return {
          uid: data.uid,
          email: data.email,
          displayName: data.displayName,
          photoUrl: data.photoUrl ?? '',
          role: data.role ?? 'user',
          theme: data.theme ?? 'dark',
          preferredProvider: data.preferredProvider ?? 'gemini',
          preferredModel: data.preferredModel ?? 'gemini-4-hydrogen',
          responseStyle: data.responseStyle ?? 'balanced',
          language: data.language ?? 'fr',
          autoMemoryEnabled: data.autoMemoryEnabled ?? true,
          messageCount: Number(data.messageCount ?? 0),
          conversationCount: Number(data.conversationCount ?? 0),
          createdAt: toDate(data.createdAt),
          updatedAt: toDate(data.updatedAt),
        };
      }),
      conversations: convsSnap.docs.map((d) => {
        const data = d.data();
        return {
          id: data.id,
          userId: data.userId,
          title: data.title,
          provider: data.provider,
          model: data.model,
          messageCount: Number(data.messageCount ?? 0),
          lastMessagePreview: data.lastMessagePreview ?? '',
          createdAt: toDate(data.createdAt),
          updatedAt: toDate(data.updatedAt),
        };
      }),
      memories: memsSnap.docs.map((d) => {
        const data = d.data();
        return {
          id: data.id,
          userId: data.userId,
          category: data.category,
          title: data.title,
          content: data.content,
          correctionNote: data.correctionNote ?? '',
          sourceConversationId: data.sourceConversationId ?? '',
          importance: data.importance ?? 'medium',
          embedding: Array.isArray(data.embedding) ? data.embedding : [],
          usageCount: Number(data.usageCount ?? 0),
          createdAt: toDate(data.createdAt),
          updatedAt: toDate(data.updatedAt),
        };
      }),
      feedbacks: fbSnap.docs.map((d) => {
        const data = d.data();
        return {
          id: data.id,
          userId: data.userId,
          conversationId: data.conversationId,
          messageId: data.messageId,
          originalResponse: data.originalResponse,
          userCorrection: data.userCorrection,
          aiAnalysis: data.aiAnalysis,
          learnedRule: data.learnedRule,
          status: data.status,
          model: data.model,
          createdAt: toDate(data.createdAt),
        };
      }),
      logs: logsSnap.docs.map((d) => {
        const data = d.data();
        return {
          id: data.id,
          userId: data.userId,
          userEmail: data.userEmail,
          action: data.action,
          provider: data.provider,
          model: data.model,
          promptTokens: Number(data.promptTokens ?? 0),
          completionTokens: Number(data.completionTokens ?? 0),
          latencyMs: Number(data.latencyMs ?? 0),
          status: data.status,
          errorMessage: data.errorMessage ?? '',
          createdAt: toDate(data.createdAt),
        };
      }),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admin_dashboard');
  }
}

export async function adminResolveFeedback(feedbackId: string): Promise<void> {
  const path = `feedbacks/${feedbackId}`;
  try {
    await updateDoc(doc(db, 'feedbacks', feedbackId), {
      status: 'resolved',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
