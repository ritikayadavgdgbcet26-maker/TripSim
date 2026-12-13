# TripSim Security Specification (Phase 0)

## 1. Data Invariants
1. **Strict Ownership**: Every document in `/trips/{tripId}` belongs to a single verified Firebase user (`ownerId == request.auth.uid`). No user can read, list, update, or delete another user's trips.
2. **Verified Identity**: All writes require `request.auth != null && request.auth.token.email_verified == true`.
3. **Immutable Ownership & Creation Timestamp**: On updates, `ownerId` and `createdAt` must remain identical to `existing()`.
4. **Server-Side Temporal Integrity**: `createdAt` (on create) and `updatedAt` (on create and update) must equal `request.time`.
5. **Bounded Native Payloads**: All strings, lists, and nested `simulationData` arrays have strict type and size bounds. No shadow/extra fields are permitted (`hasOnly`).
6. **Hardened Document IDs**: `tripId` must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: `PERMISSION_DENIED`)
1. **Unauthenticated Write**: Create `/trips/trip-1` with `request.auth == null`.
2. **Unverified Email Write**: Create `/trips/trip-1` with `email_verified: false`.
3. **Identity Spoofing**: Create `/trips/trip-1` with `ownerId: "victim-uid"` while signed in as `"attacker-uid"`.
4. **Cross-Tenant Read**: `get` `/trips/victim-trip` while signed in as `"attacker-uid"`.
5. **Blanket List Scraping**: `list` `/trips` without filtering `where("ownerId", "==", request.auth.uid)`.
6. **Shadow Field Injection**: Create `/trips/trip-1` with an extra ghost key `"isAdmin": true`.
7. **Shadow Update Injection**: Update `/trips/trip-1` adding `"verified": true` in `affectedKeys()`.
8. **Ownership Hijack on Update**: Update `/trips/trip-1` changing `ownerId` to `"attacker-uid"`.
9. **Client Timestamp Forgery**: Create `/trips/trip-1` with a backdated `createdAt` not equal to `request.time`.
10. **Immutable CreatedAt Mutation**: Update `/trips/trip-1` modifying `createdAt`.
11. **ID Poisoning**: Create `/trips/../../etc/passwd` or 500-char `tripId`.
12. **Resource Exhaustion / Invalid Enum**: Create `/trips/trip-1` with `budgetTier: "Platinum"`, `days: 999`, or 50KB `title`.
