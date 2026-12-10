import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import {
  analyzeUserCorrection,
  extractMemoriesFromTurn,
  generateEmbeddingVector,
  getProviderStatuses,
  isCustomProviderConfigured,
  isGeminiConfigured,
  isOpenAIConfigured,
  streamChatCompletion,
  SUPPORTED_MODELS,
} from './server/aiProviders.ts';
import type { AuthenticatedRequest } from './server/authMiddleware.ts';
import {
  PRIMARY_ADMIN_EMAIL,
  requireAdmin,
  requireAuth,
  requireVerifiedAuth,
} from './server/authMiddleware.ts';
import {
  buildNovaraSystemInstruction,
  retrieveRelevantMemories,
} from './server/ragEngine.ts';

dotenv.config();

const PORT = 3000;
const serverStartTime = Date.now();

const memoryItemSchema = z.object({
  id: z.string().min(1).max(128),
  category: z.enum(['conversational', 'user', 'technical', 'error']),
  title: z.string().min(1).max(180),
  content: z.string().min(1).max(4000),
  correctionNote: z.string().max(2000).default(''),
  importance: z.enum(['low', 'medium', 'high']).default('medium'),
  embedding: z.array(z.number()).max(3072).default([]),
});

const attachmentSchema = z.object({
  name: z.string().min(1).max(160),
  mimeType: z.string().min(1).max(100),
  data: z.string().min(1).max(6_000_000),
  kind: z.enum(['image', 'text']),
});

const chatRequestSchema = z.object({
  provider: z.enum(['gemini', 'openai', 'custom']),
  model: z.string().min(1).max(100),
  userMessage: z.string().min(1).max(32000),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().min(1).max(32000),
      }),
    )
    .max(40)
    .default([]),
  attachments: z.array(attachmentSchema).max(4).default([]),
  useWebSearch: z.boolean().default(false),
  deepThinking: z.boolean().default(false),
  memories: z.array(memoryItemSchema).max(200).default([]),
  ragEnabled: z.boolean().default(true),
  maxMemoryInjection: z.number().int().min(0).max(15).default(6),
  responseStyle: z.enum(['concise', 'balanced', 'detailed']).default('balanced'),
  language: z.enum(['fr', 'en']).default('fr'),
  systemPersonaNote: z.string().max(2000).optional(),
});

const embedRequestSchema = z.object({
  text: z.string().min(1).max(8000),
});

const extractMemoriesSchema = z.object({
  userMessage: z.string().min(1).max(8000),
  assistantResponse: z.string().min(1).max(16000),
});

