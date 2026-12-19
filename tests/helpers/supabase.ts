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
    throw new Error('Test accounts require an isolated local Supabase stack.');
  const auth = { autoRefreshToken: false, persistSession: false };
  return {
    url: testUrl,
    key: publicKey,
    admin: createClient(testUrl, adminKey, { auth }),
    client: () => createClient(testUrl, publicKey, { auth }),
  };
}
export async function testUser(
  clients: ReturnType<typeof testClients>,
  name: string,
) {
  const email = crypto.randomUUID() + '@playmates.example';
  const password = crypto.randomUUID();
  const { data, error } = await clients.admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: name },
  });
  if (error || !data.user)
    throw new Error(error?.message ?? 'Test account unavailable');
  const user = data.user;
  const client = clients.client();
  const { data: signed, error: signError } =
    await client.auth.signInWithPassword({ email, password });
  if (signError || !signed.session) {
    await clients.admin.auth.admin.deleteUser(user.id);
    throw new Error(signError?.message ?? 'Test session unavailable');
  }
  return {
    id: user.id,
    client,
    session: signed.session,
    delete: () => clients.admin.auth.admin.deleteUser(user.id),
  };
}
