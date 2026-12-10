import net from 'node:net';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

export type AiProviderId = 'gemini' | 'openai' | 'custom';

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

export interface ChatTurnMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AttachmentPayload {
  name: string;
  mimeType: string;
  data: string;
  kind: 'image' | 'text';
}

export interface WebSource {
  title: string;
  uri: string;
}

export interface StreamCompletionParams {
  provider: AiProviderId;
  model: string;
  systemInstruction: string;
  history: ChatTurnMessage[];
  userMessage: string;
  attachments?: AttachmentPayload[];
  useWebSearch?: boolean;
  deepThinking?: boolean;
  onChunk: (text: string) => void;
}

export interface CompletionMetrics {
  fullText: string;
  promptTokens: number;
  completionTokens: number;
  sources: WebSource[];
  searchQueries: string[];
}

export const SUPPORTED_MODELS: ProviderModelInfo[] = [
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    provider: 'gemini',
    tier: 'standard',
    description: 'Rapide, polyvalent et optimisé pour la conversation, la synthèse et le code.',
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash Lite',
    provider: 'gemini',
    tier: 'standard',
    description: 'Latence minimale pour les réponses directes et tâches légères.',
  },
  {
    id: 'gemini-4-neon',
    label: 'Gemini 4 Neon',
    provider: 'gemini',
    tier: 'advanced',
    description: 'Raisonnement avancé, architecture logicielle, mathématiques et STEM.',
    paidRecommended: true,
  },
  {
    id: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon',
    provider: 'gemini',
    tier: 'reasoning',
    description: 'Raisonnement profond pour débogage complexe, audit sécurité et preuves.',
    paidRecommended: true,
  },
  {
    id: 'gpt-4o-mini',
    label: 'GPT-4o Mini',
    provider: 'openai',
    tier: 'standard',
    description: 'Modèle OpenAI rapide et économique pour le chat et l’analyse.',
  },
  {
    id: 'gpt-4o',
    label: 'GPT-4o',
    provider: 'openai',
    tier: 'advanced',
    description: 'Modèle OpenAI polyvalent haute précision pour code et rédaction.',
  },
  {
    id: 'o3-mini',
    label: 'OpenAI o3-mini',
    provider: 'openai',
    tier: 'reasoning',
    description: 'Modèle OpenAI orienté raisonnement logique et algorithmique.',
  },
  {
    id: 'custom-compatible',
    label: 'API Externe Compatible',
    provider: 'custom',
    tier: 'standard',
    description: 'Fournisseur cloud externe compatible OpenAI (Mistral, Groq, OpenRouter).',
  },
];

function isPrivateOrLocalHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '0.0.0.0' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }

  const ipVersion = net.isIP(lower);
  if (ipVersion === 4) {
    const octets = lower.split('.').map(Number);
    if (octets.length !== 4) return true;
    const [a, b] = octets;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
  }
  if (ipVersion === 6) {
    if (lower === '::1' || lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd')) {
      return true;
    }
  }
  return false;
}

export function validateExternalHttpsUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') {
      return null;
    }
    if (isPrivateOrLocalHostname(parsed.hostname)) {
      return null;
    }
    // Reject local LLM ports (Ollama 11434, llama.cpp 8080/8000 on local)
    if (parsed.port === '11434') {
      return null;
    }
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return null;
  }
}

export function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim() ?? '';
  return key.length > 0 && key !== 'MY_GEMINI_API_KEY';
}

export function isOpenAIConfigured(): boolean {
  const key = process.env.OPENAI_API_KEY?.trim() ?? '';
  return key.length > 0;
}

export function isCustomProviderConfigured(): boolean {
  const baseUrl = process.env.CUSTOM_AI_BASE_URL?.trim() ?? '';
  const key = process.env.CUSTOM_AI_API_KEY?.trim() ?? '';
  return Boolean(validateExternalHttpsUrl(baseUrl) && key.length > 0);
}

