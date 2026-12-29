# Multiplayer protocol v1

The current server-side room controller is independent of transport. The WebSocket adapter opens or resumes a server-owned session after an explicit connection handshake, passes text messages to `dispatch(sessionId, text)`, and routes each returned delivery to its named session. The delivery session ID is internal metadata, not part of the wire message. Public seat IDs are separate. Do not accept a session ID supplied by another client.

## Lifecycle

1. Create an invite-only room with mode, round count (1–100), optional bonus cards and an optional September cup rule (auto, animal or double_pi).
2. Other sessions join using a six-letter invite code (case-insensitive). Codes are generated with secure randomness, unique among retained rooms, and released when rooms are deleted. The room UUID remains the stable identifier for gameplay, shuffle commitments and reconnection. Only the host can start, and all seats must be filled.
3. The server publishes its shuffle commitment before accepting one 256-bit nonce per seat.
4. Once every nonce is received, the server publishes the sealed manifest and its canonical SHA-256 hash. Each client should verify and retain the commitment, its own nonce and the manifest before acknowledging that exact hash. No cards are dealt until every seat acknowledges.
5. Each accepted play passes the current match revision, seat-specific legal-action check, engine transition and invariants. The server broadcasts a distinct player-safe snapshot to each member.
6. Between rounds, every seat must submit readiness for the current match revision. The server alone advances the round.
7. After match completion, members may request the replay proof and revealed server seed for independent verification. No proof is available earlier. The proof allows reconstruction of historical hands and unused stock; the frontend must disclose this before participants join.

Lobby members can leave; if the host leaves, the next member becomes host. Empty rooms are removed. A disconnected seat is reserved for a configured grace interval (default 120 seconds). No match progression is allowed while a seat is disconnected. On expiry, a lobby seat is removed and host ownership transfers if needed; a single expired seat during a started match forfeits if all other seats are connected. Handshake expiry or multiple disconnected seats abort without settlement. Finished, forfeited and failed rooms allow members to leave.

## Practice

The server issues separate bot seat IDs in the optional `botPlayers` array of `room_state`. They appear in the committed seat order. The server supplies their nonce, acknowledgement and readiness. These contributions are under the same operator as the server. Human contributions and manifest checks work as usual. Clients cannot submit bot identities or act for a bot.

A bot receives only its current player view, acts once per decision after 1,550 ms and uses the same engine, revision and replay checks. Its clock pauses during reconnects. There is no dummy network session. In solo practice, leave_room ends the session immediately and clears its clock. With another human seated, leaving a live match still requires a forfeit. Public matchmaking never inserts bots. Practice games never write match results.

Private invite links contain only a six-letter room code in the URL fragment, for example `/#join=ABCDEF`. The browser validates and prefills the code. A player must still choose Join room.

## Client messages

All messages are text JSON, have `v: 1`, a request ID (1–64 ASCII letters, numbers, underscores or hyphens), and are at most 4096 UTF-8 bytes. Unknown fields are rejected. Room commands require `roomId`, except creation, practice, joining (which uses `roomCode`), and queue commands. A client never supplies identity, scores, board state, deck order, server seed or arbitrary game configuration.

| Type             | Extra fields                                                               |
| ---------------- | -------------------------------------------------------------------------- |
| create_room      | settings: mode (matgo or gostop), roundLimit, bonusCards, optional cupRule |
| start_practice   | settings as for create_room, no roomId or account token                    |
| start_with_bot   | host only, roomId, exactly two human seats in a private Go-Stop lobby      |
| join_room        | roomCode: six ASCII letters (no roomId)                                    |
| join_queue       | mode (matgo or gostop); no roomId                                          |
| leave_queue      | none; no roomId                                                            |
| leave_room       | none                                                                       |
| start_match      | none                                                                       |
| contribute_nonce | nonce: 64 lowercase hexadecimal characters                                 |
| ack_start        | manifestHash: 64 lowercase hexadecimal characters                          |
| play_action      | revision, action (engine action)                                           |
| ready_next       | revision                                                                   |
| sync             | none                                                                       |
| get_proof        | none                                                                       |

Example:

```json
{
  "v": 1,
  "requestId": "move-47",
  "type": "play_action",
  "roomId": "51f28b93-75ad-49ce-87d5-59047a531754",
  "revision": 12,
  "action": { "type": "stop" }
}
```

## Server messages

- `ack`: accepted request ID.
- `error`: request ID (null for unparseable messages), stable error code. No stack traces or internal state.
- `room_state`: full personalized snapshot, including self, room UUID, invite code, room revision, phase, public commitment/manifest and the engine's player-specific match view (null before the match starts).
- `queue_state`: mode (matgo, gostop, or null) and reason (waiting, cancelled, timeout). A successful match assignment instead sends a personalized `room_state` with `matchmade: true` and starts the normal fairness handshake.
- `match_proof`: completed proof, sent only to the requesting member.

The room revision orders lobby, handshake, readiness and game updates. The match revision is the engine concurrency token for plays and readiness. Mutating request IDs are tracked per session for the last 256 requests; an identical retry returns the original acknowledgement/error and the current snapshot without applying again. Reusing an ID with a different mutating command is rejected. Read-only sync and proof requests do not use this receipt cache.

## Performance and limitations

Rooms process commands synchronously and entirely in memory. No database query or continuous tick is needed for a play. Full player-specific snapshots simplify recovery and privacy testing; measure their size and end-to-end latency before introducing deltas. A failed engine transition puts the room into a failed state rather than continuing.

