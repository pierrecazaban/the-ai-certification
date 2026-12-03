import 'server-only';
import { randomUUID } from 'node:crypto';
import { sql } from './db';
import { setting } from './settings';
import { log } from './outreach';
import { accountRow, LIVE_URL, liveToken } from './prospection';

// Connexion LinkedIn des ambassadrices (03/12, demande de Pierre : « elle doit juste se connecter avec son compte Google et
// le compte LinkedIn doit être directement créé et branché », puis « je peux appeler l'ambassadrice dans mon bureau une par
// une »). Pierre colle la liste envoyée par les ambassadrices (/admin › Prospection) ; chacune, à son tour, se connecte sur
// l'ordinateur de Pierre : même création de compte avec Google que l'espace ambassadeur (fenêtre en direct du serveur de
// Paris, une IP par compte), profil déjà rempli (école, ville, années, titre, « Infos »). La suivante vient quand la
// précédente est connectée (ou passée). Aucun compte sur le site : le compte de prospection est amb-<id>.
// Plus de lien à envoyer (03/12, demande de Pierre) : les colonnes token, link_at et opened_at de amb_links ne servent plus.

export type LienProfil = { ecole: string; ville: string; debut: number; fin: number; titre?: string; infos?: string; accord?: boolean };
export type LienEtat = 'a_venir' | 'en_cours' | 'connectee' | 'pause' | 'arretee';
export type LienLigne = {
  // Pas de nom tiré de la liste de Pierre (03/12, à sa demande : orthographe pas sûre) : « n°X · école » jusqu'à la
  // connexion, puis le nom de son compte LinkedIn, créé avec Google (nomGoogle).
  id: string; rang: number; libelle: string; nomGoogle: string; ecole: string; ville: string; diplome: string; titre: string;
  etat: LienEtat; passee: boolean; courante: boolean; connecteeLe: string | null; linkedin: string; raison: string;
};

const sansAccents = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const propre = (s: unknown, max: number) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

type Fiche = { nom: string; ecole: string; ville: string; diplome: string; debut: number | null; fin: number | null; titre: string; infos: string };

/**
 * La liste collée telle que les ambassadrices l'envoient : un bloc par personne (« ━━━ AMBASSADRICE n°1 ━━━ » puis des
 * lignes « Clé : valeur »). Sans en-têtes, chaque « Prénom Nom : » commence un bloc. Une valeur peut continuer sur les
 * lignes suivantes (« Infos » longues).
 */