export function getProviderStatuses(): ProviderStatus[] {
  const customBase = process.env.CUSTOM_AI_BASE_URL?.trim() ?? '';
  const validCustomUrl = customBase ? validateExternalHttpsUrl(customBase) : null;

  return [
    {
      id: 'gemini',
      name: 'Google Gemini API',
      configured: isGeminiConfigured(),
      endpointLabel: 'generativelanguage.googleapis.com',
      setupInstruction:
        'Ajoutez GEMINI_API_KEY dans votre fichier .env (ou via Settings > Secrets dans AI Studio).',
      models: SUPPORTED_MODELS.filter((m) => m.provider === 'gemini'),
    },
    {
      id: 'openai',
      name: 'OpenAI API',
      configured: isOpenAIConfigured(),
      endpointLabel: 'api.openai.com/v1',
      setupInstruction:
        'Ajoutez OPENAI_API_KEY=sk-... dans votre fichier .env ou dans Settings > Secrets puis redémarrez le serveur.',
      models: SUPPORTED_MODELS.filter((m) => m.provider === 'openai'),
    },
    {
      id: 'custom',
      name: 'Fournisseur Cloud Compatible OpenAI',
      configured: isCustomProviderConfigured(),
      endpointLabel: validCustomUrl ?? 'Non configuré (HTTPS externe requis)',
      setupInstruction:
        'Définissez CUSTOM_AI_BASE_URL (HTTPS externe uniquement, aucun serveur local) et CUSTOM_AI_API_KEY dans .env.',
      models: SUPPORTED_MODELS.filter((m) => m.provider === 'custom'),
    },
  ];
}

function getGeminiClient(): GoogleGenAI {
  if (!isGeminiConfigured()) {
    const err = new Error(
      'Clé API Gemini non configurée sur le serveur. Veuillez définir GEMINI_API_KEY dans Settings > Secrets ou dans .env.',
    );
    (err as Error & { code?: string }).code = 'PROVIDER_NOT_CONFIGURED';
    throw err;
  }
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTransientUpstreamError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand') ||
    msg.includes('502') ||
    msg.includes('504') ||
    msg.includes('ECONNRESET') ||
    msg.includes('ETIMEDOUT')
  );
}

export async function generateEmbeddingVector(text: string): Promise<number[]> {
  if (!isGeminiConfigured()) {
    return [];
  }
  const cleanText = text.trim().slice(0, 8000);
  if (!cleanText) return [];

  const ai = getGeminiClient();
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const result = await ai.models.embedContent({
        model: 'gemini-embedding-2',
        contents: cleanText,
      });
      const values = result.embeddings?.[0]?.values;
      if (!Array.isArray(values) || values.length === 0) {
        return [];
      }
      return values.slice(0, 768);
    } catch (error) {
      if (attempt === 0 && isTransientUpstreamError(error)) {
        await sleep(500);
        continue;
      }
      return [];
    }
  }
  return [];
}

