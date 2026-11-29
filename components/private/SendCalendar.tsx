import Link from 'next/link';
import type { ReactNode } from 'react';
import { calendarDay, calendarMonth, feedFreshness, plannedByDay, sendPlan, type CalendarDay, type PlannedAccount, type PlanState } from '@/lib/sendCalendar';

// /admin › Calendrier (28/11) : les e-mails « Dear Students » (« Chers étudiants ») envoyés chaque jour par Smart Mail, un
// par élève, heure de Paris. Depuis le 29/11, rien d'autre n'est compté : ni rappels de paiement, ni connexions et mots de
// passe, ni tickets (ce sont les e-mails du site, à part dans /admin?tab=emails). Un mois en grille (les ventes du jour en
// dessous), les envois programmés, et le détail du jour choisi compte par compte. Dessiné sur le serveur, sans script.
type Params = Record<string, string | string[] | undefined>;

const SERVER: Record<string, string> = { 'smartmail-ovh': 'OVH', 'smartmail-paris': 'Paris' };
const server = (s: string) => SERVER[s] ?? s.replace(/^smartmail-/, '');

// Espace insécable ordinaire entre les milliers (l'espace fine de fr-FR disparaît dans certains textes, 28/11).
const n = (v: number) => new Intl.NumberFormat('fr-FR').format(v).replace(/\u202f/g, '\u00a0');
const compact = (v: number) => (v < 10_000 ? n(v) : new Intl.NumberFormat('fr-FR', { notation: 'compact', maximumFractionDigits: 1 }).format(v));
const plural = (v: number, one: string, many = `${one}s`) => `${n(v)} ${v > 1 ? many : one}`;
const parisDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
const longDay = (day: string, opts: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString('fr-FR', { timeZone: 'UTC', ...opts });
const monthLabel = (month: string) => new Date(`${month}-15T12:00:00Z`).toLocaleDateString('fr-FR', { timeZone: 'UTC', month: 'long', year: 'numeric' });
const shiftMonth = (month: string, by: number) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 15)).toISOString().slice(0, 7);
};
// Onglet « Envois & conversion » (29/11) : `keep` garde la période et le tri de la conversion, affichée sur la même page.
const href = (month: string, day?: string, keep = '') => `/admin?tab=envois&mois=${month}${day ? `&jour=${day}` : ''}${keep}${day ? '#jour' : '#calendrier'}`;
const total = (d: CalendarDay) => d.smartmail;
const WEEK = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];

// Intensité de la case : 5 niveaux sur une échelle logarithmique (un jour à 9 000 mails écraserait sinon tous les autres).
/** Bâton hachuré « dessiné à la main » (29/11, d'après sa maquette) : hauteur selon les e-mails du jour, contour un peu
 *  irrégulier mais toujours le même pour un jour donné. */
function SketchBar({ t, max, seed }: { t: number; max: number; seed: number }) {
  const W = 34, H = 70;
  const h = Math.max(7, Math.round((t / Math.max(1, max)) * H));
  const j = (k: number) => ((((seed * 9301 + k * 49297) % 233280) + 233280) % 233280 / 233280 - 0.5) * 2.4;
  const pts = [[2 + j(1), 2 + j(2)], [W - 2 + j(3), 2 + j(4)], [W - 2 + j(5), h + 2 + j(6) / 2], [2 + j(7), h + 2 + j(8) / 2]]
    .map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const id = `sc-hatch-${seed}`;
  return (
    <svg className="sc-bar" width={W} height={h + 4} viewBox={`0 0 ${W} ${h + 4}`} aria-hidden="true" style={{ transform: `rotate(${(j(9) * 0.8).toFixed(2)}deg)` }}>
      <defs>
        <pattern id={id} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="5" className="sc-hatch" /></pattern>
      </defs>
      <polygon points={pts} className="sc-bar-fill" />
      <polygon points={pts} fill={`url(#${id})`} />
      <polygon points={pts} className="sc-bar-edge" />
    </svg>
  );
}

