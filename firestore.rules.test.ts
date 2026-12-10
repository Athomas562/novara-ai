/**
 * Phase 0 TDD Security Test Runner for NOVARA AI Firestore Rules.
 * Verifies the "Dirty Dozen" adversarial payloads against expected rule logic.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  path: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: { uid: string; email: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Self-Admin Escalation',
    path: '/users/attacker_uid',
    operation: 'create',
    auth: { uid: 'attacker_uid', email: 'user@example.com', email_verified: true },
    payload: { uid: 'attacker_uid', email: 'user@example.com', role: 'admin' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Email Spoof Admin (unverified email)',
    path: '/systemConfig/ai_settings',
    operation: 'create',
    auth: { uid: 'spoof_uid', email: 'thomasaaront@gmail.com', email_verified: false },
    payload: { defaultProvider: 'gemini' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Cross-Tenant Conversation Read',
    path: '/conversations/conv_user_a',
    operation: 'get',
    auth: { uid: 'user_b', email: 'b@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Shadow Field Injection on Memory',
    path: '/memories/mem_1',
    operation: 'create',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    payload: { id: 'mem_1', userId: 'user_a', isGlobalOverride: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Orphaned Message Write',
    path: '/conversations/missing_conv/messages/msg_1',
    operation: 'create',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    payload: { id: 'msg_1', conversationId: 'missing_conv', userId: 'user_a' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Parent Hijack Message Write',
    path: '/conversations/conv_user_a/messages/msg_2',
    operation: 'create',
    auth: { uid: 'user_b', email: 'b@example.com', email_verified: true },
    payload: { id: 'msg_2', conversationId: 'conv_user_a', userId: 'user_b' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Timestamp Forgery',
    path: '/conversations/conv_1',
    operation: 'create',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    payload: { id: 'conv_1', userId: 'user_a', createdAt: '1999-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'ID Poisoning (>128 chars)',
    path: `/memories/${'a'.repeat(500)}`,
    operation: 'create',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Type Poisoning on Update',
    path: '/conversations/conv_user_a',
    operation: 'update',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    payload: { title: 12345 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Immutable Owner Reassignment',
    path: '/memories/mem_user_a',
    operation: 'update',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    payload: { userId: 'user_b' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Non-Admin Feedback Mutation',
    path: '/feedbacks/fb_1',
    operation: 'update',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    payload: { status: 'resolved' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Blanket Log Scraping',
    path: '/aiUsageLogs',
    operation: 'list',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
];
