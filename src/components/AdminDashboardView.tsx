import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Brain,
  CheckCircle2,
  Cpu,
  Database,
  RefreshCw,
  Save,
  Shield,
  Users,
} from 'lucide-react';
import {
  AiProviderId,
  AiUsageLog,
  Conversation,
  FeedbackReport,
  MemoryItem,
  ProviderModelInfo,
  ProviderStatus,
  SystemConfig,
  UserProfile,
} from '../types/novara';
import { auth } from '../lib/firebase';
import {
  adminFetchDashboardData,
  adminResolveFeedback,
  adminSaveSystemConfig,
  deleteMemoryItem,
  logAiUsage,
} from '../lib/firestoreService';

interface AdminDashboardViewProps {
  currentUserEmail: string;
  systemConfig: SystemConfig;
  models: ProviderModelInfo[];
  onSystemConfigUpdated: (next: SystemConfig) => void;
  onExitAdmin: () => void;
}

type AdminTab = 'overview' | 'users' | 'models' | 'memories' | 'feedbacks' | 'logs';

interface ServerOverviewPayload {
  adminEmail: string;
  uptimeSeconds: number;
  nodeVersion: string;
  providers: ProviderStatus[];
  security: {
    adminVerification: string;
    ssrfProtection: string;
    rateLimiting: string;
    helmetHeaders: boolean;
  };
}