export function lireListe(texte: string): Fiche[] {
  const lignes = String(texte ?? '').replace(/\r/g, '').split('\n');
  const blocs: string[][] = [];
  let courant: string[] | null = null;
  for (const l of lignes) {
    const entete = /ambassad\w*\s*n\s*°?\s*\d+/i.test(l) && !l.includes(':');
    const debut = /^\s*pr[ée]nom\s+nom\s*:/i.test(l) || /^\s*nom\s*:/i.test(l);
    if (entete || (debut && (!courant || courant.some((x) => /^\s*(pr[ée]nom\s+)?nom\s*:/i.test(x))))) {
      courant = [];
      blocs.push(courant);
      if (entete) continue;
    }
    if (courant) courant.push(l);
  }
  const fiches: Fiche[] = [];
  for (const b of blocs) {
    const champs: Record<string, string> = {};
    let cle = '';
    for (const l of b) {
      const m = l.match(/^\s*([^:]{2,30}?)\s*:\s*(.*)$/);
      const k = m ? sansAccents(m[1]).replace(/\s+/g, ' ') : '';
      const connue = ['prenom nom', 'nom', 'ecole', 'ville', 'diplome', 'titre du profil', 'titre', 'infos', 'a propos'].includes(k);
      if (m && connue) { cle = k; champs[cle] = m[2]; }
      else if (cle && l.trim()) champs[cle] += `\n${l.trim()}`;
    }
    const nom = propre(champs['prenom nom'] ?? champs.nom, 120);
    if (!nom) continue;
    const dip = String(champs.diplome ?? '');
    const annees = dip.match(/((?:19|20)\d{2})\s*(?:→|->|–|—|-|à|a)\s*((?:19|20)\d{2})/);
    fiches.push({
      nom,
      ecole: propre(champs.ecole, 150),
      ville: propre(champs.ville, 80),
      diplome: propre(annees ? dip.slice(0, annees.index).replace(/[,\s]+$/, '') : dip, 150),
      debut: annees ? Number(annees[1]) : null,
      fin: annees ? Number(annees[2]) : null,
      titre: propre(champs['titre du profil'] ?? champs.titre, 220),
      infos: String(champs.infos ?? champs['a propos'] ?? '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, 2600),
    });
  }
  return fiches;
}

/** Ajoute les fiches à la fin de la liste, dans leur ordre ; une personne déjà dans la liste (même nom) n'est pas doublée. */
export async function ajouterListe(texte: string) {
  const fiches = lireListe(texte);
  const deja = new Set((await sql('select nom from amb_links')).map((r) => sansAccents(String(r.nom)).replace(/[^a-z]/g, '')));
  let ajoutees = 0;
  let doublons = 0;
  for (const f of fiches) {
    const cle = sansAccents(f.nom).replace(/[^a-z]/g, '');
    if (deja.has(cle)) { doublons++; continue; }
    deja.add(cle);
    await sql(
      `insert into amb_links (id, rang, prenom, nom, ecole, ville, diplome, debut, fin, titre, infos)
       values ($1, (select coalesce(max(rang), 0) + 1 from amb_links), $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [randomUUID(), f.nom.split(' ')[0], f.nom, f.ecole, f.ville, f.diplome, f.debut, f.fin, f.titre, f.infos]);
    ajoutees++;
  }
  return { lues: fiches.length, ajoutees, doublons };
}

/** IP encore libres dans la réserve du serveur de Paris (un compte = une IP), ou null s'il ne répond pas. */
export async function ipParis(): Promise<{ reserve: number; libres: number } | null> {
  const key = await setting('CALLS_API_KEY');
  if (!key) return null;
  const base = LIVE_URL().replace(/^ws(s?):/, 'http$1:').replace(/\/direct\/?$/, '');
  try {
    const r = await fetch(`${base}/health`, { headers: { authorization: `Bearer ${key}` }, cache: 'no-store', signal: AbortSignal.timeout(4000) });
    const d = r.ok ? await r.json() : null;
    const ip = d?.ip;
    return ip && Number.isFinite(ip.reserve) && Number.isFinite(ip.libres) ? { reserve: Number(ip.reserve), libres: Number(ip.libres) } : null;
  } catch {
    return null;
  }
}

/** « n°3 · HEC Paris » : ce qui la désigne tant qu'elle n'est pas connectée (jamais le nom de la liste de Pierre). */
const libelleDe = (r: Record<string, unknown>) => [`n°${Number(r.rang)}`, String(r.ecole ?? '')].filter(Boolean).join(' · ');

/** Toute la liste, dans l'ordre, avec l'état de chacune et celle dont c'est le tour (la courante). */
export async function lignes(): Promise<LienLigne[]> {
  const rows = await sql(
    `select l.*, a.status, a.connected_at, a.consent_at, a.linkedin_url, a.reason, a.name as account_name
       from amb_links l left join prospect_accounts a on a.id = 'amb-' || l.id::text order by l.rang`);
  let courante = false;
  return rows.map((r) => {
    const st = String(r.status ?? '');
    const connectee = !!r.connected_at;
    const recent = r.consent_at && Date.now() - new Date(String(r.consent_at)).getTime() < 15 * 60_000;
    const etat: LienEtat = st === 'stopped' || st === 'stop_requested' ? 'arretee'
      : connectee && st === 'paused' ? 'pause'
      : connectee ? 'connectee'
      : st === 'connecting' && recent ? 'en_cours' : 'a_venir';
    const passee = !!r.skipped_at && !connectee;
    // La courante : la première qui n'est ni connectée, ni passée, ni arrêtée.
    const estCourante = !courante && !connectee && !passee && etat !== 'arretee';
    if (estCourante) courante = true;
    return {
      id: String(r.id), rang: Number(r.rang), libelle: libelleDe(r), nomGoogle: connectee ? String(r.account_name ?? '') : '',
      ecole: String(r.ecole), ville: String(r.ville),
      diplome: [String(r.diplome ?? ''), r.debut && r.fin ? `${r.debut} → ${r.fin}` : ''].filter(Boolean).join(', '),
      titre: String(r.titre ?? ''), etat, passee, courante: estCourante,
      connecteeLe: r.connected_at ? String(new Date(String(r.connected_at)).toISOString()) : null,
      linkedin: String(r.linkedin_url ?? ''), raison: String(r.reason ?? ''),
    };
  });
}

export async function passer(id: string, oui: boolean) {
  await sql(`update amb_links set skipped_at = ${oui ? 'now()' : 'null'} where id = $1`, [id]);
}

type Ouverture = { ok: true; token: string; url: string; mode: 'google' | 'connect'; profil: LienProfil } | { ok: false; error: 'deja' | 'stopping' | 'key' };

/**
 * Elle appuie sur « Continuer avec Google » (l'appui est daté dans consent_at, comme dans l'espace ambassadeur) :
 * le compte de prospection est créé ou rouvert et un laissez-passer de 10 minutes est rendu, avec son profil.
 * Un compte déjà relié une fois (en pause ou arrêté) se reconnecte au lieu d'en créer un autre.
 */
async function ouvrir(r: Record<string, unknown>): Promise<Ouverture> {
  const id = `amb-${String(r.id).toLowerCase()}`;
  const acc = await accountRow(id);
  if (acc?.status === 'active') return { ok: false, error: 'deja' };
  if (acc?.status === 'stop_requested') return { ok: false, error: 'stopping' };
  await sql(
    `insert into prospect_accounts (id, user_id, name, status, consent_at) values ($1, null, $2, 'connecting', now())
     on conflict (id) do update set status = case when prospect_accounts.status in ('stopped', 'connecting') then 'connecting' else prospect_accounts.status end,
       name = case when prospect_accounts.connected_at is null then excluded.name else prospect_accounts.name end,
       consent_at = now(), updated_at = now()`,
    [id, libelleDe(r)]);
  const pass = await liveToken(id);
  if (!pass) return { ok: false, error: 'key' };
  const an = new Date().getFullYear();
  const debut = Number(r.debut) || an;
  const fin = Number(r.fin) || Math.max(debut + 1, an + 1);
  const profil: LienProfil = {
    ecole: String(r.ecole), ville: String(r.ville), debut, fin,
    ...(r.titre ? { titre: String(r.titre) } : {}), ...(r.infos ? { infos: String(r.infos) } : {}),
  };
  return { ok: true, token: pass, url: LIVE_URL(), mode: acc?.linkedin_url ? 'connect' : 'google', profil };
}

/**
 * Sur place (03/12, demande de Pierre : « je peux appeler l'ambassadrice dans mon bureau une par une ») : elle se connecte
 * sur l'ordinateur de Pierre. Seulement la courante (ou une passée), et seulement s'il reste une IP pour elle sur le
 * serveur de Paris.
 */
// Son accord (03/12, demande de Pierre) : case cochée par elle sur la carte avant « Continuer avec Google ». Sans accord,
// rien ne s'ouvre ; avec, consent_at (daté par ouvrir) vaut accord donné, et Paris appuie pour elle sur « Accepter et
// s'inscrire » une fois son compte Google choisi.
export async function connecterSurPlace(id: string, accord: boolean): Promise<Ouverture | { ok: false; error: 'inconnue' | 'ordre' | 'ip' | 'accord' }> {
  if (!accord) return { ok: false, error: 'accord' };
  const liste = await lignes();
  const l = liste.find((x) => x.id === id);
  if (!l) return { ok: false, error: 'inconnue' };
  if (l.etat === 'connectee') return { ok: false, error: 'deja' };
  if (!l.courante && !l.passee) return { ok: false, error: 'ordre' };
  const ip = await ipParis();
  if (ip && ip.libres <= 0) return { ok: false, error: 'ip' };
  const [r] = await sql('select * from amb_links where id = $1', [id]);
  if (!r) return { ok: false, error: 'inconnue' };
  const o = await ouvrir(r);
  if (o.ok) await log('compte', `${l.libelle} se connecte sur place (accord donné)`);
  return o.ok ? { ...o, profil: { ...o.profil, accord: true } } : o;
}
