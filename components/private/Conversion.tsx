import Link from 'next/link';
import type { ReactNode } from 'react';
import { GRADES, MIN_SAMPLE, conversionBySchool, type Grade, type SchoolConversion } from '@/lib/conversion';
import { feedFreshness } from '@/lib/sendCalendar';

// /admin › Envois & conversion (28/11, sous le calendrier depuis le 29/11) : pour chaque école, les e-mails Smart Mail reçus par ses élèves face à ses ventes, avec une
// note de A à E (lib/conversion.ts). Mêmes briques que le reste de la console (tuiles, filtres, tableau) ; sur téléphone,
// une liste à la place du tableau. Dessiné sur le serveur, sans script.
type Params = Record<string, string | string[] | undefined>;
type Sort = 'mails' | 'ventes' | 'taux';

// Espace insécable ordinaire entre les milliers (l'espace fine de fr-FR s'affiche mal dans la police du site).
export const n = (v: number) => new Intl.NumberFormat('fr-FR', { useGrouping: 'always' } as Intl.NumberFormatOptions).format(Math.round(v)).replace(/\u202f/g, '\u00a0');
const plural = (v: number, one: string, many = `${one}s`) => `${n(v)} ${v > 1 ? many : one}`;
/** 0,24 % ; 1,8 % ; 12 % */
export const pct = (v: number | null) => (v === null ? '—'
  : `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: v < 1 ? 2 : v < 10 ? 1 : 0, minimumFractionDigits: v > 0 && v < 1 ? 2 : 0 }).format(v)} %`);
const shortDay = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('fr-FR', { timeZone: 'UTC', day: 'numeric', month: 'short' });
const longDay = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('fr-FR', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });
// Même page que le calendrier (29/11) : `keep` garde son mois et son jour.
// Plus de choix de période (29/11, à sa demande) : toujours depuis le début ; deux pastilles choisissent le podium affiché.
type PodiumKind = 'taux' | 'ventes';
const href = (podium: PodiumKind, tri: Sort, keep = '') => `/admin?tab=envois${podium === 'ventes' ? '&podium=ventes' : ''}${tri === 'mails' ? '' : `&tri=${tri}`}${keep}#conversion`;
const BEST_SAMPLE = 1000;
const SHOWN = 5; // écoles visibles avant « Voir les autres écoles »

const GRADE_TEXT: Record<Grade, string> = { A: 'Excellent', B: 'Bon', C: 'Moyen', D: 'Faible', E: 'Très faible' };
const gradeRule = (g: Grade) => {
  const i = GRADES.findIndex((x) => x.grade === g);
  if (g === 'A') return `1 vente pour ${n(GRADES[0].perSale)} e-mails ou moins`;
  if (g === 'E') return `plus de ${n(GRADES[i - 1].perSale)} e-mails par vente, ou aucune vente`;
  return `1 vente pour ${n(GRADES[i - 1].perSale + 1)} à ${n(GRADES[i].perSale)} e-mails`;
};

// Logos des écoles (29/11, fournis par lui) : public/ecoles/<nom>.png (128 px, carrés), par id d'école de la conversion.
// Ils remplacent la lettre A à E sur chaque ligne ; la note reste dans la tuile du taux global et le barème.
const LOGO: Record<string, string> = {
  '798eec0b-ef1d-41dc-98bb-872dbe857c1c': 'bsb', '826a2869-d10b-49e0-a6fa-1a525f42523d': 'neoma',
  'cc5a68c4-d50c-4fc5-805b-76788601b320': 'skema', '5490c8e0-9271-419e-820c-e67d5d751220': 'ieseg',
  '7a6a5b54-32c3-4d88-bd1d-160b155e20a9': 'essec', 'd5f25c47-3b8e-491a-b721-3ba5a2a72523': 'ece',
  'f308addc-3aa5-4713-93f9-a628716aba1d': 'mbs', 'b83534ff-eeb8-4a97-b728-8616de8cfe17': 'mcgill',
  'f954d4d8-574a-473d-8169-6630b38427b1': 'ipsa', '34839d62-d3f4-4fe1-8319-4d2d126b570a': 'escp',
  '707f203c-6246-4b77-96ea-fa8876dcad39': 'sdsu', 'ec9d0ebf-c205-4d16-8471-7532a0dd902f': 'ynov',
  // 29/11 : Southwestern College (SWCCD, États-Unis), EDHEC, ICN.
  '5b02d9cc-458f-49e4-8fbd-bee5239c291e': 'swc', 'domaine:swccd.edu': 'swc',
  '94c51031-69d5-43e5-aad0-20ec89e239b0': 'edhec', '57c58a5b-4305-4ab0-a9d0-b17c1ca3332a': 'icn',
};

