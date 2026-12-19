# Do Teen Panch bots

## Play

- **Practice:** Open [Do Teen Panch practice](http://localhost:3000/practice/do-teen-panch), choose each bot's difficulty, then select **Start Practice**. Once loaded, the tab can play while offline. The local game stays in memory and cannot be uploaded to an online room.
- **Private room:** Open Do Teen Panch and choose **Play with friends**. Add two bots for a solo online room, add one bot and invite a friend, or invite two friends for the original three-human mode. The host can set difficulty and remove bots while in the lobby. Bots occupy normal seats and are ready automatically.
- **Simulation:** Run the benchmark from the terminal. There is no production simulation endpoint.

The existing follow-suit and exchange rules apply to every seat. If the lead's effective suit is absent, any held card is legal. Bots use the same turn engine, assignments, score calculations, continuation rules, and exchange validation as humans.

## Decisions and information boundary

The observation adapter copies public play history and scores, the bot's own hand and legal choices, opaque fetch tokens, and card knowledge gained by that seat during its own exchanges. A later exchange invalidates any old knowledge about hands that could have changed. The authoritative opponent hands and token-to-card mapping remain outside strategies.

| Difficulty | Strategy                                                                                                                                                                                                                                                                           |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Easy       | Uniform random legal choice.                                                                                                                                                                                                                                                       |
| Medium     | Heuristics value hand strength, effective trump density, observed suit shortages, the current trick, remaining target and relative score.                                                                                                                                          |
| Hard       | Information-set Monte Carlo with legal strategic rollouts. Samples preserve remaining hand sizes, known cards, visible plays, and inferred shortages. The search compares candidate actions on the same sampled hands and combines estimated surplus with a light heuristic prior. |

Fetches use an unbiased random token at every difficulty. Hard falls back to Medium if it cannot complete a balanced sample. Online Hard searches yield between complete samples and cap concurrent searches per server process. Delay, grace, search time, sample count, and concurrency settings are in `src/core/bots/config.ts`. Game-specific heuristic weights are in `src/games/do-teen-panch/bot.ts`.

## Scheduling and takeover

A visible room client wakes the server when a bot can act. The browser supplies no action, bot identity, or card. The server selects the actor from the current snapshot, claims a short lease for the session version, and runs the usual validated game transition. PostgreSQL rechecks membership, room expiry, version, control, and delay under the room lock before persisting it. Committed versions invalidate other viewers' snapshots through existing private Realtime channels.

Heartbeats run every ten seconds. After thirty seconds without a human heartbeat, a Medium bot can act for that seat when another human has the room open. The first returning heartbeat restores human control under the same lock. Actions already committed still count. Permanent bot seats consent to continuing. A disconnected human's seat never supplies a vote. If everyone closes the room, no browser wakes the scheduler. Existing room expiry still applies.

Bots are regular occupancy records with separate local seat IDs, no Supabase Auth accounts, and no client-accessible private projections. Only humans can host. Lobby setup, capacity checks, readiness, and action commits serialize on the same room row.

## Run and verify

```sh
npm ci
npm run dev
npm test
npm run bots:bench
npm run bots:bench -- --games=60 --rounds=4 --seed=235 --samples=16 --mix=hard,medium,easy
```

Apply `supabase/migrations/20261219000600_room_bots.sql` through PlayMates' normal database migration workflow before deploying online bot play. The existing database and Realtime setup suffice. The bot system uses no external AI APIs, app connections, additional credentials, service accounts, or third-party setup.

The default benchmark rotates seats through five matchups and completes 100 games of two rounds per matchup. It uses a fixed sample budget and deterministic randomness for reproducible comparisons. Wall-clock timing is measured, while the search deadline is disabled for this deterministic run. To integrate another game, define its observation builder, legal candidate strategies and bot-turn selector, then dispatch its bot turns to its existing validated engine.

### Reference benchmark

Seed 235, eight samples per Hard decision, 100 games and 200 rounds per matchup. Tied winners divide one win credit. A difficulty's rate is its credits divided by its number of seats played.

| Matchup                | Win credit per seat      | Tied games | Mean decision time |
| ---------------------- | ------------------------ | ---------: | -----------------: |
| Easy / Easy / Easy     | Easy 33.3%               |         11 |           0.057 ms |
| Medium / Easy / Easy   | Medium 76.5%, Easy 11.8% |          7 |           0.062 ms |
| Hard / Easy / Easy     | Hard 71.2%, Easy 14.4%   |         13 |            1.09 ms |
| Hard / Medium / Medium | Hard 41.3%, Medium 29.3% |          8 |            1.19 ms |
| Hard / Hard / Hard     | Hard 33.3%               |         12 |            6.49 ms |

Total: 500 games, 1,000 rounds, 10,000 tricks, 51 tied games, and zero rejected actions, deadlocks, invariant failures, or search fallbacks. The largest measured decision was 106.4 ms in the deadline-free benchmark. Hard earned more win credit per seat than Medium in the direct matchup. Medium earned a higher rate against Easy in its separate matchup. These measurements do not establish a universal ranking.