/** 24 barres, une par heure de Paris. */
function Hours({ hours, w = 120, h = 26, axis = false }: { hours: number[]; w?: number; h?: number; axis?: boolean }) {
  const max = Math.max(1, ...hours);
  const top = axis ? 14 : 0, bottom = axis ? 16 : 0, inner = h - top - bottom;
  const bw = w / 24;
  return (
    <svg className="sc-hours" viewBox={`0 0 ${w} ${h}`} width={w} height={h} role="img"
      aria-label={hours.map((v, i) => (v ? `${i} h : ${v}` : '')).filter(Boolean).join(', ') || 'aucun envoi'}>
      {axis && <line x1={0} x2={w} y1={top + inner} y2={top + inner} stroke="var(--line)" />}
      {hours.map((v, i) => {
        const bh = v ? Math.max(2, (v / max) * inner) : 0;
        return (
          <g key={i}>
            {v > 0 && <rect x={i * bw + bw * 0.14} y={top + inner - bh} width={bw * 0.72} height={bh} rx={Math.min(2, bw * 0.2)} fill="var(--navy)"><title>{`${i} h – ${i + 1} h : ${n(v)}`}</title></rect>}
            {axis && v > 0 && v === max && <text x={i * bw + bw / 2} y={top + inner - bh - 3} textAnchor="middle" className="sc-axis">{n(v)}</text>}
            {axis && i % 3 === 0 && <text x={i * bw + bw / 2} y={h - 3} textAnchor="middle" className="sc-axis">{i} h</text>}
          </g>
        );
      })}
    </svg>
  );
}

/** `between` : ce qui s'affiche entre le calendrier et les envois programmés (la conversion par école, 29/11).
 *  `around` (29/11) : place la carte du calendrier ailleurs (sous les podiums de la conversion) ; remplace `between`. */
