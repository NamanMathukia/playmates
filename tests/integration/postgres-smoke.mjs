import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { execFileSync, execFile } from 'node:child_process';
import { promisify } from 'node:util';

const args = ['-X', '-v', 'ON_ERROR_STOP=1', '-A', '-t'];
const query = (sql) =>
  execFileSync('psql', [...args, '-c', sql], { encoding: 'utf8' }).trim();
const run = promisify(execFile);
function file(path) {
  execFileSync('psql', [...args, '-f', path], { stdio: 'inherit' });
}
if (process.env.PGPLAYMATES_SMOKE !== 'disposable')
  throw new Error(
    'Set PGPLAYMATES_SMOKE=disposable for a fresh disposable PostgreSQL cluster.',
  );
const host = '11111111-1111-4111-8111-111111111111',
  a = '22222222-2222-4222-8222-222222222222',
  b = '33333333-3333-4333-8333-333333333333';
file('tests/integration/postgres-fixture.sql');
for (const migration of readdirSync('supabase/migrations').sort()) {
  if (migration.startsWith('20261219000700')) {
    query(
      `insert into auth.users(id,raw_user_meta_data) values ('${host}','{"name":"Host"}'),('${a}','{"name":"Guest A"}'),('${b}','{"name":"Guest A"}')`,
    );
  }
  file('supabase/migrations/' + migration);
}
file('supabase/seed.sql');
assert.equal(query('select count(*) from profiles'), '3');
assert.equal(
  query('select count(distinct lower(username)) from profiles'),
  '3',
);
const create = `select room_create('${host}','multiplayer-test','7K3X9ABC','Smoke test',2,'{"target":5}','${host}',true)`;
assert.equal(JSON.parse(query(create)).code, 'CREATED');
assert.equal(
  JSON.parse(query(create.replace('7K3X9ABC', '7K3X9ABE'))).roomCode,
  '7K3X9ABC',
);
const snapshot = (id) =>
  JSON.parse(query(`select room_snapshot('${id}','7K3X9ABC',true)`));
const admit = (id) => `select room_admit('${id}','7K3X9ABC',true,true)`;
const change = (id, op, target = 'null', ready = 'null') =>
  JSON.parse(
    query(
      `select room_change('${id}','7K3X9ABC','${op}',${target},${ready},true)`,
    ),
  );
assert.equal(snapshot(host).players[0].id, host);
const race = await Promise.all(
  [a, b].map(async (id) => {
    const { stdout } = await run('psql', [...args, '-c', admit(id)]);
    return { id, ...JSON.parse(stdout) };
  }),
);
assert.deepEqual(race.map((result) => result.code).sort(), [
  'JOINED',
  'ROOM_FULL',
]);
const guest = race.find((result) => result.code === 'JOINED').id;
const outsider = guest === a ? b : a;
assert.equal(JSON.parse(query(admit(guest))).code, 'ALREADY_MEMBER');
assert.equal(snapshot(outsider).code, 'ACCESS_DENIED');
assert.equal(change(guest, 'remove', "'" + host + "'").code, 'ACCESS_DENIED');
const start = (revision) =>
  JSON.parse(
    query(
      `select game_commit('${host}','7K3X9ABC','start',${revision},null,0,null,null,null,'{"count":0}','{"count":0}','{"${host}":{"contribution":0},"${guest}":{"contribution":0}}',null,true)`,
    ),
  );
assert.equal(start(1).code, 'NOT_READY');
assert.equal(change(guest, 'ready', 'null', 'true').code, 'OK');
assert.equal(start(2).code, 'OK');
const session = snapshot(guest).session;
const action = `select game_commit('${guest}','7K3X9ABC','action',3,'${session.id}',0,'${guest}','increment','{}','{"count":1,"internal":true}','{"count":1}','{"${host}":{"contribution":0},"${guest}":{"contribution":1}}',null,true)`;
assert.equal(JSON.parse(query(action)).code, 'OK');
assert.equal(JSON.parse(query(action)).code, 'OK');
assert.equal(snapshot(host).session.version, 1);
assert.deepEqual(snapshot(host).session.publicState, { count: 1 });
assert.deepEqual(snapshot(host).session.privateState, { contribution: 0 });
assert.deepEqual(snapshot(guest).session.privateState, { contribution: 1 });
for (const table of [
  'game_private_states',
  'game_public_states',
  'game_server_states',
  'player_sessions',
])
  assert.equal(
    query(`select has_table_privilege('authenticated','${table}','SELECT')`),
    'f',
  );
assert.equal(change(host, 'leave').code, 'OK');
assert.equal(snapshot(guest).hostId, guest);
query(
  "update rooms set expires_at=now()-interval '1 day' where room_code='7K3X9ABC'",
);
assert.equal(JSON.parse(query(admit(guest))).code, 'ROOM_EXPIRED');
console.log(
  'PostgreSQL smoke passed: migrations, admission race, readiness, action replay, projections, RLS, host migration, expiration.',
);

const panch = '7K3X9ABF';
const panchGame = query(
  "select id from public.games where slug='do-teen-panch'",
);
assert.equal(
  query(
    "select min_players || ':' || max_players from public.games where slug='do-teen-panch'",
  ),
  '3:3',
);
assert.equal(
  JSON.parse(
    query(
      `select room_create('${host}','do-teen-panch','${panch}','Panch smoke',2,'{}','77777777-7777-4777-8777-777777777778',false)`,
    ),
  ).code,
  'INVALID_INPUT',
);
query(
  `select room_create('${host}','do-teen-panch','${panch}','Panch smoke',3,'{}','77777777-7777-4777-8777-777777777779',false)`,
);
for (const player of [a, b])
  query(`select room_admit('${player}','${panch}',false,true)`);
const room = query(`select id from rooms where room_code='${panch}'`);
const panchSession = query(
  `insert into game_sessions(room_id,game_id,status) values ('${room}','${panchGame}','active') returning id`,
).split(/\s+/)[0];
query(`update rooms set status='playing' where id='${room}'`);
for (const table of ['game_public_states', 'game_server_states'])
  query(
    `insert into ${table}(session_id,state,version) values ('${panchSession}','{"phase":"play","history":[]}',0)`,
  );
query(
  `update room_players set membership_status='left',left_at=now() where room_id='${room}' and user_id='${b}'`,
);
assert.equal(
  query(
    `select state->>'phase' from game_public_states where session_id='${panchSession}'`,
  ),
  'abandoned',
);
assert.equal(
  query(
    `select result->>'status' from game_results where session_id='${panchSession}'`,
  ),
  'abandoned',
);
console.log(
  'Do Teen Panch: fixed room capacity and atomic abandonment passed.',
);

const botRoomCode = '7K3X9ABG';
const botRoomRequest = '77777777-7777-4777-8777-777777777770';
const botRoomOp = (actor, op, difficulty = 'null', target = 'null') =>
  JSON.parse(
    query(
      `select room_manage_bot('${actor}','${botRoomCode}','${op}',${difficulty},${target})`,
    ),
  ).code;
