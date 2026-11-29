import Link from 'next/link';
import type { ReactNode } from 'react';
import { GRADES, MIN_SAMPLE, conversionBySchool, type Grade, type SchoolConversion } from '@/lib/conversion';
import { feedFreshness } from '@/lib/sendCalendar';
import { SchoolLogo } from '@/components/private/SchoolLogo';

// /admin › Envois & conversion (28/11) : pour chaque école, les e-mails Smart Mail reçus par ses élèves face à ses ventes
// (lib/conversion.ts). Un seul bloc (29/11) : deux pastilles, « Ventes » (par défaut) et « Taux de conversion », choisissent
// à la fois le podium et le tableau (ordre et colonnes). Sur téléphone, une liste à la place du tableau. Sans script.
type Params = Record<string, string | string[] | undefined>;

// Espace insécable ordinaire entre les milliers (l'espace fine de fr-FR s'affiche mal dans la police du site).
export const n = (v: number) => new Intl.NumberFormat('fr-FR', { useGrouping: 'always' } as Intl.NumberFormatOptions).format(Math.round(v)).replace(/\u202f/g, '\u00a0');
const plural = (v: number, one: string, many = `${one}s`) => `${n(v)} ${v > 1 ? many : one}`;
/** 0,24 % ; 1,8 % ; 12 % */
export const pct = (v: number | null) => (v === null ? '—'
  : `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: v < 1 ? 2 : v < 10 ? 1 : 0, minimumFractionDigits: v > 0 && v < 1 ? 2 : 0 }).format(v)} %`);
const shortDay = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('fr-FR', { timeZone: 'UTC', day: 'numeric', month: 'short' });
const longDay = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('fr-FR', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });
// Même page que le calendrier (29/11) : `keep` garde son mois et son jour. Toujours depuis le début ; « Ventes » par défaut,
// « Taux de conversion » écrit dans l'adresse (podium=taux) pour que le calendrier le garde.
type PodiumKind = 'taux' | 'ventes';
const href = (podium: PodiumKind, keep = '') => `/admin?tab=envois${podium === 'taux' ? '&podium=taux' : ''}${keep}#conversion`;
/** 1 830 € (chiffre d'affaires, sans centimes). */
const eur = (cents: number) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(cents / 100).replace(/\u202f/g, '\u00a0');
const BEST_SAMPLE = 1000;
const SHOWN = 5; // écoles visibles avant « Voir les autres écoles »

const GRADE_TEXT: Record<Grade, string> = { A: 'Excellent', B: 'Bon', C: 'Moyen', D: 'Faible', E: 'Très faible' };
const gradeRule = (g: Grade) => {
  const i = GRADES.findIndex((x) => x.grade === g);
  if (g === 'A') return `1 vente pour ${n(GRADES[0].perSale)} e-mails ou moins`;
  if (g === 'E') return `plus de ${n(GRADES[i - 1].perSale)} e-mails par vente, ou aucune vente`;
  return `1 vente pour ${n(GRADES[i - 1].perSale + 1)} à ${n(GRADES[i].perSale)} e-mails`;
};

type PodiumEntry = { s: SchoolConversion; value: string; sub: string };
/** Podium de 3 écoles (29/11) : la 1re au centre et plus haute, la 2e à gauche, la 3e à droite ; logo, nom, chiffre. */
function Podium({ title, total, entries }: { title: string; total: string; entries: PodiumEntry[] }) {
  return (
    <div className="cv-podium">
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
    </div>
  );
}

/** La note, en lettre sur une pastille sobre. Contour pointillé : trop peu d'e-mails pour qu'elle soit fiable. */
export function GradeLetter({ grade, size = 'md', indicative = false }: { grade: Grade | null; size?: 'md' | 'lg'; indicative?: boolean }) {
  if (!grade) return <span className={`cv-grade cv-none ${size}`} title="Aucun e-mail Smart Mail sur la période">–</span>;
  const title = `Note ${grade} · ${GRADE_TEXT[grade]} : ${gradeRule(grade)}${indicative ? ` · indicative, moins de ${n(MIN_SAMPLE)} e-mails` : ''}`;
  return <span className={`cv-grade g-${grade.toLowerCase()} ${size}${indicative ? ' faint' : ''}`} title={title} role="img" aria-label={title}>{grade}</span>;
}