export default async function SendCalendar({ params, between, around }: { params: Params; between?: ReactNode; around?: (calendar: ReactNode) => ReactNode }) {
  const today = parisDay();
  const askedMonth = String(params.mois ?? '');
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(askedMonth) ? askedMonth : today.slice(0, 7);
  const askedDay = String(params.jour ?? '');
  const day = /^\d{4}-\d{2}-\d{2}$/.test(askedDay) && askedDay.startsWith(month) && !Number.isNaN(Date.parse(askedDay))
    ? askedDay : today.startsWith(month) ? today : '';
  const keep = ['periode', 'tri'].map((k) => (params[k] ? `&${k}=${encodeURIComponent(String(params[k]))}` : '')).join('');
  const go = (month: string, day?: string) => href(month, day, keep);

  const [days, fresh, plan] = await Promise.all([
    calendarMonth(month), feedFreshness(),
    // Envois programmés (28/11) : jamais bloquants pour le calendrier.
    sendPlan().catch((e) => { console.error('[calendrier] programmation', e); return [] as PlannedAccount[]; }),
  ]);
  const planned = plannedByDay(plan);
  const plannedOf = (d: string) => (d >= today ? planned.get(d) ?? 0 : 0);
  const plannedMonth = days.reduce((s, d) => s + plannedOf(d.day), 0);
  const max = Math.max(0, ...days.map(total));
  const sum = (f: (d: CalendarDay) => number) => days.reduce((s, d) => s + f(d), 0);
  const best = days.reduce<CalendarDay | null>((a, d) => (total(d) > (a ? total(a) : 0) ? d : a), null);
  const [y, m] = month.split('-').map(Number);
  const offset = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7; // lundi en premier
  const stale = fresh.filter((f) => Date.now() - f.at.getTime() > 30 * 60_000);

  const calendar = (
    <section className="cx-card sc" id="calendrier">
      <div className="cx-toolbar">
        <h2>E-mails <small>· {monthLabel(month)}</small></h2>
        <nav className="sc-nav" aria-label="Mois">
          <Link className="btn btn-sm btn-ghost" href={go(shiftMonth(month, -1))} aria-label="Mois précédent">‹ {monthLabel(shiftMonth(month, -1)).split(' ')[0]}</Link>
          {!today.startsWith(month) && <Link className="btn btn-sm btn-ghost" href={go(today.slice(0, 7), today)}>Aujourd’hui</Link>}
          {shiftMonth(month, 1) <= shiftMonth(today.slice(0, 7), 1) && ( /* le mois prochain : ses envois programmés */
            <Link className="btn btn-sm btn-ghost" href={go(shiftMonth(month, 1))} aria-label="Mois suivant">{monthLabel(shiftMonth(month, 1)).split(' ')[0]} ›</Link>
          )}
        </nav>
      </div>

      {/* Les chiffres du mois, repliés (29/11) : une ligne de résumé, les tuiles au dépliage. */}
      <details className="sc-sumfold">
        <summary>
          {/* Pastilles aux couleurs de la grille (29/11) : envoyés en bleu (cases), ventes en or, prévus en pointillé. */}
          <span className="sc-sumline">
            <b>Chiffres du mois</b>
            <span className="sc-pill sent"><b>{n(sum(total))}</b> envoyés</span>
            <span className="sc-pill sales"><b>{n(sum((d) => d.sales))}</b> vente{sum((d) => d.sales) > 1 ? 's' : ''}</span>
            {month >= today.slice(0, 7) && plannedMonth > 0 && <span className="sc-pill plan"><b>≈ {n(plannedMonth)}</b> prévus</span>}
          </span>
        </summary>
        <div className="sc-sum">
          <div><span>Envoyés ce mois</span><strong>{n(sum(total))}</strong><small>reçus par les élèves</small></div>
          <div><span>Ventes du mois</span><strong>{n(sum((d) => d.sales))}</strong><small>payées, hors invités et tests</small></div>
          <div><span>Meilleur jour</span><strong>{best ? n(total(best)) : '—'}</strong><small>{best ? longDay(best.day, { weekday: 'long', day: 'numeric', month: 'long' }) : 'aucun envoi ce mois-ci'}</small></div>
          {month >= today.slice(0, 7) && (
            <div><span>Prévus</span><strong>{plannedMonth ? `≈ ${n(plannedMonth)}` : '0'}</strong><small><a href="#prevus">d’ici le {longDay(days[days.length - 1].day, { day: 'numeric', month: 'long' })}, programmés</a></small></div>
          )}
        </div>
      </details>

      <div className="sc-grid">
        {WEEK.map((w) => <div key={w} className="sc-dow" aria-hidden="true">{w}</div>)}
        {Array.from({ length: offset }, (_, i) => <div key={`v${i}`} className="sc-blank" aria-hidden="true" />)}
        {days.map((d) => {
          const t = total(d);
          const future = d.day > today;
          const p = plannedOf(d.day);
          const label = future
            ? `${longDay(d.day)} : ≈ ${plural(p, 'e-mail')} prévu${p > 1 ? 's' : ''}`
            : `${longDay(d.day)} : ${plural(t, 'e-mail')}, ${plural(d.sales, 'vente')}${p ? `, ≈ ${n(p)} encore prévus` : ''}`;
          const body = (
            <>
              <span className="sc-date">{Number(d.day.slice(8))}</span>
              {future && p > 0 && (
                <>
                  <strong className="sc-total"><span className="sc-full">≈ {n(p)}</span><span className="sc-short">≈{compact(p)}</span></strong>
                  <small className="sc-line">prévus</small>
                </>
              )}
              {!future && !t && !d.sales && !p && d.day !== today && <small className="sc-none">aucun envoi</small>}
              {!future && (t > 0 || d.sales > 0 || d.day === today) && (
                <>
                  <strong className="sc-total"><span className="sc-full">{n(t)}</span><span className="sc-short">{compact(t)}</span></strong>
                  <small className="sc-line">envoyés</small>
                  <small className={`sc-sales${d.sales ? ' on' : ''}`}>{d.sales ? plural(d.sales, 'vente') : '0 vente'}</small>
                  {t > 0 && <SketchBar t={t} max={max} seed={Number(d.day.slice(8))} />}
                </>
              )}
              {!future && p > 0 && <small className="sc-plan">+ ≈ {n(p)} prévus</small>}
            </>
          );
          const cls = `sc-day${!future && t > 0 ? ' has-bar' : ''}${d.day === today ? ' today' : ''}${d.day === day ? ' sel' : ''}${future ? (p ? ' planned' : ' future') : ''}`;
          return future && !p
            ? <div key={d.day} className={cls} aria-hidden="true">{body}</div>
            : <Link key={d.day} className={cls} href={go(month, d.day)} aria-label={label} aria-current={d.day === day ? 'date' : undefined}>{body}</Link>;
        })}
      </div>

      <div className="sc-foot">
        {/* Texte d'explication retiré (29/11, à sa demande) : seule une alerte reste, quand Smart Mail ne donne plus ses chiffres. */}
        {(!fresh.length || stale.length > 0) && (
          <p className="help"><strong className="cx-flag">{fresh.length
            ? `⚑ ${stale.map((f) => server(f.source)).join(' et ')} ne donne plus ses chiffres depuis plus de 30 min : le calendrier n’est pas à jour.`
            : '⚑ Aucun chiffre Smart Mail reçu pour l’instant.'}</strong></p>
        )}
      </div>
    </section>
  );

  return (
    <>
      {around ? around(calendar) : <>{calendar}{between}</>}

      <Planned plan={plan} />

      {day && <DayDetail day={day} today={today} plan={plan} />}
    </>
  );
}

