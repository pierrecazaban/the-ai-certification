import { NextRequest, NextResponse } from 'next/server';
import { sessionInfo } from '@/lib/auth';
import { noteArrivalNav } from '@/lib/loginArrivals';
import { STAFF_COOKIE } from '@/lib/staffDevice';

export const dynamic = 'force-dynamic';

// Comment la page a été chargée (29/11, journal des arrivées de /admin › Réglages) : le navigateur le dit lui-même
// (clic ou adresse, rechargement, retour arrière, onglet endormi par Chrome puis réveillé). Rien d'autre n'est gardé.
const NAV = new Set(['navigate', 'reload', 'back_forward', 'prerender']);
const TRACKED = /^\/(confirmation|login(\/password)?|space(\/[a-z0-9/_-]*)?)$/i;

export async function POST(req: NextRequest) {
  try {
    if (req.cookies.get(STAFF_COOKIE)?.value === '1') return NextResponse.json({ ok: true });
    const body = await req.json().catch(() => null);
    const path = String(body?.path ?? '').slice(0, 120);
    const nav = String(body?.nav ?? '');
    const ref = String(body?.ref ?? '');
    if (!TRACKED.test(path) || !NAV.has(nav)) return NextResponse.json({ ok: false }, { status: 400 });
    const sess = await sessionInfo().catch(() => null);
    await noteArrivalNav({
      path: path.replace(/\/$/, '') || '/',
      ref: /^TAC-[A-Z0-9]{4,12}$/.test(ref) ? ref : '',
      nav: body?.discarded === true ? 'endormi' : nav,
      userId: sess?.user_id ?? null,
    });
  } catch (err) {
    console.error('[arrivals-nav]', err);
  }
  return NextResponse.json({ ok: true });
}