/** Le logo de l'école ; sans logo, son initiale sur une vignette grise. */
function SchoolLogo({ s, size = 32 }: { s: SchoolConversion; size?: number }) {
  const file = LOGO[s.key];
  const big = size !== 32 ? { width: size, height: size, fontSize: Math.round(size * 0.4) } : undefined; // podiums (29/11)
  // eslint-disable-next-line @next/next/no-img-element
  if (file) return <img className="cv-logo" src={`/ecoles/${file}.png`} alt="" width={size} height={size} style={big} loading="lazy" decoding="async" />;
  return <span className="cv-logo cv-logo-none" style={big} aria-hidden="true">{(s.name.match(/[A-Za-zÀ-ÿ0-9]/)?.[0] ?? '?').toUpperCase()}</span>;
}

type PodiumEntry = { s: SchoolConversion; value: string; sub: string };
/** Podium de 3 écoles (29/11) : la 1re au centre et plus haute, la 2e à gauche, la 3e à droite ; logo, nom, chiffre. */
function Podium({ title, total, entries }: { title: string; total: string; entries: PodiumEntry[] }) {
  return (
    <section className="cx-card cv-podium">
      <h3>{title} <small>· {total}</small></h3>
      {entries.length ? (
        <ol>
          {[0, 1, 2].map((i) => {
            const e = entries[i];
            return (
              <li key={i} className={`cv-place p${i + 1}`}>
                {e ? (
                  <div className="cv-place-who">
                    <SchoolLogo s={e.s} size={i === 0 ? 56 : 44} />
                    <span className="cv-place-name" title={e.s.fullName || e.s.name}>{e.s.name}</span>
                    <strong>{e.value}</strong>
                    <small>{e.sub}</small>
                  </div>
                ) : <div className="cv-place-who cv-place-empty">—</div>}
                {/* Marche mate or, argent ou bronze (29/11), le rang écrit dessus (1er, 2e, 3e). */}
                <div className="cv-step" aria-hidden="true"><span className="cv-rank">{i + 1}<sup>{i === 0 ? 'er' : 'e'}</sup></span></div>
              </li>
            );
          })}
        </ol>
      ) : <p className="help">Pas encore assez de données.</p>}
    </section>
  );
}

/** La note, en lettre sur une pastille sobre. Contour pointillé : trop peu d'e-mails pour qu'elle soit fiable. */
export function GradeLetter({ grade, size = 'md', indicative = false }: { grade: Grade | null; size?: 'md' | 'lg'; indicative?: boolean }) {
  if (!grade) return <span className={`cv-grade cv-none ${size}`} title="Aucun e-mail Smart Mail sur la période">–</span>;
  const title = `Note ${grade} · ${GRADE_TEXT[grade]} : ${gradeRule(grade)}${indicative ? ` · indicative, moins de ${n(MIN_SAMPLE)} e-mails` : ''}`;
  return <span className={`cv-grade g-${grade.toLowerCase()} ${size}${indicative ? ' faint' : ''}`} title={title} role="img" aria-label={title}>{grade}</span>;
}