async function DayDetail({ day, today, plan }: { day: string; today: string; plan: PlannedAccount[] }) {
  const coming = dayEvents(plan, day);
  if (day > today) {
    const sum = coming.reduce((s, e) => s + e.n, 0);
    return (
      <section className="cx-card sc-detail" id="jour">
        <h2>{longDay(day)} <small>· ≈ {plural(sum, 'e-mail')} prévu{sum > 1 ? 's' : ''}</small></h2>
        {coming.length ? <ComingTable events={coming} /> : <p className="help">Rien de programmé ce jour-là.</p>}
      </section>
    );
  }
  const d = await calendarDay(day);
  const smTotal = d.accounts.reduce((s, a) => s + a.total, 0);
  const hours = Array.from({ length: 24 }, (_, i) => d.accounts.reduce((s, a) => s + a.hours[i], 0));
  const first = hours.findIndex((v) => v > 0), last = 23 - [...hours].reverse().findIndex((v) => v > 0);

  return (
    <section className="cx-card sc-detail" id="jour">
      <h2>{longDay(day)} <small>· {plural(smTotal, 'e-mail')}</small></h2>
      <div className="sc-sum">
        <div><span>Envoyés</span><strong>{n(smTotal)}</strong><small>{d.accounts.length ? `${plural(d.accounts.length, 'compte')}${first >= 0 ? `, de ${first} h à ${last + 1} h` : ''}` : 'aucun envoi'}</small></div>
        <div><span>Ventes du jour</span><strong>{n(d.sales)}</strong><small>payées, hors invités et tests</small></div>
      </div>

      {coming.length > 0 && (
        <>
          <h3 className="sc-h3">Encore prévus aujourd’hui · ≈ {plural(coming.reduce((s, e) => s + e.n, 0), 'e-mail')}</h3>
          <ComingTable events={coming} />
        </>
      )}

      <h3 className="sc-h3">Heure par heure</h3>
      {smTotal ? (
        <>
          <div className="sc-dayhours"><Hours hours={hours} w={720} h={110} axis /></div>
          <div className="cx-scroll">
            <table className="cx-table">
              <thead><tr><th>École</th><th>Compte</th><th>Serveur</th><th>Heures</th><th className="num">Mails</th></tr></thead>
              <tbody>
                {d.accounts.map((a) => (
                  <tr key={`${a.source}:${a.account}`}>
                    <td>{a.school || a.domain || '—'}{a.school && a.domain ? <small>{a.domain}</small> : null}</td>
                    <td>{a.firstName ? a.firstName[0].toUpperCase() + a.firstName.slice(1) : `Compte n° ${a.account}`}<small>{a.firstName ? `n° ${a.account}` : ''}{a.firstName && !a.active ? ' · ' : ''}{a.active ? '' : 'compte fermé'}</small></td>
                    <td>{server(a.source)}</td>
                    <td><Hours hours={a.hours} /></td>
                    <td className="num"><strong>{n(a.total)}</strong></td>
                  </tr>
                ))}
                {d.accounts.length > 1 && <tr><td colSpan={4}><strong>Total</strong></td><td className="num"><strong>{n(smTotal)}</strong></td></tr>}
              </tbody>
            </table>
          </div>
        </>
      ) : <p className="help">Aucun e-mail ce jour-là{d.feeds.length ? '' : ' (les chiffres Smart Mail ne sont pas encore arrivés)'}.</p>}

    </section>
  );
}

// ─── Envois programmés (28/11) ───────────────────────────────────────────────────────────────────────────────────────