query(
  `select room_create('${host}','do-teen-panch','${botRoomCode}','Bots smoke',3,'{}','${botRoomRequest}',false)`,
);
assert.equal(botRoomOp(a, 'add_bot', "'hard'"), 'ACCESS_DENIED');
assert.equal(botRoomOp(host, 'add_bot', "'easy'"), 'OK');
assert.equal(botRoomOp(host, 'add_bot', "'hard'"), 'OK');
assert.equal(botRoomOp(host, 'add_bot', "'medium'"), 'ROOM_FULL');
assert.equal(
  JSON.parse(query(`select room_admit('${a}','${botRoomCode}',false,true)`))
    .code,
  'ROOM_FULL',
);
const botSnapshot = () =>
  JSON.parse(query(`select room_snapshot('${host}','${botRoomCode}',false)`));
const initialBots = botSnapshot().players.filter(
  (player) => player.botDifficulty,
);
assert.equal(initialBots.length, 2);
assert.ok(initialBots.every((player) => player.ready && player.id !== host));
assert.equal(
  botRoomOp(host, 'configure_bot', "'medium'", "'" + initialBots[0].id + "'"),
  'OK',
);
assert.equal(
  botRoomOp(host, 'remove_bot', 'null', "'" + initialBots[1].id + "'"),
  'OK',
);
assert.equal(
  JSON.parse(query(`select room_admit('${a}','${botRoomCode}',false,true)`))
    .code,
  'JOINED',
);
query(`select room_change('${a}','${botRoomCode}','ready',null,true,false)`);
const readyBots = botSnapshot();
const realBot = initialBots[0].id;
const initialBotState = JSON.stringify({
  phase: 'play',
  active: realBot,
  history: [],
});
assert.equal(
  JSON.parse(
    query(
      `select game_commit('${host}','${botRoomCode}','start',${readyBots.revision},null,0,null,null,null,'${initialBotState}','${initialBotState}','{}',null,false)`,
    ),
  ).code,
  'OK',
);
assert.equal(
  botRoomOp(host, 'remove_bot', 'null', "'" + realBot + "'"),
  'GAME_STARTED',
);
const botSession = botSnapshot().session.id;
const claimBot = (actor) =>
  query(`select room_claim_bot('${actor}','${botRoomCode}','${botSession}',0)`);
assert.equal(claimBot(b), 'f');
assert.equal(claimBot(host), 't');
assert.equal(claimBot(a), 'f');
function commitBot(actor, next, type = 'play_card') {
  const current = botSnapshot();
  return JSON.parse(
    query(
      `select game_commit_bot('${host}','${actor}','${botRoomCode}',${current.revision},'${botSession}',${current.session.version},gen_random_uuid(),'${type}','{}','${next}','${next}','{}',null,300000,0)`,
    ),
  ).code;
}
const nextBotState = JSON.stringify({ phase: 'play', active: a, history: [] });
assert.equal(commitBot(realBot, nextBotState), 'OK');
assert.equal(botSnapshot().session.version, 1);
assert.equal(commitBot(a, nextBotState), 'CONFLICT');
query(
  `update room_players set last_seen_at=now()-interval '301 seconds' where room_id='${readyBots.id}' and user_id='${a}'`,
);
assert.equal(commitBot(a, nextBotState), 'OK');
query(
  `select room_change('${a}','${botRoomCode}','heartbeat',null,null,false)`,
);
assert.equal(commitBot(a, nextBotState), 'CONFLICT');
assert.equal(
  query(
    `select action_payload->>'botActor' from game_actions where session_id='${botSession}' and state_version=2`,
  ),
  a,
);
console.log(
  'Bots smoke passed: host controls, atomic capacity, decision lease, permanent bot turns, takeover and reconnection.',
);

const identityCreates = await Promise.all(
  ['PanchPlayer', 'panchplayer'].map(async (username, index) => {
    const token = ['a', 'b'][index].repeat(64);
    const sql = `select player_identity_create('${username}','mint',repeat('c',64),'${token}')`;
    const { stdout } = await run('psql', [...args, '-c', sql]);
    return { id: stdout.trim(), token };
  }),
);
assert.equal(identityCreates.filter((result) => result.id).length, 1);
const registered = identityCreates.find((row) => row.id);
assert.equal(
  query(`select count(*) from profiles where lower(username)='panchplayer'`),
  '1',
);
assert.equal(
  query(
    "select player_username_availability(array['PANCHPLAYER','available_name'])",
  ),
  '{panchplayer}',
);
assert.equal(query("select valid_player_username('Bot_1')"), 'f');
assert.equal(query("select valid_player_username('ab')"), 'f');
assert.equal(query("select valid_player_username('valid_123')"), 't');
assert.equal(query("select valid_player_username('bad name')"), 'f');
assert.equal(
  query("select player_recovery_lookup('PANCHPLAYER')->>'id'"),
  registered.id,
);
assert.equal(
  query(
    `select player_identity_recover('${registered.id}',repeat('f',64),repeat('d',64),false)`,
  ),
  'f',
);
for (const elapsed of [1, 30, 180]) {
  query(
    `update player_sessions set renewed_at=now()-interval '${elapsed} days',expires_at=now()+interval '${365 - elapsed} days' where token_hash='${registered.token}'`,
  );
  assert.equal(
    query(
      `select player_session_renew('${registered.token}')>now()+interval '364 days'`,
    ),
    't',
  );
}
assert.equal(
  query(
    `select player_identity_recover('${registered.id}',repeat('c',64),repeat('d',64),true)`,
  ),
  't',
);
assert.equal(
  query(`select player_session_renew('${registered.token}') is null`),
  't',
);
assert.equal(
  query(
    "select player_identity_manage(repeat('d',64),'regenerate',repeat('e',64))",
  ),
  't',
);
assert.equal(
  query(
    `select player_identity_recover('${registered.id}',repeat('c',64),repeat('f',64),false)`,
  ),
  'f',
);
assert.equal(
  query(
    `select player_identity_recover('${registered.id}',repeat('e',64),repeat('f',64),false)`,
  ),
  't',
);
assert.equal(
  query("select player_identity_manage(repeat('d',64),'revoke_others',null)"),
  't',
);
assert.equal(query("select player_session_renew(repeat('f',64)) is null"), 't');
query(
  "update player_sessions set expires_at=now()-interval '1 second' where token_hash=repeat('d',64)",
);
assert.equal(query("select player_session_renew(repeat('d',64)) is null"), 't');
assert.equal(query("select player_identity_rate('smoke',1,3600)"), 't');
assert.equal(query("select player_identity_rate('smoke',1,3600)"), 'f');
console.log(
  'Identity smoke passed: legacy preservation, concurrent registration, availability, rolling renewal, recovery, rotation, revocation, expiry and rate limits.',
);

const sattiCode = '7K3X9ABH';
assert.equal(
  JSON.parse(
    query(
      `select room_create('${host}','satti-atthi','${sattiCode}','Satti smoke',3,'{}',gen_random_uuid(),false)`,
    ),
  ).code,
  'INVALID_INPUT',
);
assert.equal(
  JSON.parse(
    query(
      `select room_create('${host}','satti-atthi','${sattiCode}','Satti smoke',2,'{}',gen_random_uuid(),false)`,
    ),
  ).code,
  'CREATED',
);
const sattiOp = (sql) => JSON.parse(query(sql));
const sattiSnapshot = (actor) =>
  sattiOp(`select room_snapshot('${actor}','${sattiCode}',false)`);
