'use server';

// Actions de la prospection à plusieurs comptes (26/11) : celles de l'admin (contacts, comptes, écoles, réglages) et
// celles de l'ambassadeur (relier son LinkedIn, arrêter, noter un contact). Chacune vérifie la session elle-même, et
// celles de l'admin sont écrites dans son journal, comme dans lib/privateActions.ts.
import { redirect } from 'next/navigation';
import { currentUser } from './auth';
import { describeForm, logAdmin } from './adminLog';
import { PRIVATE_SLUGS } from './private';
import { sql } from './db';
import { addDiscoveredSchools, adminSetAccount, ambAccountId, requestConnect, requestStop, schoolKey, setContactStatus, setSchoolFlags } from './prospection';

async function admin(action: string, formData?: FormData) {
  const user = await currentUser();
  if (!user || user.role !== 'admin') {
    await logAdmin(`REFUSÉ · ${action}`, describeForm(formData), user);
    redirect('/');
  }
  await logAdmin(action, describeForm(formData), user);
  return user;
}
const back = (msg: string, anchor: string, extra = '') => redirect(`/${PRIVATE_SLUGS.admin}?tab=prospection&msg=${msg}${extra}#${anchor}`);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** “Écrit”, “invalide” ou “confirmé” sur un contact donné par un étudiant. */
export async function prospectContactAction(formData: FormData) {
  await admin('prospectContactAction', formData);
  const id = String(formData.get('id') ?? '');
  const status = String(formData.get('status') ?? '');
  if (UUID.test(id) && (status === 'contacted' || status === 'invalid' || status === 'new')) await setContactStatus(id, status);
  back('pc_saved', 'contacts');
}

/**
 * La même chose sans recharger la page (03/12) : appelée par les boutons de components/private/ContactQuick.tsx, qui
 * font disparaître la ligne tout de suite et mettent la page à jour derrière. Vrai quand le contact a bien changé.
 */
export async function contactStatusQuickAction(id: string, status: string) {
  const form = new FormData();
  form.set('id', String(id)); form.set('status', String(status));
  await admin('prospectContactAction', form);
  if (!UUID.test(String(id)) || (status !== 'contacted' && status !== 'invalid' && status !== 'new')) return false;
  return setContactStatus(String(id), status);
}

/** Mettre en pause ou relancer un compte qui prospecte (celui de Pierre compris). */
export async function prospectAccountAction(formData: FormData) {
  await admin('prospectAccountAction', formData);
  const id = String(formData.get('id') ?? '');
  const op = String(formData.get('op') ?? '');
  if (op === 'pause' || op === 'resume') await adminSetAccount(id, op);
  back('pa_saved', 'comptes', `&compte=${encodeURIComponent(id)}`);
}

/** Une école : couverte ou non (choix de Pierre), retour à l'automatique, pause ou reprise. */
export async function prospectSchoolAction(formData: FormData) {
  await admin('prospectSchoolAction', formData);
  const id = String(formData.get('id') ?? '');
  const op = String(formData.get('op') ?? '');
  if (op === 'covered') await setSchoolFlags(id, { covered: true });
  else if (op === 'uncovered') await setSchoolFlags(id, { covered: false });
  else if (op === 'auto') await setSchoolFlags(id, { covered: null });
  else if (op === 'pause') await setSchoolFlags(id, { paused: true });
  else if (op === 'resume') await setSchoolFlags(id, { paused: false });
  back('ps_saved', 'ecoles');
}

/** Ajouter une école à la base à la main, ou marquer une école déjà là comme couverte. */
export async function prospectSchoolAddAction(formData: FormData) {
  await admin('prospectSchoolAddAction', formData);
  const name = String(formData.get('name') ?? '').trim().slice(0, 160);
  const city = String(formData.get('city') ?? '').trim().slice(0, 80);
  const covered = formData.get('covered') === 'on';
  if (name.length < 3) back('ps_name', 'ecoles');
  await addDiscoveredSchools([{ name, city, source: 'admin' }], 'admin');
  if (covered) await sql('update prospect_schools set covered_manual = true where key = $1', [schoolKey(name)]);
  back('ps_added', 'ecoles');
}

/** Prospection par les ambassadeurs : en service ou non, et le nombre de comptes au plus (pilote). */

// ---------------------------------------------------------------- côté ambassadeur

/**
 * The ambassador agreed (box ticked) and asks to connect: returns the signed pass of the live LinkedIn sign-in, shown
 * in their space by the client component. Nothing is redirected: the page stays where it is.
 */
// L'admin aussi, depuis sa vue ambassadeur (02/12) : son propre compte, comme un ambassadeur (plus d'aperçu).
const canProspect = (role: string) => role === 'ambassador' || role === 'admin';

export async function ambConnectAction(consent: boolean): Promise<{ ok: true; token: string; url: string } | { ok: false; error: string }> {
  const user = await currentUser();
  if (!user || !canProspect(user.role)) return { ok: false, error: 'reserved' };
  if (consent !== true) return { ok: false, error: 'consent' };
  const r = await requestConnect(user);
  return r.ok ? { ok: true, token: r.token, url: r.url } : { ok: false, error: r.error };
}

/**
 * Création d'un compte LinkedIn (02/12) : les écoles de l'ambassadeur et leur ville, pour préremplir le petit formulaire
 * dont le serveur de Paris se sert pour les étapes d'accueil de LinkedIn (lieu, « Je suis étudiant »).
 */
export async function ambCreationInfoAction(): Promise<{ ecoles: { nom: string; ville: string }[] }> {
  const user = await currentUser();
  if (!user || !canProspect(user.role)) return { ecoles: [] };
  const rows = await sql(
    `select un.name, un.state from school_claims c join universities un on un.id = c.university_id where c.user_id = $1 order by c.claimed_at`,
    [user.id]);
  return { ecoles: rows.map((r) => ({ nom: String(r.name ?? '').trim(), ville: String(r.state ?? '').trim() })).filter((e) => e.nom) };
}

/** The ambassador stops: nothing more runs in their name and their LinkedIn connection is erased from the server. */
export async function ambStopAction() {
  const user = await currentUser();
  if (!user || !canProspect(user.role)) redirect('/');
  await requestStop(user.id);
  redirect(`/${PRIVATE_SLUGS.ambassador}?msg=lk_stopped#linkedin`);
}

/** The ambassador wrote to a student on the contact they gave, or the contact does not work. */
export async function ambContactAction(formData: FormData) {
  const user = await currentUser();
  if (!user || !canProspect(user.role)) redirect('/');
  const id = String(formData.get('id') ?? '');
  const status = String(formData.get('status') ?? '');
  if (UUID.test(id) && (status === 'contacted' || status === 'invalid' || status === 'new')) await setContactStatus(id, status, ambAccountId(user.id));
  redirect(`/${PRIVATE_SLUGS.ambassador}?msg=lk_contact#linkedin`);
}
