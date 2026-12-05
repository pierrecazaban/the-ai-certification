'use server';

// Page publique /linkedin (05/12, lib/ambLinks.ts) : ouverte à tous, sans compte sur le site. Le cookie PAGE_COOKIE garde
// seulement la fiche d'une connexion pas encore aboutie, pour la reprendre à l'essai suivant.
import { cookies } from 'next/headers';
import { PAGE_COOKIE, pageOuvrir, pageReprendreCompte } from './ambLinks';
import { currentUser } from './auth';

/** Le laissez-passer de la connexion en direct de son LinkedIn. */
export async function linkedinOuvrirAction(compte?: string) {
  // /linkedin?compte=amb-… (05/12) : reconnexion d'un compte précis, réservée à l'admin (même compte = même IP).
  if (compte) {
    const user = await currentUser();
    if (!user || user.role !== 'admin') return { ok: false as const, error: 'compte' as const };
    const r = await pageReprendreCompte(compte);
    return r.ok ? { ok: true as const, token: r.token, url: r.url } : { ok: false as const, error: r.error };
  }
  const jar = await cookies();
  const r = await pageOuvrir(jar.get(PAGE_COOKIE)?.value);
  if (r.jeton) {
    jar.set(PAGE_COOKIE, r.jeton, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/linkedin', maxAge: 30 * 24 * 3600 });
  }
  return r.ok ? { ok: true as const, token: r.token, url: r.url } : { ok: false as const, error: r.error };
}
