'use server';

// Connexion LinkedIn des ambassadrices (03/12, lib/ambLinks.ts) : réservées à l'admin, écrites dans son journal.
import { currentUser } from './auth';
import { logAdmin } from './adminLog';
import { ajouterListe, connecterSurPlace, ipParis, lignes, passer } from './ambLinks';
import { campusDe } from './campus';

async function estAdmin(action: string, detail = '') {
  const user = await currentUser();
  if (!user || user.role !== 'admin') {
    await logAdmin(`REFUSÉ · ${action}`, detail, user);
    return false;
  }
  if (action !== 'liensEtat' && action !== 'campus') await logAdmin(action, detail, user);
  return true;
}

/** La liste et les IP libres de Paris (lue toutes les quelques secondes par le panneau de l'admin). */
export async function liensEtatAction() {
  if (!(await estAdmin('liensEtat'))) return null;
  const [liste, ip] = await Promise.all([lignes(), ipParis()]);
  return { liste, ip };
}

export async function lienPasserAction(id: string, oui: boolean) {
  if (!(await estAdmin('lienPasserAction', `${id} ${oui ? 'passée' : 'reprise'}`))) return false;
  await passer(String(id), oui === true);
  return true;
}

export async function liensAjouterAction(texte: string) {
  if (!(await estAdmin('liensAjouterAction', `${String(texte ?? '').length} caractères`))) return null;
  return ajouterListe(String(texte ?? '').slice(0, 400_000));
}

/** Sur place, sur l'ordinateur de Pierre : le laissez-passer de la connexion en direct de cette ambassadrice. */
export async function surPlaceConnecterAction(id: string, accord: boolean) {
  if (!(await estAdmin('surPlaceConnecterAction', id))) return { ok: false as const, error: 'admin' as const };
  return connecterSurPlace(String(id), accord === true);
}

/** Les campus de son école (05/12) : ville et code postal de l'écran « Lieu » de LinkedIn (lib/campus.ts). */
export async function campusAction(ecole: string, sigle: string, ville: string) {
  if (!(await estAdmin('campus'))) return null;
  try { return await campusDe(String(ecole ?? ''), String(sigle ?? ''), String(ville ?? '')); } catch { return []; }
}
