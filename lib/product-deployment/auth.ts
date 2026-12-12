import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';

export type AdminAuthResult =
  | { ok: true; user: { id: string; email: string; name?: string | null; role: string } }
  | { ok: false; response: NextResponse };

/**
 * Verifies that the incoming API request has an active authenticated ADMIN session.
 */
export async function requireAdminSession(): Promise<AdminAuthResult> {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Unauthorized: authentication required' }, { status: 401 }),
    };
  }

  const role = String((session.user as { role?: string }).role || '').toLowerCase();
  if (role !== 'admin') {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Forbidden: admin access required' }, { status: 403 }),
    };
  }

  return {
    ok: true,
    user: {
      id: String((session.user as { id?: string }).id || ''),
      email: String(session.user.email || ''),
      name: session.user.name,
      role,
    },
  };
}
