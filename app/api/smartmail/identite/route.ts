import { NextRequest, NextResponse } from 'next/server';
import { relancesKeyOk } from '@/lib/relances';
import { setNameFromSmartMail } from '@/lib/team';

export const dynamic = 'force-dynamic';

// Prénom et nom d'un ambassadeur (29/11) : Smart Mail les envoie dès que l'ambassadeur les a donnés (écran « Votre nom »,
// juste après la connexion, avant de programmer son envoi). Réservé aux serveurs Smart Mail (leur adresse IP + la clé
// partagée des relances), comme /api/smartmail/envois.
//   POST /api/smartmail/identite { uid, email, first_name, last_name }
export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-real-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null;
  if (!(await relancesKeyOk(req.headers.get('x-relances-key'), ip))) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const email = String(body?.email ?? '').trim().toLowerCase();
  const first = String(body?.first_name ?? ''), last = String(body?.last_name ?? '');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !first.trim() || !last.trim()) {
    return NextResponse.json({ error: 'invalid' }, { status: 400 });
  }
  const updated = await setNameFromSmartMail(Math.trunc(Number(body?.uid) || 0), email, first, last);
  return NextResponse.json({ ok: true, updated });
}