export async function streamChatCompletion(
  params: StreamCompletionParams,
): Promise<CompletionMetrics> {
  const {
    provider,
    model,
    systemInstruction,
    history,
    userMessage,
    attachments = [],
    useWebSearch = false,
    deepThinking = false,
    onChunk,
  } = params;

  if (provider === 'gemini') {
    const ai = getGeminiClient();

    const userParts: Array<
      | { text: string }
      | { inlineData: { mimeType: string; data: string } }
    > = [];

    for (const att of attachments) {
      if (att.kind === 'image') {
        userParts.push({
          inlineData: {
            mimeType: att.mimeType,
            data: att.data,
          },
        });
      } else {
        userParts.push({
          text: `[Document joint : ${att.name}]\n\`\`\`\n${att.data.slice(0, 24000)}\n\`\`\``,
        });
      }
    }

    userParts.push({ text: userMessage });

    const contents = [
      ...history.map((msg) => ({
        role: msg.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: msg.content }],
      })),
      {
        role: 'user',
        parts: userParts,
      },
    ];

    // Try primary model with exponential backoff, then fallback to gemini-3.5-flash-lite if 503 persists
    const candidateModels =
      model === 'gemini-3.5-flash-lite'
        ? ['gemini-3.5-flash-lite']
        : [model, model, 'gemini-3.5-flash-lite'];

    let lastError: unknown = null;

    for (let i = 0; i < candidateModels.length; i++) {
      const targetModel = candidateModels[i];
      let emittedAnyChunk = false;
      try {
        const config: Record<string, unknown> = {
          systemInstruction,
        };

        const hasUrlInPrompt = /https?:\/\/[^\s]+/i.test(userMessage);
        const tools: Array<Record<string, unknown>> = [];
        if (useWebSearch) {
          tools.push({ googleSearch: {} });
        }
        if (hasUrlInPrompt) {
          tools.push({ urlContext: {} });
        }
        if (tools.length > 0) {
          config.tools = tools;
        }

        if (targetModel.startsWith('gemini-4-')) {
          config.thinkingConfig = {
            thinkingLevel: deepThinking ? ThinkingLevel.HIGH : ThinkingLevel.LOW,
          };
        }

        const stream = await ai.models.generateContentStream({
          model: targetModel,
          contents,
          config,
        });

        let fullText = '';
        let promptTokens = 0;
        let completionTokens = 0;
        const sourceMap = new Map<string, WebSource>();
        const querySet = new Set<string>();

        for await (const chunk of stream) {
          const piece = chunk.text ?? '';
          if (piece) {
            emittedAnyChunk = true;
            fullText += piece;
            onChunk(piece);
          }
          if (chunk.usageMetadata) {
            promptTokens = chunk.usageMetadata.promptTokenCount ?? promptTokens;
            completionTokens = chunk.usageMetadata.candidatesTokenCount ?? completionTokens;
          }

          const candidate = chunk.candidates?.[0] as
            | {
                groundingMetadata?: {
                  webSearchQueries?: string[];
                  groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>;
                };
                urlContextMetadata?: {
                  urlMetadata?: Array<{ retrievedUrl?: string; urlRetrievalStatus?: string }>;
                };
              }
            | undefined;

          const webQueries = candidate?.groundingMetadata?.webSearchQueries;
          if (Array.isArray(webQueries)) {
            for (const q of webQueries) {
              if (typeof q === 'string' && q.trim()) {
                querySet.add(q.trim());
              }
            }
          }

          const groundingChunks = candidate?.groundingMetadata?.groundingChunks;
          if (Array.isArray(groundingChunks)) {
            for (const g of groundingChunks) {
              const uri = g.web?.uri;
              const title = g.web?.title || uri;
              if (uri && title && !sourceMap.has(uri)) {
                sourceMap.set(uri, { uri, title });
              }
            }
          }

          const urlMeta = candidate?.urlContextMetadata?.urlMetadata;
          if (Array.isArray(urlMeta)) {
            for (const item of urlMeta) {
              if (item.retrievedUrl && !sourceMap.has(item.retrievedUrl)) {
                sourceMap.set(item.retrievedUrl, {
                  uri: item.retrievedUrl,
                  title: item.retrievedUrl,
                });
              }
            }
          }
        }

        return {
          fullText,
          promptTokens,
          completionTokens,
          sources: Array.from(sourceMap.values()).slice(0, 10),
          searchQueries: Array.from(querySet).slice(0, 6),
        };
      } catch (error) {
        lastError = error;
        if (!emittedAnyChunk && isTransientUpstreamError(error) && i < candidateModels.length - 1) {
          await sleep(600 * (i + 1));
          continue;
        }
        throw error;
      }
    }

    throw lastError ?? new Error('Service IA temporairement indisponible.');
  }

  // OpenAI or External HTTPS OpenAI-compatible provider
  let endpointUrl = 'https://api.openai.com/v1/chat/completions';
  let apiKey = process.env.OPENAI_API_KEY?.trim() ?? '';
  let resolvedModel = model;

  if (provider === 'openai') {
    if (!isOpenAIConfigured()) {
      const err = new Error(
        'Clé API OpenAI non configurée sur le serveur. Ajoutez OPENAI_API_KEY dans .env ou Settings > Secrets.',
      );
      (err as Error & { code?: string }).code = 'PROVIDER_NOT_CONFIGURED';
      throw err;
    }
  } else {
    const base = validateExternalHttpsUrl(process.env.CUSTOM_AI_BASE_URL ?? '');
    apiKey = process.env.CUSTOM_AI_API_KEY?.trim() ?? '';
    if (!base || !apiKey) {
      const err = new Error(
        'Fournisseur externe compatible non configuré. Définissez CUSTOM_AI_BASE_URL (HTTPS externe) et CUSTOM_AI_API_KEY dans .env.',
      );
      (err as Error & { code?: string }).code = 'PROVIDER_NOT_CONFIGURED';
      throw err;
    }
    endpointUrl = `${base}/chat/completions`;
    resolvedModel = process.env.CUSTOM_AI_MODEL?.trim() || (model === 'custom-compatible' ? 'gpt-4o-mini' : model);
  }

  const messages = [
    { role: 'system', content: systemInstruction },
    ...history.map((m) => ({ role: m.role, content: m.content })),
    { role: 'user', content: userMessage },
  ];

  const response = await fetch(endpointUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: resolvedModel,
      messages,
      stream: true,
    }),
  });

  if (!response.ok || !response.body) {
    const errBody = await response.text().catch(() => '');
    throw new Error(
      `Erreur API ${provider.toUpperCase()} (${response.status}): ${errBody.slice(0, 300) || response.statusText}`,
    );
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let fullText = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const payload = trimmed.slice(5).trim();
      if (payload === '[DONE]') continue;
      try {
        const parsed = JSON.parse(payload) as {
          choices?: Array<{ delta?: { content?: string } }>;
        };
        const delta = parsed.choices?.[0]?.delta?.content ?? '';
        if (delta) {
          fullText += delta;
          onChunk(delta);
        }
      } catch {
        // Ignore partial SSE JSON chunks
      }
    }
  }

  const estPrompt = Math.ceil((systemInstruction.length + userMessage.length) / 4);
  const estCompletion = Math.ceil(fullText.length / 4);
  return {
    fullText,
    promptTokens: estPrompt,
    completionTokens: estCompletion,
    sources: [],
    searchQueries: [],
  };
}

