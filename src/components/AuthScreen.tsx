import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { ArrowRight, Check, CheckCircle2, Copy, Eye, EyeOff, Lock, Mail, ShieldCheck, User } from 'lucide-react';
import firebaseConfig from '../../firebase-applet-config.json';
import { auth, googleProvider } from '../lib/firebase';
import { NovaraLogo } from './NovaraLogo';

type AuthMode = 'login' | 'register' | 'reset';

function mapAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Email ou mot de passe incorrect.';
    case 'auth/email-already-in-use':
      return 'Un compte existe déjà avec cette adresse email.';
    case 'auth/weak-password':
      return 'Le mot de passe doit contenir au moins 8 caractères.';
    case 'auth/invalid-email':
      return 'Adresse email invalide.';
    case 'auth/operation-not-allowed':
      return 'La connexion Email/Mot de passe doit être activée dans Firebase Console (Authentication > Sign-in method). Vous pouvez utiliser Google dès maintenant.';
    case 'auth/unauthorized-domain':
      return `Domaine non autorisé (${window.location.hostname}) dans le projet Firebase "${firebaseConfig.projectId}".`;
    case 'auth/popup-closed-by-user':
      return 'Fenêtre de connexion fermée avant la validation.';
    case 'auth/popup-blocked':
      return 'La fenêtre Google a été bloquée par votre navigateur. Autorisez les pop-ups pour ce site et réessayez.';
    case 'auth/cancelled-popup-request':
      return 'Une demande de connexion est déjà en cours. Veuillez réessayer.';
    case 'auth/account-exists-with-different-credential':
      return 'Un compte existe déjà avec cette adresse email via une autre méthode de connexion.';
    case 'auth/network-request-failed':
      return 'Erreur réseau lors de la connexion à Firebase. Vérifiez votre connexion Internet.';
    case 'auth/too-many-requests':
      return 'Trop de tentatives. Veuillez réessayer dans quelques minutes.';
    default:
      return err instanceof Error ? err.message : 'Erreur d’authentification.';
  }
}

function getPasswordStrength(password: string): { score: number; label: string } {
  let score = 0;
  if (password.length >= 8) score++;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score++;
  if (/[0-9]/.test(password)) score++;
  if (/[^A-Za-z0-9]/.test(password)) score++;
  const labels = ['Faible', 'Moyen', 'Bon', 'Robuste', 'Excellent'];
  return { score, label: labels[score] ?? 'Faible' };
}