assert.equal(
  sattiOp(
    `select room_manage_bot('${a}','${sattiCode}','add_bot','medium',null)`,
  ).code,
  'ACCESS_DENIED',
);
assert.equal(
  sattiOp(
    `select room_manage_bot('${host}','${sattiCode}','add_bot','medium',null)`,
  ).code,
  'OK',
);
assert.equal(
  sattiOp(`select room_admit('${a}','${sattiCode}',false,true)`).code,
  'ROOM_FULL',
);
const satti = sattiSnapshot(host);
const sattiBot = satti.players.find((p) => p.botDifficulty).id;
assert.equal(satti.capacity, 2);
const sattiStart = sattiOp(
  `select game_commit('${host}','${sattiCode}','start',${satti.revision},null,0,null,null,null,
  '{"stock":["HEARTS_7"]}','{"phase":"trump","active":"${sattiBot}","history":[]}',
  '{"${host}":{"hand":[{"id":0,"card":"CLUBS_A"}]},"${sattiBot}":{"hand":[{"id":0,"card":"SPADES_A"}]}}',null,false)`,
);
assert.equal(sattiStart.code, 'OK');
const playing = sattiSnapshot(host);
assert.equal(playing.session.privateState.hand[0].card, 'CLUBS_A');
assert.ok(!JSON.stringify(playing).includes('SPADES_A'));
assert.ok(!JSON.stringify(playing).includes('HEARTS_7'));
assert.equal(sattiSnapshot(a).code, 'ACCESS_DENIED');
assert.equal(
  query(
    `select room_claim_bot('${host}','${sattiCode}','${playing.session.id}',0)`,
  ),
  't',
);
const commitSatti = () =>
  sattiOp(`select game_commit_bot('${host}','${sattiBot}','${sattiCode}',${playing.revision},
  '${playing.session.id}',0,gen_random_uuid(),'select_trump','{"type":"select_trump","suit":"clubs"}',
  '{}','{"phase":"play","active":"${sattiBot}","history":[]}', '{}',null,300000,0)`)
    .code;
assert.equal(commitSatti(), 'OK');
assert.equal(commitSatti(), 'CONFLICT');
assert.equal(sattiSnapshot(host).session.version, 1);
assert.equal(sattiSnapshot(host).session.publicState.phase, 'play');

const sattiHumanCode = '7K3X9ABJ';
assert.equal(
  sattiOp(
    `select room_create('${b}','satti-atthi','${sattiHumanCode}','Satti humans',2,'{}',gen_random_uuid(),false)`,
  ).code,
  'CREATED',
);
assert.equal(
  sattiOp(`select room_admit('${a}','${sattiHumanCode}',false,true)`).code,
  'JOINED',
);
assert.equal(
  sattiOp(`select room_admit('${host}','${sattiHumanCode}',false,true)`).code,
  'ROOM_FULL',
);
assert.equal(
  sattiOp(`select room_admit('${a}','${sattiHumanCode}',false,true)`).code,
  'ALREADY_MEMBER',
);
console.log(
  'Satti Atthi smoke passed: two-seat capacity, human and bot admission, private snapshot boundaries, bot versioning and reconnection.',
);

const mendikotCode = '7K3X9ABK';
const newHuman = query(
  "select player_identity_create('MendikotGuest','mint',repeat('1',64),repeat('2',64))",
);
const m = (sql) => JSON.parse(query(sql));
const mSnap = (actor) =>
  m(`select room_snapshot('${actor}','${mendikotCode}',false)`);
assert.equal(
  m(
    `select room_create('${host}','mendikot','${mendikotCode}','Mendikot smoke',4,'{"mode":"cut"}',gen_random_uuid(),false)`,
  ).code,
  'CREATED',
);
for (const actor of [a, b])
  assert.equal(
    m(`select room_admit('${actor}','${mendikotCode}',false,true)`).code,
    'JOINED',
  );
assert.equal(
  m(`select room_mendikot_seat('${newHuman}','${mendikotCode}',4)`).code,
  'ACCESS_DENIED',
);
const raceForSeat = await Promise.all(
  [a, b].map(async (actor) => {
    const { stdout } = await run('psql', [
      ...args,
      '-c',
      `select room_mendikot_seat('${actor}','${mendikotCode}',4)`,
    ]);
    return JSON.parse(stdout).code;
  }),
);
assert.deepEqual(raceForSeat.sort(), ['CONFLICT', 'OK']);
assert.equal(
  m(`select room_admit('${registered.id}','${mendikotCode}',false,true)`).code,
  'JOINED',
);
for (const actor of [a, b, registered.id])
  m(`select room_change('${actor}','${mendikotCode}','ready',null,true,false)`);
const mendikotLobby = mSnap(host);
assert.deepEqual(
  mendikotLobby.players.map((p) => p.seat),
  [1, 2, 3, 4],
);
const mendikotStart =
  m(`select game_commit('${host}','${mendikotCode}','start',${mendikotLobby.revision},null,0,null,null,null,
  '{"phase":"play","votes":[]}', '{"phase":"play","active":"${host}","votes":[]}',
  '{"${host}":{"hand":["private-host"]},"${a}":{"hand":["private-guest"]}}',null,false)`);
assert.equal(mendikotStart.code, 'OK');
const ms = mSnap(host);
assert.equal(ms.session.privateState.hand[0], 'private-host');
assert.ok(!JSON.stringify(ms).includes('private-guest'));
assert.equal(
  m(`select room_admit('${newHuman}','${mendikotCode}',false,true)`).code,
  'GAME_STARTED',
);
assert.equal(
  m(`select room_admit('${a}','${mendikotCode}',false,true)`).code,
  'ALREADY_MEMBER',
);
const mendikotSession = ms.session.id;
const voteProjection = JSON.stringify({
  phase: 'vote',
  active: host,
  votes: [a],
  teams: [{ kot: 0 }, { kot: 2 }],
  history: [{ round: 1 }],
});
assert.equal(
  m(`select game_commit('${host}','${mendikotCode}','action',${ms.revision},'${mendikotSession}',0,gen_random_uuid(),'play_card','{}',
  '${voteProjection}', '${voteProjection}', '{}', null,false)`).code,
  'OK',
);
const seatA = mSnap(host).players.find((p) => p.id === a).seat;
const seatB = mSnap(host).players.find((p) => p.id === b).seat;
assert.equal(
  m(`select room_change('${a}','${mendikotCode}','leave',null,null,false)`)
    .code,
  'OK',
);
assert.equal(mSnap(a).code, 'ACCESS_DENIED');
assert.deepEqual(mSnap(host).session.publicState.votes, []);
assert.deepEqual(
  m(`select room_admit('${newHuman}','${mendikotCode}',false,true)`),
  { code: 'JOINED', status: 'playing' },
);
assert.equal(mSnap(host).players.find((p) => p.id === newHuman).seat, seatA);
assert.equal(
  m(`select room_admit('${a}','${mendikotCode}',false,true)`).code,
  'ROOM_FULL',
);
assert.equal(
  m(`select room_change('${b}','${mendikotCode}','leave',null,null,false)`)
    .code,
  'OK',
);
assert.equal(
  m(
    `select room_manage_bot('${host}','${mendikotCode}','add_bot','medium',null)`,
  ).code,
  'OK',
);
const replenished = mSnap(host);
const mendikotBot = replenished.players.find((p) => p.botDifficulty);
assert.equal(mendikotBot.seat, seatB);
assert.equal(replenished.session.id, mendikotSession);
assert.equal(replenished.session.publicState.teams[1].kot, 2);
assert.equal(replenished.session.publicState.history[0].round, 1);
assert.equal(
  m(`select game_commit_bot('${host}','${mendikotBot.id}','${mendikotCode}',${replenished.revision},'${mendikotSession}',${replenished.session.version},
  gen_random_uuid(),'continue_round','{"type":"continue_round"}','${voteProjection}','${voteProjection}','{}',null,300000,0)`)
    .code,
  'OK',
);
console.log(
  'Mendikot smoke passed: seat claim race, private state, reconnect, human and bot replacement, same session and preserved Kot.',
);