const STATE: Record<PlanState, { label: string; tone: string }> = {
  programme: { label: 'Programmé', tone: 'ok' }, reconnexion: { label: 'Reconnexion', tone: 'warn' }, retard: { label: 'En retard', tone: 'warn' },
  erreur: { label: 'Erreur', tone: 'bad' }, pause: { label: 'En pause', tone: 'muted' }, arrete: { label: 'Arrêté', tone: 'muted' },
};
const who = (a: PlannedAccount) => a.school || a.domain || '—';
/** Le statut en deux ou trois mots, d'après le message de Smart Mail. */
function shortStatus(a: PlannedAccount) {
  const m = a.message;
  if (/Microsoft a bloqué/i.test(m)) return 'Bloqué par Microsoft';
  if (/Google demande de se reconnecter|Gmail/i.test(m)) return 'Gmail à reconnecter';
  if (/reconnex/i.test(m)) return 'Reconnexion';
  if (/Aucun élève à qui envoyer/i.test(m)) return 'Liste vide';
  if (/erreur/i.test(m)) return 'Erreur';
  return STATE[a.state].label;
}
const accountName = (a: PlannedAccount) => (a.firstName ? a.firstName[0].toUpperCase() + a.firstName.slice(1) : `Compte n° ${a.id}`);
const dayOfMs = (ms: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date(ms));
const hmFr = (ms: number) => new Date(ms).toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' }).replace(':', ' h ');
function when(ms: number) {
  const today = parisDay(), d = dayOfMs(ms);
  const tomorrow = new Date(Date.parse(`${today}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  if (d === today) return `aujourd’hui ${hmFr(ms)}`;
  if (d === tomorrow) return `demain ${hmFr(ms)}`;
  return `${longDay(d, { weekday: 'short', day: 'numeric', month: 'short' })} ${hmFr(ms)}`;
}
const every = (min: number) => (min >= 1380 ? '1 envoi par jour' : min >= 120 ? `toutes les ${Math.round(min / 60)} h` : `toutes les ${min} min`);
const remainingText = (a: PlannedAccount) => (a.remaining > 0 ? n(a.remaining) : a.collecting !== null ? `liste en cours (${n(a.collecting)} relevés)` : '0');
const endText = (a: PlannedAccount) => (a.endsAt ? longDay(dayOfMs(a.endsAt), { day: 'numeric', month: 'short', year: 'numeric' }) : a.remaining > 0 ? 'dans plus de 2 ans' : '—');

type Coming = { at: number; n: number; a: PlannedAccount };
function dayEvents(plan: PlannedAccount[], day: string): Coming[] {
  const out: Coming[] = [];
  for (const a of plan) for (const e of a.events) if (dayOfMs(e.at) === day) out.push({ ...e, a });
  return out.sort((x, y) => x.at - y.at);
}

function ComingTable({ events }: { events: Coming[] }) {
  return (
    <>
      <table className="cx-table cv-table">
        <thead><tr><th>Heure</th><th>École</th><th>Compte</th><th>Serveur</th><th className="num">E-mails</th></tr></thead>
        <tbody>
          {events.map((e) => (
            <tr key={`${e.a.key}:${e.at}`}>
              <td>{hmFr(e.at)}</td><td>{who(e.a)}</td><td>{accountName(e.a)}</td><td>{server(e.a.source)}</td>
              <td className="num">≈ {n(e.n)}{e.a.remaining === 0 && e.a.collecting !== null ? <small>liste en cours</small> : null}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="cv-list">
        {events.map((e) => (
          <li key={`${e.a.key}:${e.at}`}>
            <div className="cv-list-main"><div className="cv-list-name">{who(e.a)}</div><small>{hmFr(e.at)} · {accountName(e.a)} · {server(e.a.source)}</small></div>
            <strong>≈ {n(e.n)}</strong>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Ce que chaque compte Smart Mail va envoyer, et les envois arrêtés qu'il faut relancer. */
function Planned({ plan }: { plan: PlannedAccount[] }) {
  const on = plan.filter((a) => a.state === 'programme');
  // À débloquer : tout envoi arrêté qui a encore des élèves, et toute erreur, même liste vide (Jaspreet, 29/11 : tri échoué).
  // Programmations annulées masquées partout (29/11, à sa demande) : un arrêt voulu, pas un blocage (NEOMA de Celina sur
  // Paris, compte fermé et envoi annulé le 22/11 sans rien envoyer ; gmail.com n° 9, annulé le 14/11).
  const shown = plan.filter((a) => !/Programmation annulée/i.test(a.message));
  const stuck = shown.filter((a) => (a.state === 'reconnexion' || a.state === 'retard' || a.state === 'erreur' || a.state === 'pause') && (a.remaining > 0 || a.collecting !== null || a.state === 'erreur'));
  const stopped = shown.filter((a) => a.state === 'arrete' && a.remaining > 0);
  const perDay = on.reduce((s, a) => s + (Number.isFinite(a.perDay) ? a.perDay : 0), 0);
  const waiting = stuck.reduce((s, a) => s + a.remaining, 0);
  return (
    <section className="cx-card sc-detail" id="prevus">
      <h2>Envois programmés <small>· {on.length ? `${plural(on.length, 'compte')}, ≈ ${n(perDay)} e-mails par jour` : 'aucun'}</small></h2>
      {on.length > 0 ? (
        <>
          <table className="cx-table cv-table">
            <thead><tr><th>École</th><th>Compte</th><th>Prochain envoi</th><th className="num">Par envoi</th><th>Rythme</th><th className="num">Élèves restants</th><th>Fin estimée</th></tr></thead>
            <tbody>
              {on.map((a) => (
                <tr key={a.key}>
                  <td>{who(a)}{a.school && a.domain ? <small>{a.domain}</small> : null}</td>
                  <td>{accountName(a)}<small>{server(a.source)}</small></td>
                  <td className="sp-next"><strong>{a.events[0] ? when(a.events[0].at) : '—'}</strong></td>
                  <td className="num">{n(a.perSend)}</td>
                  <td>{every(a.everyMin)}<small>{a.startHour} h – {a.endHour} h{a.maxDay ? ` · ${n(a.maxDay)} max par jour` : ''}</small></td>
                  <td className="num">{remainingText(a)}</td>
                  <td>{endText(a)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="cv-list">
            {on.map((a) => (
              <li key={a.key}>
                <div className="cv-list-main">
                  <div className="cv-list-name">{who(a)}</div>
                  <small>{accountName(a)} · {n(a.perSend)} par envoi, {every(a.everyMin).replace('1 envoi par jour', '1 fois par jour')} · {remainingText(a)} restants</small>
                </div>
                <strong className="sp-next">{a.events[0] ? when(a.events[0].at) : '—'}</strong>
              </li>
            ))}
          </ul>
        </>
      ) : <p className="help">Aucun envoi programmé pour l’instant.</p>}

      {stuck.length > 0 && (
        <>
          <h3 className="sc-h3">À débloquer · {plural(stuck.length, 'compte')}, {n(waiting)} élèves en attente</h3>
          {/* Compact (29/11) : « École : statut » ; le message de Smart Mail et le reste au survol. */}
          <ul className="sp-stuck">
            {stuck.map((a) => (
              <li key={a.key} title={`${accountName(a)} (${server(a.source)}) · ${remainingText(a)} élèves restants · ${a.message}`}>
                <span className="sp-school">{who(a)}</span> : <span className={`cx-badge tone-${STATE[a.state].tone}`}>{shortStatus(a)}</span>
              </li>
            ))}
          </ul>
        </>
      )}

      {stopped.length > 0 && (
        <details className="cv-details">
          <summary>Comptes arrêtés avec des élèves restants · {plural(stopped.length, 'compte')}, {n(stopped.reduce((s, a) => s + a.remaining, 0))} élèves</summary>
          <ul className="cv-plain">{stopped.map((a) => <li key={a.key}><span>{who(a)} · {accountName(a)}{a.active ? '' : ' (compte fermé)'}</span><span>{plural(a.remaining, 'restant')} · {a.message}</span></li>)}</ul>
        </details>
      )}

      <p className="help cv-help">
        Prévisions d’après la programmation de chaque compte dans Smart Mail (prochain envoi, élèves par envoi, attente entre deux envois, plafond par jour, fenêtre horaire), mises à jour toutes les 10 minutes.
        Un envoi peut partir quelques minutes plus tard, ou pas du tout si l’ambassadeur doit se reconnecter.
      </p>
    </section>
  );
}
