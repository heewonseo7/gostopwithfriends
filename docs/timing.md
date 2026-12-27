# Online match timing and administrative forfeits

These are configurable development policies, not traditional Hwatu scoring rules.

- 30 seconds per accepted engine decision (including match choice, bonus, and Go/Stop); each accepted action that leaves play active begins a new decision deadline. Invalid, duplicate, stale and read-only commands do not extend it.
- 60 seconds for nonce collection, 60 seconds for manifest acknowledgement, and 60 seconds for each between-round readiness phase. Partial submissions do not extend the shared deadline. Handshake expiry aborts before dealing; readiness expiry forfeits outstanding seats.
- All clocks pause while a seat is disconnected. Remaining time is retained across reconnects. The existing reconnect grace timer continues independently.
- A gameplay decision timeout forfeits the acting player. A voluntary resignation is allowed once a match has started, including while other seats are disconnected. One expired disconnected seat forfeits if all remaining seats are connected; multiple absent seats at expiry abort without a winner.
- In Matgo the non-forfeiting seat wins administratively. In three-player Go-Stop the non-forfeiting seats share the administrative victory; no relative ranking among survivors is inferred. If all seats miss readiness, there is no winner.
- No artificial engine scores, payout, or completed-match replay proof are produced for a forfeit. Completed rounds remain internal to the server. A forfeit is a separate terminal room state; normal finished matches retain their existing fairness proof semantics.
