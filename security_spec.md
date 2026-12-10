# NOVARA AI — Security Specification (Phase 0)

## 1. Data Invariants
1. **Identity Isolation**: Every user document (`/users/{userId}`), conversation (`/conversations/{conversationId}`), memory (`/memories/{memoryId}`), and feedback (`/feedbacks/{feedbackId}`) is bound to `request.auth.uid` and `request.auth.token.email_verified == true` for writes.
2. **Primary Admin Lock**: Admin access is strictly restricted to the verified primary administrator (`request.auth.token.email == 'thomasaaront@gmail.com' && request.auth.token.email_verified == true`). No user can self-assign `role: 'admin'`.
3. **Parent Ownership Master Gate**: Messages under `/conversations/{conversationId}/messages/{messageId}` require the parent conversation to exist and belong to `request.auth.uid` (or `isAdmin()`).
4. **Immutable Ownership & Timestamps**: `uid`/`userId`/`createdAt` cannot be modified after creation, and `createdAt`/`updatedAt` must equal `request.time`.
5. **Bounded Payloads**: Every string, ID, and array has strict `.size()` upper bounds to prevent resource exhaustion.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Admin Escalation**: Creating `/users/attacker` with `{ role: "admin", ... }` as a regular user -> `PERMISSION_DENIED`.
2. **Email Spoof Admin**: Accessing `/systemConfig/ai_settings` with `email: "thomasaaront@gmail.com"` and `email_verified: false` -> `PERMISSION_DENIED`.
3. **Cross-Tenant Conversation Read**: User B calling `get` or `list` on User A's `/conversations/{id}` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection**: Creating `/memories/{id}` with an undocumented `"isGlobalOverride": true` field -> `PERMISSION_DENIED`.
5. **Orphaned Message Write**: Creating `/conversations/nonexistent/messages/m1` -> `PERMISSION_DENIED`.
6. **Parent Hijack Message**: User B writing a message inside User A's `/conversations/{convA}/messages/m2` -> `PERMISSION_DENIED`.
7. **Timestamp Forgery**: Creating a conversation with `createdAt` set to a past client date instead of `request.time` -> `PERMISSION_DENIED`.
8. **ID Poisoning**: Creating `/memories/${'a'.repeat(500)}` with an oversized invalid document ID -> `PERMISSION_DENIED`.
9. **Type Poisoning on Update**: Updating `/conversations/{id}` with `title: 12345` or `title: "x".repeat(500)` -> `PERMISSION_DENIED`.
10. **Immutable Owner Reassignment**: Updating `/memories/{id}` to change `userId` from User A to User B -> `PERMISSION_DENIED`.
11. **Terminal Feedback Tampering**: Non-admin user updating `/feedbacks/{id}` after creation -> `PERMISSION_DENIED`.
12. **Blanket Log Scraping**: Regular user listing all `/aiUsageLogs` without scoping to their own `userId` -> `PERMISSION_DENIED`.
