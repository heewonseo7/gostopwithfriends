# Public matchmaking

Quick play is available to guests and registered players. Matgo (two seats) and
Go-Stop (three seats) have independent first-in, first-out queues on the game
server. Each public match uses one round without bonus cards. Private invite
rooms retain their custom settings and host-controlled start.

When enough connected players are waiting, the server atomically assigns a
room and starts the same commitment/nonce/manifest handshake used by private
rooms. Public matches are not joinable by invite code. The browser receives
only its own personalized snapshot. No ratings, paid stakes, or bots are used.

A session can wait in only one queue and cannot simultaneously create or join a
private room. A verified account cannot occupy multiple queue entries. Its
identity is attached to the resulting seat for saved results; guest players
remain anonymous. The server never trusts a client-supplied account UUID.

Cancel removes a waiting entry immediately on the server. If matching wins
the race, the client receives the assigned room instead; normal match leave
and forfeit rules apply. Disconnects remove waiting entries, and reconnecting
does not automatically requeue. If a match was already assigned, the normal
seat recovery rules apply. Unmatched searches expire after five minutes
(configurable with `QUEUE_WAIT_MS`).

The queues and active matches are held in memory on a single server. Restarting
loses them. Running multiple instances requires coordinated matchmaking and
room affinity; this implementation does not provide cross-instance queues.

## Test locally

Run `pnpm dev` and open two independent browser profiles for Matgo, or three
for Go-Stop. Choose the same mode and press Quick play. Verify that cancellation
and closing the waiting tab remove it from the queue, different modes do not
mix, and all participants enter the same game automatically. Try a private
room while another player is queued. Complete a public match and verify its
fairness proof using the existing match controls.

Automated coverage: `pnpm exec vitest run apps/server/tests/matchmaking.test.ts apps/server/tests/transport.test.ts apps/web/tests/multiplayer.test.ts packages/protocol/tests/protocol.test.ts`.

## Practice with bots

Choose a mode and **Practice with bots** for a private table. The round limit and bonus setting apply to practice as well as private invitations. In a three-seat private room, the host can also choose **Practice with a bot** after the second person joins. The third seat then belongs to the bot for the entire match. Neither path consumes a public queue entry or saves account statistics.

The server policy uses the acting seat’s visible hand, field, public captures and legal options. It favors points, tries to complete unblocked sets, and can deny a third bird or matching ribbon to a single rival. It stops when eligible. An opponent’s hidden cards and the stock order never enter the policy. See the [protocol](protocol.md) for the timing and fairness model.
