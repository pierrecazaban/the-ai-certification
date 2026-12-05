import 'server-only';

// Campus d'une école (05/12, Pierre : « fais que l'adresse corresponde à l'adresse du campus ») : pour l'écran « Lieu » de
// l'inscription LinkedIn, la ville et le code postal du campus de l'ambassadrice. Écoles françaises : l'annuaire officiel
// des entreprises (recherche-entreprises.api.gouv.fr, ouvert, sans clé) : les établissements actifs d'enseignement supérieur
// (NAF 85.4x) de l'école. Sinon (écoles étrangères) : OpenStreetMap (Nominatim), les universités et écoles de ce nom.
// Seul le nom de l'école part vers ces services. Réponses gardées 24 h en mémoire.

export type Campus = { ville: string; codePostal: string; adresse: string; pays: string };

const UA = 'campus-lookup/1.0';
const garde = new Map<string, { quand: number; campus: Campus[] }>();
const DUREE = 24 * 3600_000;

const simple = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const PETITS = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'sur', 'sous', 'en', 'et', 'aux', 'au', 'l', 'd']);
/** « MONT-SAINT-AIGNAN » → « Mont-Saint-Aignan », « VILLENEUVE-LA-GARENNE » → « Villeneuve-la-Garenne ». */
function joli(t: string) {
  return t.toLowerCase().replace(/[a-zà-ÿ]+/g, (m, debut: number) => (debut > 0 && PETITS.has(m) ? m : m[0].toUpperCase() + m.slice(1)));
}

async function json(url: string) {
  const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(8000), cache: 'no-store' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

/** « 59 RUE PIERRE TAITTINGER 51100 REIMS » → { adresse, codePostal, ville } (boîte postale, arrondissement et CEDEX retirés ;
 *  un établissement à l'étranger, code 99xxx de l'annuaire, est écarté). */
function lireAdresse(brut: string): Campus | null {
  const t = String(brut || '').replace(/\b(CS|BP|TSA)\s*\d+\b/gi, ' ').replace(/\s+/g, ' ').trim();
  if (/\b99\d{3}\b/.test(t)) return null;
  const m = t.match(/^(.*)\b(\d{5})\s+(.+)$/);
  if (!m) return null;
  const ville = joli(m[3].replace(/\s+CEDEX.*$/i, '').replace(/\s+\d{1,2}(E|EME|ER)?$/i, '').trim());
  if (!ville || /\d/.test(ville)) return null;
  const rue = joli(m[1].replace(/^CAMPUS\b[^0-9]*/i, '').trim()).replace(/^(\d+\s*[a-z]?)\b/i, (n) => n.toUpperCase());
  return { ville, codePostal: m[2], adresse: rue, pays: 'France' };
}

async function enFrance(nom: string, sigle: string): Promise<Campus[]> {
  const mots = simple(sigle || nom).split(' ').filter((w) => w.length > 2);
  const essais = [...new Set([nom, sigle, sigle ? `Groupe ${sigle}` : ''].filter(Boolean))];
  for (const q of essais) {
    const u = `https://recherche-entreprises.api.gouv.fr/search?q=${encodeURIComponent(q)}&per_page=5&minimal=true&include=matching_etablissements`;
    let d: { results?: Array<Record<string, unknown>> };
    try { d = await json(u); } catch { continue; }
    const vus = new Map<string, Campus>();
    for (const r of d.results ?? []) {
      // L'école elle-même (association, établissement privé…), jamais un entrepreneur individuel qui porte le même mot.
      if (String(r.nature_juridique ?? '') === '1000') continue;
      const nomUnite = simple(String(r.nom_complet ?? ''));
      if (!mots.every((w) => nomUnite.includes(w))) continue;
      for (const e of (r.matching_etablissements as Array<Record<string, unknown>> | undefined) ?? []) {
        if (e.etat_administratif !== 'A' || !/^85\.4/.test(String(e.activite_principale ?? ''))) continue;
        const c = lireAdresse(String(e.adresse ?? ''));
        if (c) vus.set(`${c.codePostal} ${c.adresse}`, c);
      }
    }
    if (vus.size) return [...vus.values()];
  }
  return [];
}

async function ailleurs(nom: string): Promise<Campus[]> {
  const u = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(nom)}&format=jsonv2&addressdetails=1&limit=10`;
  let d: Array<Record<string, unknown>>;
  try { d = await json(u); } catch { return []; }
  const voulu = simple(nom);
  const vus = new Map<string, Campus>();
  for (const r of d ?? []) {
    if (!['university', 'college', 'school'].includes(String(r.type ?? ''))) continue;
    if (!simple(String(r.name ?? '')).includes(voulu.split(' ').slice(0, 2).join(' '))) continue;
    const a = (r.address ?? {}) as Record<string, string>;
    const ville = a.city || a.town || a.village || a.municipality || '';
    if (!ville) continue;
    const c = { ville, codePostal: a.postcode || '', adresse: [a.house_number, a.road].filter(Boolean).join(' '), pays: a.country || '' };
    vus.set(`${c.codePostal} ${c.ville} ${c.adresse}`, c);
  }
  return [...vus.values()];
}

/** Le code postal d'une commune française (geo.api.gouv.fr, la plus peuplée de ce nom), sinon vide. */
async function codePostalDe(ville: string): Promise<string> {
  try {
    const d = (await json(`https://geo.api.gouv.fr/communes?nom=${encodeURIComponent(ville)}&fields=nom,codesPostaux&boost=population&limit=1`)) as Array<{ nom: string; codesPostaux?: string[] }>;
    const c = d?.[0];
    return c && simple(c.nom) === simple(ville) && c.codesPostaux?.length ? c.codesPostaux[0] : '';
  } catch { return ''; }
}

/**
 * Les campus de l'école. La ville de l'annuaire du site (`villeAnnuaire`, si c'est une ville et pas un sigle d'État comme
 * « CA ») est ajoutée quand aucun campus trouvé n'y est (HEC : l'annuaire officiel ne donne pas Jouy-en-Josas) ; son code
 * postal est alors tapé à la main. Vide : rien trouvé du tout.
 */
export async function campusDe(nom: string, sigle = '', villeAnnuaire = ''): Promise<Campus[]> {
  nom = String(nom || '').trim().slice(0, 150);
  sigle = String(sigle || '').trim().slice(0, 40);
  villeAnnuaire = String(villeAnnuaire || '').trim().slice(0, 80);
  if (!nom) return [];
  const cle = `${simple(nom)}|${simple(sigle)}`;
  let campus: Campus[];
  const g = garde.get(cle);
  if (g && Date.now() - g.quand < DUREE) campus = g.campus;
  else {
    campus = await enFrance(nom, sigle);
    if (!campus.length) campus = await ailleurs(nom);
    campus = campus.slice(0, 12);
    garde.set(cle, { quand: Date.now(), campus });
  }
  const estVille = villeAnnuaire.length >= 3 && /[a-z]/.test(villeAnnuaire);
  if (estVille && !campus.some((c) => simple(c.ville) === simple(villeAnnuaire))) {
    campus = [...campus, { ville: villeAnnuaire, codePostal: await codePostalDe(villeAnnuaire), adresse: '', pays: '' }];
  }
  return campus;
}
