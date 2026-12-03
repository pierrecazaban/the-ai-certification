'use server';

// Liens LinkedIn des ambassadrices (03/12, lib/ambLinks.ts). Celles de l'admin vérifient la session et sont écrites dans
// son journal ; celles de la page du lien (/lk/<jeton>) n'ont que le jeton du lien.
import { currentUser } from './auth';
import { logAdmin } from './adminLog';
import { ajouterListe, arreterParLien, connecterParLien, connecterSurPlace, genererLien, ipParis, lignes, passer } from './ambLinks';

async function estAdmin(action: string, detail = '') {
  const user = await currentUser();
  if (!user || user.role !== 'admin') {
    await logAdmin(`REFUSÉ · ${action}`, detail, user);
    return false;
  }
  if (action !== 'liensEtat') await logAdmin(action, detail, user);
  return true;
}

/** La liste et les IP libres de Paris (lue toutes les quelques secondes par le panneau de l'admin). */
export async function liensEtatAction() {
  if (!(await estAdmin('liensEtat'))) return null;
  const [liste, ip] = await Promise.all([lignes(), ipParis()]);
  return { liste, ip };
}

export async function lienGenererAction(id: string) {
  if (!(await estAdmin('lienGenererAction', id))) return { ok: false as const, error: 'admin' as const };
  return genererLien(String(id));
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
export async function surPlaceConnecterAction(id: string) {
  if (!(await estAdmin('surPlaceConnecterAction', id))) return { ok: false as const, error: 'admin' as const };
  return connecterSurPlace(String(id));
}

// ---------------------------------------------------------------- page du lien

export async function lienConnecterAction(token: string) {
  return connecterParLien(String(token ?? ''));
}

export async function lienArreterAction(token: string) {
  return arreterParLien(String(token ?? ''));
}
