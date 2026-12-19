import { spawnSync } from 'node:child_process';
const flags = new Map(
  process.argv.slice(2).map((flag) => {
    const at = flag.indexOf('=');
    return [flag.slice(0, at), flag.slice(at + 1)];
  }),
);
function integer(key, value, min, max) {
  const parsed = Number(flags.get(key) ?? value);
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max)
    throw new Error('Invalid ' + key);
  return parsed;
}
const modes = flags
  .get('--mix')
  ?.split(';')
  .map((match) => match.split(',')) ?? [
  ['easy', 'easy', 'easy'],
  ['medium', 'easy', 'easy'],
  ['hard', 'easy', 'easy'],
  ['hard', 'medium', 'medium'],
  ['hard', 'hard', 'hard'],
];
if (
  !modes.every(
    (m) =>
      m.length === 3 && m.every((d) => ['easy', 'medium', 'hard'].includes(d)),
  )
)
  throw new Error('Each --mix entry needs three comma-separated difficulties');
const options = {
  games: integer('--games', 100, 1, 10000),
  rounds: integer('--rounds', 2, 1, 100),
  seed: integer('--seed', 235, 0, 0xffffffff),
  samples: integer('--samples', 8, 1, 500),
  modes,
};
const result = spawnSync(
  process.execPath,
  [
    'node_modules/vitest/vitest.mjs',
    'run',
    'tests/unit/bot-benchmark.test.ts',
    '--reporter=verbose',
    '--disableConsoleIntercept',
  ],
  {
    stdio: 'inherit',
    env: { ...process.env, PLAYMATES_BOT_BENCH: JSON.stringify(options) },
  },
);
process.exitCode = result.status ?? 1;
