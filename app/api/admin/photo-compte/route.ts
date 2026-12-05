import { NextRequest, NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { accountPhoto } from '@/lib/prospection';

// Photo LinkedIn d'un compte qui prospecte (05/12, admin › Prospection) : relevée par Paris sur la page de profil du compte
// (lib/prospection.ts, recordAccountPhoto). Réservée à l'admin. GET ?id=amb-…&v=… (v change avec la photo : cache sûr).
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const admin = await currentUser();
  if (admin?.role !== 'admin') return new NextResponse('not found', { status: 404 });
  const photo = await accountPhoto(String(req.nextUrl.searchParams.get('id') ?? ''));
  if (!photo) return new NextResponse('not found', { status: 404 });
  return new NextResponse(new Uint8Array(photo), {
    headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=86400', 'x-content-type-options': 'nosniff' },
  });
}