const bluffCode = '7K3X9ABL';
const bl = (sql) => JSON.parse(query(sql));
const blSnap = (id) => bl(`select room_snapshot('${id}','${bluffCode}',false)`);
assert.equal(
  bl(
    `select room_create('${host}','bluff','${bluffCode}','Bluff smoke',3,'{"decks":4}',gen_random_uuid(),false)`,
  ).code,
  'CREATED',
);
assert.equal(
  bl(`select room_admit('${a}','${bluffCode}',false,true)`).code,
  'JOINED',
);
assert.equal(
  bl(`select room_change('${a}','${bluffCode}','ready',null,true,false)`).code,
  'OK',
);
assert.equal(
  bl(`select room_manage_bot('${host}','${bluffCode}','add_bot','medium',null)`)
    .code,
  'OK',
);
const bluffLobby = blSnap(host);
const bluffBot = bluffLobby.players.find((p) => p.botDifficulty);
const bluffEngine = JSON.stringify({
  phase: 'play',
  controllers: [host, a, bluffBot.id],
  credit: [host, a, bluffBot.id],
  votes: [],
  ranking: [],
  hands: [['host hand'], ['guest hand'], ['bot hand']],
  matches: [],
});
const bluffPublic = JSON.stringify({
  phase: 'play',
  active: bluffBot.id,
  votes: [],
});
assert.equal(
  bl(`select game_commit('${host}','${bluffCode}','start',${bluffLobby.revision},null,0,null,null,null,
  '${bluffEngine}','${bluffPublic}','{"${host}":{"hand":["host hand"]},"${a}":{"hand":["guest hand"]}}',null,false)`)
    .code,
  'OK',
);
const blBefore = blSnap(host);
const blSession = blBefore.session.id;
assert.ok(!JSON.stringify(blBefore).includes('bot hand'));
assert.ok(!JSON.stringify(blBefore).includes('guest hand'));
assert.equal(
  bl(`select room_admit('${b}','${bluffCode}',false,true)`).code,
  'GAME_STARTED',
);
assert.equal(
  bl(
    `select room_bluff_authorize('${a}','${bluffCode}','${bluffBot.id}','PanchPlayer')`,
  ).code,
  'ACCESS_DENIED',
);
assert.equal(
  bl(
    `select room_bluff_authorize('${host}','${bluffCode}','${a}','PanchPlayer')`,
  ).code,
  'CONFLICT',
);
assert.equal(
  bl(
    `select room_bluff_authorize('${host}','${bluffCode}','${bluffBot.id}','PanchPlayer')`,
  ).code,
  'OK',
);
assert.equal(
  bl(`select room_admit('${b}','${bluffCode}',false,true)`).code,
  'GAME_STARTED',
);
assert.equal(
  bl(`select room_admit('${registered.id}','${bluffCode}',false,true)`).code,
  'JOINED',
);
const blReplacement = blSnap(registered.id);
assert.equal(blReplacement.session.id, blSession);
assert.equal(blReplacement.session.publicState.active, registered.id);
assert.equal(blReplacement.session.privateState.hand[0], 'bot hand');
assert.equal(
  blReplacement.players.find((p) => p.id === registered.id).seat,
  bluffBot.seat,
);
assert.equal(blReplacement.session.version, blBefore.session.version + 1);
assert.equal(
  bl(`select game_commit_bot('${host}','${bluffBot.id}','${bluffCode}',${blBefore.revision},'${blSession}',${blBefore.session.version},
  gen_random_uuid(),'pass','{}','{}','{}','{}',null,300000,0)`).code,
  'CONFLICT',
);
assert.equal(
  bl(`select room_change('${a}','${bluffCode}','leave',null,null,false)`).code,
  'OK',
);
assert.equal(blSnap(a).code, 'ACCESS_DENIED');
const blAfter = blSnap(host);
assert.ok(blAfter.players.some((p) => p.botDifficulty && p.seat === 2));
assert.equal(
  query(
    `select state->'credit'->1 from game_server_states where session_id='${blSession}'`,
  ),
  'null',
);
const blScores = JSON.stringify({
  phase: 'vote',
  active: host,
  votes: [],
  matches: [
    {
      seats: [
        { controller: host, place: 1 },
        { controller: null, place: 2 },
        { controller: null, place: 3 },
      ],
    },
  ],
});
const blReceipt = query('select gen_random_uuid()');
const blCommit = () =>
  bl(`select game_commit('${host}','${bluffCode}','action',${blAfter.revision},'${blSession}',${blAfter.session.version},'${blReceipt}','pass',
  '{}','${blScores}','${blScores}','{}',null,false)`);
assert.equal(blCommit().code, 'OK');
assert.equal(blCommit().code, 'OK');
assert.equal(
  query(`select count(*) from bluff_matches where session_id='${blSession}'`),
  '1',
);
assert.equal(query(`select player_match_summary('${host}')->>'won'`), '1');
assert.equal(
  query(`select player_match_summary('${registered.id}')->>'played'`),
  '0',
);
assert.equal(
  query(
    "select has_table_privilege('authenticated','public.bluff_matches','select')",
  ),
  'f',
);
const largeBluffHost = query(
  "select player_identity_create('LargeBluffHost','mint',repeat('5',64),repeat('6',64))",
);
assert.equal(
  bl(
    `select room_create('${largeBluffHost}','bluff','7K3X9ABM','Large Bluff',12,'{"decks":4}',gen_random_uuid(),false)`,
  ).code,
  'CREATED',
);
console.log(
  'Bluff smoke passed: private hands, authorized replacement, stale bot rejection, leave coverage, idempotent statistics and 12-seat capacity.',
);

const mangooseCode = '7K3X9ABN';
const mgHost = query(
  "select player_identity_create('MangooseHost','mint',repeat('3',64),repeat('4',64))",
);
const mg = (sql) => JSON.parse(query(sql));
const mgSnap = (id) =>
  mg(`select room_snapshot('${id}','${mangooseCode}',false)`);