/** `afterTop` (29/11) : ce qui s'affiche sous le bloc de la conversion (le calendrier des e-mails). */
export default async function Conversion({ params, afterTop }: { params: Params; afterTop?: ReactNode }) {
  const view: PodiumKind = params.podium === 'taux' ? 'taux' : 'ventes';
  const sales = view === 'ventes';
  const [c, fresh] = await Promise.all([conversionBySchool('tout'), feedFreshness()]);
  const keep = ['mois', 'jour'].map((k) => (params[k] ? `&${k}=${encodeURIComponent(String(params[k]))}` : '')).join('');

  const contacted = c.schools.filter((s) => s.mails > 0);
  const others = c.schools.filter((s) => s.mails === 0 && s.sales > 0).sort((a, b) => b.sales - a.sales || a.name.localeCompare(b.name));
  // « Sans ambassadeurs » (29/11) : les ventes des écoles qu'aucun ambassadeur n'a écrites, une ligne comptée dans le Total.
  const noAmbSales = others.reduce((t, s) => t + s.sales, 0);
  const noAmbCents = others.reduce((t, s) => t + s.cents, 0);
  // Ventes d'aujourd'hui (29/11) : la dernière case de la série jour par jour (la période va jusqu'à aujourd'hui, Paris).
  const todayIdx = c.buckets.lastIndexOf(c.to);
  const todayOf = (s: SchoolConversion) => (todayIdx >= 0 ? s.series.sales[todayIdx] ?? 0 : 0);
  const noAmbToday = others.reduce((t, s) => t + todayOf(s), 0);
  const allToday = c.schools.reduce((t, s) => t + todayOf(s), 0);
  /** Colonne « Auj. » de l'onglet Ventes (29/11) : les ventes du jour, en or ; un tiret s'il n'y en a pas. */
  const Auj = ({ v, strong = false }: { v: number; strong?: boolean }) => (
    <td className={`num cv-auj${v > 0 ? ' on' : ''}`} title={v > 0 ? `${plural(v, 'vente')} aujourd’hui` : undefined}>{v > 0 ? (strong ? <strong>+{n(v)}</strong> : `+${n(v)}`) : '—'}</td>
  );
  const todayText = (v: number) => (sales && v > 0 ? ` · +${n(v)} aujourd’hui` : '');
  const noAmbNames = others.slice(0, 6).map((s) => s.name).join(', ') + (others.length > 6 ? ` et ${others.length - 6} autres` : '');
  // Taux : les notes indicatives (trop peu d'e-mails) passent après les autres. Ventes : puis chiffre d'affaires.
  const byRate = (a: SchoolConversion, b: SchoolConversion) => Number(a.indicative) - Number(b.indicative) || (b.rate ?? 0) - (a.rate ?? 0) || b.mails - a.mails;
  const bySales = (a: SchoolConversion, b: SchoolConversion) => b.sales - a.sales || b.cents - a.cents || b.mails - a.mails;
  const rows = [...contacted].sort(sales ? bySales : byRate);
  // Podium du taux : les écoles d'au moins BEST_SAMPLE e-mails d'abord (2 ventes sur 450 e-mails ne disent pas grand-chose),
  // jamais une note indicative ni une école sans vente. Podium des ventes : toutes les écoles qui ont vendu.
  const ranked = contacted.filter((s) => !s.indicative && s.sales > 0).sort(byRate);
  const rateTop = [...ranked.filter((s) => s.mails >= BEST_SAMPLE), ...ranked.filter((s) => s.mails < BEST_SAMPLE)].slice(0, 3);
  const salesTop = c.schools.filter((s) => s.sales > 0).sort(bySales).slice(0, 3);
  const span = c.from === c.to ? longDay(c.from) : `du ${shortDay(c.from)} au ${shortDay(c.to)}`;
  const cols = 4;
  const more = rows.length > SHOWN;
  const moreLabel = (
    <label htmlFor="cv-more" className="cv-more">
      <span className="cv-more-show">Voir les {plural(rows.length - SHOWN, 'autre école', 'autres écoles')}</span>
      <span className="cv-more-hide">Réduire</span>
    </label>
  );

  return (
    // Un seul bloc ancré (#conversion) : en-tête et pastilles, podium, tableau ; le calendrier (afterTop) dessous.
    <div id="conversion" className="cv-block">
      <section className="cx-card cv">
        <div className="cx-toolbar cv-head">
          <h2>Conversion par école <small>· {span}</small></h2>
          <nav className="cx-pills" aria-label="Classement">
            <Link href={href('ventes', keep)} aria-current={sales ? 'page' : undefined}>Ventes</Link>
            <Link href={href('taux', keep)} aria-current={!sales ? 'page' : undefined}>Taux de conversion</Link>
          </nav>
        </div>

        {sales ? (
          <Podium title="Ventes" total={`${plural(c.sales, 'vente')} · ${eur(c.cents)}`}
            entries={salesTop.map((s) => ({ s, value: n(s.sales), sub: `${s.sales > 1 ? 'ventes' : 'vente'} · ${eur(s.cents)}` }))} />
        ) : (
          <Podium title="Taux de conversion" total={c.mails ? `${pct(c.rate)} sur l’ensemble` : 'aucun e-mail pour l’instant'}
            entries={rateTop.map((s) => ({ s, value: pct(s.rate), sub: `${plural(s.sales, 'vente')} · ${n(s.mails)} e-mails` }))} />
        )}

        {rows.length || others.length ? (
          <>
            {/* Replié : les SHOWN premières écoles, les autres au dépliage (case à cocher, sans script). */}
            {more && <input type="checkbox" id="cv-more" className="cv-more-toggle" />}
            {/* Ordinateur : le tableau, ses colonnes selon la pastille. */}
            <table className="cx-table cv-table">
              <thead>
                <tr>
                  <th>École</th>
                  {sales ? (
                    <><th className="num">Ventes ↓</th><th className="num" title="Ventes d’aujourd’hui">Auj.</th><th className="num">CA</th></>
                  ) : (
                    <><th className="num">E-mails</th><th className="num">Ventes</th><th className="num">Taux ↓</th></>
                  )}
                </tr>
              </thead>
              <tbody>
                {rows.map((s, i) => (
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
                    {sales ? (
                      <><td className="num"><strong>{n(s.sales)}</strong></td><Auj v={todayOf(s)} /><td className="num">{eur(s.cents)}</td></>
                    ) : (
                      <><td className="num">{n(s.mails)}</td><td className="num">{n(s.sales)}</td><td className="num"><strong>{pct(s.rate)}</strong></td></>
                    )}
                  </tr>
                ))}
                {/* Le lien de dépliage juste sous les écoles, avant « Sans ambassadeurs ». */}
                {more && <tr className="cv-more-row"><td colSpan={cols}>{moreLabel}</td></tr>}
                {others.length > 0 && (
                  <tr className="cv-noamb">
                    <td>
                      <div className="cv-school">
                        <span className="cv-logo cv-logo-none" aria-hidden="true">–</span>
                        <div>Sans ambassadeurs<small title={others.map((s) => `${s.name} : ${plural(s.sales, 'vente')}`).join(' · ')}>{noAmbNames}</small></div>
                      </div>
                    </td>
                    {sales ? (
                      <><td className="num"><strong>{n(noAmbSales)}</strong></td><Auj v={noAmbToday} /><td className="num">{eur(noAmbCents)}</td></>
                    ) : (
                      <><td className="num">0</td><td className="num">{n(noAmbSales)}</td><td className="num">—</td></>
                    )}
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr>
                  <td><div className="cv-school"><span className="cv-logo cv-logo-blank" aria-hidden="true" /><div><strong>Total</strong></div></div></td>
                  {sales ? (
                    <><td className="num"><strong>{n(c.sales)}</strong></td><Auj v={allToday} strong /><td className="num"><strong>{eur(c.cents)}</strong></td></>
                  ) : (
                    <><td className="num"><strong>{n(c.mails)}</strong></td><td className="num"><strong>{n(c.sales)}</strong></td><td className="num"><strong>{pct(c.rate)}</strong></td></>
                  )}
                </tr>
              </tfoot>
            </table>

            {/* Téléphone : une ligne par école. */}
            <ul className="cv-list">
              {rows.map((s, i) => (
                <li key={s.key} className={i >= SHOWN ? 'cv-extra' : undefined}>
                  <SchoolLogo s={s} />
                  <div className="cv-list-main">
                    <div className="cv-list-name">{s.name}{!s.known && <span className="cx-flag"> ⚑</span>}</div>
                    <small>{sales ? plural(s.sales, 'vente') : `${plural(s.mails, 'e-mail')} · ${plural(s.sales, 'vente')}`}{todayText(todayOf(s))}</small>
                  </div>
                  <strong>{sales ? eur(s.cents) : pct(s.rate)}</strong>
                </li>
              ))}
              {more && <li className="cv-more-row">{moreLabel}</li>}
              {others.length > 0 && (
                <li className="cv-noamb">
                  <span className="cv-logo cv-logo-none" aria-hidden="true">–</span>
                  <div className="cv-list-main"><div className="cv-list-name">Sans ambassadeurs</div><small>{plural(noAmbSales, 'vente')}{todayText(noAmbToday)} · {noAmbNames}</small></div>
                  <strong>{sales ? eur(noAmbCents) : '—'}</strong>
                </li>
              )}
              <li className="cv-list-total">
                <span className="cv-logo cv-logo-blank" aria-hidden="true" />
                <div className="cv-list-main"><div className="cv-list-name">Total</div><small>{sales ? plural(c.sales, 'vente') : `${plural(c.mails, 'e-mail')} · ${plural(c.sales, 'vente')}`}{todayText(allToday)}</small></div>
                <strong>{sales ? eur(c.cents) : pct(c.rate)}</strong>
              </li>
            </ul>
          </>
        ) : <p className="help">Aucun e-mail Smart Mail pour l’instant{fresh.length ? '' : ' (les chiffres Smart Mail ne sont pas encore arrivés)'}.</p>}
      </section>

      {afterTop}
    </div>
  );
}