The WebSocket transport is reachable at `/ws`. Concurrent network stress testing is documented in [network benchmark](network-benchmark.md). Optional account identity is verified at entry, outside the gameplay hot path. See [public matchmaking](matchmaking.md). Internal session handles are not transmitted; resume tokens are bearer credentials for guest sessions only. In-memory caps (1,000 rooms, 10,000 sessions) are defensive development limits, not a production capacity estimate. Invite codes are shareable room locators, not authentication or a strong secret; existing transport rate limits apply to join attempts. Deploy the client and server together for updated entry and queue envelopes. The current protocol does not prevent collusion, deliberate disconnects, or selective abandonment.

## WebSocket transport

- Same Node HTTP listener as `GET /health`; WebSocket upgrades accepted only at `/ws`.
- Browser origins must match the exact comma-separated `WS_ALLOWED_ORIGINS` setting (default localhost and 127.0.0.1 on port 3000). Originless clients are permitted for terminal testing; this is not authentication.
- Text only, 4096-byte inbound message limit, compression disabled. Malformed JSON receives BAD_MESSAGE, binary closes with 1003, excessive payload closes with 1009.
- Ping every 30 seconds; terminate peers that miss a heartbeat. Slow connections with more than 1 MiB queued are terminated. The threshold applies to queued bytes, not the size of any one outbound proof.
- Each established connection owns one server-side guest session. Never send the internal session handle or route arbitrary client-supplied identities.
- Shutdown terminates upgraded connections and closes HTTP. Disconnected seats expire after the grace period. A server restart invalidates all tokens and in-memory games.
- Development uses plain localhost HTTP/WS. Deployment requires TLS (HTTPS/WSS), authentication, perimeter rate limiting, and operational monitoring.

See the smoke test commands in the root README.

## Session handshake and recovery

Before any room command, the client must send either:

```json
{ "v": 1, "requestId": "session-1", "type": "open_session" }
```

or `resume_session` with a 64-character lowercase hexadecimal `resumeToken` field. Both return a private `session_ready` message containing the request ID, token, `resumed` flag, `reconnectGraceMs` and current `roomId` (null when not in a room). A resumed room member then receives their current private snapshot; connected peers receive new snapshots. Neither token nor internal session handle appears in room state. Ordinary commands before a handshake receive SESSION_REQUIRED, and unbound sockets close after ten seconds.

Tokens are 256 bits from Node's cryptographic random source; only their SHA-256 digests are retained by the server. Send tokens only in the WebSocket message, never URLs or logs. The client should retain its token and independently retained fairness manifest securely. The token remains stable during the guest session, including across disconnects, so losing the resume response does not invalidate the credential. Anyone with the token can resume a disconnected guest seat; production requires WSS and secure client storage. Active sessions cannot be taken over; attempt again after the old socket closes. Unknown or expired tokens return INVALID_RESUME_TOKEN; active tokens return SESSION_ACTIVE.

The grace timer begins when the server detects closure (heartbeat detects silent loss). `WS_ALLOWED_ORIGINS` and `RECONNECT_GRACE_MS` configure the server; the grace interval must be 100–600000 ms. Room snapshots include public `disconnected` seat IDs and `failureReason` (null, engine_error, disconnect_timeout, or handshake_timeout). Presence changes increment the room revision, not the match revision. The same match, fairness state, seat, and bounded request-receipt cache survive reconnection. Sync remains available to connected members; a new gameplay request while a seat is absent receives PLAYER_DISCONNECTED. An identical retry of a previously accepted request still returns its cached acknowledgement and current snapshot. Use a new request ID for a command previously rejected.

The expiry behavior is an explicit development policy, not a Korean Go-Stop rule or rated forfeit. Persistent account recovery, process-restart recovery, and rated settlement are not yet implemented.

## Timing and forfeits

Room snapshots include a `clock` (null when no active deadline), with phase kind, pending seat IDs, remaining milliseconds sampled by the server, and whether the clock is running. Clients display an estimated countdown but the monotonic server clock decides acceptance. A single scheduled wake-up tracks the earliest active deadline; dispatch checks deadlines before processing commands, including when the timer callback is delayed. No continuous gameplay tick is needed.

`forfeit_match` takes the current match revision. Only a room member may resign after the fairness handshake. The room enters `forfeited`, with a public `forfeit` outcome (reason, forfeited seats, administrative winners, match revision), null clock and null game view; get_proof is unavailable because the engine has not finished. Completed normal matches still provide their proof.

See [timing policy](timing.md) for configurable defaults, pause behavior, and timeout outcomes. Configure server-wide durations in milliseconds using TURN_MS, MATCH_HANDSHAKE_MS and READY_MS (100–600000 ms).

## Resource protection and cleanup

See [resource limits](limits.md) for configurable server defaults. RATE_LIMITED with null request ID means the message was not parsed or processed. Proof requests additionally have a smaller per-session budget and return a correlated rate-limit error. A sustained flood closes the connection with 1008; the ordinary reconnect grace applies, but session quota is not reset. Upgrade admission failures use HTTP 429 (peer rate/cap) or 503 (global capacity).

The server emits a `room_closed` message containing the expired room ID and reason (`lobby_idle` or `terminal_retention`) to connected members. Match phases and deadlines are distinct from room retention; active matches cannot expire solely from lobby inactivity. A disconnected member whose room was removed can reconnect within the grace period but receives roomId null rather than a game view. A newly expired idle guest token is invalid. No completed proof or game history is persisted after cleanup.
