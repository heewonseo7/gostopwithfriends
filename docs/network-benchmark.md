# Network benchmark

Run from the repository root with Node 24:

```sh
pnpm multiplayer:benchmark --rooms 1 --rounds 3 --bonuses
pnpm multiplayer:benchmark --rooms 32 --rounds 3 --bonuses
pnpm multiplayer:benchmark --rooms 128 --rounds 3 --bonuses
```

The benchmark starts its own ephemeral loopback-only Node HTTP/WebSocket server in a separate process. Do not start the development server; the tool has no remote target option. Default traffic is mixed Matgo and Go-Stop; one mixed room starts with Go-Stop. Optional flags: `--mode matgo|gostop|mixed`, `--warmup 4`, `--think-ms 0` (per-action delay), `--rooms 1–200`, `--rounds 1–20`. The isolated benchmark server has relaxed message, IP, and clock limits so application throttles do not mask saturation. Production defaults are unchanged.

Each room completes a real shuffle commitment handshake, plays only advertised legal actions using a seeded action-selection policy, checks seat/room identity, revisions and private-view shape, completes every round, retrieves and verifies its proof against the stored start manifest, leaves, and disconnects. Decks and nonce contributions are still cryptographically random, so repeated runs are not identical. Any mismatch, unexpected response, timeout, proof failure or incomplete resource cleanup fails the process. The benchmark does not replace the dedicated privacy, reconnect, timeout, and abuse tests.

## Metrics

- Acknowledgement latency: client send to its parsed ack.
- All-views latency: client send to the last parsed personalized room-state message for that action, including local socket delivery and client scheduling.
- Throughput: accepted play actions divided by total gameplay wall time, including readiness and optional think delays. Setup, warmup, proof verification and cleanup are separate.
- Payload: total UTF-8 JSON bytes across personalized snapshots per accepted action; excludes WebSocket/TCP framing.
- Server metrics: separate-process CPU time, event-loop utilization, event-loop delay histogram with 10 ms resolution, RSS and heap used (50 ms sampled peak, not exact maximum). A sampled memory value is not a leak measurement.
- Cleanup checks room, session, socket, lease, cached receipt and pending-pong counts are zero. A bounded peer record can remain until its 60-second expiry. Diagnostics are available only through the server object and child-process IPC; no public metrics HTTP route was added.

## Observed results

Linux x64, Node 24.24.0, 9 reported available logical CPUs. Four warmup rooms, three rounds per measured match, bonus cards enabled, no think delays. One run per configuration; these are local, saturated automated workloads, not internet latency estimates or guaranteed production capacities.

| Concurrent rooms | Clients | Actions | Actions/s | All-views p50 ms | p95 ms | p99 ms | Max ms |
| ---------------: | ------: | ------: | --------: | ---------------: | -----: | -----: | -----: |
|                1 |       3 |      62 |     255.0 |              2.5 |    5.9 |   15.8 |   15.8 |
|               32 |      80 |   1,906 |     516.3 |             46.1 |  101.3 |  169.0 |  178.7 |
|              128 |     320 |   7,628 |     646.1 |            171.5 |  280.6 |  317.5 |  341.1 |

| Rooms | Ack p95 ms | Server loop utilization | Loop delay p95 ms | Sampled RSS peak MiB | Sampled heap peak MiB | Snapshot bytes p95/action |
| ----: | ---------: | ----------------------: | ----------------: | -------------------: | --------------------: | ------------------------: |
|     1 |        4.9 |                   71.4% |              13.4 |                 88.0 |                  17.8 |                    24,225 |
|    32 |      100.5 |                   99.7% |              92.5 |                125.8 |                  33.9 |                    23,035 |
|   128 |      280.2 |                  100.0% |             269.5 |                182.6 |                  60.6 |                    22,880 |

All 161 measured matches across these three runs verified, including 384 rounds in the 128-room run. All tracked game and session resources were released after each wave.

## Latency optimization

The original server generated full private views just to check the phase, revision, clock actor, and legal actions; it also built a return view after applying an action that the controller discarded. The fair-match API now has small status and legal-action accessors, with full view generation reserved for actual recipient snapshots. The internal apply method no longer returns an unused view. Rule checks, replay records, revisions, shuffle commitments and player isolation remain unchanged.

In one 32-room run before and after this change:

| Metric           | Before | After |
| ---------------- | -----: | ----: |
| Actions/s        |  402.9 | 516.3 |
| All-views p50 ms |   67.3 |  46.1 |
| All-views p95 ms |  118.2 | 101.3 |
| All-views p99 ms |  160.1 | 169.0 |

The observed throughput increase was about 28%, but deals varied and tail latency did not universally improve. The event loop approached saturation at 32 and 128 rooms under back-to-back actions. Next performance work should profile the engine and replay path, reduce repeated history/snapshot serialization (possibly revisioned deltas), test realistic player pacing, and measure deployed network latency. Do not weaken authoritative validation for performance.

## Comparing the practice and table changes

The same machine ran the baseline at `aeeedcc` and the updated server. Node 24.24.0 ran the server in a separate process on Linux x64. Each row is a single run with four warmup rooms and fresh shuffles. Both modes used bonus cards. The continuous runs used three rounds per room with no think delay.

| Workload                                      | Clients | Actions | Actions/s | All-views p50 ms | p95 ms | p99 ms |
| --------------------------------------------- | ------: | ------: | --------: | ---------------: | -----: | -----: |
| 32 rooms before                               |      80 |    1855 |       556 |             45.8 |   90.8 |  144.1 |
| 32 rooms after                                |      80 |    1972 |       983 |             22.2 |   72.4 |   97.5 |
| 128 rooms before                              |     320 |    7563 |       668 |            150.2 |  270.1 |  321.9 |
| 128 rooms after                               |     320 |    7581 |       828 |            123.7 |  232.1 |  268.5 |
| 128 rooms after, 1 round, 1 s between actions |     320 |    2429 |        85 |             14.2 |   93.3 |  183.7 |

All 448 matches in these five runs passed proof checks and released room, session and socket state. The paced run used `pnpm multiplayer:benchmark --rooms 128 --rounds 1 --think-ms 1000 --bonuses`. The harness simulates connected clients. It does not exercise the server bot scheduler, remote storage, the public internet or browser rendering.

The controller now tracks the earliest deadline with an indexed heap. A move updates one room in logarithmic time and finding the next timer takes constant time. Pausing or removing a room removes its entry. An independent randomized test compares the index with a full scan. The engine groups cards by month, counts tags once per scoring calculation, and reuses the detached round view when constructing a match view. All state validation, separate hands and proof replay remain enabled.

The 128-room continuous workload still occupied the event loop 99.9% of the time. The paced run used 20.7%. Treat these results as a local comparison only. Repeat against a staging server with realistic round trips, delayed readers, reconnects and long histories before choosing capacity. A production deployment with multiple processes needs room affinity, shared matchmaking and a recovery strategy for in-memory matches.
