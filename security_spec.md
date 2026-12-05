# NEXORIS Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Strict Owner Isolation**: Every collection lives under `/users/{userId}/...`. Only `request.auth.uid == userId` with `request.auth.token.email_verified == true` may read, list, create, update, or delete records in their tree.
2. **PII Separation**: Email, body measurements, private journal entries, and encrypted exchange credentials are isolated inside `/users/{userId}/private/...`, `/bodyMeasurements/...`, `/journalEntries/...`, and `/connectedAccounts/...` — never readable by any other authenticated user or admin blanket query.
3. **Immutable Audit & Ownership Fields**: `userId` and `createdAt` (`== request.time` on create) are strictly immutable on update.
4. **No Shadow Fields or Oversized Payloads**: Every write passes `hasAll` + `hasOnly` key allowlists and explicit string `.size()` and array `.size()` limits.
5. **No Blanket List Delegation**: `allow list` on `/users` is `false`; all subcollection `list` rules require `isOwner(userId) && resource.data.userId == request.auth.uid`.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read on `/users/uidA/goals/g1`.
2. Unverified email user writing to `/users/uidA/tasks/t1`.
3. Cross-user read: `uidB` reading `/users/uidA/private/profile`.
4. Cross-user list: `uidB` listing `/users/uidA/transactions`.
5. Identity spoofing on create: `uidA` creating `/users/uidA/goals/g1` with `userId: "uidB"`.
6. Ghost/shadow field injection: `uidA` creating a task with an unexpected `isAdmin: true` key.
7. Path variable ID poisoning: `uidA` creating `/users/uidA/tasks/bad$id/extra` or 200-char ID.
8. Oversized payload DoW attack: `uidA` writing a 20KB title string.
9. Timestamp spoofing: `uidA` creating a goal with backdated `createdAt` instead of `request.time`.
10. Immutability bypass on update: `uidA` updating `createdAt` or `userId` on an existing task.
11. Unbounded array injection: `uidA` writing > 30 tags on a resource.
12. Privilege escalation: `uidA` attempting to create `/admins/uidA`.
