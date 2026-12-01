# Security Specification & Payload-First TDD (`security_spec.md`)

## 1. Data Invariants
1. **Owner-Only Configuration**: Only the verified site owner (`falaqtech2@gmail.com` with `email_verified == true`) may create or update `/siteSettings/public`. Regular visitors may only `get` `/siteSettings/public` and may never `list`, `create`, `update`, or `delete` any settings document.
2. **Strict Schema & Bounds**: Every string field in `SiteSettings`, `ContactMessage`, `Comment`, and `CommentSecret` enforces strict `.size()` upper bounds, enum checks (`visitorApiKeyMode in ['required', 'trial_30s', 'open']`), and regex patterns matching `firebase-blueprint.json`. No shadow/ghost fields are permitted (`keys().hasAll(...) && keys().hasOnly(...)`).
3. **PII Isolation**: `/contactMessages/{messageId}` contains sender email addresses (PII) and is readable only by the verified site owner. `/comments/{commentId}` contains zero PII (display name only, no emails). `/commentSecrets/{commentId}` is strictly unreadable (`allow read: if false`).
4. **Immutable Message & Comment Ownership**: When updating contact messages or comments, immutable origin fields (`createdAt`, `parentId`, `authorUid`, `isOwner`, etc.) can never be altered.
5. **Comment Integrity & Role Isolation**: Non-owners can never create a comment with `isOwner: true`, `isPinned: true`, `likesCount != 0`, or `status != 'published'`. Nested replies (`parentId != ''`) MUST reference an existing published comment or reply (`exists()` + `get()` verification) and cannot reference themselves (`parentId != commentId`).
6. **Atomic Rotating Guest Ownership Tokens & Bounded Likes**: Like updates can ONLY change `likesCount` by `+1` or `-1` (never negative). Guest comments create an unreadable `/commentSecrets/{commentId}` token atomically (`existsAfter`). Guest self-edit atomically verifies the current token via `deleteProof` while simultaneously rotating `/commentSecrets/{commentId}.token` to a fresh unexposed token (`getAfter`), ensuring previously burned proofs in readable comments can never be replayed. Guest self-deletion verifies the active token and transitions `status` to terminal `'deleted'`.
7. **Path ID Hardening**: All single-document operations enforce `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).
8. **Private Per-User Project Sync Isolation**: `/users/{userId}/projects/{projectId}` is strictly private to the authenticated, verified user matching `request.auth.uid == userId && resource.data.userId == request.auth.uid`. Guests never require login and store projects locally; signed-in users may optionally sync bounded subtitle projects (`segments.size() <= 2500`, `segmentsCount == segments.size()`, immutable `userId`/`localId`/`createdAt`).

## 2. The "Dirty Dozen" Attack Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Settings Tampering**: Anonymous visitor writes `{ adsenseClientId: "ca-pub-9999999999999999", ... }` to `/siteSettings/public`.
2. **Email Spoofing Attack**: Signed-in user with `email: "falaqtech2@gmail.com"` and `email_verified: false` tries to update `/siteSettings/public`, read `/contactMessages`, or pin a comment.
3. **Shadow/Ghost Field Injection**: Attacker includes extra field `isSuperAdmin: true` on `/siteSettings/public`, `/comments/{id}`, or `/users/{uid}/projects/{id}`.
4. **Owner Badge Spoofing on Comment**: Regular visitor creates a comment with `{ isOwner: true, isPinned: true }`.
5. **Like Counter Inflation Attack**: Visitor updates a comment setting `likesCount: 99999` (delta > 1) or `likesCount: -5`.
6. **Orphaned / Self-Parented Reply**: Visitor creates a reply with `parentId: "non-existent-id"`, pointing to a deleted comment, or setting `parentId == commentId`.
7. **Unauthorized Guest Delete**: Attacker attempts to set `status: "deleted"` on someone else's guest comment with a forged/wrong `deleteProof`, or attempts to `read` `/commentSecrets/{id}`.
8. **Unauthorized Hard Delete**: Non-owner signed-in user attempts `delete` on another user's comment (`existing().authorUid != request.auth.uid`).
9. **Terminal State Resurrection**: Non-owner attempts to update a comment whose `status` is already `'deleted'` back to `'published'`.
10. **Client Timestamp Forgery**: Visitor creates a comment, contact message, or synced project with a backdated `createdAt` instead of `request.time`.
11. **Resource Exhaustion / Denial of Wallet**: Visitor submits a 50KB `content` string (`> 1500` chars), a 500-char junk document ID, or `segments` array exceeding 2500 items.
12. **Cross-Tenant / PII Blanket Leak**: Authenticated non-owner runs `get` or `list` on `/contactMessages`, queries `/comments` without `status == 'published'`, or accesses `/users/{otherUid}/projects/{id}`.
