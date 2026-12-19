import { profile } from '@/server/auth';
import { endpoint, respond } from '@/server/http';
export function GET(request: Request) {
  return endpoint(request, async (actor) =>
    respond({ code: 'OK', profile: await profile(actor) }),
  );
}
