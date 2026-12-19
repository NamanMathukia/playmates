import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const testUrl = process.env.PLAYMATES_TEST_SUPABASE_URL;
const adminKey = process.env.PLAYMATES_TEST_SERVICE_ROLE_KEY;
const publicKey = process.env.PLAYMATES_TEST_PUBLISHABLE_KEY;
export const testDatabase = Boolean(testUrl && adminKey && publicKey);
export function testClients() {
  if (
    !testUrl ||
    !adminKey ||
    !publicKey ||
    !['127.0.0.1', 'localhost'].includes(new URL(testUrl).hostname)
  )
    throw new Error('Tests require an isolated local Supabase stack.');
  const auth = { autoRefreshToken: false, persistSession: false };
  return {
    admin: createClient(testUrl, adminKey, { auth }),
    client: () => createClient(testUrl, publicKey, { auth }),
  };
}
export async function testUser(
  clients: ReturnType<typeof testClients>,
  name: string,
) {
  const hash = (value: string) =>
    createHash('sha256').update(value).digest('hex');
  const token = randomBytes(32).toString('base64url');
  const id = randomUUID();
  const username = 'p_' + id.replaceAll('-', '').slice(0, 16);
  await clients.admin
    .from('profiles')
    .insert({
      id,
      username,
      display_name: name,
      recovery_hash: hash(randomUUID()),
    })
    .throwOnError();
  await clients.admin
    .from('player_sessions')
    .insert({ player_id: id, token_hash: hash(token) })
    .throwOnError();
  return {
    id,
    username,
    token,
    client: clients.client(),
    delete: () =>
      clients.admin.from('profiles').delete().eq('id', id).throwOnError(),
  };
}