assert.equal(
  mg(
    `select room_create('${mgHost}','mangoose','${mangooseCode}','Mangoose smoke',3,'{}',gen_random_uuid(),false)`,
  ).code,
  'CREATED',
);
assert.equal(
  mg(`select room_admit('${a}','${mangooseCode}',false,true)`).code,
  'JOINED',
);
assert.equal(
  mg(`select room_change('${a}','${mangooseCode}','ready',null,true,false)`)
    .code,
  'OK',
);
assert.equal(
  mg(
    `select room_manage_bot('${mgHost}','${mangooseCode}','add_bot','medium',null)`,
  ).code,
  'OK',
);
const mgLobby = mgSnap(mgHost);
const mgBot = mgLobby.players.find((p) => p.botDifficulty);
const mgWindow = { id: 11, seat: 0 };
const mgBoard = { phase: 'play', active: a, window: mgWindow, votes: [] };
const mgEngine = {
  ...mgBoard,
  controllers: [mgHost, a, mgBot.id],
  credit: [mgHost, a, mgBot.id],
  hidden: [['secret-host'], ['secret-guest'], ['secret-bot']],
  played: [[], [], []],
  payments: [null, null, { cards: ['private-message'] }],
  rounds: [],
};
assert.equal(
  mg(`select game_commit('${mgHost}','${mangooseCode}','start',${mgLobby.revision},null,0,null,null,null,
  '${JSON.stringify(mgEngine)}','${JSON.stringify(mgBoard)}','{"${mgHost}":{"hiddenCount":1},"${a}":{"hiddenCount":1}}',null,false)`)
    .code,
  'OK',
);
const mgStart = mgSnap(mgHost);
const mgSession = mgStart.session.id;
assert.ok(!JSON.stringify(mgStart).includes('secret-guest'));
assert.ok(!JSON.stringify(mgStart).includes('private-message'));
assert.equal(
  mg(`select room_admit('${b}','${mangooseCode}',false,true)`).code,
  'GAME_STARTED',
);
const mgAfterCall = { ...mgEngine, window: null };
const raceMangoose = await Promise.all(
  [0, 1].map(async () => {
    const { stdout } = await run('psql', [
      ...args,
      '-c',
      `select game_commit_bot('${mgHost}','${mgBot.id}','${mangooseCode}',${mgStart.revision},
    '${mgSession}',0,gen_random_uuid(),'call_mangoose','{"type":"call_mangoose","window":11}',
    '${JSON.stringify(mgAfterCall)}','${JSON.stringify({ ...mgBoard, window: null })}','{}',null,300000,0)`,
    ]);
    return JSON.parse(stdout).code;
  }),
);
assert.deepEqual(raceMangoose.sort(), ['CONFLICT', 'OK']);
assert.equal(mgSnap(mgHost).session.version, 1);
assert.equal(
  mg(
    `select room_bluff_authorize('${mgHost}','${mangooseCode}','${mgBot.id}','PanchPlayer')`,
  ).code,
  'OK',
);
assert.equal(
  mg(`select room_admit('${registered.id}','${mangooseCode}',false,true)`).code,
  'JOINED',
);
const mgNew = mgSnap(registered.id);
assert.equal(mgNew.session.id, mgSession);
assert.equal(
  mgNew.players.find((p) => p.id === registered.id).seat,
  mgBot.seat,
);
assert.deepEqual(mgNew.session.privateState, {
  id: registered.id,
  seat: 2,
  hiddenCount: 1,
  playedCount: 0,
  payment: null,
});
assert.ok(!JSON.stringify(mgNew).includes('secret-bot'));
assert.equal(
  query(
    `select state->'payments'->2 from game_server_states where session_id='${mgSession}'`,
  ),
  'null',
);
const mgFinish = {
  phase: 'vote',
  rounds: [
    {
      round: 1,
      winners: [0, 1],
      seats: [{ controller: mgHost }, { controller: a }, { controller: null }],
    },
  ],
};
const winsBefore = Number(
  query(`select player_match_summary('${mgHost}')->>'won'`),
);
const mgReceipt = query('select gen_random_uuid()');
const mgCommit = () =>
  mg(`select game_commit('${mgHost}','${mangooseCode}','action',${mgNew.revision},'${mgSession}',${mgNew.session.version},
  '${mgReceipt}','place_central','{}','${JSON.stringify(mgFinish)}','{"phase":"vote","votes":[]}','{}',null,false)`);
assert.equal(mgCommit().code, 'OK');
assert.equal(mgCommit().code, 'OK');
assert.equal(
  query(`select count(*) from mangoose_rounds where session_id='${mgSession}'`),
  '1',
);
assert.equal(
  Number(query(`select player_match_summary('${mgHost}')->>'won'`)),
  winsBefore + 1,
);
assert.equal(
  query(
    "select has_table_privilege('authenticated','public.mangoose_rounds','select')",
  ),
  'f',
);
console.log(
  'Mangoose smoke passed: hidden state, out-of-turn bot call race, seat replacement, and idempotent joint-win persistence.',
);

const selectionCode = '7K3X9ABP';
const selectSnap = (id) =>
  bl(`select room_snapshot('${id}','${selectionCode}',false)`);
assert.equal(
  bl(
    `select room_create('${b}','bluff','${selectionCode}','Challenge smoke',2,'{"decks":1}',gen_random_uuid(),false)`,
  ).code,
  'CREATED',
);
assert.equal(
  bl(
    `select room_manage_bot('${b}','${selectionCode}','add_bot','medium',null)`,
  ).code,
  'OK',
);
const selectionLobby = selectSnap(b);
const challengerBot = selectionLobby.players.find((p) => p.botDifficulty);
const [challengeId, tokenFirst, tokenSecond] = Array.from({ length: 3 }, () =>
  query('select gen_random_uuid()'),
);
const challengePublic = {
  phase: 'challenge_select',
  active: challengerBot.id,
  challenge: { id: challengeId, challenger: 1 },
  votes: [],
};
const challengeServer = {
  ...challengePublic,
  controllers: [b, challengerBot.id],
  credit: [b, challengerBot.id],
  ranking: [],
  hands: [[], []],
  challenge: {
    id: challengeId,
    challenger: 1,
    options: [
      { token: tokenSecond, cardId: 'protected-queen' },
      { token: tokenFirst, cardId: 'protected-ace' },
    ],
  },
};
assert.equal(
  bl(`select game_commit('${b}','${selectionCode}','start',${selectionLobby.revision},null,0,null,null,null,
  '${JSON.stringify(challengeServer)}','${JSON.stringify(challengePublic)}','{}',null,false)`)
    .code,
  'OK',
);
const selecting = selectSnap(b);
assert.ok(!JSON.stringify(selecting).includes(tokenFirst));
assert.ok(!JSON.stringify(selecting).includes('protected-ace'));
assert.equal(
  bl(`select game_commit_bot('${b}','${challengerBot.id}','${selectionCode}',${selecting.revision},'${selecting.session.id}',0,
  gen_random_uuid(),'pass','{}','{}','{}','{}',null,300000,0)`).code,
  'INVALID_ACTION',
);
assert.equal(
  bl(`select game_commit_bot('${b}','${challengerBot.id}','${selectionCode}',${selecting.revision},'${selecting.session.id}',0,
  gen_random_uuid(),'select_challenge_card','{}','${JSON.stringify(challengeServer)}','${JSON.stringify(challengePublic)}','{}',null,300000,0)`)
    .code,
  'OK',
);
assert.equal(
  bl(
    `select room_bluff_authorize('${b}','${selectionCode}','${challengerBot.id}','PanchPlayer')`,
  ).code,
  'OK',
);
assert.equal(
  bl(`select room_admit('${registered.id}','${selectionCode}',false,true)`)
    .code,
  'JOINED',
);
const replacementSelection = selectSnap(registered.id);
assert.equal(
  replacementSelection.session.publicState.challenge.id,
  challengeId,
);
assert.deepEqual(replacementSelection.session.privateState.challengeTokens, [
  tokenSecond,
  tokenFirst,
]);
assert.ok(!JSON.stringify(replacementSelection).includes('protected-queen'));
assert.ok(!JSON.stringify(selectSnap(b)).includes(tokenFirst));
assert.equal(replacementSelection.session.publicState.active, registered.id);
assert.equal(
  bl(`select game_commit_bot('${b}','${challengerBot.id}','${selectionCode}',${selecting.revision},'${selecting.session.id}',0,
  gen_random_uuid(),'select_challenge_card','{}','{}','{}','{}',null,300000,0)`)
    .code,
  'CONFLICT',
);
console.log(
  'Bluff selection smoke passed: bot phase authorization, replacement token privacy and order, and stale bot rejection.',
);

