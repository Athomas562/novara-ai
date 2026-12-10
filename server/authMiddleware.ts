import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

export const PRIMARY_ADMIN_EMAIL = 'thomasaaront@gmail.com';
export const ADMIN_EMAILS = new Set([
  'thomasaaront@gmail.com',
  'homasaaront@gmail.com',
]);

export interface AuthenticatedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  isAdmin: boolean;
}

export interface AuthenticatedRequest extends Request {
  authUser?: AuthenticatedUser;
}

function loadFirebaseProjectId(): string {
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (!fs.existsSync(configPath)) {
    throw new Error('firebase-applet-config.json introuvable sur le serveur.');
  }
  const raw = fs.readFileSync(configPath, 'utf8');
  const parsed = JSON.parse(raw) as { projectId?: string };
  if (!parsed.projectId || parsed.projectId === 'remixed-project-id') {
    throw new Error('Firebase projectId non provisionné.');
  }
  return parsed.projectId;
}

let cachedAuth: ReturnType<typeof getAuth> | null = null;

function getFirebaseAdminAuth(): ReturnType<typeof getAuth> {
  if (cachedAuth) return cachedAuth;
  const projectId = loadFirebaseProjectId();
  const app = getApps().length > 0 ? getApp() : initializeApp({ projectId });
  cachedAuth = getAuth(app);
  return cachedAuth;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const customHeader = req.headers['x-firebase-auth'];
    const rawCustomToken = Array.isArray(customHeader) ? customHeader[0] : customHeader;
    const authHeader = req.headers.authorization;

    let idToken = '';
    if (typeof rawCustomToken === 'string' && rawCustomToken.trim()) {
      idToken = rawCustomToken.trim();
    } else if (authHeader && authHeader.startsWith('Bearer ')) {
      idToken = authHeader.slice('Bearer '.length).trim();
    } else {
      res.status(401).json({
        error: 'UNAUTHORIZED',
        message: 'Jeton d’authentification manquant. Veuillez vous reconnecter.',
      });
      return;
    }

    if (!idToken || idToken.length > 8192) {
      res.status(401).json({
        error: 'INVALID_TOKEN',
        message: 'Jeton d’authentification invalide.',
      });
      return;
    }

    const decoded = await getFirebaseAdminAuth().verifyIdToken(idToken);
    const email = (decoded.email ?? '').toLowerCase();
    const emailVerified = decoded.email_verified === true;
    const isAdmin = ADMIN_EMAILS.has(email) && emailVerified;

    req.authUser = {
      uid: decoded.uid,
      email,
      emailVerified,
      isAdmin,
    };

    next();
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'Erreur de vérification du jeton';
    res.status(401).json({
      error: 'AUTH_VERIFICATION_FAILED',
      message: 'Session expirée ou invalide. Veuillez vous reconnecter.',
      detail,
    });
  }
}

export function requireVerifiedAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  void requireAuth(req, res, () => {
    if (!req.authUser?.emailVerified) {
      res.status(403).json({
        error: 'EMAIL_NOT_VERIFIED',
        message:
          'Veuillez vérifier votre adresse email avant d’utiliser le moteur IA de NOVARA.',
      });
      return;
    }
    next();
  });
}

export function requireAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  void requireAuth(req, res, () => {
    if (!req.authUser?.isAdmin) {
      res.status(403).json({
        error: 'FORBIDDEN_ADMIN_ONLY',
        message:
          'Accès refusé. Ce panneau est strictement réservé à l’administrateur principal vérifié.',
      });
      return;
    }
    next();
  });
}
