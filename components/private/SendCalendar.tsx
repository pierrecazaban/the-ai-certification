import Link from 'next/link';
import { SchoolLogo } from '@/components/private/SchoolLogo';
import DayCards from '@/components/private/DayCards';
import type { ReactNode } from 'react';
import { calendarMonth, calendarMonthDetail, feedFreshness, plannedByDay, type CalendarDay, type DayDetail, type PlannedAccount, type PlanState } from '@/lib/sendCalendar';
import { dashMonthDetail, dashPlan } from '@/lib/dashCache';
import DashFresh from '@/components/private/DashFresh';

// /admin › Calendrier (28/11) : les e-mails « Dear Students » (« Chers étudiants ») envoyés chaque jour par Smart Mail, un
// par élève, heure de Paris. Depuis le 29/11, rien d'autre n'est compté : ni rappels de paiement, ni connexions et mots de
// passe, ni tickets (ce sont les e-mails du site, à part dans /admin?tab=emails). Un mois en grille (les ventes du jour en
// dessous), les envois programmés, et le détail du jour choisi compte par compte. Dessiné sur le serveur, sans script.
type Params = Record<string, string | string[] | undefined>;

const SERVER: Record<string, string> = { 'smartmail-ovh': 'OVH', 'smartmail-paris': 'Paris' };
const server = (s: string) => SERVER[s] ?? s.replace(/^smartmail-/, '');

// Espace insécable ordinaire entre les milliers (l'espace fine de fr-FR disparaît dans certains textes, 28/11).
const n = (v: number) => new Intl.NumberFormat('fr-FR').format(v).replace(/\u202f/g, '\u00a0');
// Version courte des cases sur téléphone (29/11) : 365 ; 4,1k ; 9,5k ; 12k (une case fait ~45 px de large).
const compact = (v: number) => (v < 1000 ? n(v) : `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: v < 10_000 ? 1 : 0 }).format(v / 1000)}k`);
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
// Dans le Dashboard depuis le 29/11 (plus d'onglet « Envois ») : les liens restent sur /admin.
const href = (month: string, day?: string, keep = '') => `/admin?mois=${month}${day ? `&jour=${day}` : ''}${keep}${day ? '#jour' : '#calendrier'}`;
const total = (d: CalendarDay) => d.smartmail;
const WEEK = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];

/** `between` : ce qui s'affiche entre le calendrier et les envois programmés (la conversion par école, 29/11).
 *  `around` (29/11) : place la carte du calendrier ailleurs (sous les podiums de la conversion) ; remplace `between`. */
/** Horloge (30/11, à sa demande, à la place de « ≈ ») : devant un nombre d'e-mails programmés, pas encore partis. */
function Clock() {
  return (
    <svg className="sc-clock" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.2 2" />
    </svg>
  );
}