const rummyCode = '7K3X9ABR';
const rummyHost = query(
  "select player_identity_create('RummyHost','mint',repeat('7',64),repeat('8',64))",
);
const ru = (sql) => JSON.parse(query(sql));
const ruSnap = (id) => ru(`select room_snapshot('${id}','${rummyCode}',false)`);
assert.equal(
  ru(
    `select room_create('${rummyHost}','rummy','${rummyCode}','Rummy smoke',2,'{"rounds":3,"seconds":30}',gen_random_uuid(),false)`,
  ).code,
  'CREATED',
);
assert.equal(
  ru(
    `select room_manage_bot('${rummyHost}','${rummyCode}','add_bot','medium',null)`,
  ).code,
  'OK',
);
const ruLobby = ruSnap(rummyHost);
const ruBot = ruLobby.players.find((p) => p.botDifficulty);
const ruView = {
  phase: 'draw',
  active: ruBot.id,
  votes: [],
  deadline: Date.now() + 30000,
};
const ruPrivate = {
  ...ruView,
  controllers: [rummyHost, ruBot.id],
  credit: [rummyHost, ruBot.id],
  activeSeat: 1,
  wild: '2',
  settings: { rounds: 3, seconds: 30 },
  hands: [['host-card'], ['bot-card']],
  closed: ['hidden-stock'],
  statuses: ['active', 'active'],
  submitted: [null, null],
  protectedId: null,
};
assert.equal(
  ru(`select game_commit('${rummyHost}','${rummyCode}','start',${ruLobby.revision},null,0,null,null,null,
  '${JSON.stringify(ruPrivate)}','${JSON.stringify(ruView)}','{"${rummyHost}":{"hand":["host-card"]}}',null,false)`)
    .code,
  'OK',
);
const ruStart = ruSnap(rummyHost);
assert.ok(!JSON.stringify(ruStart).includes('hidden-stock'));
assert.ok(!JSON.stringify(ruStart).includes('bot-card'));
const ruDrawn = { ...ruPrivate, phase: 'discard', protectedId: 'open-draw' };
const ruReceipt = query('select gen_random_uuid()');
const ruBotDraw = () =>
  ru(`select game_commit_bot('${rummyHost}','${ruBot.id}','${rummyCode}',${ruStart.revision},'${ruStart.session.id}',0,
  '${ruReceipt}','draw','{"type":"draw","source":"open"}','${JSON.stringify(ruDrawn)}','${JSON.stringify({ ...ruView, phase: 'discard' })}','{}',null,300000,0)`);
const ruResults = await Promise.all(
  [0, 1].map(async () => {
    const { stdout } = await run('psql', [
      ...args,
      '-c',
      `select game_commit_bot('${rummyHost}','${ruBot.id}','${rummyCode}',${ruStart.revision},'${ruStart.session.id}',0,
  '${ruReceipt}','draw','{"type":"draw","source":"open"}','${JSON.stringify(ruDrawn)}','${JSON.stringify({ ...ruView, phase: 'discard' })}','{}',null,300000,0)`,
    ]);
    return JSON.parse(stdout).code;
  }),
);
assert.deepEqual(ruResults.sort(), ['CONFLICT', 'OK']);
assert.equal(ruBotDraw().code, 'CONFLICT');
assert.equal(
  ru(
    `select room_bluff_authorize('${rummyHost}','${rummyCode}','${ruBot.id}','PanchPlayer')`,
  ).code,
  'OK',
);
assert.equal(
  ru(`select room_admit('${registered.id}','${rummyCode}',false,true)`).code,
  'JOINED',
);
const ruReplacement = ruSnap(registered.id);
assert.equal(ruReplacement.session.publicState.phase, 'discard');
assert.equal(ruReplacement.session.privateState.protectedId, 'open-draw');
assert.deepEqual(ruReplacement.session.privateState.hand, ['bot-card']);
assert.equal(ruReplacement.session.publicState.active, registered.id);
assert.equal(ruReplacement.session.id, ruStart.session.id);
assert.equal(
  ru(`select room_admit('${a}','${rummyCode}',false,true)`).code,
  'GAME_STARTED',
);
const ruFinal = {
  status: 'complete',
  winners: [rummyHost],
  history: [{ round: 1, scores: [{ id: rummyHost, penalty: 0 }] }],
  credit: [rummyHost, null],
  totals: [0, 40],
  stats: [
    {
      rounds: 1,
      roundWins: 1,
      penalty: 0,
      valid: 1,
      invalid: 0,
      first: 0,
      middle: 0,
    },
    {},
  ],
};
const ruFinalReceipt = query('select gen_random_uuid()');
const ruFinish = () =>
  ru(`select game_commit('${rummyHost}','${rummyCode}','action',${ruReplacement.revision},
  '${ruReplacement.session.id}',${ruReplacement.session.version},'${ruFinalReceipt}','declare','{}',
  '{"phase":"complete"}','{"phase":"complete"}','{}','${JSON.stringify(ruFinal)}',false)`);
assert.equal(ruFinish().code, 'OK');
assert.equal(ruFinish().code, 'OK');
assert.equal(
  query(
    `select count(*) from game_results where session_id='${ruReplacement.session.id}'`,
  ),
  '1',
);
assert.equal(
  query(`select rummy_profile_summary('${rummyHost}')->>'wins'`),
  '1',
);
assert.equal(
  query(`select rummy_profile_summary('${registered.id}')->>'matches'`),
  '0',
);
console.log(
  'Rummy smoke passed: private snapshots, bot draw race, authorized mid-turn replacement, and idempotent personal statistics.',
);

