import { cookies } from 'next/headers';
import { SESSION_COOKIE } from '@/lib/auth';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  return Response.redirect(new URL('/login', req.url), 303);
}