export default async function SendCalendar({ params, between, around }: { params: Params; between?: ReactNode; around?: (calendar: ReactNode) => ReactNode }) {
  const today = parisDay();
  const askedMonth = String(params.mois ?? '');
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(askedMonth) ? askedMonth : today.slice(0, 7);
  const askedDay = String(params.jour ?? '');
  // Jour choisi : seulement quand on clique un jour (29/11) ; les envois du jour sont déjà dans « Prochains envois ».
  const day = /^\d{4}-\d{2}-\d{2}$/.test(askedDay) && askedDay.startsWith(month) && !Number.isNaN(Date.parse(askedDay)) ? askedDay : '';
  // Même page que la conversion (Dashboard) : ses liens gardent la vue choisie (podium=taux).
  const keep = params.podium === 'taux' ? '&podium=taux' : '';
  const go = (month: string, day?: string) => href(month, day, keep);
  // Carte d'un jour (29/11) : ouverte par-dessus la page, sans faire défiler ; fermée en revenant au mois.
  const dayHref = (d: string) => `/admin?mois=${month}&jour=${d}${keep}`;
  const closeHref = `/admin?mois=${month}${keep}`;

  // Programmation et détail du mois en cours : dernier calcul gardé (lib/dashCache.ts, 03/12), affiché tout de suite et
  // rafraîchi en arrière-plan s'il a plus d'une minute. Un autre mois est calculé à la demande.
  const current = month === today.slice(0, 7);
  const [days, fresh, planned_, detailed] = await Promise.all([
    calendarMonth(month), feedFreshness(),
    // Envois programmés (28/11) : jamais bloquants pour le calendrier.
    dashPlan().catch((e) => { console.error('[calendrier] programmation', e); return { data: [] as PlannedAccount[], stale: false }; }),
    // Détail de tous les jours du mois d'un coup (29/11) : les cartes s'ouvrent ensuite sans recharger la page.
    (current ? dashMonthDetail(month) : calendarMonthDetail(month).then((data) => ({ data, stale: false })))
      .catch((e) => { console.error('[calendrier] détail du mois', e); return { data: new Map<string, DayDetail>(), stale: false }; }),
  ]);
  const plan = planned_.data, detail = detailed.data;
  const cacheStale = planned_.stale || detailed.stale;
  const planned = plannedByDay(plan);
  const plannedOf = (d: string) => (d >= today ? planned.get(d) ?? 0 : 0);
  const plannedMonth = days.reduce((s, d) => s + plannedOf(d.day), 0);
  const sum = (f: (d: CalendarDay) => number) => days.reduce((s, d) => s + f(d), 0);
  const [y, m] = month.split('-').map(Number);
  const offset = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7; // lundi en premier
  const stale = fresh.filter((f) => Date.now() - f.at.getTime() > 30 * 60_000);

  const calendar = (
    <section className="cx-card sc" id="calendrier">
      <DashFresh stale={cacheStale} />
      {/* En-tête du calendrier (29/11, « fusionne avec le calendrier »): le mois entre deux flèches, les chiffres du mois en
          texte à droite ; plus de gros boutons, de pastilles ni de tuiles. Le titre « E-mails » est porté par l'onglet. */}
      <div className="sc-head">
        <nav className="sc-month" aria-label="Mois">
          <Link className="sc-arrow" href={go(shiftMonth(month, -1))} aria-label={`Mois précédent : ${monthLabel(shiftMonth(month, -1))}`}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg></Link>
          <h2>{monthLabel(month)}</h2>
          {shiftMonth(month, 1) <= shiftMonth(today.slice(0, 7), 1) ? ( /* le mois prochain : ses envois programmés */
            <Link className="sc-arrow" href={go(shiftMonth(month, 1))} aria-label={`Mois suivant : ${monthLabel(shiftMonth(month, 1))}`}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6" /></svg></Link>
          ) : <span className="sc-arrow off" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6" /></svg></span>}
          {!today.startsWith(month) && <Link className="sc-today-link" href={go(today.slice(0, 7))}>Aujourd’hui</Link>}
        </nav>
        <p className="sc-stats">
          <span><b>{n(sum(total))}</b> envoyés</span>
          <span className="sales"><b>{n(sum((d) => d.sales))}</b> vente{sum((d) => d.sales) > 1 ? 's' : ''}</span>
          {month >= today.slice(0, 7) && plannedMonth > 0 && <span className="plan"><b><Clock />{n(plannedMonth)}</b> prévus</span>}
        </p>
      </div>

      {/* Les jours s'ouvrent au clic (29/11) : dit en clair, et une flèche sur chaque jour cliquable. */}
      <p className="sc-hint">
        <span className="sc-hint-ic" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 9l5 12 1.8-5.2L21 14 9 9z" /><path d="M7.2 2.2L8 5.1" /><path d="M5.1 8L2.2 7.2" /><path d="M14 4.1L12 6" /><path d="M6 12l-1.9 2" /></svg>
        </span>
        <span><b><span className="sc-hint-d">Cliquez</span><span className="sc-hint-m">Touchez</span> sur un jour</b> pour voir son détail : écoles, e-mails, ventes, envois prévus.</span>
      </p>

      <div className="sc-grid">
        {WEEK.map((w) => <div key={w} className="sc-dow" aria-hidden="true">{w}</div>)}
        {Array.from({ length: offset }, (_, i) => <div key={`v${i}`} className="sc-blank" aria-hidden="true" />)}
        {days.map((d) => {
          const t = total(d);
          const future = d.day > today;
          const p = plannedOf(d.day);
          const label = future
            ? `${longDay(d.day)} : environ ${plural(p, 'e-mail')} prévu${p > 1 ? 's' : ''}`
            : `${longDay(d.day)} : ${plural(t, 'e-mail')}, ${plural(d.sales, 'vente')}${p ? `, environ ${n(p)} encore prévus` : ''}`;
          const body = (
            <>
              <span className="sc-date">{Number(d.day.slice(8))}</span>
              {future && p > 0 && (
                <>
                  <strong className="sc-total"><span className="sc-full"><Clock />{n(p)}</span><span className="sc-short"><span className="sc-approx"><Clock /></span>{compact(p)}</span></strong>
                  <small className="sc-line">prévus</small>
                </>
              )}
              {!future && !t && !d.sales && !p && d.day !== today && <small className="sc-none">aucun envoi</small>}
              {!future && (t > 0 || d.sales > 0 || d.day === today) && (
                <>
                  <strong className="sc-total"><span className="sc-full">{n(t)}</span><span className="sc-short">{compact(t)}</span></strong>
                  <small className="sc-line">envoyés</small>
                  <small className={`sc-sales${d.sales ? ' on' : ''}`}>{d.sales ? plural(d.sales, 'vente') : '0 vente'}</small>
                </>
              )}
              {/* Aujourd'hui (29/11) : le prévu de la journée bien visible sous l'envoyé, en or comme les jours à venir (aussi sur
                  téléphone, en court). */}
              {!future && p > 0 && (
                <span className="sc-plan-today"><b><span className="sc-full"><Clock />{n(p)}</span><span className="sc-short"><span className="sc-approx"><Clock /></span>{compact(p)}</span></b><span className="sc-plan-word"> prévus</span></span>
              )}
            </>
          );
          const cls = `sc-day${d.day === today ? ' today' : ''}${d.day === day ? ' sel' : ''}${future ? (p ? ' planned' : ' future') : ''}`;
          return future && !p
            ? <div key={d.day} className={cls} aria-hidden="true">{body}</div>
            // Un vrai lien (?jour=…) : DayCards ouvre la carte tout de suite ; sans script, la page s'ouvre avec la carte.
            : <a key={d.day} className={cls} href={dayHref(d.day)} data-open-day={d.day} data-no-progress aria-haspopup="dialog" aria-controls={`md-${d.day}`} aria-label={label} aria-current={d.day === day ? 'date' : undefined}>{body}</a>;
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

      {/* « À débloquer » reste visible sous la grille (il y tient : Ynov, ECE, ICN…). */}
      <Unblock plan={plan} />

      {/* Cartes des jours (29/11) : toutes dessinées d'avance et cachées ; un clic en ouvre une tout de suite, montée du bas
          (DayCards, sans aller-retour au serveur). ?jour=… l'ouvre dès l'arrivée. */}
      {days.filter((d) => !(d.day > today && !plannedOf(d.day))).map((d) => (
        <DayModal key={d.day} day={d.day} today={today} plan={plan} detail={detail.get(d.day)} open={d.day === day} close={closeHref} />
      ))}
      <DayCards close={closeHref} />

    </section>
  );

  return (
    <>
      {around ? around(calendar) : <>{calendar}{between}</>}
    </>
  );
}

// ─── Envois programmés (28/11) ───────────────────────────────────────────────────────────────────────────────────────

const STATE: Record<PlanState, { label: string; tone: string }> = {
  programme: { label: 'Programmé', tone: 'ok' }, reconnexion: { label: 'Reconnexion', tone: 'warn' }, retard: { label: 'En retard', tone: 'warn' },
  erreur: { label: 'Erreur', tone: 'bad' }, pause: { label: 'En pause', tone: 'muted' }, arrete: { label: 'Arrêté', tone: 'muted' },
  secours: { label: 'En secours', tone: 'muted' },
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

/** Comptes bloqués : tout envoi arrêté qui a encore des élèves, et toute erreur, même liste vide (Jaspreet, 29/11 : tri
 *  échoué). Programmations annulées masquées partout (29/11, à sa demande) : un arrêt voulu, pas un blocage. */
const stuckOf = (plan: PlannedAccount[]) => plan.filter((a) => !/Programmation annulée/i.test(a.message)
  && (a.state === 'reconnexion' || a.state === 'retard' || a.state === 'erreur' || a.state === 'pause')
  && (a.remaining > 0 || a.collecting !== null || a.state === 'erreur'));

/** La carte d'un jour (29/11), par-dessus la page : passé = ce qui est parti, école par école (logo, e-mails, ventes) ;
 *  à venir = les envois programmés ce jour-là ; aujourd'hui = les deux. Fond flouté cliquable et Échap pour fermer. */
function DayModal({ day, today, plan, detail, open, close }: { day: string; today: string; plan: PlannedAccount[]; detail?: DayDetail; open: boolean; close: string }) {
  const past = day <= today;
  const coming = dayEvents(plan, day);
  const d = past ? detail : null;
  // Une ligne par école : e-mails de ses comptes, ventes du jour (aussi pour une école sans e-mail ce jour-là).
  const rows = new Map<string, { id: string; name: string; mails: number; sales: number }>();
  for (const a of d?.accounts ?? []) {
    const k = a.schoolId || a.school || a.domain || `${a.source}:${a.account}`;
    const r = rows.get(k) ?? { id: a.schoolId, name: a.school || a.domain || '—', mails: 0, sales: 0 };
    r.mails += a.total;
    rows.set(k, r);
  }
  for (const v of d?.salesBySchool ?? []) {
    const r = rows.get(v.id) ?? { id: v.id, name: v.name || '—', mails: 0, sales: 0 };
    r.sales += v.n;
    rows.set(v.id, r);
  }
  const list = [...rows.values()].sort((a, b) => b.mails - a.mails || b.sales - a.sales);
  const maxMails = Math.max(1, ...list.map((r) => r.mails));
  const sent = list.reduce((t, r) => t + r.mails, 0);
  const planned = coming.reduce((t, e) => t + e.n, 0);
  // Ventes du jour par heure (30/11) : heure, nombre, écoles (même nom que la liste ci-dessous : MBS, pas « Mbs Education »).
  const hours = new Map<string, { hour: string; n: number; times: string[]; schools: { id: string; name: string; n: number }[] }>();
  for (const v of d?.saleTimes ?? []) {
    const hour = v.t.slice(0, 2);
    const h = hours.get(hour) ?? { hour, n: 0, times: [], schools: [] };
    const name = rows.get(v.id)?.name || v.name || '—';
    const sc = h.schools.find((x) => x.id === v.id && x.name === name);
    if (sc) sc.n += 1; else h.schools.push({ id: v.id, name, n: 1 });
    h.n += 1;
    h.times.push(v.t);
    hours.set(hour, h);
  }
  const saleHours = [...hours.values()].sort((x, y) => x.hour.localeCompare(y.hour));
  for (const h of saleHours) h.schools.sort((x, y) => y.n - x.n);
  const maxHour = Math.max(1, ...saleHours.map((h) => h.n));
  return (
    <div className={`md${open ? ' open' : ''}`} id={`md-${day}`} data-day-card={day} role="dialog" aria-modal="true" aria-labelledby={`md-title-${day}`} aria-hidden={open ? undefined : true}>
      <a href={close} className="md-backdrop" data-close-day data-no-progress aria-label="Fermer" tabIndex={-1} />
      <div className="md-card" tabIndex={-1}>
        <div className="md-head">
          <h3 id={`md-title-${day}`}>{longDay(day, { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
          <a href={close} className="md-close" data-close-day data-no-progress aria-label="Fermer">×</a>
        </div>
        <div className="md-pills">
          {past && <span className="sc-pill sent"><b>{n(sent)}</b> envoyés</span>}
          {past && <span className="sc-pill sales"><b>{n(d?.sales ?? 0)}</b> vente{(d?.sales ?? 0) > 1 ? 's' : ''}</span>}
          {planned > 0 && <span className="sc-pill plan"><b><Clock />{n(planned)}</b> {past ? 'encore prévus' : 'prévus'}</span>}
        </div>

        {/* Heures des ventes du jour (30/11, à sa demande ; v2 sobre) : un bouton discret qui déplie les ventes regroupées par
            heure (barre, nombre, écoles), sans recharger ; l'heure exacte de chaque vente au survol de la ligne. */}
        {past && saleHours.length > 0 && (
          <details className="md-times">
            <summary><span className="md-times-show">Voir les heures des ventes</span><span className="md-times-hide">Masquer les heures des ventes</span></summary>
            <ol className="md-hours">
              {saleHours.map((h) => (
                <li key={h.hour} title={h.times.map((t) => t.replace(':', ' h ')).join(' · ')}>
                  <span className="md-hour">{h.hour} h</span>
                  <i className="md-hour-bar" aria-hidden="true"><i style={{ width: `${Math.max(6, (h.n / maxHour) * 100)}%` }} /></i>
                  <b className="md-hour-n">{h.n}</b>
                  <span className="md-hour-schools">
                    {h.schools.map((v) => (
                      <span key={v.id || v.name} className="md-hour-school" title={`${v.name} : ${plural(v.n, 'vente')}`}>
                        <SchoolLogo s={{ key: v.id, name: v.name || '?' }} size={18} />{h.schools.length > 1 && v.n > 1 && <small>×{v.n}</small>}
                      </span>
                    ))}
                  </span>
                </li>
              ))}
            </ol>
          </details>
        )}

        {past && (list.length ? (
          <>
            {coming.length > 0 && <h4>Envoyés</h4>}
            <ul className="md-list">
              {list.map((r) => (
                <li key={r.id || r.name}>
                  <SchoolLogo s={{ key: r.id, name: r.name }} />
                  <div className="md-main">
                    <b>{r.name}</b>
                    {r.mails > 0 && <i className="md-bar" aria-hidden="true"><i style={{ width: `${Math.max(3, (r.mails / maxMails) * 100)}%` }} /></i>}
                  </div>
                  <div className="md-num">
                    <b>{r.mails ? n(r.mails) : '—'}</b>
                    {r.sales > 0 && <small className="md-sales">{plural(r.sales, 'vente')}</small>}
                  </div>
                </li>
              ))}
            </ul>
          </>
        ) : !coming.length && <p className="help">Aucun e-mail ce jour-là.</p>)}

        {coming.length > 0 && (
          <>
            {past && <h4>{day === today ? 'Ce soir' : 'Prévus'}</h4>}
            <ul className="md-list">
              {coming.map((e) => (
                <li key={`${e.a.key}:${e.at}`}>
                  <SchoolLogo s={{ key: e.a.schoolId, name: who(e.a) }} />
                  <div className="md-main"><b>{who(e.a)}</b><small>{accountName(e.a)} · {server(e.a.source)}</small></div>
                  <div className="md-num"><b>{hmFr(e.at)}</b><small><Clock />{plural(e.n, 'e-mail')}</small></div>
                </li>
              ))}
            </ul>
          </>
        )}
        {!past && !coming.length && <p className="help">Rien de programmé ce jour-là.</p>}

      </div>
    </div>
  );
}

/** « À débloquer » (29/11) : les comptes qui n'enverront pas tout seuls, « École : statut », le message de Smart Mail au
 *  survol. Gardé visible sous le calendrier à sa demande (Ynov, ECE, ICN surtout). */
function Unblock({ plan }: { plan: PlannedAccount[] }) {
  const stuck = stuckOf(plan);
  // Sessions de secours (30/11) : une école, sa messagerie principale et celles qui attendent pour prendre le relais.
  const backups = plan.filter((a) => a.state === 'secours');
  const sameSchool = (a: PlannedAccount, b: PlannedAccount) => (a.schoolId ? a.schoolId === b.schoolId : a.domain === b.domain);
  const secours = backups.length > 0 && (
    <p className="sc-secours" title="Une seule messagerie envoie par école. Les sessions de secours prennent le relais si elle est en panne depuis la veille.">
      {[...new Set(backups.map(who))].map((school, i) => {
        const list = backups.filter((a) => who(a) === school);
        const main = plan.find((a) => a.state !== 'secours' && sameSchool(a, list[0]));
        return (
          <span key={school}>{i > 0 && ' · '}<strong>{school}</strong> : {main ? `${accountName(main)} envoie, ` : ''}{list.map(accountName).join(', ')} en secours</span>
        );
      })}
    </p>
  );
  if (!stuck.length) return secours || null;
  const waiting = stuck.reduce((t, a) => t + a.remaining, 0);
  return (
    // Replié par défaut (29/11, à sa demande) : le titre et le compte, la liste au clic.
    <>
    {secours}
    <details className="sc-unblock">
      <summary><h3 className="sc-h3">À débloquer · {plural(stuck.length, 'compte')}, {n(waiting)} élèves en attente</h3></summary>
      <ul className="sp-stuck">
        {stuck.map((a) => (
          <li key={a.key} title={`${accountName(a)} (${server(a.source)}) · ${remainingText(a)} élèves restants · ${a.message}`}>
            <span className="sp-school">{who(a)}</span> : <span className={`cx-badge tone-${STATE[a.state].tone}`}>{shortStatus(a)}</span>
          </li>
        ))}
      </ul>
    </details>
    </>
  );
}

