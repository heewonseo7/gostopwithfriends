# Multiplayer resource limits

These are configurable single-process development limits, not a production capacity claim.

- Each guest session: 30 inbound messages/second, burst 60. The same token bucket survives reconnect. Unbound connections have their own bucket. Malformed and duplicate messages consume quota. Overflow receives RATE_LIMITED (null request ID; message not parsed or applied); eight consecutive overflows close the socket with 1008. Any admitted message resets the consecutive count.
- Each immediate network peer IP: 20 WebSocket upgrades/second (burst 40), 128 concurrent upgraded sockets, and 300 inbound messages/second (burst 600). Rejected admissions return HTTP 429; global socket or IP-tracking capacity returns HTTP 503. No forwarded-header trust. Shared NAT or reverse proxy connections share these limits; tune explicitly in controlled deployment. At most 4096 peer records are retained, with idle records expired after 60 seconds. This is not volumetric DDoS protection.
- Lobby inactivity: 15 minutes from creation or most recent membership/presence change; sync, invalid commands and identical retries do not extend it. Terminal rooms: five minutes from first terminal transition, independent of proof requests or membership changes. Expiry sends room_closed to connected members, clears membership, and releases game state; bounded session receipts remain until evicted or the session expires. Active phases use the existing match clocks and reconnect grace rather than lobby expiry.
- Connected guest sessions outside a room expire after 15 minutes (from open or leaving/room removal); messages do not extend this lease. Disconnected sessions retain their existing reconnect grace. Expiration revokes the token and closes 1008. Idle session and IP sweeps run every five seconds; room expiry uses the existing deadline scheduler and is checked before command dispatch.
- Completed proofs can be requested twice in a burst, replenishing one request per second per guest session. Rate limits are applied before proof construction. Download and retain the proof before room expiry; account history stores only match summaries, not proofs.

## Configuration

All options are server-wide environment variables (see `apps/server/.env.example`):

| Variable               | Default |
| ---------------------- | ------: |
| MESSAGE_RATE           |      30 |
| MESSAGE_BURST          |      60 |
| IP_MESSAGE_RATE        |     300 |
| IP_MESSAGE_BURST       |     600 |
| IP_UPGRADE_RATE        |      20 |
| IP_UPGRADE_BURST       |      40 |
| MAX_CONNECTIONS_PER_IP |     128 |
| LOBBY_IDLE_MS          |  900000 |
| TERMINAL_RETENTION_MS  |  300000 |
| SESSION_IDLE_MS        |  900000 |
| QUEUE_WAIT_MS          |  300000 |
| CLEANUP_INTERVAL_MS    |    5000 |

For an isolated localhost load test, tune peer limits deliberately; never treat relaxed development values as production recommendations. These limits do not prevent distributed flooding, abuse by authenticated accounts, or all resource exhaustion. Tokens, raw hands and proofs are not logged. HTTP access and WebSocket control-frame protection still require a production reverse proxy and monitoring.
