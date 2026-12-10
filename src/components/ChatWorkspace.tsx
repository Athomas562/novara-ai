import React, { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  AlertCircle,
  BookmarkPlus,
  Brain,
  Check,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  Flag,
  Globe,
  Image as ImageIcon,
  Loader2,
  Mic,
  MicOff,
  Paperclip,
  RefreshCw,
  Send,
  Shield,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  AiProviderId,
  ChatMessage,
  Conversation,
  MemoryItem,
  ProviderModelInfo,
  ProviderStatus,
  SystemConfig,
  UserProfile,
} from '../types/novara';
import { auth } from '../lib/firebase';
import {
  createConversation,
  createFeedbackReport,
  createMemoryItem,
  incrementMemoriesUsage,
  logAiUsage,
  saveMessageToConversation,
  updateMessageContent,
  updateMessageFeedbackStatus,
} from '../lib/firestoreService';

interface PendingAttachment {
  id: string;
  name: string;
  mimeType: string;
  data: string;
  kind: 'image' | 'text';
  previewUrl?: string;
}

interface WebSource {
  title: string;
  uri: string;
}

interface ChatWorkspaceProps {
  profile: UserProfile;
  conversations: Conversation[];
  activeConversationId: string | null;
  messages: ChatMessage[];
  memories: MemoryItem[];
  providers: ProviderStatus[];
  models: ProviderModelInfo[];
  systemConfig: SystemConfig;
  isAdmin?: boolean;
  onOpenAdmin?: () => void;
  onSelectConversation: (id: string) => void;
  onConversationCreated: (conv: Conversation) => void;
  onDeleteConversation: (id: string) => Promise<void>;
  onMessagesChanged: (msgs: ChatMessage[]) => void;
  onMemoriesAdded: (newMems: MemoryItem[]) => void;
}

function CodeBlock({
  className,
  children,
}: {
  className?: string;
  children?: React.ReactNode;
}) {
  const [copied, setCopied] = useState(false);
  const match = /language-(\w+)/.exec(className || '');
  const lang = match?.[1] || 'code';
  const codeText = String(children).replace(/\n$/, '');

  const isInline = !className && !codeText.includes('\n');
  if (isInline) {
    return (
      <code className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-white/10 text-violet-700 dark:text-violet-300 text-[0.85em] font-mono">
        {children}
      </code>
    );
  }

  return (
    <div className="my-3 rounded-xl overflow-hidden border border-slate-200 dark:border-white/10 bg-slate-950 text-slate-100">
      <div className="flex items-center justify-between px-3.5 py-2 bg-white/[0.04] border-b border-white/10 text-xs text-slate-400">
        <span className="font-mono">{lang}</span>
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard.writeText(codeText);
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
          }}
          className="inline-flex items-center gap-1.5 text-slate-300 hover:text-white transition-colors"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Copié' : 'Copier'}</span>
        </button>
      </div>
      <pre className="p-4 overflow-x-auto text-xs leading-relaxed font-mono">
        <code>{codeText}</code>
      </pre>
    </div>
  );
}

const STARTER_PROMPTS = [
  {
    title: 'Architecture & Code',
    prompt:
      'Conçois une API REST sécurisée en TypeScript avec validation Zod, limitation de requêtes et gestion propre des erreurs.',
  },
  {
    title: 'Recherche Web en direct',
    prompt:
      'Résume les dernières évolutions majeures de TypeScript et React cette année avec des sources vérifiées.',
    webSearch: true,
  },
  {
    title: 'Débogage & Raisonnement',
    prompt:
      'Explique comment diagnostiquer et corriger une fuite mémoire ou un goulot d’étranglement asynchrone en Node.js.',
    deepThinking: true,
  },
  {
    title: 'Mémoire Contextuelle',
    prompt:
      'Retiens que je préfère des réponses directes avec du code TypeScript strict et des explications orientées production.',
  },
];

