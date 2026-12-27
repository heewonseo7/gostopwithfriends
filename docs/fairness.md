# Deterministic replay and shuffle audit

Version: `gostop-engine-v1` / `gostop-hmac-sha256-v1`. The engine rules, card order, shuffle algorithm, RNG byte consumption, and canonical serialization are versioned together. Changing any behavior that changes a replay requires a new engine version; keep historical versions available if old proofs must remain reproducible.

## Server-controlled lifecycle

1. The server assigns a globally unique match ID and immutable normalized match options. It creates a fresh 32-byte secret with Node crypto `randomBytes(32)`; never reuse it across matches. A fixed injected seed is for deterministic tests only.
2. Publish the commitment header (match ID, options, engine and fairness versions, and SHA-256 commitment). Each player independently retains it before generating and submitting their own 32-byte cryptographically random contribution. Bind contributions to authenticated seats; the engine helper itself is not an authentication layer.
3. Seal contributions in canonical seat order. Publish the complete start manifest to every player, who checks it against their previously observed commitment and verifies their contribution. No seat may replace its contribution after acceptance. The server then starts the match using the sealed manifest and secret.
4. All random dealer selection and Fisher–Yates draws, including redeals and advances, consume the same deterministic stream. Bot decisions, timing and room IDs do not consume that stream. Accepted actions and server advances are recorded with their match-wide expected revision; rejected commands are not logged as accepted events.
5. During play each player receives their own private view only. They may retain a locally computed fingerprint of that view and revision. The server must not expose the seed, RNG state, or raw internal match state.
6. Only when the entire match has finished (not merely one round), reveal the server seed and the completed replay log, start manifest, and digest of the final reconstructed state. Players verify against the previously retained start manifest and any observed-view fingerprints. The proof allows historical private hands and unused stock to be reconstructed, so disclose that fact before players participate.

## Exact deterministic construction

Canonical JSON is UTF-8, recursively sorted object keys, original array order, no insignificant whitespace, JSON scalar encoding. All cryptographic hex strings are 64 lowercase hex characters. The commitment header uses exact immutable fields as implemented in `apps/server/src/fairness.ts`.

- Commit: SHA-256 of canonical JSON `{domain: "gostop/server-commitment/v1", header, seed}`.
- Derive: HMAC-SHA-256 keyed by the raw 32-byte server seed, over canonical JSON `{domain: "gostop/deck-key/v1", start: manifest}`.
- Stream: HMAC-SHA-256 keyed by the derived key over UTF-8 `gostop/deck-stream/v1` plus a single NUL byte plus an unsigned 64-bit big-endian counter, starting at zero. Consume 32-bit unsigned big-endian words from each block in sequence.
- For bound M, reject words >= floor(2^32/M)*M, then return word mod M. Run the existing Fisher–Yates swap loop using those integers. This removes modulo bias.
- Replay order is exact: initial create, each accepted player command or server advance with the preceding revision. Initial random dealer selection is reproduced when no explicit first dealer was specified.

Reference: [Node crypto API](https://nodejs.org/api/crypto.html). This project-specific protocol uses standard cryptographic primitives but has not received an independent cryptographic audit.

## What verification establishes and what it does not

A proof alone is a self-consistency check. Comparing against an independently retained public start manifest binds verification to that manifest, but the verifier cannot prove when it was first published. Comparing each player's independently retained view fingerprint checks that replayed views match the player's observations at those revisions. A server can recompute a self-reported hash, so an unanchored proof is not authenticity evidence. The verifier does not authenticate clients or sign logs.

A server that commits before an unpredictable honest contribution cannot freely choose a different matching seed afterward without changing the observed commitment. The server still sees the entire deck, can collude, selectively abort, decline to publish a proof, or send inconsistent manifests to different players. Mitigation requires authenticated exchanges, independently retained receipts, consistent room-wide start manifests, durable event logging and explicit abandonment rules. This module is not a fully trustless game, and the exchange is integrated into the WebSocket transport, but authenticated client verification is pending.

## Run locally

```sh
pnpm engine:audit --demo --rounds 3 --bonuses --out proof.json --manifest start.json
pnpm engine:audit --verify proof.json --manifest start.json
```

The demo uses local bot seats and creates both files without overwriting existing files. The manifest is written before dealing; the seed is written only after the match finishes. For a real multiplayer game, the start manifest must come from each player's previously retained data; the demo merely demonstrates the mechanics.

The verifier accepts an optional set of locally retained `observeView(player, view)` fingerprints through its server-side API. The CLI currently verifies the start manifest and completed replay; browser-side observation collection and user-facing replay playback are not yet integrated.