export function AdminDashboardView({
  currentUserEmail,
  systemConfig,
  models,
  onSystemConfigUpdated,
  onExitAdmin,
}: AdminDashboardViewProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState('');

  const [serverOverview, setServerOverview] = useState<ServerOverviewPayload | null>(null);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [feedbacks, setFeedbacks] = useState<FeedbackReport[]>([]);
  const [logs, setLogs] = useState<AiUsageLog[]>([]);

  // System config editable draft
  const [draftConfig, setDraftConfig] = useState<SystemConfig>(systemConfig);
  const [savingConfig, setSavingConfig] = useState(false);
  const [configNotice, setConfigNotice] = useState('');

  async function loadAdminData() {
    const user = auth.currentUser;
    if (!user) return;
    setLoading(true);
    setAuthError('');
    try {
      const token = await user.getIdToken(true);
      const overviewResp = await fetch('/api/admin/overview', {
        headers: { 'X-Firebase-Auth': token },
      });

      const ct = overviewResp.headers.get('content-type') || '';
      if (!overviewResp.ok || !ct.includes('application/json')) {
        const err = ct.includes('application/json')
          ? ((await overviewResp.json().catch(() => ({}))) as { message?: string })
          : {};
        throw new Error(err.message || 'Accès administrateur refusé par le serveur.');
      }

      const overviewJson = (await overviewResp.json()) as ServerOverviewPayload;
      setServerOverview(overviewJson);

      const fsData = await adminFetchDashboardData();
      setUsers(fsData.users);
      setConversations(fsData.conversations);
      setMemories(fsData.memories);
      setFeedbacks(fsData.feedbacks);
      setLogs(fsData.logs);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Accès administrateur impossible.',
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAdminData();
  }, []);

  const totalMessages = useMemo(
    () => conversations.reduce((acc, c) => acc + c.messageCount, 0),
    [conversations],
  );

  const errorLogs = useMemo(
    () => logs.filter((l) => l.status === 'error' || l.action === 'api_error'),
    [logs],
  );

  const modelUsageStats = useMemo(() => {
    const map = new Map<string, { count: number; tokens: number }>();
    for (const l of logs) {
      if (l.action !== 'chat_completion') continue;
      const cur = map.get(l.model) ?? { count: 0, tokens: 0 };
      cur.count += 1;
      cur.tokens += l.promptTokens + l.completionTokens;
      map.set(l.model, cur);
    }
    return Array.from(map.entries());
  }, [logs]);

  async function handleSaveConfig() {
    const user = auth.currentUser;
    if (!user) return;
    setSavingConfig(true);
    setConfigNotice('');
    try {
      const payload = {
        defaultProvider: draftConfig.defaultProvider,
        defaultModel: draftConfig.defaultModel,
        enabledModels: draftConfig.enabledModels.length
          ? draftConfig.enabledModels
          : ['gemini-4-hydrogen'],
        ragEnabled: draftConfig.ragEnabled,
        autoExtractMemories: draftConfig.autoExtractMemories,
        maxMemoryInjection: draftConfig.maxMemoryInjection,
        rateLimitPerMinute: draftConfig.rateLimitPerMinute,
        systemPersonaNote: draftConfig.systemPersonaNote,
      };
      await adminSaveSystemConfig(currentUserEmail, payload);
      const next: SystemConfig = {
        ...payload,
        updatedBy: currentUserEmail,
        updatedAt: new Date(),
      };
      onSystemConfigUpdated(next);
      void logAiUsage({
        userId: user.uid,
        userEmail: currentUserEmail,
        action: 'model_config',
        provider: payload.defaultProvider,
        model: payload.defaultModel,
        status: 'success',
      });
      setConfigNotice('Configuration globale enregistrée.');
      setTimeout(() => setConfigNotice(''), 2500);
    } finally {
      setSavingConfig(false);
    }
  }

  function toggleModelEnabled(modelId: string) {
    setDraftConfig((prev) => {
      const exists = prev.enabledModels.includes(modelId);
      const next = exists
        ? prev.enabledModels.filter((m) => m !== modelId)
        : [...prev.enabledModels, modelId];
      return { ...prev, enabledModels: next.length ? next : [modelId] };
    });
  }

  if (authError) {
    return (
      <div className="min-h-screen bg-[#06060A] text-[#F1F3F9] flex items-center justify-center p-6">
        <div className="max-w-md w-full p-6 rounded-2xl bg-[#0D0E15] border border-rose-500/30 space-y-4">
          <div className="flex items-center gap-3 text-rose-400">
            <Shield className="w-6 h-6" />
            <h2 className="font-display text-lg font-semibold text-white">Accès refusé</h2>
          </div>
          <p className="text-sm text-slate-300">{authError}</p>
          <button
            type="button"
            onClick={onExitAdmin}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-sm text-white"
          >
            <ArrowLeft className="w-4 h-4" />
            Retour à NOVARA Chat
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#050509] text-[#F1F3F9] flex flex-col">
      {/* Dedicated Separate Admin Header */}
      <header className="flex items-center justify-between gap-6 px-6 py-3.5 border-b border-white/[0.08] bg-[#090A11]">
        <div className="flex items-center gap-3">
          <Shield className="w-5 h-5 text-violet-400 shrink-0" />
          <span className="font-display font-semibold text-base text-white whitespace-nowrap">
            Console Administrateur NOVARA
          </span>
        </div>

        <nav className="hidden lg:flex items-center gap-5 text-xs font-medium text-slate-400">
          {(
            [
              ['overview', 'Tableau de bord'],
              ['users', 'Utilisateurs'],
              ['models', 'Modèles & API'],
              ['memories', 'Mémoire'],
              ['feedbacks', 'Retours'],
              ['logs', 'Journaux & Erreurs'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`py-1 transition-colors whitespace-nowrap ${
                activeTab === id
                  ? 'text-white border-b border-violet-500'
                  : 'hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void loadAdminData()}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
            title="Actualiser les données"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={onExitAdmin}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium text-white whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Interface Utilisateur
          </button>
        </div>
      </header>

      {/* Mobile / Tablet Admin Nav */}
      <div className="lg:hidden flex items-center gap-2 px-4 py-2.5 overflow-x-auto border-b border-white/[0.08] bg-[#08090F]">
        {(
          [
            ['overview', 'Tableau de bord'],
            ['users', 'Utilisateurs'],
            ['models', 'Modèles & API'],
            ['memories', 'Mémoire'],
            ['feedbacks', 'Retours'],
            ['logs', 'Journaux'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
              activeTab === id ? 'bg-violet-600 text-white' : 'text-slate-400 bg-white/[0.04]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <main className="flex-1 overflow-y-auto px-5 sm:px-8 py-7">
        <div className="max-w-6xl mx-auto space-y-6">
          {activeTab === 'overview' && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                {[
                  { label: 'Utilisateurs', value: users.length, icon: Users },
                  { label: 'Conversations', value: conversations.length, icon: Database },
                  { label: 'Messages envoyés', value: totalMessages, icon: Activity },
                  { label: 'Souvenirs RAG', value: memories.length, icon: Brain },
                  { label: 'Erreurs / Alertes', value: errorLogs.length, icon: AlertTriangle },
                ].map((kpi) => {
                  const Icon = kpi.icon;
                  return (
                    <div
                      key={kpi.label}
                      className="p-4 rounded-xl bg-[#0B0C14] border border-white/[0.08] space-y-2"
                    >
                      <div className="flex items-center justify-between text-xs text-slate-400">
                        <span>{kpi.label}</span>
                        <Icon className="w-4 h-4 text-violet-400" />
                      </div>
                      <p className="text-2xl font-semibold text-white tabular-nums">{kpi.value}</p>
                    </div>
                  );
                })}
              </div>

              <div className="grid lg:grid-cols-2 gap-6">
                <section className="p-5 rounded-xl bg-[#0B0C14] border border-white/[0.08] space-y-4">
                  <h2 className="font-display text-base font-semibold text-white">
                    Statistiques réelles par modèle IA
                  </h2>
                  {modelUsageStats.length === 0 ? (
                    <p className="text-xs text-slate-400">
                      Aucune complétion enregistrée pour le moment.
                    </p>
                  ) : (
                    <div className="divide-y divide-white/[0.06]">
                      {modelUsageStats.map(([model, stat]) => (
                        <div
                          key={model}
                          className="py-2.5 flex items-center justify-between text-xs tabular-nums"
                        >
                          <span className="font-mono text-slate-200">{model}</span>
                          <span className="text-slate-400">
                            {stat.count} requête{stat.count > 1 ? 's' : ''} · {stat.tokens} tokens
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="p-5 rounded-xl bg-[#0B0C14] border border-white/[0.08] space-y-4">
                  <h2 className="font-display text-base font-semibold text-white">
                    Garanties sécurité serveur vérifiées
                  </h2>
                  {serverOverview ? (
                    <div className="space-y-2.5 text-xs text-slate-300">
                      <p>
                        Admin principal autorisé :{' '}
                        <span className="font-mono text-violet-300">{serverOverview.adminEmail}</span>
                      </p>
                      <p>Vérification : {serverOverview.security.adminVerification}</p>
                      <p>Protection SSRF : {serverOverview.security.ssrfProtection}</p>
                      <p>Limitation API : {serverOverview.security.rateLimiting}</p>
                      <p className="tabular-nums text-slate-400">
                        Runtime {serverOverview.nodeVersion} · Uptime {serverOverview.uptimeSeconds}s
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400">Chargement des diagnostics serveur...</p>
                  )}
                </section>
              </div>
            </>
          )}

          {activeTab === 'users' && (
            <section className="rounded-xl bg-[#0B0C14] border border-white/[0.08] overflow-hidden">
              <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between">
                <h2 className="font-display text-base font-semibold text-white">
                  Gestion des utilisateurs ({users.length})
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-white/[0.03] text-slate-400 border-b border-white/[0.08]">
                    <tr>
                      <th className="py-3 px-4 font-medium">Nom</th>
                      <th className="py-3 px-4 font-medium">Email</th>
                      <th className="py-3 px-4 font-medium">Rôle</th>
                      <th className="py-3 px-4 font-medium">Modèle</th>
                      <th className="py-3 px-4 font-medium text-right">Conversations</th>
                      <th className="py-3 px-4 font-medium text-right">Messages</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06] tabular-nums">
                    {users.map((u) => (
                      <tr key={u.uid} className="hover:bg-white/[0.02]">
                        <td className="py-3 px-4 text-white font-medium">{u.displayName}</td>
                        <td className="py-3 px-4 text-slate-300 font-mono">{u.email}</td>
                        <td className="py-3 px-4">
                          <span className={u.role === 'admin' ? 'text-violet-400 font-medium' : 'text-slate-400'}>
                            {u.role}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-400">{u.preferredModel}</td>
                        <td className="py-3 px-4 text-right text-slate-300">{u.conversationCount}</td>
                        <td className="py-3 px-4 text-right text-slate-300">{u.messageCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {activeTab === 'models' && (
            <div className="space-y-6">
              {/* Server Providers Status */}
              <section className="p-5 rounded-xl bg-[#0B0C14] border border-white/[0.08] space-y-4">
                <div className="flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-violet-400" />
                  <h2 className="font-display text-base font-semibold text-white">
                    Moteurs IA connectés côté serveur
                  </h2>
                </div>
                <p className="text-xs text-slate-400">
                  Le moteur Gemini principal est actif automatiquement côté serveur sans aucune configuration requise. Aucun modèle local (Ollama / llama.cpp) n’est autorisé.
                </p>
                <div className="grid md:grid-cols-3 gap-4">
                  {(serverOverview?.providers ?? []).map((p) => (
                    <div
                      key={p.id}
                      className="p-4 rounded-xl bg-[#08090F] border border-white/[0.08] space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-medium text-white">{p.name}</span>
                        <span
                          className={`text-xs font-medium ${
                            p.configured ? 'text-emerald-400' : 'text-slate-500'
                          }`}
                        >
                          {p.configured ? 'Actif' : 'Inactif'}
                        </span>
                      </div>
                      <p className="text-[11px] font-mono text-slate-400 truncate">
                        {p.endpointLabel}
                      </p>
                      <p className="text-xs text-slate-400">
                        {p.models.length} modèle{p.models.length > 1 ? 's' : ''} supporté{p.models.length > 1 ? 's' : ''}
                      </p>
                    </div>
                  ))}
                </div>
              </section>

              {/* Admin AI & RAG Settings */}
              <section className="p-5 rounded-xl bg-[#0B0C14] border border-white/[0.08] space-y-5">
                <h2 className="font-display text-base font-semibold text-white">
                  Modèles autorisés et paramètres RAG globaux
                </h2>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-300">Fournisseur par défaut</label>
                    <select
                      value={draftConfig.defaultProvider}
                      onChange={(e) =>
                        setDraftConfig((p) => ({
                          ...p,
                          defaultProvider: e.target.value as AiProviderId,
                        }))
                      }
                      className="w-full px-3 py-2 rounded-xl bg-[#08090F] border border-white/10 text-sm text-white"
                    >
                      <option value="gemini">Google Gemini</option>
                      <option value="openai">OpenAI</option>
                      <option value="custom">API Cloud Compatible</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-300">Modèle par défaut</label>
                    <select
                      value={draftConfig.defaultModel}
                      onChange={(e) =>
                        setDraftConfig((p) => ({ ...p, defaultModel: e.target.value }))
                      }
                      className="w-full px-3 py-2 rounded-xl bg-[#08090F] border border-white/10 text-sm text-white"
                    >
                      {models.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-300">
                      Souvenirs RAG injectés max (0–15)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={15}
                      value={draftConfig.maxMemoryInjection}
                      onChange={(e) =>
                        setDraftConfig((p) => ({
                          ...p,
                          maxMemoryInjection: Number(e.target.value),
                        }))
                      }
                      className="w-full px-3 py-2 rounded-xl bg-[#08090F] border border-white/10 text-sm text-white tabular-nums"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-300">
                      Limite requêtes IA / min
                    </label>
                    <input
                      type="number"
                      min={5}
                      max={200}
                      value={draftConfig.rateLimitPerMinute}
                      onChange={(e) =>
                        setDraftConfig((p) => ({
                          ...p,
                          rateLimitPerMinute: Number(e.target.value),
                        }))
                      }
                      className="w-full px-3 py-2 rounded-xl bg-[#08090F] border border-white/10 text-sm text-white tabular-nums"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-medium text-slate-300">Modèles activés pour les utilisateurs</p>
                  <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    {models.map((m) => {
                      const active = draftConfig.enabledModels.includes(m.id);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => toggleModelEnabled(m.id)}
                          className={`p-3 rounded-xl border text-left text-xs transition-colors ${
                            active
                              ? 'bg-violet-600/15 border-violet-500/50 text-white'
                              : 'bg-[#08090F] border-white/[0.06] text-slate-400'
                          }`}
                        >
                          <p className="font-medium">{m.label}</p>
                          <p className="text-[11px] text-slate-400 mt-0.5">{m.provider}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-300">
                    Directive système globale (optionnel)
                  </label>
                  <textarea
                    rows={3}
                    maxLength={2000}
                    value={draftConfig.systemPersonaNote}
                    onChange={(e) =>
                      setDraftConfig((p) => ({ ...p, systemPersonaNote: e.target.value }))
                    }
                    placeholder="Instructions globales injectées dans le prompt système de NOVARA..."
                    className="w-full p-3 rounded-xl bg-[#08090F] border border-white/10 text-sm text-white"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-6">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draftConfig.ragEnabled}
                      onChange={(e) =>
                        setDraftConfig((p) => ({ ...p, ragEnabled: e.target.checked }))
                      }
                      className="accent-violet-600"
                    />
                    Activer le RAG vectoriel
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draftConfig.autoExtractMemories}
                      onChange={(e) =>
                        setDraftConfig((p) => ({ ...p, autoExtractMemories: e.target.checked }))
                      }
                      className="accent-violet-600"
                    />
                    Extraction automatique des souvenirs
                  </label>
                </div>

                {configNotice && (
                  <p className="text-xs text-emerald-400 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    {configNotice}
                  </p>
                )}

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={savingConfig}
                    onClick={() => void handleSaveConfig()}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium"
                  >
                    <Save className="w-4 h-4" />
                    {savingConfig ? 'Enregistrement...' : 'Appliquer la configuration'}
                  </button>
                </div>
              </section>
            </div>
          )}

          {activeTab === 'memories' && (
            <section className="p-5 rounded-xl bg-[#0B0C14] border border-white/[0.08] space-y-4">
              <h2 className="font-display text-base font-semibold text-white">
                Gestion globale de la mémoire ({memories.length})
              </h2>
              <div className="divide-y divide-white/[0.06]">
                {memories.map((m) => (
                  <div key={m.id} className="py-3 flex items-start justify-between gap-4 text-xs">
                    <div className="space-y-1">
                      <p className="font-medium text-white">
                        {m.title} · <span className="text-violet-400">{m.category}</span>
                      </p>
                      <p className="text-slate-300">{m.content}</p>
                      <p className="text-slate-500 font-mono">UID : {m.userId}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        void deleteMemoryItem(m.id);
                        setMemories((prev) => prev.filter((item) => item.id !== m.id));
                      }}
                      className="text-rose-400 hover:text-rose-300 shrink-0"
                    >
                      Supprimer
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {activeTab === 'feedbacks' && (
            <section className="p-5 rounded-xl bg-[#0B0C14] border border-white/[0.08] space-y-4">
              <h2 className="font-display text-base font-semibold text-white">
                Retours et corrections utilisateurs ({feedbacks.length})
              </h2>
              {feedbacks.length === 0 ? (
                <p className="text-xs text-slate-400">Aucun signalement d’erreur reçu.</p>
              ) : (
                <div className="space-y-3">
                  {feedbacks.map((fb) => (
                    <div
                      key={fb.id}
                      className="p-4 rounded-xl bg-[#08090F] border border-white/[0.08] space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-slate-400">
                          {fb.model} · {fb.status === 'resolved' ? 'Résolu' : 'Analysé'}
                        </span>
                        {fb.status !== 'resolved' && (
                          <button
                            type="button"
                            onClick={() => {
                              void adminResolveFeedback(fb.id);
                              setFeedbacks((prev) =>
                                prev.map((item) =>
                                  item.id === fb.id ? { ...item, status: 'resolved' } : item,
                                ),
                              );
                            }}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600/20 text-emerald-300 hover:bg-emerald-600/30"
                          >
                            Marquer résolu
                          </button>
                        )}
                      </div>
                      <p className="text-slate-300">
                        <strong className="text-white">Correction :</strong> {fb.userCorrection}
                      </p>
                      <p className="text-violet-300">
                        <strong>Règle apprise :</strong> {fb.learnedRule}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {activeTab === 'logs' && (
            <section className="rounded-xl bg-[#0B0C14] border border-white/[0.08] overflow-hidden">
              <div className="px-5 py-4 border-b border-white/[0.08]">
                <h2 className="font-display text-base font-semibold text-white">
                  Journaux d’activité et erreurs API ({logs.length})
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-white/[0.03] text-slate-400 border-b border-white/[0.08]">
                    <tr>
                      <th className="py-3 px-4 font-medium">Action</th>
                      <th className="py-3 px-4 font-medium">Utilisateur</th>
                      <th className="py-3 px-4 font-medium">Modèle</th>
                      <th className="py-3 px-4 font-medium">Statut</th>
                      <th className="py-3 px-4 font-medium text-right">Latence</th>
                      <th className="py-3 px-4 font-medium">Détail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06] tabular-nums">
                    {logs.map((l) => (
                      <tr key={l.id} className="hover:bg-white/[0.02]">
                        <td className="py-2.5 px-4 font-mono text-slate-200">{l.action}</td>
                        <td className="py-2.5 px-4 text-slate-300">{l.userEmail}</td>
                        <td className="py-2.5 px-4 font-mono text-slate-400">{l.model}</td>
                        <td className="py-2.5 px-4">
                          <span className={l.status === 'error' ? 'text-rose-400' : 'text-emerald-400'}>
                            {l.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-right text-slate-400">{l.latencyMs} ms</td>
                        <td className="py-2.5 px-4 text-slate-400 max-w-xs truncate">
                          {l.errorMessage || `${l.promptTokens + l.completionTokens} tokens`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
