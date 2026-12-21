type Stats = {
  played: number;
  won: number;
  net: number;
  biggest: number;
  showdowns: number;
  showdownWins: number;
  folded: number;
  vpip: number;
  pfr: number;
  best: string | null;
  contributed: number;
  awarded: number;
};
const percent = (part: number, total: number) =>
  (total ? Math.round((part * 1000) / total) / 10 : 0) + '%';
export function PokerStatistics({ stats }: { stats: Stats }) {
  return (
    <section aria-label="Poker statistics">
      <h3>Poker</h3>
      <dl>
        <dt>Hands won</dt>
        <dd>
          {stats.won} of {stats.played} ({percent(stats.won, stats.played)})
        </dd>
        <dt>Showdowns won</dt>
        <dd>
          {stats.showdownWins} of {stats.showdowns} (
          {percent(stats.showdownWins, stats.showdowns)})
        </dd>
        <dt>Hands folded</dt>
        <dd>
          {stats.folded} ({percent(stats.folded, stats.played)})
        </dd>
        <dt>Voluntary Pre-Flop contribution (VPIP)</dt>
        <dd>{percent(stats.vpip, stats.played)}</dd>
        <dt>Pre-Flop raise (PFR)</dt>
        <dd>{percent(stats.pfr, stats.played)}</dd>
        <dt>Net playpoints</dt>
        <dd>{stats.net.toLocaleString()}</dd>
        <dt>Biggest hand award</dt>
        <dd>{stats.biggest.toLocaleString()}</dd>
        <dt>Best hand</dt>
        <dd>{stats.best ?? '—'}</dd>
        <dt>Matched playpoints contributed</dt>
        <dd>{stats.contributed.toLocaleString()}</dd>
        <dt>Playpoints awarded</dt>
        <dd>{stats.awarded.toLocaleString()}</dd>
      </dl>
    </section>
  );
}
