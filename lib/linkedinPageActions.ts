'use server';

// Page publique /linkedin (05/12, lib/ambLinks.ts) : ouverte à tous, sans compte sur le site. La personne est reconnue
// par le jeton du cookie PAGE_COOKIE, posé à son premier appui sur un bouton.
import { cookies } from 'next/headers';
import { PAGE_COOKIE, pageArreter, pageOuvrir, type PageProfil } from './ambLinks';

const UN_AN = 365 * 24 * 3600;

/** Le laissez-passer de la connexion en direct (connecter son LinkedIn, ou en créer un avec Google). */
export async function linkedinOuvrirAction(mode: string, profil?: PageProfil | null) {
  const jar = await cookies();
  // Le profil sert seulement à la création avec Google (école, ville, années, titre, infos) ; jamais la photo ici.
  const p = mode === 'google' && profil && typeof profil === 'object'
    ? { ecole: profil.ecole, ville: profil.ville, debut: profil.debut, fin: profil.fin, titre: profil.titre, infos: profil.infos }
    : null;
  const r = await pageOuvrir(jar.get(PAGE_COOKIE)?.value, p);
  if (r.jeton) {
    jar.set(PAGE_COOKIE, r.jeton, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/linkedin', maxAge: UN_AN });
  }
  return r.ok ? { ok: true as const, token: r.token, url: r.url } : { ok: false as const, error: r.error };
}

/** Pas d'école à proposer : la personne tape la sienne (aucune n'est liée à elle sur le site). */
export async function linkedinInfoAction(): Promise<{ ecoles: { nom: string; ville: string }[] }> {
  return { ecoles: [] };
}

export async function linkedinArreterAction() {
  return pageArreter((await cookies()).get(PAGE_COOKIE)?.value);
}
