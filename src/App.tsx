import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, sendEmailVerification, signOut, User } from 'firebase/auth';
import {
  Brain,
  Check,
  Edit2,
  LogOut,
  MailCheck,
  Menu,
  MessageSquare,
  Plus,
  Search,
  Settings,
  Shield,
  Trash2,
  X,
} from 'lucide-react';
import {
  ChatMessage,
  Conversation,
  MemoryItem,
  ProviderModelInfo,
  ProviderStatus,
  ServerSessionInfo,
  SystemConfig,
  UserProfile,
} from './types/novara';
import { auth, testFirestoreConnection } from './lib/firebase';
import {
  DEFAULT_SYSTEM_CONFIG,
  deleteConversationWithMessages,
  getOrCreateUserProfile,
  listConversationMessages,
  listUserConversations,
  listUserMemories,
  loadSystemConfig,
  renameConversation,
} from './lib/firestoreService';
import { AuthScreen } from './components/AuthScreen';
import { ChatWorkspace } from './components/ChatWorkspace';
import { MemoryManagerView } from './components/MemoryManagerView';
import { SettingsView } from './components/SettingsView';
import { AdminDashboardView } from './components/AdminDashboardView';
import { NovaraLogo } from './components/NovaraLogo';
import { ErrorBoundary } from './components/ErrorBoundary';

type ActiveView = 'chat' | 'memories' | 'settings' | 'admin';

