# @gostop/bots

Bot strategies using only legal player-visible information.

## Baseline opponents

The bot consumes a player-safe round view and returns exactly one of its legal actions. It never receives full engine state, another player's hidden cards, or stock order.

- `random`: uniformly samples the legal action list.
- `greedy`: prioritizes claiming bonuses; estimates immediate capture value from public matches, weighted card categories, and incremental score; prefers Stop when offered. It breaks equal ranks randomly.

These are debugging opponents, not optimized strategies. Greedy does not predict stock cards, infer opponent hands, or search future turns. The caller injects the random source.