const tpCode = '7K3X9ABT';
const tp = (sql) => JSON.parse(query(sql));
const tpSnap = (id) => tp(`select room_snapshot('${id}','${tpCode}',false)`);
assert.equal(
  tp(
    `select room_create('${rummyHost}','teen-patti','${tpCode}','Teen Patti smoke',3,'{"rounds":5,"points":10000,"strategy":0,"mode":0,"pool":4095}',gen_random_uuid(),false)`,
  ).code,
  'CREATED',
);
for (let i = 0; i < 2; i++) {
  assert.equal(
    tp(
      `select room_manage_bot('${rummyHost}','${tpCode}','add_bot','easy',null)`,
    ).code,
    'OK',
  );
}
const tpLobby = tpSnap(rummyHost);
const tpBot = tpLobby.players[1];
const tpControllers = tpLobby.players.map((p) => p.id);
const tpPublic = {
  phase: 'play',
  active: tpBot.id,
  controllers: tpControllers,
  ownership: [],
  round: 1,
  cfg: { rounds: 5 },
};
const tpServer = { ...tpPublic, hidden: 'secret' };
const tpJson = (value) => "'" + JSON.stringify(value) + "'::jsonb";
assert.equal(
  tp(`select game_commit('${rummyHost}','${tpCode}','start',${tpLobby.revision},null,0,null,null,null,
  ${tpJson(tpServer)},${tpJson(tpPublic)},'{}',null,false)`).code,
  'OK',
);
const tpStart = tpSnap(rummyHost);
assert.equal(
  tp(
    `select room_bluff_authorize('${rummyHost}','${tpCode}','${tpBot.id}','PanchPlayer')`,
  ).code,
  'OK',
);
assert.equal(
  tp(`select room_admit('${registered.id}','${tpCode}',false,true)`).code,
  'WAITING_FOR_ROUND',
);
assert.equal(tpSnap(registered.id).code, 'ACCESS_DENIED');
const tpNext = { ...tpPublic, phase: 'announcement', active: null, round: 2 };
assert.equal(
  tp(`select game_commit('${rummyHost}','${tpCode}','action',${tpStart.revision},'${tpStart.session.id}',0,
  gen_random_uuid(),'tick','{"type":"tick"}',${tpJson({ ...tpNext, hidden: null })},${tpJson(tpNext)},'{}',null,false)`)
    .code,
  'OK',
);
const tpJoined = tpSnap(registered.id);
assert.equal(tpJoined.players.length, 3);
assert.equal(tpJoined.session.publicState.controllers[1], registered.id);
assert.equal(tpJoined.session.publicState.ownership[0].round, 2);
assert.equal(tpJoined.session.version, 2);
assert.ok(!JSON.stringify(tpJoined).includes('secret'));
console.log(
  'Teen Patti room, bots, waiting seat, and atomic boundary replacement passed.',
);

const pokerCode = '5P9K7X2C';
const pk = (statement) => JSON.parse(query(statement));
const pkSnap = (id) => pk(`select room_snapshot('${id}','${pokerCode}',false)`);
const pkJson = (obj) => "'" + JSON.stringify(obj) + "'::jsonb";
assert.equal(
  pk(`select room_create('${rummyHost}','poker','${pokerCode}','Poker smoke',2,
  '{"points":1000,"small":5,"big":10,"bots":true,"spectators":true,"refill":true}',gen_random_uuid(),false)`)
    .code,
  'CREATED',
);
assert.equal(
  pk(
    `select room_manage_bot('${rummyHost}','${pokerCode}','add_bot','medium',null)`,
  ).code,
  'OK',
);
assert.equal(
  pk(`select room_watch_poker('${registered.id}','${pokerCode}')`).code,
  'JOINED',
);
const pkLobby = pkSnap(rummyHost);
const pkBot = pkLobby.players[1];
const pkPub = {
  phase: 'preflop',
  active: pkBot.id,
  number: 1,
  board: [],
  history: [],
};
assert.equal(
  pk(`select game_commit('${rummyHost}','${pokerCode}','start',${pkLobby.revision},null,0,null,null,null,
  ${pkJson({ ...pkPub, deck: ['hidden deck'] })},${pkJson(pkPub)},${pkJson({ [rummyHost]: { hole: ['private host cards'] } })},null,false)`)
    .code,
  'OK',
);
const pkStart = pkSnap(rummyHost);
const pkWatch = pkSnap(registered.id);
assert.equal(pkWatch.spectator, true);
assert.equal(pkWatch.players.length, 2);
assert.equal(pkWatch.session.privateState, null);
assert.ok(!JSON.stringify(pkWatch).includes('private host cards'));
assert.equal(
  pk(`select game_commit('${registered.id}','${pokerCode}','action',${pkStart.revision},
  '${pkStart.session.id}',0,gen_random_uuid(),'fold','{}','{}','{}','{}',null,false)`)
    .code,
  'ACCESS_DENIED',
);
assert.equal(
  pk(
    `select room_bluff_authorize('${rummyHost}','${pokerCode}','${pkBot.id}','PanchPlayer')`,
  ).code,
  'OK',
);
assert.equal(
  pk(`select room_admit('${registered.id}','${pokerCode}',false,true)`).code,
  'WAITING_FOR_ROUND',
);
const pkResult = {
  number: 1,
  showdown: false,
  players: [
    {
      id: rummyHost,
      won: 10,
      net: 5,
      contributed: 5,
      folded: false,
      vpip: false,
      pfr: false,
      strength: null,
      category: null,
    },
  ],
};
const pkEnd = { ...pkPub, phase: 'result', active: null, history: [pkResult] };
const settlePoker = `select game_commit('${rummyHost}','${pokerCode}','action',${pkStart.revision},
  '${pkStart.session.id}',0,'11111111-1111-4111-8111-111111111111','fold','{"type":"fold"}',${pkJson(pkEnd)},${pkJson(pkEnd)},'{}',null,false)`;
assert.equal(pk(settlePoker).code, 'OK');
assert.equal(pk(settlePoker).code, 'OK');
const pkJoined = pkSnap(registered.id);
assert.equal(pkJoined.spectator, false);
assert.equal(pkJoined.players[1].id, registered.id);
assert.equal(pkJoined.players[1].inheritsStack, true);
assert.equal(pkJoined.session.privateState, null);
assert.equal(pk(`select poker_profile_summary('${rummyHost}')`).won, 1);
assert.equal(pk(`select poker_profile_summary('${rummyHost}')`).net, 5);
assert.equal(pk(`select poker_profile_summary('${registered.id}')`).played, 0);
assert.equal(
  pk(`select poker_room_history('${registered.id}','${pokerCode}',null)`)
    .length,
  1,
);
console.log(
  'Poker smoke passed: authenticated spectators, private cards, replay-safe stats, and safe boundary replacement.',
);

const socialCode = '6FRNDS2A';
const social = (actor, op, peer = null, username = null, code = null) =>
  JSON.parse(
    query(
      `set role service_role; select friend_command('${actor}','${op}',${peer ? "'" + peer + "'" : 'null'},${username ? "'" + username + "'" : 'null'},${code ? "'" + code + "'" : 'null'},false)`,
    )
      .split('\n')
      .at(-1),
  );
const socialSnapshot = (actor) =>
  JSON.parse(
    query(`set role service_role; select friend_snapshot('${actor}')`)
      .split('\n')
      .at(-1),
  );