export function AuthScreen() {
  const [mode, setMode] = useState<AuthMode>('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [unauthorizedHost, setUnauthorizedHost] = useState('');
  const [copiedHost, setCopiedHost] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [imgError, setImgError] = useState(false);

  const strength = getPasswordStrength(password);

  async function handleGoogleLogin() {
    setErrorMsg('');
    setUnauthorizedHost('');
    setSuccessMsg('');
    setLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/unauthorized-domain') {
        setUnauthorizedHost(window.location.hostname);
      }
      setErrorMsg(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setUnauthorizedHost('');
    setSuccessMsg('');

    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setErrorMsg('Veuillez saisir votre adresse email.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'reset') {
        await sendPasswordResetEmail(auth, cleanEmail);
        setSuccessMsg(
          'Un lien de réinitialisation de mot de passe vient d’être envoyé à votre adresse email.',
        );
      } else if (mode === 'register') {
        if (password.length < 8) {
          setErrorMsg('Le mot de passe doit contenir au moins 8 caractères.');
          setLoading(false);
          return;
        }
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        if (displayName.trim()) {
          await updateProfile(cred.user, { displayName: displayName.trim().slice(0, 100) });
        }
        await sendEmailVerification(cred.user).catch(() => {});
        setSuccessMsg('Compte créé. Un email de vérification vous a été envoyé.');
      } else {
        await signInWithEmailAndPassword(auth, cleanEmail, password);
      }
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#06060A] text-[#F1F3F9] grid lg:grid-cols-12">
      {/* Left Architectural Brand Column */}
      <div className="relative hidden lg:flex lg:col-span-7 flex-col justify-between p-12 overflow-hidden border-r border-white/[0.08]">
        {!imgError ? (
          <img
            src="/src/assets/images/novara_auth_backdrop_1796909341435.jpg"
            alt="Sculpture architecturale NOVARA en verre obsidienne et lumière violette"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="absolute inset-0 w-full h-full object-cover opacity-80"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#0B0C14] via-[#13102B] to-[#06060A]" />
        )}
        <div
          className="absolute inset-0 bg-gradient-to-t from-[#06060A] via-[#06060A]/45 to-[#06060A]/75"
          aria-hidden="true"
        />

        <div className="relative z-10">
          <NovaraLogo size="lg" />
        </div>

        <div className="relative z-10 max-w-xl space-y-6">
          <h1 className="font-display text-4xl xl:text-5xl font-semibold tracking-tight leading-[1.12] text-white text-balance">
            Une intelligence artificielle dotée d’une mémoire persistante.
          </h1>
          <p className="text-base text-slate-300 leading-relaxed max-w-lg">
            NOVARA retient vos préférences, exploite vos discussions passées par recherche vectorielle RAG et apprend durablement de chaque correction.
          </p>

          <div className="grid grid-cols-3 gap-6 pt-6 border-t border-white/10 text-xs text-slate-300">
            <div>
              <p className="font-medium text-white mb-1">API Multi-Fournisseurs</p>
              <p className="text-slate-400">Google Gemini · OpenAI · Cloud HTTPS</p>
            </div>
            <div>
              <p className="font-medium text-white mb-1">Mémoire RAG 4 Niveaux</p>
              <p className="text-slate-400">Utilisateur · Technique · Erreurs</p>
            </div>
            <div>
              <p className="font-medium text-white mb-1">Sécurité Serveur</p>
              <p className="text-slate-400">Clés isolées · RBAC vérifié</p>
            </div>
          </div>
        </div>
      </div>

      {/* Right Authentication Form Column */}
      <div className="lg:col-span-5 flex flex-col justify-center px-6 py-10 sm:px-12 lg:px-14 bg-[#08090F]">
        <div className="w-full max-w-md mx-auto space-y-7">
          <div className="lg:hidden">
            <NovaraLogo size="md" />
          </div>

          <div className="space-y-2">
            <h2 className="font-display text-2xl font-semibold text-white tracking-tight">
              {mode === 'login'
                ? 'Accéder à votre espace'
                : mode === 'register'
                  ? 'Créer un compte NOVARA'
                  : 'Réinitialiser le mot de passe'}
            </h2>
            <p className="text-sm text-slate-400">
              {mode === 'login'
                ? 'Retrouvez vos conversations et votre mémoire intelligente persistante.'
                : mode === 'register'
                  ? 'Inscription sécurisée avec vérification d’adresse email.'
                  : 'Saisissez votre adresse email pour recevoir un lien sécurisé.'}
            </p>
          </div>

          {/* Segmented Mode Selector */}
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#0F111A] border border-white/[0.08]">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrorMsg('');
                setUnauthorizedHost('');
                setSuccessMsg('');
              }}
              className={`py-2 px-3 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                mode === 'login'
                  ? 'bg-violet-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Connexion
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setErrorMsg('');
                setUnauthorizedHost('');
                setSuccessMsg('');
              }}
              className={`py-2 px-3 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                mode === 'register'
                  ? 'bg-violet-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Inscription
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('reset');
                setErrorMsg('');
                setUnauthorizedHost('');
                setSuccessMsg('');
              }}
              className={`py-2 px-3 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                mode === 'reset'
                  ? 'bg-violet-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Mot de passe
            </button>
          </div>

          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 leading-relaxed space-y-2.5">
              <p>{errorMsg}</p>
              {unauthorizedHost && (
                <div className="pt-2 border-t border-rose-500/20 space-y-2 text-[11px] text-rose-200/90">
                  <p>
                    Ajoutez exactement ce nom de domaine (sans <code className="font-mono">https://</code>) dans{' '}
                    <strong>Firebase Console → Projet {firebaseConfig.projectId} → Authentication → Settings → Authorized domains</strong> :
                  </p>
                  <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/10">
                    <code className="font-mono text-white truncate">{unauthorizedHost}</code>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(unauthorizedHost);
                        setCopiedHost(true);
                        setTimeout(() => setCopiedHost(false), 1800);
                      }}
                      className="inline-flex items-center gap-1 text-violet-300 hover:text-white shrink-0"
                    >
                      {copiedHost ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedHost ? 'Copié' : 'Copier'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {successMsg && (
            <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300 flex items-start gap-2.5 leading-relaxed">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          {mode !== 'reset' && (
            <>
              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleLogin}
                className="w-full py-2.5 px-4 rounded-xl bg-white text-slate-950 hover:bg-slate-100 font-medium text-sm flex items-center justify-center gap-3 transition-colors disabled:opacity-60"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                Continuer avec Google
              </button>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-white/10" />
                <span className="px-3 text-xs text-slate-500">ou par email</span>
                <div className="flex-grow border-t border-white/10" />
              </div>
            </>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-300">Nom complet</label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Thomas Aaron"
                    maxLength={100}
                    required
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#0F111A] border border-white/10 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-violet-500 transition-colors"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-300">Adresse email</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nom@exemple.com"
                  required
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#0F111A] border border-white/10 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-violet-500 transition-colors"
                />
              </div>
            </div>

            {mode !== 'reset' && (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-300">Mot de passe</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    required
                    minLength={mode === 'register' ? 8 : 1}
                    className="w-full pl-10 pr-11 py-2.5 rounded-xl bg-[#0F111A] border border-white/10 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-violet-500 transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                {mode === 'register' && password.length > 0 && (
                  <div className="pt-1 space-y-1">
                    <div className="grid grid-cols-4 gap-1.5">
                      {[1, 2, 3, 4].map((step) => (
                        <div
                          key={step}
                          className={`h-1 rounded-full transition-colors ${
                            strength.score >= step
                              ? strength.score >= 3
                                ? 'bg-emerald-500'
                                : 'bg-amber-500'
                              : 'bg-white/10'
                          }`}
                        />
                      ))}
                    </div>
                    <p className="text-[11px] text-slate-400">
                      Robustesse : <span className="text-slate-200">{strength.label}</span> (8+ caractères, majuscules, chiffres et symboles recommandés)
                    </p>
                  </div>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 text-white font-medium text-sm flex items-center justify-center gap-2 transition-all disabled:opacity-60"
            >
              <span>
                {loading
                  ? 'Traitement...'
                  : mode === 'login'
                    ? 'Se connecter'
                    : mode === 'register'
                      ? 'Créer mon compte'
                      : 'Envoyer le lien'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="pt-4 border-t border-white/[0.06] flex items-center gap-2 text-xs text-slate-500">
            <ShieldCheck className="w-4 h-4 text-violet-400 shrink-0" />
            <span>Authentification Firebase sécurisée · Sessions chiffrées</span>
          </div>
        </div>
      </div>
    </div>
  );
}