export function ChatWorkspace({
  profile,
  conversations,
  activeConversationId,
  messages,
  memories,
  providers,
  models,
  systemConfig,
  isAdmin = false,
  onOpenAdmin,
  onSelectConversation,
  onConversationCreated,
  onDeleteConversation,
  onMessagesChanged,
  onMemoriesAdded,
}: ChatWorkspaceProps) {
  const [input, setInput] = useState('');
  const [selectedProvider, setSelectedProvider] = useState<AiProviderId>(
    profile.preferredProvider || systemConfig.defaultProvider,
  );
  const [selectedModel, setSelectedModel] = useState<string>(
    profile.preferredModel || systemConfig.defaultModel,
  );
  const [useWebSearch, setUseWebSearch] = useState(true);
  const [deepThinking, setDeepThinking] = useState(false);
  const [attachments, setAttachments] = useState<PendingAttachment[]>([]);
  const [messageSources, setMessageSources] = useState<Record<string, WebSource[]>>(() => {
    try {
      const raw = localStorage.getItem(`novara_sources_${profile.uid}`);
      return raw ? (JSON.parse(raw) as Record<string, WebSource[]>) : {};
    } catch {
      return {};
    }
  });
  const [messageSearchQueries, setMessageSearchQueries] = useState<Record<string, string[]>>(() => {
    try {
      const raw = localStorage.getItem(`novara_queries_${profile.uid}`);
      return raw ? (JSON.parse(raw) as Record<string, string[]>) : {};
    } catch {
      return {};
    }
  });
  const [memoryToast, setMemoryToast] = useState<string>('');
  const [pinnedMessageIds, setPinnedMessageIds] = useState<Record<string, boolean>>({});
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [isListening, setIsListening] = useState(false);

  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingContent, setStreamingContent] = useState('');
  const [streamingUsedMemoryIds, setStreamingUsedMemoryIds] = useState<string[]>([]);
  const [apiError, setApiError] = useState<{ code: string; message: string } | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [correctionModalMsg, setCorrectionModalMsg] = useState<ChatMessage | null>(null);
  const [correctionInput, setCorrectionInput] = useState('');
  const [submittingCorrection, setSubmittingCorrection] = useState(false);
  const [correctionFeedback, setCorrectionFeedback] = useState('');
  const [emblemError, setEmblemError] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  const enabledModels = models.filter((m) => {
    const pStatus = providers.find((p) => p.id === m.provider);
    const isProviderReady = pStatus ? pStatus.configured : m.provider === 'gemini';
    return systemConfig.enabledModels.includes(m.id) && isProviderReady;
  });
  const selectableModels =
    enabledModels.length > 0
      ? enabledModels
      : models.filter((m) => m.id === 'gemini-4-hydrogen' || m.id === 'gemini-3.5-flash-lite');

  useEffect(() => {
    if (
      selectableModels.length > 0 &&
      !selectableModels.some((m) => m.id === selectedModel)
    ) {
      setSelectedModel(selectableModels[0].id);
      setSelectedProvider(selectableModels[0].provider);
    }
  }, [selectableModels, selectedModel]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingContent]);

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 180)}px`;
    }
  }, [input]);

  useEffect(() => {
    return () => {
      window.speechSynthesis?.cancel();
      recognitionRef.current?.stop();
    };
  }, []);

  function handleModelSelect(modelId: string) {
    const found = models.find((m) => m.id === modelId);
    if (found) {
      setSelectedModel(found.id);
      setSelectedProvider(found.provider);
      setApiError(null);
    }
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []).slice(0, 4 - attachments.length);
    if (!files.length) return;

    const loaded: PendingAttachment[] = [];
    for (const file of files) {
      if (file.type.startsWith('image/')) {
        if (file.size > 4 * 1024 * 1024) continue;
        const base64 = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => {
            const result = String(reader.result || '');
            resolve(result.split(',')[1] ?? '');
          };
          reader.readAsDataURL(file);
        });
        if (base64) {
          loaded.push({
            id: crypto.randomUUID(),
            name: file.name,
            mimeType: file.type,
            data: base64,
            kind: 'image',
            previewUrl: `data:${file.type};base64,${base64}`,
          });
        }
      } else {
        if (file.size > 512 * 1024) continue;
        const text = await file.text();
        if (text.trim()) {
          loaded.push({
            id: crypto.randomUUID(),
            name: file.name,
            mimeType: file.type || 'text/plain',
            data: text.slice(0, 24000),
            kind: 'text',
          });
        }
      }
    }

    setAttachments((prev) => [...prev, ...loaded].slice(0, 4));
    e.target.value = '';
  }

  function toggleSpeechRecognition() {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;

    if (!SpeechRec) {
      setApiError({
        code: 'VOICE_UNAVAILABLE',
        message: 'La dictée vocale n’est pas supportée par ce navigateur.',
      });
      return;
    }

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }

    const RecognitionCtor = SpeechRec as new () => {
      lang: string;
      interimResults: boolean;
      continuous: boolean;
      onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: () => void;
      onend: () => void;
      start: () => void;
      stop: () => void;
    };

    const rec = new RecognitionCtor();
    rec.lang = profile.language === 'en' ? 'en-US' : 'fr-FR';
    rec.interimResults = false;
    rec.continuous = false;

    rec.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((r) => r[0]?.transcript ?? '')
        .join(' ')
        .trim();
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onerror = () => setIsListening(false);
    rec.onend = () => setIsListening(false);

    recognitionRef.current = rec;
    setIsListening(true);
    rec.start();
  }

  function toggleSpeakMessage(msg: ChatMessage) {
    if (!window.speechSynthesis) return;
    if (speakingMsgId === msg.id) {
      window.speechSynthesis.cancel();
      setSpeakingMsgId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const cleanText = msg.content.replace(/```[\s\S]*?```/g, 'Bloc de code. ').replace(/[#*_`]/g, '');
    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.lang = profile.language === 'en' ? 'en-US' : 'fr-FR';
    utterance.onend = () => setSpeakingMsgId(null);
    utterance.onerror = () => setSpeakingMsgId(null);
    setSpeakingMsgId(msg.id);
    window.speechSynthesis.speak(utterance);
  }

  function handleExportMarkdown() {
    if (!messages.length) return;
    const conv = conversations.find((c) => c.id === activeConversationId);
    const title = conv?.title || 'Conversation NOVARA';
    const md = [
      `# ${title}`,
      `_Exporté depuis NOVARA AI · ${new Date().toLocaleString('fr-FR')}_`,
      '',
      ...messages.map((m) =>
        m.role === 'user'
          ? `## Utilisateur\n\n${m.content}\n`
          : `## NOVARA (${m.model})\n\n${m.content}\n`,
      ),
    ].join('\n---\n\n');

    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'novara-chat'}.md`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function handlePinMemoryFromMessage(msg: ChatMessage) {
    const user = auth.currentUser;
    if (!user) return;
    try {
      const token = await user.getIdToken();
      const snippet = msg.content.slice(0, 1500);
      const embedResp = await fetch('/api/ai/embed', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Firebase-Auth': token,
        },
        body: JSON.stringify({ text: snippet }),
      });
      const embedContentType = embedResp.headers.get('content-type') || '';
      const embedJson =
        embedResp.ok && embedContentType.includes('application/json')
          ? ((await embedResp.json()) as { embedding?: number[] })
          : { embedding: [] };

      const created = await createMemoryItem({
        userId: user.uid,
        category: msg.role === 'user' ? 'user' : 'technical',
        title: snippet.replace(/\s+/g, ' ').slice(0, 75),
        content: snippet,
        sourceConversationId: activeConversationId ?? '',
        importance: 'high',
        embedding: embedJson.embedding ?? [],
      });
      onMemoriesAdded([created]);
      setPinnedMessageIds((prev) => ({ ...prev, [msg.id]: true }));
      setMemoryToast(`Souvenir enregistré : "${created.title}"`);
      setTimeout(() => setMemoryToast(''), 3500);
    } catch {
      // ignore
    }
  }

  async function runCompletion(params: {
    convId: string;
    promptText: string;
    historyMessages: ChatMessage[];
    attachedItems?: PendingAttachment[];
    overrideWebSearch?: boolean;
    overrideDeepThinking?: boolean;
    skipSaveUserMessage?: boolean;
  }) {
    const user = auth.currentUser;
    if (!user) return;

    setApiError(null);
    setIsStreaming(true);
    setStreamingContent('');
    setStreamingUsedMemoryIds([]);

    let workingMessages = [...params.historyMessages];
    const activeAttachments = params.attachedItems ?? [];
    const savedDisplayText =
      activeAttachments.length > 0
        ? `${params.promptText}\n\n[Pièces jointes : ${activeAttachments.map((a) => a.name).join(', ')}]`
        : params.promptText;

    try {
      if (!params.skipSaveUserMessage) {
        const savedUserMsg = await saveMessageToConversation({
          conversationId: params.convId,
          userId: user.uid,
          role: 'user',
          content: savedDisplayText,
          provider: selectedProvider,
          model: selectedModel,
        });
        workingMessages = [...workingMessages, savedUserMsg];
        onMessagesChanged(workingMessages);
      }

      const idToken = await user.getIdToken();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      const ragPayloadMemories = memories.slice(0, 150).map((m) => ({
        id: m.id,
        category: m.category,
        title: m.title,
        content: m.content,
        correctionNote: m.correctionNote,
        importance: m.importance,
        embedding: m.embedding,
      }));

      const response = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Firebase-Auth': idToken,
        },
        signal: controller.signal,
        body: JSON.stringify({
          provider: selectedProvider,
          model: selectedModel,
          userMessage: params.promptText,
          history: params.historyMessages.slice(-20).map((m) => ({
            role: m.role,
            content: m.content,
          })),
          attachments: activeAttachments.map((a) => ({
            name: a.name,
            mimeType: a.mimeType,
            data: a.data,
            kind: a.kind,
          })),
          useWebSearch: params.overrideWebSearch ?? useWebSearch,
          deepThinking: params.overrideDeepThinking ?? deepThinking,
          memories: ragPayloadMemories,
          ragEnabled: systemConfig.ragEnabled,
          maxMemoryInjection: systemConfig.maxMemoryInjection,
          responseStyle: profile.responseStyle,
          language: profile.language,
          systemPersonaNote: systemConfig.systemPersonaNote,
        }),
      });

      if (!response.ok || !response.body) {
        const errJson = (await response.json().catch(() => ({}))) as {
          error?: string;
          message?: string;
        };
        throw new Error(errJson.message || `Erreur serveur (${response.status})`);
      }

      const streamContentType = response.headers.get('content-type') || '';
      if (!streamContentType.includes('text/event-stream')) {
        throw new Error('Le serveur IA n’a pas renvoyé un flux valide. Rechargez la page et réessayez.');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let accumulated = '';
      let usedIds: string[] = [];
      let promptTokens = 0;
      let completionTokens = 0;
      let latencyMs = 0;
      let sources: WebSource[] = [];
      let searchQueries: string[] = [];

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';

        for (const evt of events) {
          const line = evt.trim();
          if (!line.startsWith('data:')) continue;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr) continue;
          const parsed = JSON.parse(jsonStr) as {
            type: string;
            text?: string;
            usedMemoryIds?: string[];
            promptTokens?: number;
            completionTokens?: number;
            latencyMs?: number;
            sources?: WebSource[];
            searchQueries?: string[];
            code?: string;
            message?: string;
          };

          if (parsed.type === 'meta') {
            usedIds = parsed.usedMemoryIds ?? [];
            setStreamingUsedMemoryIds(usedIds);
          } else if (parsed.type === 'chunk' && parsed.text) {
            accumulated += parsed.text;
            setStreamingContent(accumulated);
          } else if (parsed.type === 'done') {
            promptTokens = parsed.promptTokens ?? 0;
            completionTokens = parsed.completionTokens ?? 0;
            latencyMs = parsed.latencyMs ?? 0;
            sources = parsed.sources ?? [];
            searchQueries = parsed.searchQueries ?? [];
          } else if (parsed.type === 'error') {
            setApiError({
              code: parsed.code ?? 'AI_ERROR',
              message: parsed.message ?? 'Erreur lors de la réponse IA.',
            });
            await logAiUsage({
              userId: user.uid,
              userEmail: profile.email,
              action: 'api_error',
              provider: selectedProvider,
              model: selectedModel,
              latencyMs: parsed.latencyMs ?? 0,
              status: 'error',
              errorMessage: parsed.message ?? 'Erreur API IA',
            });
          }
        }
      }

      if (accumulated.trim()) {
        const savedAssistant = await saveMessageToConversation({
          conversationId: params.convId,
          userId: user.uid,
          role: 'assistant',
          content: accumulated,
          provider: selectedProvider,
          model: selectedModel,
          usedMemoryIds: usedIds,
        });
        if (sources.length > 0) {
          setMessageSources((prev) => {
            const next = { ...prev, [savedAssistant.id]: sources };
            try {
              localStorage.setItem(`novara_sources_${profile.uid}`, JSON.stringify(next));
            } catch {
              // ignore storage quota errors
            }
            return next;
          });
        }
        if (searchQueries.length > 0) {
          setMessageSearchQueries((prev) => {
            const next = { ...prev, [savedAssistant.id]: searchQueries };
            try {
              localStorage.setItem(`novara_queries_${profile.uid}`, JSON.stringify(next));
            } catch {
              // ignore storage quota errors
            }
            return next;
          });
        }
        onMessagesChanged([...workingMessages, savedAssistant]);

        if (usedIds.length > 0) {
          void incrementMemoriesUsage(usedIds);
        }

        void logAiUsage({
          userId: user.uid,
          userEmail: profile.email,
          action: 'chat_completion',
          provider: selectedProvider,
          model: selectedModel,
          promptTokens,
          completionTokens,
          latencyMs,
          status: 'success',
        });

        // Automatic intelligent memory extraction with visible feedback
        if (profile.autoMemoryEnabled && systemConfig.autoExtractMemories) {
          void extractAndStoreMemories(
            idToken,
            user.uid,
            params.convId,
            params.promptText,
            accumulated,
          );
        }
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        const msg = err instanceof Error ? err.message : 'Erreur de connexion au moteur IA.';
        setApiError({ code: 'REQUEST_FAILED', message: msg });
      }
    } finally {
      setIsStreaming(false);
      setStreamingContent('');
      abortControllerRef.current = null;
    }
  }

  async function extractAndStoreMemories(
    idToken: string,
    uid: string,
    conversationId: string,
    userMessage: string,
    assistantResponse: string,
  ) {
    try {
      const resp = await fetch('/api/ai/extract-memories', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Firebase-Auth': idToken,
        },
        body: JSON.stringify({ userMessage, assistantResponse }),
      });
      const respType = resp.headers.get('content-type') || '';
      if (!resp.ok || !respType.includes('application/json')) return;
      const data = (await resp.json()) as {
        memories?: Array<{
          category: 'conversational' | 'user' | 'technical' | 'error';
          title: string;
          content: string;
          importance: 'low' | 'medium' | 'high';
          embedding: number[];
        }>;
      };
      if (!data.memories?.length) return;

      const created: MemoryItem[] = [];
      for (const item of data.memories) {
        const mem = await createMemoryItem({
          userId: uid,
          category: item.category,
          title: item.title,
          content: item.content,
          sourceConversationId: conversationId,
          importance: item.importance,
          embedding: item.embedding,
        });
        created.push(mem);
      }
      if (created.length > 0) {
        onMemoriesAdded(created);
        setMemoryToast(
          `Mémorisé automatiquement : ${created.map((c) => c.title).join(' · ')}`,
        );
        setTimeout(() => setMemoryToast(''), 4500);
      }
    } catch {
      // Non-blocking background memory enrichment
    }
  }

  async function handleSend(options?: {
    prompt?: string;
    webSearch?: boolean;
    deepThinking?: boolean;
  }) {
    const text = (options?.prompt ?? input).trim();
    if ((!text && attachments.length === 0) || isStreaming) return;
    const user = auth.currentUser;
    if (!user) return;

    const currentAttachments = [...attachments];
    if (!options?.prompt) {
      setInput('');
      setAttachments([]);
    }

    if (options?.webSearch !== undefined) setUseWebSearch(options.webSearch);
    if (options?.deepThinking !== undefined) setDeepThinking(options.deepThinking);

    const effectivePrompt = text || 'Analyse ces pièces jointes en détail.';

    let targetConvId = activeConversationId;
    if (!targetConvId) {
      const title = effectivePrompt.replace(/\s+/g, ' ').slice(0, 60) || 'Nouvelle discussion';
      const created = await createConversation({
        userId: user.uid,
        title,
        provider: selectedProvider,
        model: selectedModel,
      });
      targetConvId = created.id;
      onConversationCreated(created);
      onSelectConversation(created.id);
    }

    await runCompletion({
      convId: targetConvId,
      promptText: effectivePrompt,
      historyMessages: messages,
      attachedItems: currentAttachments,
      overrideWebSearch: options?.webSearch,
      overrideDeepThinking: options?.deepThinking,
    });
  }

  async function handleRegenerate(assistantMsg: ChatMessage) {
    if (isStreaming || !activeConversationId) return;
    const idx = messages.findIndex((m) => m.id === assistantMsg.id);
    if (idx <= 0) return;

    let userMsg: ChatMessage | null = null;
    for (let i = idx - 1; i >= 0; i--) {
      if (messages[i].role === 'user') {
        userMsg = messages[i];
        break;
      }
    }
    if (!userMsg) return;

    const historyBeforeUser = messages.slice(0, messages.indexOf(userMsg));
    await runCompletion({
      convId: activeConversationId,
      promptText: userMsg.content,
      historyMessages: [...historyBeforeUser, userMsg],
      skipSaveUserMessage: true,
    });
  }

  async function handleSaveEditedMessage(msg: ChatMessage) {
    const trimmed = editingText.trim();
    if (!trimmed || !activeConversationId || isStreaming) return;
    await updateMessageContent(activeConversationId, msg.id, trimmed);
    const updated = messages.map((m) =>
      m.id === msg.id ? { ...m, content: trimmed, edited: true } : m,
    );
    onMessagesChanged(updated);
    setEditingMsgId(null);

    if (msg.role === 'user') {
      const msgIdx = updated.findIndex((m) => m.id === msg.id);
      const historyBefore = updated.slice(0, msgIdx);
      await runCompletion({
        convId: activeConversationId,
        promptText: trimmed,
        historyMessages: [...historyBefore, { ...msg, content: trimmed }],
        skipSaveUserMessage: true,
      });
    }
  }

  async function handleSubmitCorrection(e: React.FormEvent) {
    e.preventDefault();
    if (!correctionModalMsg || !correctionInput.trim() || !activeConversationId) return;
    const user = auth.currentUser;
    if (!user) return;

    setSubmittingCorrection(true);
    setCorrectionFeedback('');
    try {
      const idToken = await user.getIdToken();
      const idx = messages.findIndex((m) => m.id === correctionModalMsg.id);
      const prevUserPrompt = idx > 0 ? messages[idx - 1]?.content : '';

      const resp = await fetch('/api/ai/analyze-correction', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Firebase-Auth': idToken,
        },
        body: JSON.stringify({
          originalResponse: correctionModalMsg.content.slice(0, 8000),
          userCorrection: correctionInput.trim().slice(0, 4000),
          userPrompt: prevUserPrompt?.slice(0, 4000),
        }),
      });

      const respType = resp.headers.get('content-type') || '';
      if (!resp.ok || !respType.includes('application/json')) {
        throw new Error('Réponse invalide lors de l’analyse de correction.');
      }

      const analysis = (await resp.json()) as {
        aiAnalysis: string;
        learnedRule: string;
        memoryTitle: string;
        memoryContent: string;
        embedding?: number[];
      };

      await createFeedbackReport({
        userId: user.uid,
        conversationId: activeConversationId,
        messageId: correctionModalMsg.id,
        originalResponse: correctionModalMsg.content,
        userCorrection: correctionInput.trim(),
        aiAnalysis: analysis.aiAnalysis || 'Erreur analysée.',
        learnedRule: analysis.learnedRule || correctionInput.trim(),
        model: correctionModalMsg.model,
      });

      const learnedMem = await createMemoryItem({
        userId: user.uid,
        category: 'error',
        title: analysis.memoryTitle || 'Correction apprise',
        content: analysis.memoryContent || correctionInput.trim(),
        correctionNote: analysis.learnedRule || correctionInput.trim(),
        sourceConversationId: activeConversationId,
        importance: 'high',
        embedding: analysis.embedding ?? [],
      });

      await updateMessageFeedbackStatus(activeConversationId, correctionModalMsg.id, 'corrected');
      onMessagesChanged(
        messages.map((m) =>
          m.id === correctionModalMsg.id ? { ...m, feedbackStatus: 'corrected' } : m,
        ),
      );
      onMemoriesAdded([learnedMem]);

      void logAiUsage({
        userId: user.uid,
        userEmail: profile.email,
        action: 'error_correction',
        provider: correctionModalMsg.provider,
        model: correctionModalMsg.model,
        status: 'success',
      });

      setCorrectionFeedback(
        'Correction analysée et enregistrée dans la mémoire persistante des erreurs.',
      );
      setTimeout(() => {
        setCorrectionModalMsg(null);
        setCorrectionInput('');
        setCorrectionFeedback('');
      }, 1500);
    } catch (err) {
      setCorrectionFeedback(
        err instanceof Error ? err.message : 'Impossible d’enregistrer la correction.',
      );
    } finally {
      setSubmittingCorrection(false);
    }
  }

  return (
    <div className="flex flex-col h-full bg-white dark:bg-[#06060A]">
      {/* Chat Workspace Header */}
      <div className="flex items-center justify-between gap-4 px-5 py-3 border-b border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#0A0B12]">
        <div className="flex items-center gap-3 min-w-0">
          <select
            aria-label="Sélectionner le modèle IA"
            value={selectedModel}
            onChange={(e) => handleModelSelect(e.target.value)}
            className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#11131E] border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:border-violet-500"
          >
            {selectableModels.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>

          <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400 truncate">
            {systemConfig.ragEnabled
              ? `RAG actif · ${memories.length} souvenir${memories.length > 1 ? 's' : ''}`
              : 'RAG désactivé'}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleExportMarkdown}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-white/5 transition-colors"
              title="Exporter la conversation en Markdown"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Exporter</span>
            </button>
          )}

          {activeConversationId && (
            <button
              type="button"
              onClick={() => void onDeleteConversation(activeConversationId)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs text-slate-600 dark:text-slate-400 hover:text-rose-500 dark:hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
              title="Supprimer cette conversation"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Supprimer</span>
            </button>
          )}

          {isAdmin && onOpenAdmin && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600/15 hover:bg-violet-600/25 border border-violet-500/30 text-xs font-medium text-violet-600 dark:text-violet-300 transition-colors whitespace-nowrap"
            >
              <Shield className="w-3.5 h-3.5" />
              <span>Admin</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Message Feed */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
        {messages.length === 0 && !isStreaming ? (
          <div className="max-w-3xl mx-auto pt-8 sm:pt-14 space-y-10">
            <div className="flex flex-col items-center text-center space-y-4">
              {!emblemError ? (
                <img
                  src="/src/assets/images/novara_core_emblem_1796909342614.jpg"
                  alt="Emblème prismatique NOVARA"
                  referrerPolicy="no-referrer"
                  onError={() => setEmblemError(true)}
                  className="w-16 h-16 rounded-2xl object-cover border border-white/10"
                />
              ) : (
                <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-violet-600/30 to-blue-600/30 border border-violet-500/30 flex items-center justify-center">
                  <Brain className="w-7 h-7 text-violet-400" />
                </div>
              )}
              <div className="space-y-2">
                <h1 className="font-display text-2xl sm:text-3xl font-semibold text-slate-900 dark:text-white tracking-tight text-balance">
                  Bonjour {profile.displayName.split(' ')[0]}, comment puis-je vous aider ?
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-400 max-w-lg mx-auto">
                  Posez une question complexe, analysez des images ou fichiers, activez la recherche web en direct ou enrichissez votre mémoire persistante.
                </p>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              {STARTER_PROMPTS.map((item) => (
                <button
                  key={item.title}
                  type="button"
                  onClick={() =>
                    void handleSend({
                      prompt: item.prompt,
                      webSearch: item.webSearch,
                      deepThinking: item.deepThinking,
                    })
                  }
                  className="text-left p-4 rounded-xl bg-slate-50 dark:bg-[#0D0E16] border border-slate-200 dark:border-white/[0.08] hover:border-violet-500/50 transition-colors group"
                >
                  <p className="text-sm font-medium text-slate-900 dark:text-white group-hover:text-violet-600 dark:group-hover:text-violet-300 transition-colors">
                    {item.title}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                    {item.prompt}
                  </p>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="max-w-3xl mx-auto space-y-6">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                {editingMsgId === msg.id ? (
                  <div className="w-full max-w-2xl p-3 rounded-2xl bg-slate-100 dark:bg-[#121420] border border-violet-500/50 space-y-2.5">
                    <textarea
                      value={editingText}
                      onChange={(e) => setEditingText(e.target.value)}
                      rows={3}
                      className="w-full bg-transparent text-sm text-slate-900 dark:text-white focus:outline-none resize-none"
                    />
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingMsgId(null)}
                        className="px-3 py-1.5 rounded-lg text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
                      >
                        Annuler
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSaveEditedMessage(msg)}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium bg-violet-600 text-white hover:bg-violet-500"
                      >
                        Enregistrer et régénérer
                      </button>
                    </div>
                  </div>
                ) : msg.role === 'user' ? (
                  <div className="group max-w-[85%] space-y-1.5 flex flex-col items-end">
                    <div className="px-4 py-3 rounded-2xl rounded-tr-sm bg-gradient-to-br from-violet-600 to-blue-600 text-white text-sm leading-relaxed whitespace-pre-wrap">
                      {msg.content}
                    </div>
                    <div className="flex items-center gap-3 text-[11px] text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity">
                      {msg.edited && <span>Modifié</span>}
                      <button
                        type="button"
                        onClick={() => {
                          setEditingMsgId(msg.id);
                          setEditingText(msg.content);
                        }}
                        className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                      >
                        <Edit3 className="w-3 h-3" />
                        Modifier
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(msg.content);
                          setCopiedMsgId(msg.id);
                          setTimeout(() => setCopiedMsgId(null), 1600);
                        }}
                        className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                      >
                        {copiedMsgId === msg.id ? (
                          <Check className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        Copier
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="w-full space-y-2.5">
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-display font-semibold text-slate-900 dark:text-white">
                        NOVARA
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{msg.model}</span>
                      {msg.usedMemoryIds.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-violet-600 dark:text-violet-400">
                            {msg.usedMemoryIds.length} souvenir{msg.usedMemoryIds.length > 1 ? 's' : ''} RAG
                          </span>
                        </>
                      )}
                      {msg.feedbackStatus === 'corrected' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-500">Correction mémorisée</span>
                        </>
                      )}
                    </div>

                    <div className="novara-prose text-sm sm:text-[15px] text-slate-800 dark:text-slate-200 leading-relaxed">
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm]}
                        components={{
                          code: ({ className, children }) => (
                            <CodeBlock className={className}>{children}</CodeBlock>
                          ),
                        }}
                      >
                        {msg.content}
                      </ReactMarkdown>
                    </div>

                    {/* Grounded Web Search Queries & Sources */}
                    {((messageSearchQueries[msg.id] && messageSearchQueries[msg.id].length > 0) ||
                      (messageSources[msg.id] && messageSources[msg.id].length > 0)) && (
                      <div className="pt-2 space-y-2">
                        {messageSearchQueries[msg.id] && messageSearchQueries[msg.id].length > 0 && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Recherche web :{' '}
                            <span className="text-slate-700 dark:text-slate-300">
                              {messageSearchQueries[msg.id].join(' · ')}
                            </span>
                          </p>
                        )}
                        {messageSources[msg.id] && messageSources[msg.id].length > 0 && (
                          <div className="space-y-1.5">
                            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              Sources Web consultées :
                            </p>
                            <div className="flex flex-wrap gap-2">
                              {messageSources[msg.id].map((src) => (
                                <a
                                  key={src.uri}
                                  href={src.uri}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 text-[11px] text-blue-600 dark:text-blue-400 hover:border-blue-500/50 transition-colors max-w-xs truncate"
                                >
                                  <ExternalLink className="w-3 h-3 shrink-0" />
                                  <span className="truncate">{src.title}</span>
                                </a>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-slate-500 dark:text-slate-400">
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(msg.content);
                          setCopiedMsgId(msg.id);
                          setTimeout(() => setCopiedMsgId(null), 1600);
                        }}
                        className="inline-flex items-center gap-1.5 hover:text-slate-900 dark:hover:text-white transition-colors"
                      >
                        {copiedMsgId === msg.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedMsgId === msg.id ? 'Copié' : 'Copier'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleSpeakMessage(msg)}
                        className="inline-flex items-center gap-1.5 hover:text-slate-900 dark:hover:text-white transition-colors"
                      >
                        {speakingMsgId === msg.id ? (
                          <VolumeX className="w-3.5 h-3.5 text-violet-400" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5" />
                        )}
                        <span>{speakingMsgId === msg.id ? 'Arrêter' : 'Écouter'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={isStreaming}
                        onClick={() => void handleRegenerate(msg)}
                        className="inline-flex items-center gap-1.5 hover:text-slate-900 dark:hover:text-white transition-colors disabled:opacity-50"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Régénérer</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handlePinMemoryFromMessage(msg)}
                        className="inline-flex items-center gap-1.5 hover:text-violet-500 transition-colors"
                      >
                        <BookmarkPlus className="w-3.5 h-3.5" />
                        <span>{pinnedMessageIds[msg.id] ? 'Mémorisé' : 'Mémoriser'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setCorrectionModalMsg(msg);
                          setCorrectionInput('');
                          setCorrectionFeedback('');
                        }}
                        className="inline-flex items-center gap-1.5 hover:text-amber-500 transition-colors"
                      >
                        <Flag className="w-3.5 h-3.5" />
                        <span>Signaler une erreur</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}

            {/* Progressive Streaming Response */}
            {isStreaming && (
              <div className="w-full space-y-2.5">
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-violet-500" />
                  <span className="font-display font-semibold text-slate-900 dark:text-white">
                    NOVARA
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{selectedModel}</span>
                  {streamingUsedMemoryIds.length > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-violet-400">
                        {streamingUsedMemoryIds.length} souvenir{streamingUsedMemoryIds.length > 1 ? 's' : ''} activé{streamingUsedMemoryIds.length > 1 ? 's' : ''}
                      </span>
                    </>
                  )}
                </div>
                {streamingContent ? (
                  <div className="novara-prose text-sm sm:text-[15px] text-slate-800 dark:text-slate-200 leading-relaxed">
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm]}
                      components={{
                        code: ({ className, children }) => (
                          <CodeBlock className={className}>{children}</CodeBlock>
                        ),
                      }}
                    >
                      {streamingContent}
                    </ReactMarkdown>
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">
                    {deepThinking
                      ? 'Raisonnement approfondi et analyse de la mémoire...'
                      : useWebSearch
                        ? 'Recherche web et synthèse en cours...'
                        : 'Analyse du contexte et génération en cours...'}
                  </p>
                )}
              </div>
            )}

            {/* API Error Display */}
            {apiError && (
              <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
                  <div className="space-y-1">
                    <p className="font-semibold">Interruption temporaire ({apiError.code})</p>
                    <p>{apiError.message}</p>
                  </div>
                </div>
                {messages.length > 0 && (
                  <button
                    type="button"
                    disabled={isStreaming}
                    onClick={() => {
                      const lastUser = [...messages].reverse().find((m) => m.role === 'user');
                      if (lastUser && activeConversationId) {
                        const idx = messages.indexOf(lastUser);
                        void runCompletion({
                          convId: activeConversationId,
                          promptText: lastUser.content,
                          historyMessages: messages.slice(0, idx + 1),
                          skipSaveUserMessage: true,
                        });
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 font-medium whitespace-nowrap shrink-0 transition-colors"
                  >
                    Réessayer
                  </button>
                )}
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        )}
      </div>

      {/* Modern Multimodal Composer */}
      <div className="px-4 sm:px-6 pb-4 pt-2 bg-gradient-to-t from-white via-white dark:from-[#06060A] dark:via-[#06060A] to-transparent">
        <div className="max-w-3xl mx-auto space-y-2">
          {/* Visible Real-Time Memory Confirmation */}
          {memoryToast && (
            <div className="px-3.5 py-2 rounded-xl bg-violet-500/10 border border-violet-500/30 text-xs text-violet-600 dark:text-violet-300 flex items-center gap-2">
              <Brain className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{memoryToast}</span>
            </div>
          )}

          {/* Pending Attachments Preview */}
          {attachments.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {attachments.map((att) => (
                <div
                  key={att.id}
                  className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#11131E] border border-slate-200 dark:border-white/10 text-xs text-slate-700 dark:text-slate-200"
                >
                  {att.kind === 'image' && att.previewUrl ? (
                    <img
                      src={att.previewUrl}
                      alt={att.name}
                      className="w-6 h-6 rounded object-cover"
                    />
                  ) : att.kind === 'image' ? (
                    <ImageIcon className="w-4 h-4 text-violet-400" />
                  ) : (
                    <FileText className="w-4 h-4 text-blue-400" />
                  )}
                  <span className="max-w-[140px] truncate">{att.name}</span>
                  <button
                    type="button"
                    onClick={() => setAttachments((prev) => prev.filter((a) => a.id !== att.id))}
                    className="text-slate-400 hover:text-rose-400"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="p-2.5 rounded-2xl bg-slate-100 dark:bg-[#0E1019] border border-slate-200 dark:border-white/10 focus-within:border-violet-500/60 transition-colors space-y-2">
            <div className="flex items-end gap-2">
              <textarea
                ref={textareaRef}
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder="Écrivez votre message à NOVARA... (Entrée pour envoyer)"
                className="flex-1 bg-transparent px-2 py-1.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-500 focus:outline-none resize-none max-h-44"
              />
              {isStreaming ? (
                <button
                  type="button"
                  onClick={() => abortControllerRef.current?.abort()}
                  className="p-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white transition-colors shrink-0"
                  title="Arrêter la génération"
                >
                  <Square className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!input.trim() && attachments.length === 0}
                  onClick={() => void handleSend()}
                  className="p-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 text-white transition-all disabled:opacity-40 shrink-0"
                  title="Envoyer"
                >
                  <Send className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* AI Capabilities Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-200/80 dark:border-white/[0.06]">
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="image/*,.txt,.md,.json,.csv,.ts,.tsx,.js,.jsx,.py,.html,.css,.sql,.log"
                  onChange={handleFileSelect}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-white/[0.05] transition-colors"
                  title="Joindre une image ou un fichier texte/code"
                >
                  <Paperclip className="w-3.5 h-3.5" />
                  <span>Joindre</span>
                </button>

                <button
                  type="button"
                  onClick={() => setUseWebSearch((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs transition-colors ${
                    useWebSearch
                      ? 'bg-blue-600/20 text-blue-600 dark:text-blue-300 border border-blue-500/40'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-white/[0.05]'
                  }`}
                  title="Recherche Google Search et lecture d'URL en direct"
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>{useWebSearch ? 'Recherche Web active' : 'Recherche Web'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setDeepThinking((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs transition-colors ${
                    deepThinking
                      ? 'bg-violet-600/20 text-violet-600 dark:text-violet-300 border border-violet-500/40'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-white/[0.05]'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Raisonnement</span>
                </button>
              </div>

              <button
                type="button"
                onClick={toggleSpeechRecognition}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs transition-colors ${
                  isListening
                    ? 'bg-rose-500/20 text-rose-400'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-white/[0.05]'
                }`}
                title="Dictée vocale"
              >
                {isListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                <span>{isListening ? 'Écoute...' : 'Voix'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Correction / Learning Modal */}
      {correctionModalMsg && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-lg w-full rounded-2xl bg-white dark:bg-[#0E1018] border border-slate-200 dark:border-white/10 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                Apprentissage par correction
              </h3>
              <button
                type="button"
                onClick={() => setCorrectionModalMsg(null)}
                className="text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Expliquez l’erreur commise ou indiquez la réponse attendue. NOVARA analysera cette correction et l’enregistrera dans sa mémoire persistante des erreurs pour ne plus la répéter.
            </p>
            <div className="p-3 rounded-xl bg-slate-100 dark:bg-white/[0.04] text-xs text-slate-600 dark:text-slate-400 max-h-28 overflow-y-auto">
              {correctionModalMsg.content.slice(0, 350)}
              {correctionModalMsg.content.length > 350 ? '...' : ''}
            </div>
            <form onSubmit={handleSubmitCorrection} className="space-y-3">
              <textarea
                rows={4}
                required
                value={correctionInput}
                onChange={(e) => setCorrectionInput(e.target.value)}
                placeholder="Ex: En TypeScript strict, il faut utiliser unknown plutôt que any pour..."
                className="w-full p-3 rounded-xl bg-slate-50 dark:bg-[#08090F] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
              />
              {correctionFeedback && (
                <p className="text-xs text-emerald-500 font-medium">{correctionFeedback}</p>
              )}
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCorrectionModalMsg(null)}
                  className="px-4 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={submittingCorrection || !correctionInput.trim()}
                  className="px-4 py-2 rounded-xl text-xs font-medium bg-violet-600 hover:bg-violet-500 text-white disabled:opacity-50"
                >
                  {submittingCorrection ? 'Analyse en cours...' : 'Enregistrer la correction'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
