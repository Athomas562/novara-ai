import React, { useState } from 'react';
import { sendPasswordResetEmail, updateProfile } from 'firebase/auth';
import { CheckCircle2, KeyRound, LogOut, Save, User } from 'lucide-react';
import {
  AiProviderId,
  AppLanguage,
  BLUEPRINT_LIMITS,
  ProviderModelInfo,
  ResponseStyle,
  SystemConfig,
  ThemeMode,
  UserProfile,
} from '../types/novara';
import { auth } from '../lib/firebase';
import { updateUserProfile } from '../lib/firestoreService';

interface SettingsViewProps {
  profile: UserProfile;
  models: ProviderModelInfo[];
  systemConfig: SystemConfig;
  conversationsCount: number;
  memoriesCount: number;
  onProfileUpdated: (next: UserProfile) => void;
  onOpenMemories: () => void;
  onLogout: () => Promise<void>;
}

export function SettingsView({
  profile,
  models,
  systemConfig,
  conversationsCount,
  memoriesCount,
  onProfileUpdated,
  onOpenMemories,
  onLogout,
}: SettingsViewProps) {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [photoUrl, setPhotoUrl] = useState(profile.photoUrl ?? '');
  const [theme, setTheme] = useState<ThemeMode>(profile.theme);
  const [preferredModel, setPreferredModel] = useState(profile.preferredModel);
  const [preferredProvider, setPreferredProvider] = useState<AiProviderId>(profile.preferredProvider);
  const [responseStyle, setResponseStyle] = useState<ResponseStyle>(profile.responseStyle);
  const [language, setLanguage] = useState<AppLanguage>(profile.language);
  const [autoMemoryEnabled, setAutoMemoryEnabled] = useState(profile.autoMemoryEnabled);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');
  const [resetNotice, setResetNotice] = useState('');

  const enabledModels = models.filter((m) => systemConfig.enabledModels.includes(m.id));

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const user = auth.currentUser;
    if (!user) return;

    setSaving(true);
    setSavedNotice('');
    try {
      const cleanName = displayName.trim().slice(0, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX) || profile.displayName;
      const cleanPhoto = photoUrl.trim().slice(0, BLUEPRINT_LIMITS.PHOTO_URL_MAX);

      await updateUserProfile(user.uid, {
        displayName: cleanName,
        photoUrl: cleanPhoto,
        theme,
        preferredProvider,
        preferredModel,
        responseStyle,
        language,
        autoMemoryEnabled,
      });

      await updateProfile(user, {
        displayName: cleanName,
        photoURL: cleanPhoto || null,
      }).catch(() => {});

      onProfileUpdated({
        ...profile,
        displayName: cleanName,
        photoUrl: cleanPhoto,
        theme,
        preferredProvider,
        preferredModel,
        responseStyle,
        language,
        autoMemoryEnabled,
        updatedAt: new Date(),
      });
      setSavedNotice('Paramètres enregistrés avec succès.');
      setTimeout(() => setSavedNotice(''), 2500);
    } finally {
      setSaving(false);
    }
  }

  async function handleSendPasswordReset() {
    setResetNotice('');
    await sendPasswordResetEmail(auth, profile.email);
    setResetNotice(`Un email de réinitialisation a été envoyé à ${profile.email}.`);
  }

  return (
    <div className="h-full overflow-y-auto px-5 sm:px-8 py-7 bg-white dark:bg-[#06060A]">
      <div className="max-w-3xl mx-auto space-y-8">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-white tracking-tight">
            Paramètres du compte et préférences
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Personnalisez votre profil, votre thème d’interface et le comportement du moteur NOVARA.
          </p>
        </div>

        <form onSubmit={handleSave} className="space-y-6">
          {/* Profile Section */}
          <section className="p-6 rounded-2xl bg-slate-50 dark:bg-[#0B0C13] border border-slate-200 dark:border-white/[0.08] space-y-5">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Profil utilisateur
            </h2>

            <div className="flex items-center gap-4">
              {photoUrl ? (
                <img
                  src={photoUrl}
                  alt={displayName}
                  referrerPolicy="no-referrer"
                  className="w-14 h-14 rounded-full object-cover border border-slate-200 dark:border-white/10"
                />
              ) : (
                <div className="w-14 h-14 rounded-full bg-violet-600/20 border border-violet-500/30 flex items-center justify-center text-violet-500">
                  <User className="w-6 h-6" />
                </div>
              )}
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-900 dark:text-white truncate">{profile.email}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Rôle : {profile.role === 'admin' ? 'Administrateur principal' : 'Utilisateur'}
                </p>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">Nom du compte</label>
                <input
                  type="text"
                  required
                  maxLength={BLUEPRINT_LIMITS.DISPLAY_NAME_MAX}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-white dark:bg-[#08090F] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  URL de photo de profil
                </label>
                <input
                  type="url"
                  maxLength={BLUEPRINT_LIMITS.PHOTO_URL_MAX}
                  value={photoUrl}
                  onChange={(e) => setPhotoUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3.5 py-2 rounded-xl bg-white dark:bg-[#08090F] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
                />
              </div>
            </div>
          </section>

          {/* Appearance & AI Preferences */}
          <section className="p-6 rounded-2xl bg-slate-50 dark:bg-[#0B0C13] border border-slate-200 dark:border-white/[0.08] space-y-5">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Apparence et préférences IA
            </h2>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">Thème visuel</label>
                <select
                  value={theme}
                  onChange={(e) => setTheme(e.target.value as ThemeMode)}
                  className="w-full px-3.5 py-2 rounded-xl bg-white dark:bg-[#08090F] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
                >
                  <option value="dark">Obsidienne Sombre (Défaut)</option>
                  <option value="midnight">Nuit Profonde Violet</option>
                  <option value="light">Clair Épuré</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">Modèle IA par défaut</label>
                <select
                  value={preferredModel}
                  onChange={(e) => {
                    const m = models.find((item) => item.id === e.target.value);
                    if (m) {
                      setPreferredModel(m.id);
                      setPreferredProvider(m.provider);
                    }
                  }}
                  className="w-full px-3.5 py-2 rounded-xl bg-white dark:bg-[#08090F] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
                >
                  {enabledModels.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">Style des réponses</label>
                <select
                  value={responseStyle}
                  onChange={(e) => setResponseStyle(e.target.value as ResponseStyle)}
                  className="w-full px-3.5 py-2 rounded-xl bg-white dark:bg-[#08090F] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
                >
                  <option value="concise">Concis et direct</option>
                  <option value="balanced">Équilibré</option>
                  <option value="detailed">Détaillé et pédagogique</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">Langue principale</label>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as AppLanguage)}
                  className="w-full px-3.5 py-2 rounded-xl bg-white dark:bg-[#08090F] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
                >
                  <option value="fr">Français</option>
                  <option value="en">English</option>
                </select>
              </div>
            </div>

            <label className="flex items-center justify-between gap-4 pt-2 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-white">
                  Extraction automatique des souvenirs
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Permet à NOVARA de mémoriser automatiquement vos préférences et informations clés.
                </p>
              </div>
              <input
                type="checkbox"
                checked={autoMemoryEnabled}
                onChange={(e) => setAutoMemoryEnabled(e.target.checked)}
                className="w-4 h-4 accent-violet-600"
              />
            </label>
          </section>

          {savedNotice && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-600 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" />
              <span>{savedNotice}</span>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 text-white text-sm font-medium transition-all disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Enregistrement...' : 'Enregistrer les préférences'}</span>
            </button>
          </div>
        </form>

        {/* Data & Security Summary */}
        <section className="p-6 rounded-2xl bg-slate-50 dark:bg-[#0B0C13] border border-slate-200 dark:border-white/[0.08] space-y-4">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Données enregistrées & Sécurité
          </h2>
          <div className="grid grid-cols-3 gap-4 py-2 border-y border-slate-200 dark:border-white/[0.08] text-center">
            <div>
              <p className="text-xl font-semibold text-slate-900 dark:text-white tabular-nums">
                {conversationsCount}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Conversations</p>
            </div>
            <div>
              <p className="text-xl font-semibold text-slate-900 dark:text-white tabular-nums">
                {profile.messageCount}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Messages envoyés</p>
            </div>
            <div>
              <p className="text-xl font-semibold text-slate-900 dark:text-white tabular-nums">
                {memoriesCount}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Souvenirs RAG</p>
            </div>
          </div>

          {resetNotice && <p className="text-xs text-emerald-500">{resetNotice}</p>}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onOpenMemories}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-violet-500/50 transition-colors"
              >
                Gérer mes souvenirs
              </button>
              <button
                type="button"
                onClick={() => void handleSendPasswordReset()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-violet-500/50 transition-colors"
              >
                <KeyRound className="w-3.5 h-3.5" />
                Réinitialiser le mot de passe
              </button>
            </div>

            <button
              type="button"
              onClick={() => void onLogout()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 text-xs font-medium transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              Déconnexion
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
