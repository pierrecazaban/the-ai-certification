import 'server-only';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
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
  debut: number | null; fin: number | null; // années d'études de sa liste (05/12 : préremplies sur la carte, inscription Proton + LinkedIn)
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
// Venue par la page /linkedin (05/12) : pas de numéro (hors de la file de Pierre).
const libelleDe = (r: Record<string, unknown>) => (r.origine === 'page' ? ['Page /linkedin', String(r.ecole ?? '')]
  : [`n°${Number(r.rang)}`, String(r.ecole ?? '')]).filter(Boolean).join(' · ');

/** Toute la liste, dans l'ordre, avec l'état de chacune et celle dont c'est le tour (la courante). */
export async function lignes(): Promise<LienLigne[]> {
  const rows = await sql(
    `select l.*, a.status, a.connected_at, a.consent_at, a.linkedin_url, a.reason, a.name as account_name
       from amb_links l left join prospect_accounts a on a.id = 'amb-' || l.id::text where l.origine = 'liste' order by l.rang`);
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
      debut: Number(r.debut) || null, fin: Number(r.fin) || null,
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

// ─── Page publique /linkedin (05/12) ─────────────────────────────────────────────────────────────────────────────────
// Demande de Pierre : « une page en /linkedin qui permet aux personnes de connecter juste leur LinkedIn pour la
// prospection, sans connecter leur mail école ». Ni compte sur le site, ni Smart Mail : à l'appui sur « Connect my
// LinkedIn », une fiche amb_links (origine 'page', rang négatif : jamais dans la file de Pierre) et son compte de
// prospection amb-<id> sont créés, comme pour les ambassadrices connectées sur place. Même limite : une IP libre à Paris.
// 05/12 (Pierre) : une fois connectée, une coche et c'est tout ; un rechargement revient au début et repropose de connecter
// un LinkedIn, tandis que la session déjà reliée continue de vivre à Paris et que ses passages tournent sans interruption.
// Donc chaque connexion réussie a son propre compte : le cookie PAGE_COOKIE (jeton, empreinte sha256 en base, colonne
// token) ne sert qu'à reprendre la même fiche pour réessayer une connexion qui n'a jamais abouti (aucune fiche orpheline).
// La page ne montre jamais l'état d'un compte et ne permet pas de l'arrêter (l'admin le fait dans /admin › Prospection).

export const PAGE_COOKIE = 'lk_page';
const JETON_RE = /^[A-Za-z0-9_-]{30,60}$/;
const empreinte = (jeton: string) => createHash('sha256').update(jeton).digest('hex');
const NOUVELLES_PAR_HEURE = 30; // fiches créées par la page en une heure, au plus (un lien qui circule trop vite)

/**
 * La fiche de ce navigateur : un nouvel essai d'une connexion pas encore aboutie, ou (05/12, demande de Pierre) la
 * reconnexion d'un compte relié puis mis en pause (LinkedIn l'a déconnecté). Le même compte = le même profil Chrome à
 * Paris = la même IP : une nouvelle fiche donnerait une autre IP à son LinkedIn, et serait refusée (profil déjà relié).
 */
async function ficheAReprendre(jeton: string | undefined) {
  if (!jeton || !JETON_RE.test(jeton)) return null;
  const [r] = await sql(
    `select l.* from amb_links l left join prospect_accounts a on a.id = 'amb-' || l.id::text
      where l.token = $1 and l.origine = 'page' and (a.connected_at is null or a.status = 'paused')
        and coalesce(a.status, '') <> 'stop_requested'`,
    [empreinte(jeton)]);
  return (r as Record<string, unknown>) ?? null;
}

// `jeton` : rendu dès qu'une fiche vient d'être créée, même si la connexion ne s'ouvre pas (le cookie la retrouve à l'essai suivant).
type PageOuverture = ({ ok: true; token: string; url: string } | { ok: false; error: 'deja' | 'stopping' | 'key' | 'ip' | 'trop' | 'compte' }) & { jeton?: string };

/**
 * Reconnexion d'un compte précis, par Pierre (05/12) : /linkedin?compte=amb-… ouvert depuis sa session d'admin. Le même
 * compte = le même profil Chrome à Paris = la même IP, quel que soit le navigateur (le cookie de la page n'y est pour
 * rien : le 05/12, Amélie revenue sur la page sans lui a eu un nouveau compte, donc une autre IP). Seulement un compte en
 * pause ou en cours de connexion : jamais un compte actif ni un compte en cours d'arrêt.
 */
export async function pageReprendreCompte(compte: string): Promise<PageOuverture> {
  const m = /^amb-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(String(compte || '').trim());
  if (!m) return { ok: false, error: 'compte' };
  const [r] = await sql(
    `select l.* from amb_links l join prospect_accounts a on a.id = 'amb-' || l.id::text
      where l.id = $1::uuid and a.status in ('paused', 'connecting')`, [m[1].toLowerCase()]);
  if (!r) return { ok: false, error: 'compte' };
  const o = await ouvrir(r as Record<string, unknown>);
  if (!o.ok) return { ok: false, error: o.error };
  await log('compte', `${libelleDe(r as Record<string, unknown>)} : reconnexion du même compte (même IP) ouverte par Pierre`);
  return { ok: true, token: o.token, url: o.url };
}

/**
 * Elle appuie sur « Connect my LinkedIn » (l'appui vaut accord, daté dans consent_at, comme dans l'espace ambassadeur) :
 * sa fiche et son compte sont créés (ou repris pour un nouvel essai), puis le laissez-passer de 10 minutes de la connexion
 * en direct est rendu.
 */
export async function pageOuvrir(jeton: string | undefined): Promise<PageOuverture> {
  // Un compte = une IP : sans IP libre à Paris, rien ne s'ouvre.
  const ip = await ipParis();
  if (ip && ip.libres <= 0) return { ok: false, error: 'ip' };
  let r = await ficheAReprendre(jeton);
  let nouveau: string | undefined;
  if (!r) {
    const [c] = await sql(`select count(*)::int as n from amb_links where origine = 'page' and created_at > now() - interval '1 hour'`);
    if (Number(c?.n ?? 0) >= NOUVELLES_PAR_HEURE) return { ok: false, error: 'trop' };
    nouveau = randomBytes(24).toString('base64url');
    const id = randomUUID();
    // Rang négatif : hors de la numérotation de la liste de Pierre (n°1, n°2…), unique quand même.
    await sql(
      `insert into amb_links (id, rang, origine, token) values ($1, (select least(coalesce(min(rang), 0), 0) - 1 from amb_links), 'page', $2)`,
      [id, empreinte(nouveau)]);
    [r] = await sql('select * from amb_links where id = $1', [id]);
  }
  const o = await ouvrir(r!);
  const j = nouveau ? { jeton: nouveau } : {};
  if (!o.ok) return { ok: false, error: o.error, ...j };
  await log('compte', `${libelleDe(r!)} se connecte depuis la page /linkedin`);
  return { ok: true, token: o.token, url: o.url, ...j };
}

/**
 * Ville d'une ambassadrice (05/12, Pierre pour Amélie : « oui, fais ça », écoles parisiennes). La page /linkedin ne demande
 * pas la ville : sans elle, ses écoles sont prises au hasard partout en France. La ville donnée ici passe d'abord
 * (assignedSchools), et ses écoles du moment sont libérées pour être choisies de nouveau au prochain passage.
 */
export async function villeDuCompte(compte: string, ville: string): Promise<{ ok: boolean; error?: string; liberees?: string[] }> {
  const m = /^amb-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(String(compte || '').trim());
  const v = propre(ville, 80);
  if (!m || !v) return { ok: false, error: 'compte ou ville' };
  const [r] = await sql(`update amb_links set ville = $2 where id = $1::uuid returning id`, [m[1].toLowerCase(), v]);
  if (!r) return { ok: false, error: 'fiche introuvable' };
  const liberees = (await sql(`update prospect_schools set assigned_to = null, assigned_at = null where assigned_to = $1 returning name`, [compte])).map((x) => String(x.name));
  await log('compte', `${compte} : ville « ${v} »${liberees.length ? `, écoles libérées (${liberees.join(', ')})` : ''}`);
  return { ok: true, liberees };
}
