# StudyAI Firestore Security Specification

## 1. Data Invariants
- Every private student record lives strictly under `/users/{userId}/...`.
- Only the authenticated owner (`request.auth.uid == userId`) with a verified email may read, list, create, update, or delete their own documents.
- Every document ID path variable must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
- `ownerId` (or `uid` on the profile doc) must equal `request.auth.uid` on create and remain immutable on update.
- `createdAt` must equal `request.time` on create and remain immutable on update. `updatedAt` must equal `request.time` on create/update.
- Quiz attempts (`attempts/{attemptId}`) are immutable once created (no client updates allowed) to preserve accurate grading history.
- Quizzes (`quizzes/{quizId}`) transition from `ready` -> `completed` (terminal state lock prevents reopening or altering completed quiz prompts).
- All string fields enforce explicit max length limits matching `firebase-blueprint.json`, and arrays enforce bounded `.size()` limits.
- Shadow/ghost fields are blocked on create via `keys().hasOnly([...])` and on update via `diff(existing()).affectedKeys().hasOnly([...])`.

## 2. Adversarial "Dirty Dozen" Payloads
1. **Cross-user read**: Authenticated User B attempts `get /users/userA/materials/mat1` -> `PERMISSION_DENIED`.
2. **Cross-user list**: Authenticated User B attempts `list /users/userA/flashcards` -> `PERMISSION_DENIED`.
3. **Owner spoofing on create**: User A creates `/users/userA/materials/mat1` with `ownerId: "userB"` -> `PERMISSION_DENIED`.
4. **Shadow field injection**: User A creates `/users/userA` with `{ uid: "userA", ..., isAdmin: true }` -> `PERMISSION_DENIED`.
5. **Unverified email write**: User A with `email_verified: false` attempts `create /users/userA/materials/mat1` -> `PERMISSION_DENIED`.
6. **Oversized ID poisoning**: User A writes `/users/userA/materials/<150-char-id>` -> `PERMISSION_DENIED`.
7. **Immutable field tampering**: User A updates `/users/userA/materials/mat1` changing `ownerId` or `createdAt` -> `PERMISSION_DENIED`.
8. **Attempt record forgery/update**: User A attempts `update /users/userA/attempts/att1` to alter `scorePercent` -> `PERMISSION_DENIED`.
9. **Terminal quiz state reversal**: User A updates completed quiz `/users/userA/quizzes/q1` back to `status: "ready"` -> `PERMISSION_DENIED`.
10. **Forged client timestamp**: User A creates `/users/userA/progress/p1` with `createdAt` set to a past date instead of `request.time` -> `PERMISSION_DENIED`.
11. **Value type poisoning**: User A updates `/users/userA/flashcards/f1` setting `status: "hacked"` or `reviewCount: "many"` -> `PERMISSION_DENIED`.
12. **Unbounded array flooding**: User A creates `/users/userA/studySchedules/s1` with > 200 days or oversized strings -> `PERMISSION_DENIED`.