function NovaraAppContent() {
  const [authReady, setAuthReady] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [authSyncError, setAuthSyncError] = useState<string | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [serverSession, setServerSession] = useState<ServerSessionInfo | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);

  const [activeView, setActiveView] = useState<ActiveView>('chat');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [providers, setProviders] = useState<ProviderStatus[]>([]);
  const [models, setModels] = useState<ProviderModelInfo[]>([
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
  ]);
  const [systemConfig, setSystemConfig] = useState<SystemConfig>(DEFAULT_SYSTEM_CONFIG);

  const [convSearch, setConvSearch] = useState('');
  const [renamingConvId, setRenamingConvId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [verificationSent, setVerificationSent] = useState(false);

  // Startup Firestore connectivity test
  useEffect(() => {
    void testFirestoreConnection();
  }, []);

  // Apply theme to <html>
  useEffect(() => {
    const theme = profile?.theme ?? 'dark';
    const root = document.documentElement;
    if (theme === 'light') {
      root.classList.remove('dark');
    } else {
      root.classList.add('dark');
    }
  }, [profile?.theme]);

  async function safeReadJson<T>(resp: Response | null): Promise<T | null> {
    if (!resp || !resp.ok) return null;
    const contentType = resp.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) return null;
    try {
      return (await resp.json()) as T;
    } catch {
      return null;
    }
  }

  async function hydrateAuthenticatedUser(user: User) {
    setProfileLoading(true);
    setAuthSyncError(null);
    try {
      const token = await user.getIdToken();
      const [sessionResp, providersResp] = await Promise.all([
        fetch('/api/auth/session', { headers: { 'X-Firebase-Auth': token } }).catch(() => null),
        fetch('/api/providers', { headers: { 'X-Firebase-Auth': token } }).catch(() => null),
      ]);

      let verifiedAdmin = false;
      const sJson = await safeReadJson<ServerSessionInfo>(sessionResp);
      if (sJson) {
        setServerSession(sJson);
        verifiedAdmin = Boolean(sJson.isAdmin);
      }

      const pJson = await safeReadJson<{
        providers: ProviderStatus[];
        models: ProviderModelInfo[];
      }>(providersResp);
      if (pJson) {
        setProviders(pJson.providers);
        setModels(pJson.models);
      }

      const [userProfile, sysCfg, convList, memList] = await Promise.all([
        getOrCreateUserProfile({
          uid: user.uid,
          email: user.email ?? '',
          displayName: user.displayName ?? user.email?.split('@')[0] ?? 'Utilisateur',
          photoUrl: user.photoURL ?? '',
          isAdmin: verifiedAdmin,
        }),
        loadSystemConfig().catch(() => DEFAULT_SYSTEM_CONFIG),
        listUserConversations(user.uid).catch(() => []),
        listUserMemories(user.uid).catch(() => []),
      ]);

      setProfile({
        ...userProfile,
        role: verifiedAdmin ? 'admin' : userProfile.role,
      });
      setSystemConfig(sysCfg);
      setConversations(convList);
      setMemories(memList);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Erreur lors du chargement du profil utilisateur.';
      console.error('Auth hydration error:', error);
      setAuthSyncError(msg);
    } finally {
      setProfileLoading(false);
      setAuthReady(true);
    }
  }

  // Auth gate + server RBAC check + initial data fetch
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setProfile(null);
        setServerSession(null);
        setConversations([]);
        setMessages([]);
        setMemories([]);
        setAuthSyncError(null);
        setProfileLoading(false);
        setActiveView('chat');
        setAuthReady(true);
        return;
      }

      await hydrateAuthenticatedUser(user);
    });

    return unsub;
  }, []);

  // Load messages when selecting a conversation
  useEffect(() => {
    if (!activeConversationId || !firebaseUser) {
      setMessages([]);
      return;
    }
    let cancelled = false;
    void listConversationMessages(activeConversationId).then((loaded) => {
      if (!cancelled) setMessages(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, [activeConversationId, firebaseUser]);

  const filteredConversations = useMemo(() => {
    const q = convSearch.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.lastMessagePreview.toLowerCase().includes(q),
    );
  }, [conversations, convSearch]);

  async function handleDeleteConversation(id: string) {
    await deleteConversationWithMessages(id);
    setConversations((prev) => prev.filter((c) => c.id !== id));
    if (activeConversationId === id) {
      setActiveConversationId(null);
      setMessages([]);
    }
  }

  async function handleCommitRename(id: string) {
    const clean = renameText.trim();
    if (clean) {
      await renameConversation(id, clean);
      setConversations((prev) =>
        prev.map((c) => (c.id === id ? { ...c, title: clean } : c)),
      );
    }
    setRenamingConvId(null);
  }

  async function handleLogout() {
    await signOut(auth);
  }

  if (!authReady || (firebaseUser && profileLoading && !profile)) {
    return (
      <div className="min-h-screen bg-[#06060A] flex flex-col items-center justify-center gap-4 text-slate-300">
        <NovaraLogo size="lg" />
        <p className="text-xs text-slate-400">Connexion à votre espace NOVARA...</p>
      </div>
    );
  }

  if (firebaseUser && !profile && authSyncError) {
    return (
      <div className="min-h-screen bg-[#06060A] text-[#F1F3F9] flex items-center justify-center p-6">
        <div className="max-w-md w-full p-7 rounded-2xl bg-[#0D0E16] border border-white/10 space-y-5">
          <NovaraLogo size="md" />
          <div className="space-y-2">
            <h1 className="font-display text-lg font-semibold text-white">
              Impossible de charger votre profil
            </h1>
            <p className="text-xs text-rose-300 leading-relaxed break-words">
              {authSyncError}
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => void hydrateAuthenticatedUser(firebaseUser)}
              className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium"
            >
              Réessayer
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="px-4 py-2 rounded-xl border border-white/10 text-xs text-slate-300 hover:text-white"
            >
              Déconnexion
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!firebaseUser || !profile) {
    return <AuthScreen />;
  }

  // Email verification gate for newly registered Email/Password users
  if (!firebaseUser.emailVerified) {
    return (
      <div className="min-h-screen bg-[#06060A] text-[#F1F3F9] flex items-center justify-center p-6">
        <div className="max-w-md w-full p-7 rounded-2xl bg-[#0D0E16] border border-white/10 space-y-5">
          <NovaraLogo size="md" />
          <div className="space-y-2">
            <h1 className="font-display text-xl font-semibold text-white">
              Vérifiez votre adresse email
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Pour protéger votre espace et votre mémoire persistante, veuillez cliquer sur le lien de confirmation envoyé à{' '}
              <span className="font-mono text-violet-300">{firebaseUser.email}</span>.
            </p>
          </div>
          {verificationSent && (
            <p className="text-xs text-emerald-400">
              Un nouvel email de vérification vient d’être envoyé.
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={async () => {
                await firebaseUser.reload();
                await firebaseUser.getIdToken(true);
                window.location.reload();
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium"
            >
              <MailCheck className="w-4 h-4" />
              J’ai vérifié mon email
            </button>
            <button
              type="button"
              onClick={async () => {
                await sendEmailVerification(firebaseUser);
                setVerificationSent(true);
              }}
              className="px-4 py-2 rounded-xl border border-white/10 text-xs text-slate-300 hover:text-white"
            >
              Renvoyer l’email
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="px-4 py-2 rounded-xl text-xs text-rose-400 hover:text-rose-300"
            >
              Déconnexion
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Dedicated separate Admin Interface (strictly gated by server-verified isAdmin)
  if (activeView === 'admin' && serverSession?.isAdmin) {
    return (
      <AdminDashboardView
        currentUserEmail={serverSession.email}
        systemConfig={systemConfig}
        models={models}
        onSystemConfigUpdated={setSystemConfig}
        onExitAdmin={() => setActiveView('chat')}
      />
    );
  }

  return (
    <div className="h-screen flex overflow-hidden bg-white dark:bg-[#06060A] text-slate-900 dark:text-[#F1F3F9]">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar: Recent Conversations & Navigation */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-40 w-72 shrink-0 flex flex-col border-r border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#090A10] transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="flex items-center justify-between px-4 py-4 border-b border-slate-200 dark:border-white/[0.08]">
          <NovaraLogo size="sm" />
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden text-slate-400 hover:text-slate-900 dark:hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-3 space-y-2.5">
          <button
            type="button"
            onClick={() => {
              setActiveConversationId(null);
              setMessages([]);
              setActiveView('chat');
              setSidebarOpen(false);
            }}
            className="w-full py-2.5 px-3.5 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 text-white text-xs font-medium flex items-center justify-center gap-2 transition-all"
          >
            <Plus className="w-4 h-4" />
            Nouvelle conversation
          </button>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={convSearch}
              onChange={(e) => setConvSearch(e.target.value)}
              placeholder="Rechercher dans l’historique..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-white dark:bg-[#11131D] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white placeholder:text-slate-500 focus:outline-none focus:border-violet-500"
            />
          </div>
        </div>

        {/* Conversations List */}
        <div className="flex-1 overflow-y-auto px-2.5 space-y-1">
          {filteredConversations.length === 0 ? (
            <p className="px-3 py-6 text-xs text-slate-500 text-center">
              Aucune conversation enregistrée.
            </p>
          ) : (
            filteredConversations.map((conv) => {
              const isSelected = conv.id === activeConversationId && activeView === 'chat';
              return (
                <div
                  key={conv.id}
                  className={`group flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-violet-600/15 text-violet-700 dark:text-white border border-violet-500/30'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-white/[0.04]'
                  }`}
                  onClick={() => {
                    if (renamingConvId === conv.id) return;
                    setActiveConversationId(conv.id);
                    setActiveView('chat');
                    setSidebarOpen(false);
                  }}
                >
                  {renamingConvId === conv.id ? (
                    <div className="flex items-center gap-1.5 w-full" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="text"
                        value={renameText}
                        onChange={(e) => setRenameText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void handleCommitRename(conv.id);
                          if (e.key === 'Escape') setRenamingConvId(null);
                        }}
                        autoFocus
                        className="flex-1 px-2 py-1 rounded bg-white dark:bg-[#06060A] border border-violet-500 text-xs text-slate-900 dark:text-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => void handleCommitRename(conv.id)}
                        className="text-emerald-500"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center gap-2 min-w-0">
                        <MessageSquare className="w-3.5 h-3.5 shrink-0 opacity-60" />
                        <span className="truncate">{conv.title}</span>
                      </div>
                      <div
                        className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingConvId(conv.id);
                            setRenameText(conv.title);
                          }}
                          className="p-1 hover:text-violet-500"
                          title="Renommer"
                        >
                          <Edit2 className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteConversation(conv.id)}
                          className="p-1 hover:text-rose-500"
                          title="Supprimer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Bottom Workspace Navigation */}
        <div className="p-3 border-t border-slate-200 dark:border-white/[0.08] space-y-1">
          <button
            type="button"
            onClick={() => {
              setActiveView('memories');
              setSidebarOpen(false);
            }}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition-colors ${
              activeView === 'memories'
                ? 'bg-violet-600/15 text-violet-700 dark:text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-white/[0.04]'
            }`}
          >
            <span className="inline-flex items-center gap-2.5">
              <Brain className="w-4 h-4 text-violet-500" />
              Mémoire & RAG
            </span>
            <span className="text-[11px] text-slate-400 tabular-nums">{memories.length}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveView('settings');
              setSidebarOpen(false);
            }}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-colors ${
              activeView === 'settings'
                ? 'bg-violet-600/15 text-violet-700 dark:text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-white/[0.04]'
            }`}
          >
            <Settings className="w-4 h-4 text-blue-500" />
            Paramètres
          </button>

          {serverSession?.isAdmin && (
            <button
              type="button"
              onClick={() => {
                setActiveView('admin');
                setSidebarOpen(false);
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-violet-600 dark:text-violet-300 hover:bg-violet-500/10 transition-colors"
            >
              <Shield className="w-4 h-4" />
              Panel Administrateur
            </button>
          )}

          <div className="pt-2 mt-2 border-t border-slate-200 dark:border-white/[0.06] flex items-center justify-between px-2">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-900 dark:text-white truncate">
                {profile.displayName}
              </p>
              <p className="text-[11px] text-slate-500 truncate">{profile.email}</p>
            </div>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 transition-colors shrink-0"
              title="Déconnexion"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Mobile Top Bar */}
        <div className="lg:hidden flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#090A10]">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="text-slate-600 dark:text-slate-300"
            aria-label="Ouvrir le menu"
          >
            <Menu className="w-5 h-5" />
          </button>
          <NovaraLogo size="sm" />
          {serverSession?.isAdmin ? (
            <button
              type="button"
              onClick={() => setActiveView('admin')}
              className="p-1.5 rounded-lg text-violet-500 hover:bg-violet-500/10"
              title="Panel Administrateur"
            >
              <Shield className="w-4 h-4" />
            </button>
          ) : (
            <div className="w-5" />
          )}
        </div>

        <main className="flex-1 min-h-0">
          {activeView === 'chat' && (
            <ChatWorkspace
              profile={profile}
              conversations={conversations}
              activeConversationId={activeConversationId}
              messages={messages}
              memories={memories}
              providers={providers}
              models={models}
              systemConfig={systemConfig}
              isAdmin={Boolean(serverSession?.isAdmin)}
              onOpenAdmin={() => setActiveView('admin')}
              onSelectConversation={(id) => setActiveConversationId(id)}
              onConversationCreated={(conv) => setConversations((prev) => [conv, ...prev])}
              onDeleteConversation={handleDeleteConversation}
              onMessagesChanged={setMessages}
              onMemoriesAdded={(newMems) => setMemories((prev) => [...newMems, ...prev])}
            />
          )}

          {activeView === 'memories' && (
            <MemoryManagerView memories={memories} onMemoriesChange={setMemories} />
          )}

          {activeView === 'settings' && (
            <SettingsView
              profile={profile}
              models={models}
              systemConfig={systemConfig}
              conversationsCount={conversations.length}
              memoriesCount={memories.length}
              onProfileUpdated={setProfile}
              onOpenMemories={() => setActiveView('memories')}
              onLogout={handleLogout}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <NovaraAppContent />
    </ErrorBoundary>
  );
}