export interface ExtractedMemoryCandidate {
  category: 'conversational' | 'user' | 'technical' | 'error';
  title: string;
  content: string;
  importance: 'low' | 'medium' | 'high';
}

async function generateStructuredJsonWithFallback(params: {
  contents: string;
  systemInstruction: string;
  responseSchema: Record<string, unknown>;
}): Promise<string> {
  const ai = getGeminiClient();
  const candidates = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'];
  let lastError: unknown = null;

  for (let i = 0; i < candidates.length; i++) {
    try {
      const response = await ai.models.generateContent({
        model: candidates[i],
        contents: params.contents,
        config: {
          systemInstruction: params.systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: params.responseSchema,
        },
      });
      return (response.text ?? '').trim();
    } catch (err) {
      lastError = err;
      if (isTransientUpstreamError(err) && i < candidates.length - 1) {
        await sleep(500);
        continue;
      }
      throw err;
    }
  }
  throw lastError ?? new Error('Service IA indisponible.');
}

export async function extractMemoriesFromTurn(
  userMessage: string,
  assistantResponse: string,
): Promise<ExtractedMemoryCandidate[]> {
  if (!isGeminiConfigured()) return [];

  try {
    const raw = await generateStructuredJsonWithFallback({
      contents: `Analyse cet échange entre l'utilisateur et NOVARA AI.
Extrais TOUT fait durable et utile à retenir pour les futures conversations, notamment :
- Identité de l'utilisateur (prénom, métier, rôle, langue, localisation, goûts).
- Préférences de réponse ou de style (ex: "réponses courtes", "TypeScript strict", etc.).
- Demandes explicites de mémorisation ("retiens", "souviens-toi", "n'oublie pas").
- Projets en cours, objectifs, décisions techniques ou contraintes métier.
Si c'est une simple salutation sans aucune information durable ("bonjour", "merci"), retourne [].

Message utilisateur :
${userMessage.slice(0, 3000)}

Réponse de NOVARA :
${assistantResponse.slice(0, 3000)}`,
      systemInstruction:
        'Tu es le module de consolidation mémoire de NOVARA AI. Retourne uniquement un tableau JSON conforme au schéma.',
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            category: {
              type: Type.STRING,
              description: "Catégorie parmi: 'user', 'technical', 'conversational'",
            },
            title: {
              type: Type.STRING,
              description: 'Titre concis du souvenir (max 80 caractères).',
            },
            content: {
              type: Type.STRING,
              description: 'Fait précis formulé clairement pour les futures conversations.',
            },
            importance: {
              type: Type.STRING,
              description: "Niveau d'importance parmi: 'low', 'medium', 'high'",
            },
          },
          required: ['category', 'title', 'content', 'importance'],
        },
      },
    });

    const parsed = JSON.parse(raw || '[]') as Array<{
      category?: string;
      title?: string;
      content?: string;
      importance?: string;
    }>;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .slice(0, 3)
      .filter((item) => item.title && item.content)
      .map((item) => ({
        category:
          item.category === 'user' || item.category === 'technical' || item.category === 'conversational'
            ? item.category
            : 'conversational',
        title: String(item.title).slice(0, 160),
        content: String(item.content).slice(0, 1500),
        importance:
          item.importance === 'high' || item.importance === 'medium' || item.importance === 'low'
            ? item.importance
            : 'medium',
      }));
  } catch {
    return [];
  }
}