const socialUsername = query(`select username from profiles where id='${b}'`);
assert.equal(social(a, 'request', null, socialUsername).code, 'OK');
assert.equal(social(a, 'request', null, socialUsername).code, 'OK');
assert.equal(socialSnapshot(b).people.filter((p) => p.id === a).length, 1);
assert.equal(
  socialSnapshot(b).people.find((p) => p.id === a).status,
  'received',
);
assert.equal(social(a, 'accept', b).code, 'ACCESS_DENIED');
assert.equal(social(b, 'accept', a).code, 'OK');
assert.equal(socialSnapshot(a).people.find((p) => p.id === b).status, 'friend');
assert.equal(
  JSON.parse(
    query(
      `select room_create('${a}','rummy','${socialCode}','Friends smoke',2,'{"rounds":1,"seconds":30}',gen_random_uuid(),false)`,
    ),
  ).code,
  'CREATED',
);
assert.equal(social(a, 'invite', host, null, socialCode).code, 'ACCESS_DENIED');
assert.equal(social(a, 'invite', b, null, socialCode).code, 'OK');
assert.equal(social(a, 'invite', b, null, socialCode).code, 'OK');
const socialInvites = socialSnapshot(b).invites;
assert.equal(socialInvites.length, 1);
assert.equal(
  social(a, 'join_invite', socialInvites[0].id).code,
  'INVALID_INVITE',
);
const invited = social(b, 'join_invite', socialInvites[0].id);
assert.equal(invited.code, 'JOINED');
assert.equal(invited.roomCode, socialCode);
assert.equal(socialSnapshot(b).invites.length, 0);
assert.equal(social(b, 'remove', a).code, 'OK');
assert.equal(
  socialSnapshot(a).people.some((p) => p.id === b),
  false,
);
console.log(
  'Friends smoke passed: request consent, private invites, duplicate protection, and normal room admission.',
);

const passwordToken = 'd'.repeat(64);
const passwordHash = 'scrypt-v1:' + 'a'.repeat(32) + ':' + 'b'.repeat(64);
const nextPasswordHash = 'scrypt-v1:' + 'c'.repeat(32) + ':' + 'e'.repeat(64);
const passwordPlayer = query(
  `select player_identity_create('PasswordSmoke','violet','${passwordHash}','${passwordToken}')`,
);
assert.ok(passwordPlayer);
assert.equal(
  query(
    `select player_identity_recover('${passwordPlayer}','${passwordHash}','${'f'.repeat(64)}',false)`,
  ),
  't',
);
assert.equal(
  query(
    `select player_change_password('${passwordToken}','${nextPasswordHash}','${nextPasswordHash}')`,
  ),
  'f',
);
assert.equal(
  query(
    `select player_change_password('${passwordToken}','${passwordHash}','${nextPasswordHash}')`,
  ),
  't',
);
assert.equal(
  query(
    `select count(*) from player_sessions where player_id='${passwordPlayer}'`,
  ),
  '1',
);
assert.equal(
  query(
    `select player_identity_recover('${passwordPlayer}','${passwordHash}','${'f'.repeat(64)}',false)`,
  ),
  'f',
);
assert.equal(
  query(
    `select player_identity_recover('${passwordPlayer}','${nextPasswordHash}','${'f'.repeat(64)}',false)`,
  ),
  't',
);
console.log(
  'Password smoke passed: versioned credential persistence, atomic changes, and session revocation.',
);

const chatSession = JSON.parse(
  query(`select room_snapshot('${a}','${socialCode}',false)`),
);
assert.equal(
  JSON.parse(
    query(`select room_change('${b}','${socialCode}','ready',null,true,false)`),
  ).code,
  'OK',
);
const chatReady = JSON.parse(
  query(`select room_snapshot('${a}','${socialCode}',false)`),
);
assert.equal(chatSession.status, 'lobby');
assert.equal(
  JSON.parse(
    query(
      `select game_commit('${a}','${socialCode}','start',${chatReady.revision},null,0,null,null,null,'{}','{}','{}',null,false)`,
    ),
  ).code,
  'OK',
);
const chat = (actor, message = 'null') =>
  JSON.parse(query(`select room_chat('${actor}','${socialCode}',${message})`));
assert.equal(chat(host).code, 'ACCESS_DENIED');
assert.equal(chat(a, "'  '").code, 'INVALID_INPUT');
assert.equal(chat(a, "'Nice trick!'").code, 'OK');
assert.equal(chat(b).messages[0].text, 'Nice trick!');
query(`update room_chat_messages set posted_at=now()-interval '61 minutes'`);
assert.deepEqual(chat(b).messages, []);
console.log(
  'Room chat smoke passed: player access, message delivery, and expiry.',
);

const shutdownSnapshot = (id) =>
  JSON.parse(query(`select room_snapshot('${id}','${socialCode}',false)`));
const beforeFinish = shutdownSnapshot(a);
const finishRoom = `select game_commit('${a}','${socialCode}','action',${beforeFinish.revision},'${beforeFinish.session.id}',${beforeFinish.session.version},
  gen_random_uuid(),'end_game','{"type":"end_game"}','{"phase":"complete"}','{"phase":"complete"}','{}','{"status":"complete"}',false)`;
assert.equal(JSON.parse(query(finishRoom)).code, 'OK');
assert.equal(shutdownSnapshot(a).code, 'ACCESS_DENIED');
assert.equal(shutdownSnapshot(b).hostId, b);
assert.equal(shutdownSnapshot(b).session.publicState.phase, 'complete');
assert.equal(
  query(
    `select result->>'status' from game_results where session_id='${beforeFinish.session.id}'`,
  ),
  'complete',
);
assert.equal(
  JSON.parse(query(`select room_change('${b}','${socialCode}','leave')`)).code,
  'OK',
);
assert.equal(
  query(`select status from rooms where room_code='${socialCode}'`),
  'closed',
);
assert.equal(
  query(
    `select status from game_sessions where id='${beforeFinish.session.id}'`,
  ),
  'ended',
);

const soloCode = '5BTS8Z6R';
assert.equal(
  JSON.parse(
    query(
      `select room_create('${a}','bluff','${soloCode}','Bot shutdown',2,'{"decks":1}',gen_random_uuid(),false)`,
    ),
  ).code,
  'CREATED',
);
assert.equal(
  JSON.parse(
    query(
      `select room_manage_bot('${a}','${soloCode}','add_bot','medium',null)`,
    ),
  ).code,
  'OK',
);
const soloLobby = JSON.parse(
  query(`select room_snapshot('${a}','${soloCode}',false)`),
);
const soloBot = soloLobby.players.find((p) => p.botDifficulty);
assert.equal(
  JSON.parse(
    query(`select game_commit('${a}','${soloCode}','start',${soloLobby.revision},null,0,null,null,null,
  '{}','{"phase":"play","active":"${soloBot.id}"}','{}',null,false)`),
  ).code,
  'OK',
);
const soloPlaying = JSON.parse(
  query(`select room_snapshot('${a}','${soloCode}',false)`),
);
assert.equal(
  query(
    `select room_claim_bot('${a}','${soloCode}','${soloPlaying.session.id}',0)`,
  ),
  't',
);
assert.equal(
  JSON.parse(query(`select room_change('${a}','${soloCode}','leave')`)).code,
  'OK',
);
assert.equal(
  query(`select status from rooms where room_code='${soloCode}'`),
  'closed',
);
assert.equal(
  query(
    `select count(*) from room_players where room_id='${soloPlaying.id}' and membership_status='active'`,
  ),
  '0',
);
assert.equal(
  query(
    `select count(*) from game_bot_leases where session_id='${soloPlaying.session.id}'`,
  ),
  '0',
);
assert.equal(
  query(
    `select room_claim_bot('${a}','${soloCode}','${soloPlaying.session.id}',0)`,
  ),
  'f',
);
console.log(
  'Room shutdown smoke passed: end-game departure, host handoff, and last-human bot shutdown.',
);
