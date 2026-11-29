import { NextRequest, NextResponse, after } from 'next/server';
import { currentUser } from '@/lib/auth';
import { noteServerCall, testMarker } from '@/lib/serverCalls';

// Asked by the Smart Mail server (via /tool) to know whether the visitor is this site's admin.
// It reveals nothing else: only yes or no for the session cookie it receives.
// 29/11 : un serveur inconnu qui pose la question (copie de Smart Mail installée ailleurs) est noté (lib/serverCalls.ts).
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const user = await currentUser();
  after(() => noteServerCall('/api/admin/whoami', req, testMarker(req)));
  return NextResponse.json({ admin: user?.role === 'admin' }, { headers: { 'Cache-Control': 'no-store' } });
}