export interface CorrectionAnalysisResult {
  aiAnalysis: string;
  learnedRule: string;
  memoryTitle: string;
  memoryContent: string;
}

export async function analyzeUserCorrection(
  originalResponse: string,
  userCorrection: string,
  userPrompt?: string,
): Promise<CorrectionAnalysisResult> {
  if (!isGeminiConfigured()) {
    return {
      aiAnalysis: 'Correction enregistrée directement dans la mémoire des erreurs.',
      learnedRule: userCorrection.slice(0, 1500),
      memoryTitle: 'Correction utilisateur enregistrée',
      memoryContent: `À éviter : ${originalResponse.slice(0, 300)} | Solution validée : ${userCorrection.slice(0, 800)}`,
    };
  }

  try {
    const raw = await generateStructuredJsonWithFallback({
      contents: `L'utilisateur a signalé une erreur dans la réponse de NOVARA AI et fourni une correction.
Analyse l'erreur pour que NOVARA ne la répète plus dans ses futures conversations (via son système RAG).

Question d'origine : ${(userPrompt ?? 'Non précisée').slice(0, 1500)}
Réponse incorrecte : ${originalResponse.slice(0, 3000)}
Correction de l'utilisateur : ${userCorrection.slice(0, 2500)}`,
      systemInstruction:
        'Tu es le module d’apprentissage par rétroaction de NOVARA AI. Produis une analyse claire, une règle corrective précise et une entrée mémoire exploitable par RAG.',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          aiAnalysis: {
            type: Type.STRING,
            description: "Explication concise de l'erreur commise et du pourquoi.",
          },
          learnedRule: {
            type: Type.STRING,
            description: 'Règle impérative à appliquer désormais pour éviter cette erreur.',
          },
          memoryTitle: {
            type: Type.STRING,
            description: 'Titre court pour la mémoire des erreurs (max 90 caractères).',
          },
          memoryContent: {
            type: Type.STRING,
            description: 'Synthèse complète erreur + solution validée pour le RAG.',
          },
        },
        required: ['aiAnalysis', 'learnedRule', 'memoryTitle', 'memoryContent'],
      },
    });

    const parsed = JSON.parse(raw || '{}') as Partial<CorrectionAnalysisResult>;
    return {
      aiAnalysis: String(parsed.aiAnalysis || 'Erreur identifiée et analysée.').slice(0, 3500),
      learnedRule: String(parsed.learnedRule || userCorrection).slice(0, 1800),
      memoryTitle: String(parsed.memoryTitle || 'Correction apprise').slice(0, 160),
      memoryContent: String(parsed.memoryContent || userCorrection).slice(0, 3500),
    };
  } catch {
    return {
      aiAnalysis: 'Correction analysée et enregistrée.',
      learnedRule: userCorrection.slice(0, 1800),
      memoryTitle: 'Correction apprise',
      memoryContent: userCorrection.slice(0, 3500),
    };
  }
}