const analyzeCorrectionSchema = z.object({
  originalResponse: z.string().min(1).max(8000),
  userCorrection: z.string().min(1).max(4000),
  userPrompt: z.string().max(4000).optional(),
});

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
      crossOriginResourcePolicy: false,
      frameguard: false,
    }),
  );

  app.use(express.json({ limit: '10mb' }));

  const apiGeneralLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: 'RATE_LIMIT_EXCEEDED',
      message: 'Trop de requêtes envoyées. Veuillez patienter quelques secondes.',
    },
  });

  const aiGenerationLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: 'AI_RATE_LIMIT_EXCEEDED',
      message: 'Limite de requêtes IA atteinte (30/min). Veuillez patienter un instant.',
    },
  });

  app.use('/api', apiGeneralLimiter);

  // Public health endpoint (exposes only boolean provider readiness, zero secrets)
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'novara-ai',
      providers: {
        gemini: isGeminiConfigured(),
        openai: isOpenAIConfigured(),
        custom: isCustomProviderConfigured(),
      },
    });
  });

  // Server-verified session & RBAC status
  app.get('/api/auth/session', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({
      uid: req.authUser?.uid,
      email: req.authUser?.email,
      emailVerified: req.authUser?.emailVerified,
      isAdmin: req.authUser?.isAdmin ?? false,
    });
  });

  // Available external AI providers & models
  app.get('/api/providers', requireAuth, (_req, res) => {
    res.json({
      providers: getProviderStatuses(),
      models: SUPPORTED_MODELS,
    });
  });

  // Streaming AI chat endpoint with RAG memory retrieval
  app.post('/api/ai/chat', requireVerifiedAuth, aiGenerationLimiter, async (req: AuthenticatedRequest, res) => {
    const parsed = chatRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: 'Requête de conversation invalide.',
        issues: parsed.error.issues,
      });
      return;
    }

    const {
      provider,
      model,
      userMessage,
      history,
      attachments,
      useWebSearch,
      deepThinking,
      memories,
      ragEnabled,
      maxMemoryInjection,
      responseStyle,
      language,
      systemPersonaNote,
    } = parsed.data;

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (payload: Record<string, unknown>) => {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    const startedAt = Date.now();

    try {
      let retrievedMemories = [] as ReturnType<typeof retrieveRelevantMemories>;

      if (ragEnabled && memories.length > 0 && maxMemoryInjection > 0) {
        const queryEmbedding = await generateEmbeddingVector(userMessage).catch(() => []);
        retrievedMemories = retrieveRelevantMemories(
          userMessage,
          queryEmbedding,
          memories,
          maxMemoryInjection,
        );
      }

      sendEvent({
        type: 'meta',
        usedMemoryIds: retrievedMemories.map((m) => m.id),
        retrievedMemories: retrievedMemories.map((m) => ({
          id: m.id,
          category: m.category,
          title: m.title,
          score: Number(m.score.toFixed(3)),
        })),
      });

      const systemInstruction = buildNovaraSystemInstruction({
        retrievedMemories,
        responseStyle,
        language,
        systemPersonaNote,
        useWebSearch,
      });

      const metrics = await streamChatCompletion({
        provider,
        model,
        systemInstruction,
        history,
        userMessage,
        attachments,
        useWebSearch,
        deepThinking,
        onChunk: (text) => {
          sendEvent({ type: 'chunk', text });
        },
      });

      sendEvent({
        type: 'done',
        promptTokens: metrics.promptTokens,
        completionTokens: metrics.completionTokens,
        sources: metrics.sources,
        searchQueries: metrics.searchQueries,
        latencyMs: Date.now() - startedAt,
      });
    } catch (error) {
      const errObj = error as Error & { code?: string };
      const rawMsg = errObj.message || 'Erreur lors de la génération IA.';
      let code = errObj.code || 'AI_GENERATION_ERROR';
      let userFriendlyMsg = rawMsg;

      if (rawMsg.includes('API_KEY_INVALID') || rawMsg.includes('PERMISSION_DENIED') || rawMsg.includes('403')) {
        code = 'API_KEY_INVALID';
        userFriendlyMsg =
          'Le service IA a refusé la requête d’authentification côté serveur.';
      } else if (rawMsg.includes('503') || rawMsg.includes('UNAVAILABLE') || rawMsg.includes('high demand')) {
        code = 'SERVICE_TEMPORARILY_BUSY';
        userFriendlyMsg =
          'Le modèle IA connaît un pic de demande temporaire (503). Cliquez sur Réessayer ou passez sur Gemini 3.5 Flash Lite.';
      } else if (rawMsg.includes('RESOURCE_EXHAUSTED') || rawMsg.includes('429')) {
        code = 'QUOTA_EXCEEDED';
        userFriendlyMsg =
          'Limite temporaire atteinte sur ce modèle. Patientez quelques secondes ou passez sur Gemini 3.5 Flash Lite.';
      }

      sendEvent({
        type: 'error',
        code,
        message: userFriendlyMsg,
        latencyMs: Date.now() - startedAt,
      });
    } finally {
      res.end();
    }
  });

  // Generate vector embedding for a memory item
  app.post('/api/ai/embed', requireVerifiedAuth, async (req, res) => {
    const parsed = embedRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Texte invalide.' });
      return;
    }

    try {
      const embedding = await generateEmbeddingVector(parsed.data.text);
      res.json({ embedding });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Erreur de génération d’embedding.';
      res.status(500).json({ error: 'EMBEDDING_ERROR', message: msg });
    }
  });

  // Extract durable memories automatically after a turn
  app.post('/api/ai/extract-memories', requireVerifiedAuth, async (req, res) => {
    const parsed = extractMemoriesSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Données d’extraction invalides.' });
      return;
    }

    try {
      const candidates = await extractMemoriesFromTurn(
        parsed.data.userMessage,
        parsed.data.assistantResponse,
      );

      const enriched = await Promise.all(
        candidates.map(async (item) => {
          const embedding = await generateEmbeddingVector(`${item.title} ${item.content}`).catch(
            () => [],
          );
          return { ...item, embedding };
        }),
      );

      res.json({ memories: enriched });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Erreur d’extraction mémoire.';
      res.status(500).json({ error: 'MEMORY_EXTRACTION_ERROR', message: msg });
    }
  });

  // Analyze user error report & create corrective memory
  app.post('/api/ai/analyze-correction', requireVerifiedAuth, async (req, res) => {
    const parsed = analyzeCorrectionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Données de correction invalides.' });
      return;
    }

    try {
      const analysis = await analyzeUserCorrection(
        parsed.data.originalResponse,
        parsed.data.userCorrection,
        parsed.data.userPrompt,
      );
      const embedding = await generateEmbeddingVector(
        `${analysis.memoryTitle} ${analysis.memoryContent} ${analysis.learnedRule}`,
      ).catch(() => []);

      res.json({
        ...analysis,
        embedding,
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Erreur lors de l’analyse de correction.';
      res.status(500).json({ error: 'CORRECTION_ANALYSIS_ERROR', message: msg });
    }
  });

  // Strictly server-verified Admin diagnostics & provider management endpoint
  app.get('/api/admin/overview', requireAdmin, (req: AuthenticatedRequest, res) => {
    res.json({
      adminEmail: req.authUser?.email || PRIMARY_ADMIN_EMAIL,
      uptimeSeconds: Math.floor((Date.now() - serverStartTime) / 1000),
      nodeVersion: process.version,
      providers: getProviderStatuses(),
      security: {
        adminVerification: 'Firebase ID Token + verified email check server-side',
        ssrfProtection: 'HTTPS external only, local/private CIDRs & Ollama ports blocked',
        rateLimiting: '120 req/min general · 30 req/min AI generation',
        helmetHeaders: true,
      },
    });
  });

  // Mount Vite dev middleware or serve static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NOVARA AI server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
