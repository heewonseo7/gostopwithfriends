# Engine validation and latency baseline

## Trust boundaries

- The server must own match state, randomness, timestamps, player identities and room routing. A client sends only an action and expected room revision; never accept a client-supplied board, points, deck, player identity or seed.
- `parseRoundAction` and `parseTurnAction` validate exact JSON action shapes, known card identifiers and bounded bomb months; they copy data into canonical objects and reject unknown fields, missing fields, inherited properties and accessors. The engine separately checks legal actions and whose turn it is. Runtime shape validation is not a substitute for later message-size limits, authentication, rate limits or authorization.
- At match scope, stale revisions are rejected before processing. The room owner must serialize commands and bind each command to a room/session. The revision counter alone is not cross-room authentication or durable idempotency.
- State invariants cover card conservation, turn order, live results, opening-quad settlement, declarations, and zero-sum cumulative points. Historical summaries remain trusted server data during play; completed matches can now be reconstructed from the replay log and committed randomness. Optional authenticated persistence records immutable terminal results, outside the gameplay hot path.
- Player views exclude stock order and private opponent cards. Publicly revealed cards and completed turn events can be disclosed. Never log or broadcast raw internal match state to clients.

## Shuffle diagnostics

```sh
pnpm engine:check-shuffle --games 100000
pnpm engine:check-shuffle --games 100000 --bonuses
```

The default source is Node's `crypto.randomInt` with Fisher–Yates. Diagnostic reports include every card's positional distribution (summarized by the frequency ranges and chi-square statistic at every position), the ordered first-two-card distribution, and repeated SHA-256 deck fingerprints. On 100,000 deals per deck type, no duplicate fingerprints or invariant failures were observed. Expected counts per position: 2,083.33 (48 cards), 2,000 (50). First-two ordered-pair expected counts: 44.33 and 40.82. These descriptive tests are not independent and are not proof of fairness, cryptographic unpredictability, or a fair server. The test suite also verifies diagnostics detect a deliberately broken constant random source.

## Benchmark

```sh
pnpm engine:benchmark --samples 20000 --warmup 1000 --rooms 32 --rounds 10 --bonuses
```

Linux, Node 24.24.0, 20,000 player commands, 1,000 warmups, 32 independent simulated rooms interleaved serially, two modes, 50-card variant. Baseline (ms):

| Metric                                    |   p50 |   p95 |   p99 | Maximum |
| ----------------------------------------- | ----: | ----: | ----: | ------: |
| Apply authoritative action                | 0.125 | 0.752 | 1.850 |  20.670 |
| Build and JSON-serialize all player views | 0.302 | 1.238 | 2.408 | 118.134 |
| Combined                                  | 0.490 | 1.808 | 3.165 | 119.068 |

Observed throughput ~1,376 commands/s for this complete single-process workload, including room advancement, legal-action selection, and measurement overhead. The combined per-command timing excludes those surrounding operations. The all-seat full-view payload median was 9,887 bytes (p95 18,697 bytes). RSS before/after: approximately 103/180 MB, heap used approximately 15/41 MB; these are snapshots, not peak memory or leak measurements. Timing varies by hardware, system load, JIT and garbage collection; the maximum is reported, not discarded. This is not an end-to-end network benchmark, simultaneous multi-threaded room benchmark or capacity commitment.

Potential optimization: send revisioned delta messages for ordinary turns, and full snapshots for join/reconnect. Avoid duplicating long history in repeated updates. Measure before changing engine validation. The local replay and shuffle-proof module is implemented; the commitment exchange is connected to WebSocket transport, and the browser retains and verifies its observed manifest. Actual network load testing is documented in [network benchmark](network-benchmark.md).