/** `afterTop` (29/11) : ce qui s'affiche sous les podiums, avant le tableau (le calendrier des e-mails). */
export default async function Conversion({ params, afterTop }: { params: Params; afterTop?: ReactNode }) {
  const period = 'tout';
  const podium: PodiumKind = params.podium === 'ventes' ? 'ventes' : 'taux';
  const tri: Sort = params.tri === 'ventes' || params.tri === 'taux' ? params.tri : 'mails';
  const [c, fresh] = await Promise.all([conversionBySchool(period), feedFreshness()]);
  const keep = ['mois', 'jour'].map((k) => (params[k] ? `&${k}=${encodeURIComponent(String(params[k]))}` : '')).join('');

  const contacted = c.schools.filter((s) => s.mails > 0);
  const others = c.schools.filter((s) => s.mails === 0 && s.sales > 0).sort((a, b) => b.sales - a.sales || a.name.localeCompare(b.name));
  // « Sans ambassadeurs » (29/11) : les ventes des écoles qu'aucun ambassadeur n'a écrites, une ligne du tableau comptée
  // dans le Total (elle remplace la liste repliée « Ventes sans e-mail Smart Mail »).
  const noAmbSales = others.reduce((t, s) => t + s.sales, 0);
  const noAmbNames = others.slice(0, 6).map((s) => s.name).join(', ') + (others.length > 6 ? ` et ${others.length - 6} autres` : '');
  const order: Record<Sort, (a: SchoolConversion, b: SchoolConversion) => number> = {
    mails: (a, b) => b.mails - a.mails || b.sales - a.sales,
    ventes: (a, b) => b.sales - a.sales || b.mails - a.mails,
    // Les notes indicatives (trop peu d'e-mails) passent après les autres.
    taux: (a, b) => Number(a.indicative) - Number(b.indicative) || (b.rate ?? 0) - (a.rate ?? 0) || b.mails - a.mails,
  };
  contacted.sort(order[tri]);
  // Podium du taux : les écoles d'au moins BEST_SAMPLE e-mails d'abord (2 ventes sur 450 e-mails ne disent pas grand-chose),
  // jamais une note indicative ni une école sans vente. Podium des ventes : toutes les écoles qui ont vendu.
  const ranked = contacted.filter((s) => !s.indicative && s.sales > 0).sort(order.taux);
  const byRate = [...ranked.filter((s) => s.mails >= BEST_SAMPLE), ...ranked.filter((s) => s.mails < BEST_SAMPLE)].slice(0, 3);
  const bySales = c.schools.filter((s) => s.sales > 0).sort((a, b) => b.sales - a.sales || (b.rate ?? 0) - (a.rate ?? 0)).slice(0, 3);
  const span = c.from === c.to ? longDay(c.from) : `du ${shortDay(c.from)} au ${shortDay(c.to)}`;
  const sortLink = (id: Sort, text: string) => (
    <Link href={href(podium, id, keep)} className={`cv-sort${tri === id ? ' on' : ''}`} aria-current={tri === id ? 'true' : undefined}>{text}{tri === id ? ' ↓' : ''}</Link>
  );

  return (
    // Un seul bloc ancré (#conversion) entre le calendrier et les envois programmés, mêmes écarts que la page.
    <div id="conversion" className="cv-block">
      <div className="cx-toolbar cv-head">
        <h2>Conversion par école <small>· {span}</small></h2>
        <nav className="cx-pills" aria-label="Podium">
          <Link href={href('taux', tri, keep)} aria-current={podium === 'taux' ? 'page' : undefined}>Taux de conversion</Link>
          <Link href={href('ventes', tri, keep)} aria-current={podium === 'ventes' ? 'page' : undefined}>Ventes</Link>
        </nav>
      </div>

      {/* Podium (29/11, à sa demande) à la place des 4 tuiles : les 3 meilleures écoles, avec leur logo ; un seul à la fois,
          par taux ou par ventes selon la pastille choisie. */}
      <div className="cv-podiums one">
        {podium === 'ventes' ? (
          <Podium title="Ventes" total={`${plural(c.sales, 'vente')} au total`}
            entries={bySales.map((s) => ({ s, value: n(s.sales), sub: `${s.sales > 1 ? 'ventes' : 'vente'}${s.mails ? ` · ${pct(s.rate)}` : ' · sans e-mail'}` }))} />
        ) : (
          <Podium title="Taux de conversion" total={c.mails ? `${pct(c.rate)} sur l’ensemble` : 'aucun e-mail pour l’instant'}
            entries={byRate.map((s) => ({ s, value: pct(s.rate), sub: `${plural(s.sales, 'vente')} · ${n(s.mails)} e-mails` }))} />
        )}
      </div>

      <section className="cx-card cv">
        {contacted.length ? (
          <>
            {/* Replié (29/11, à sa demande) : les SHOWN premières écoles, les autres au dépliage (case à cocher, sans script). */}
            {contacted.length > SHOWN && <input type="checkbox" id="cv-more" className="cv-more-toggle" />}
            {/* Ordinateur : le tableau. */}
            <table className="cx-table cv-table">
              <thead>
                <tr>
                  <th>École</th>
                  <th className="num">{sortLink('mails', 'E-mails')}</th>
                  <th className="num">{sortLink('ventes', 'Ventes')}</th>
                  <th className="num">{sortLink('taux', 'Taux')}</th>
                </tr>
              </thead>
              <tbody>
                {contacted.map((s, i) => (
                  <tr key={s.key} className={i >= SHOWN ? 'cv-extra' : undefined}>
                    <td>
                      <div className="cv-school">
                        <SchoolLogo s={s} />
                        <div>
                          {s.name}{!s.known && <span className="cx-flag" title="Aucune école du site n’a ce domaine"> ⚑</span>}
                          <small>{[s.domains.join(', '), plural(s.accounts, 'compte')].filter(Boolean).join(' · ')}</small>
                        </div>
                      </div>
                    </td>
                    <td className="num">{n(s.mails)}</td>
                    <td className="num">{n(s.sales)}</td>
                    <td className="num"><strong>{pct(s.rate)}</strong></td>
                  </tr>
                ))}
                {/* Le lien de dépliage juste sous les écoles, avant « Sans ambassadeurs » (29/11, à sa demande). */}
                {contacted.length > SHOWN && (
                  <tr className="cv-more-row">
                    <td colSpan={4}>
                      <label htmlFor="cv-more" className="cv-more">
                        <span className="cv-more-show">Voir les {plural(contacted.length - SHOWN, 'autre école', 'autres écoles')}</span>
                        <span className="cv-more-hide">Réduire</span>
                      </label>
                    </td>
                  </tr>
                )}
                {others.length > 0 && (
                  <tr className="cv-noamb">
                    <td>
                      <div className="cv-school">
                        <span className="cv-logo cv-logo-none" aria-hidden="true">–</span>
                        <div>Sans ambassadeurs<small title={others.map((s) => `${s.name} : ${plural(s.sales, 'vente')}`).join(' · ')}>{noAmbNames}</small></div>
                      </div>
                    </td>
                    <td className="num">0</td>
                    <td className="num">{n(noAmbSales)}</td>
                    <td className="num">—</td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr>
                  <td><div className="cv-school"><span className="cv-logo cv-logo-blank" aria-hidden="true" /><div><strong>Total</strong></div></div></td>
                  <td className="num"><strong>{n(c.mails)}</strong></td>
                  <td className="num"><strong>{n(c.sales)}</strong></td>
                  <td className="num"><strong>{pct(c.rate)}</strong></td>
                </tr>
              </tfoot>
            </table>

            {/* Téléphone : une ligne par école. */}
            <div className="cv-sortbar">Trier : {sortLink('mails', 'E-mails')} {sortLink('ventes', 'Ventes')} {sortLink('taux', 'Taux')}</div>
            <ul className="cv-list">
              {contacted.map((s, i) => (
                <li key={s.key} className={i >= SHOWN ? 'cv-extra' : undefined}>
                  <SchoolLogo s={s} />
                  <div className="cv-list-main">
                    <div className="cv-list-name">{s.name}{!s.known && <span className="cx-flag"> ⚑</span>}</div>
                    <small>{plural(s.mails, 'e-mail')} · {plural(s.sales, 'vente')}</small>
                  </div>
                  <strong>{pct(s.rate)}</strong>
                </li>
              ))}
              {contacted.length > SHOWN && (
                <li className="cv-more-row">
                  <label htmlFor="cv-more" className="cv-more">
                    <span className="cv-more-show">Voir les {plural(contacted.length - SHOWN, 'autre école', 'autres écoles')}</span>
                    <span className="cv-more-hide">Réduire</span>
                  </label>
                </li>
              )}
              {others.length > 0 && (
                <li className="cv-noamb">
                  <span className="cv-logo cv-logo-none" aria-hidden="true">–</span>
                  <div className="cv-list-main"><div className="cv-list-name">Sans ambassadeurs</div><small>{plural(noAmbSales, 'vente')} · {noAmbNames}</small></div>
                  <strong>—</strong>
                </li>
              )}
              <li className="cv-list-total">
                <span className="cv-logo cv-logo-blank" aria-hidden="true" />
                <div className="cv-list-main"><div className="cv-list-name">Total</div><small>{plural(c.mails, 'e-mail')} · {plural(c.sales, 'vente')}</small></div>
                <strong>{pct(c.rate)}</strong>
              </li>
            </ul>
          </>
        ) : <p className="help">Aucun e-mail Smart Mail sur la période{fresh.length ? '' : ' (les chiffres Smart Mail ne sont pas encore arrivés)'}.</p>}

      </section>

      {afterTop}
    </div>
  );
}
