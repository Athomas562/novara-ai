# NOVARA AI

Assistant d'intelligence artificielle full-stack avec **mémoire persistante**, **RAG vectoriel** (`gemini-embedding-2` + similarité cosinus), **système d'apprentissage par corrections**, **authentification Firebase sécurisée** et **console administrateur vérifiée côté serveur**.

---

## Architecture du projet

```
.
├── server.ts                      # Serveur Express sécurisé (Helmet, Rate-Limit, Auth RBAC, SSE, Vite)
├── server/
│   ├── authMiddleware.ts          # Vérification Firebase ID Token + contrôle administrateur serveur
│   ├── aiProviders.ts             # Moteur multi-fournisseurs (Gemini, OpenAI, Cloud HTTPS compatible)
│   └── ragEngine.ts               # Moteur RAG (similarité cosinus + score lexical + priorisation erreurs)
├── src/
│   ├── App.tsx                    # Shell applicatif, barre latérale historique et routage vues
│   ├── types/novara.ts            # Types TypeScript et constantes de validation synchronisées
│   ├── lib/
│   │   ├── firebase.ts            # Initialisation SDK Firebase client et gestion d'erreurs structurée
│   │   └── firestoreService.ts    # Persistance Firestore (profils, discussions, mémoires, logs, config)
│   └── components/
│       ├── AuthScreen.tsx         # Connexion, inscription, mot de passe oublié, Google Sign-In
│       ├── ChatWorkspace.tsx      # Chat streaming SSE, Markdown/code, édition, régénération, correction
│       ├── MemoryManagerView.tsx  # Gestion des 4 catégories de mémoire persistante & vecteurs
│       ├── SettingsView.tsx       # Profil, photo, thème, préférences IA et réinitialisation mot de passe
│       ├── AdminDashboardView.tsx # Console administrateur séparée (vérifiée côté serveur)
│       ├── NovaraLogo.tsx         # Logo vectoriel original NOVARA
│       └── ErrorBoundary.tsx      # Gestion des erreurs d'exécution et règles Firestore
├── firebase-blueprint.json        # Schéma de référence des entités et collections Firestore
├── firestore.rules                # Règles de sécurité Firestore durcies
├── .env.example                   # Modèle des variables d'environnement serveur
└── package.json                   # Dépendances et scripts dev / build / start
```

---

## Prérequis (Windows + VS Code)

1. **Node.js 22 LTS** ou supérieur (`node -v`).
2. **VS Code** avec terminal PowerShell ou Git Bash.
3. Une clé API externe valide :
   - **Google Gemini** (`GEMINI_API_KEY`) — requis pour Gemini et les embeddings RAG.
   - *(Optionnel)* **OpenAI** (`OPENAI_API_KEY`).
   - *(Optionnel)* Fournisseur cloud externe HTTPS compatible OpenAI (`CUSTOM_AI_BASE_URL` + `CUSTOM_AI_API_KEY`).

> **Note importante** : NOVARA fonctionne exclusivement avec des API externes sécurisées côté serveur. Aucun mode local (Ollama / llama.cpp) n'est autorisé.

---

## Installation et démarrage en local (Windows / VS Code)

1. **Ouvrir le projet dans VS Code** et installer les dépendances :
   ```powershell
   npm install
   ```

2. **Configurer les variables d'environnement** :
   Copiez `.env.example` vers `.env` à la racine du projet :
   ```powershell
   Copy-Item .env.example .env
   ```
   Ouvrez `.env` et renseignez vos clés côté serveur :
   ```env
   GEMINI_API_KEY="votre_cle_gemini"
   OPENAI_API_KEY="votre_cle_openai_optionnelle"
   ```
   *(Ne commitez jamais le fichier `.env` — il est ignoré par `.gitignore`.)*

3. **Activer l'authentification Email/Mot de passe dans Firebase Console (si utilisée)** :
   - Google Sign-In est prêt immédiatement.
   - Pour l'inscription classique par email/mot de passe et la réinitialisation : ouvrez votre projet dans [Firebase Console](https://console.firebase.google.com/) → **Authentication** → **Sign-in method** → activez **Email/Password**.

4. **Lancer le serveur de développement** :
   ```powershell
   npm run dev
   ```
   Ouvrez [http://localhost:3000](http://localhost:3000).

---

## Accès Administrateur Principal

- Compte administrateur principal : `thomasaaront@gmail.com`
- La vérification s'effectue **côté serveur** (`server/authMiddleware.ts` via `verifyIdToken` + vérification `email_verified === true`) ainsi que dans les **règles Firestore** (`firestore.rules`).
- Aucun autre compte ne peut accéder à la console d'administration ou modifier `/systemConfig/ai_settings`.

---

## Build et déploiement sur Internet

1. **Compiler le frontend** :
   ```powershell
   npm run build
   ```
2. **Démarrer en production** :
   ```powershell
   $env:NODE_ENV="production"
   npm start
   ```
3. **Hébergement Cloud recommandé** :
   - **Google Cloud Run**, **Render**, **Railway** ou **Fly.io** : configurez `GEMINI_API_KEY` (et vos clés optionnelles) dans les variables d'environnement / Secrets de la plateforme, lancez `npm run build` puis `npm start` sur le port `3000`.
   - Dans **Firebase Console → Authentication → Settings → Authorized domains**, ajoutez votre nom de domaine de production.
