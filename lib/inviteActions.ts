'use server';

// Lien d'invitation du jour (01/12) : l'espace ambassadeur le redemande quand le jour a changé, pour qu'une page restée
// ouverte ne copie jamais le lien de la veille. L'action vérifie elle-même la session, comme les autres.
import { currentUser } from './auth';
import { siteUrl } from './site';
import { ensureAmbassador, inviteCodeOfDay } from './team';

/** Le lien d'invitation du jour de la personne connectée (ambassadeur ou admin) ; vide sinon. */
export async function inviteUrlOfDayAction(): Promise<string> {
  const user = await currentUser();
  if (!user || (user.role !== 'ambassador' && user.role !== 'admin')) return '';
  await ensureAmbassador(user.id);
  return `${siteUrl()}/${await inviteCodeOfDay(user.id)}`;
}
