import Link from 'next/link';
import { Suspense } from 'react';
import type { User } from '@/lib/auth';
import { sql } from '@/lib/db';
import { FEE_ESTIMATED, eurCentsSql, feeCentsSql, readNewStripeFees } from '@/lib/revenue';
import { getCourse, lessonIdsOf } from '@/lib/learning';
import { LOCALES, isLocale } from '@/lib/locales';
import Tickets from '@/components/private/Tickets';
import Commissions from '@/components/private/Commissions';
import KaiQuestions from '@/components/private/KaiQuestions';
import Reviews from '@/components/private/Reviews';
import Settings from '@/components/private/Settings';
import Outreach from '@/components/private/Outreach';
import LiveVisitors from '@/components/private/LiveVisitors';
import CopyLink from '@/components/private/CopyLink';
import { GUEST_PAYMENT, guestCode, guestUrl } from '@/lib/guest';
import { ADMIN_TABS, AdminHeader } from '@/components/private/ConsoleHeaders';
import { programBySlug } from '@/lib/catalog';
import { decideSchoolRequestAction, resetGuestLinkAction } from '@/lib/privateActions';
import { setting } from '@/lib/settings';
import { fullNameOf } from '@/lib/names';
import RevenueChart from '@/components/private/RevenueChart';
import { payReminderStatus } from '@/lib/payReminder';
import MailFrame from '@/components/private/MailFrame';
import ConversionEmails from '@/components/private/ConversionEmails';
import AdminTabs from '@/components/private/AdminTabs';

// Admin console, rendered by app/[locale]/page.tsx for signed-in admins only.
// It has no route of its own, so for anyone else its address behaves like any unknown address.
type Params = Record<string, string | string[] | undefined>;


const STATUS: Record<string, { label: string; tone: string }> = {
  paid: { label: 'Paid', tone: 'ok' },
  guest: { label: 'Guest (free)', tone: 'ok' },
  held: { label: 'Paying now', tone: 'warn' },
  expired: { label: 'Not paid', tone: 'muted' },
  canceled: { label: 'Not paid', tone: 'muted' },
  failed: { label: 'Not paid', tone: 'muted' },
  refunded: { label: 'Refunded', tone: 'muted' },
};
// Filters of the Students table: expired, cancelled and failed are all “not paid”.
const FILTERS: [string, string][] = [['', 'All'], ['paid', 'Paid'], ['guest', 'Guests'], ['unpaid', 'Not paid'], ['certified', 'Certified']];

const money = (cents: number, currency: string) =>
  new Intl.NumberFormat('en-GB', { style: 'currency', currency, maximumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
const dt = (v: string | Date | null) =>
  v ? new Date(v).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }) : '—';
const bought = (r: { uni?: string | null; program?: string; organization?: string }) =>
  r.uni ?? [programBySlug(r.program ?? '')?.title ?? 'Certification', r.organization].filter(Boolean).join(' · ');
const lang = (l: string) => (isLocale(l) ? LOCALES[l].slug : l);

function Badge({ status }: { status: string }) {
  const s = STATUS[status] ?? { label: status, tone: 'muted' };
  return <span className={`cx-badge tone-${s.tone}`}>{s.label}</span>;
}

// Older addresses of sections now merged: students on the dashboard, contact requests, ambassadors and reviews in Tickets.
const MERGED: Record<string, string> = {
  demandes: 'tickets', ambassadeurs: 'tickets', avis: 'tickets', inscriptions: 'etudiants', 'attente-paiement': 'etudiants', progression: 'etudiants', 'liste-attente': 'etudiants',
  calendrier: 'apercu', envois: 'apercu', conversion: 'apercu', commissions: 'tickets',
};

// Dashboard, Communication et Prospection à bascule instantanée (29/11, à sa demande) : rendus ensemble, l'onglet demandé
// avec tous ses paramètres, les deux autres dans leur état de départ, chacun dans son Suspense pour que le premier arrive
// sans attendre les autres. AdminTabs (client) les montre un par un. Réglages et e-mails restent des pages à part.
const INSTANT_TABS = ['apercu', 'tickets', 'prospection'] as const;

/** The address part of the parameters (?tab=…&id=…), as the browser shows it. */
const searchOf = (p: Params) => {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(p)) if (k !== 'vue') for (const x of Array.isArray(v) ? v : v == null ? [] : [v]) s.append(k, x);
  const q = s.toString();
  return q ? `?${q}` : '';
};

export default async function AdminConsole({ admin, params }: { admin: User; params: Params }) {
  const asked = MERGED[String(params.tab ?? '')] ?? String(params.tab ?? '');
  const tab = ADMIN_TABS.some((t) => t.id === asked) || asked === 'reglages' ? asked : 'apercu'; // settings: the gear in the header
  const q = String(params.q ?? '').trim().toLowerCase();
  const id = String(params.id ?? '');
  const instant = asked !== 'emails' && (INSTANT_TABS as readonly string[]).includes(tab);

  return (
    <div className="cx">
      <AdminHeader admin={admin} tab={tab} />
      <main id="main" className="container cx-main">
        {asked === 'emails' ? (
          <>
            <p><Link href="/admin#etudiants">← Back to the dashboard</Link></p>
            <Emails id={id} q={q} />
          </>
        ) : instant ? (
          <AdminTabs
            current={tab}
            merged={MERGED}
            urls={Object.fromEntries(INSTANT_TABS.map((t) => [t, t === tab ? searchOf(params) : `?tab=${t}`]))}
            panels={Object.fromEntries(INSTANT_TABS.map((t) => [t, (
              <Suspense fallback={<p className="help adm-wait">Chargement…</p>}>
                <TabBody tab={t} admin={admin} params={t === tab ? params : { tab: t }} />
              </Suspense>
            )]))}
          />
        ) : (
          <Settings params={params} />
        )}
      </main>
    </div>
  );
}

/** One of the three instant tabs, drawn from its own parameters (the asked tab gets the address, the others none). */
function TabBody({ tab, admin, params }: { tab: string; admin: User; params: Params }) {
  const asked = MERGED[String(params.tab ?? '')] ?? String(params.tab ?? '');
  const q = String(params.q ?? '').trim().toLowerCase();
  const statusFilter = String(params.status ?? '');
  const id = String(params.id ?? '');
  // Commissions dans « Retours & Commissions » (29/11) : ?tab=commissions garde son sens (fiche d'un ambassadeur avec &id=,
  // message d'une action avec &msg=), le reste de l'onglet garde le sien (ticket ouvert, demandes d'école).
  const commissionsAsked = String(params.tab ?? '') === 'commissions';
  const msg = String(params.msg ?? '');

  if (tab === 'tickets') {
    // Retours & Commissions (29/11) : les avis en haut, les commissions, puis les tickets. Un ticket ouvert ou la fiche
    // d'un ambassadeur (commissions) s'affiche seul. Chaque bloc garde le filtre de l'autre (étoiles, statut).
    if (commissionsAsked && id) return <Commissions id={id} msg={msg} />;
    if (id) return <Tickets id={id} status={statusFilter} stars={String(params.stars ?? '')} />;
    return (
      <>
        <nav className="cx-jump ev-jump" aria-label="Sur cette page">
          <a href="#avis">Avis</a>
          <a href="#commissions">Commissions</a>
          <a href="#kai">Kai</a>
          <a href="#tickets">Tickets</a>
        </nav>
        <div id="avis" className="cx-anchor"><Reviews stars={String(params.stars ?? '')} status={statusFilter} /></div>
        {/* Commissions juste sous les avis (29/11, à sa demande), les tickets ensuite. */}
        <div id="commissions" className="cx-anchor"><Commissions id="" msg={commissionsAsked ? msg : ''} /></div>
        {/* Questions à Kai, comptées par module (30/11) : jamais leur texte. */}
        <div id="kai" className="cx-anchor"><KaiQuestions /></div>
        <div id="tickets" className="cx-anchor">
          {/* Ambassadors asking for one more school: decided here, next to the other requests. */}
          <SchoolRequests msg={commissionsAsked ? '' : msg} />
          <Tickets id="" status={statusFilter} stars={String(params.stars ?? '')} />
        </div>
      </>
    );
  }
  if (tab === 'prospection') return <Outreach params={params} />;
  return (
    <>
      <Overview msg={msg} params={params} />
      {/* Chaque bloc du Dashboard arrive dès qu'il est prêt (03/12) : la liste des élèves, la plus lourde, n'attend plus
          et ne fait plus attendre le reste. */}
      <div id="etudiants" className="cx-anchor">
        <Suspense fallback={<section className="cx-card adm-skel adm-skel-tall" aria-busy="true"><h2>Students</h2><p className="help">Chargement…</p></section>}>
          <Students q={asked === 'etudiants' ? q : ''} status={asked === 'etudiants' ? statusFilter : ''} lines={asked === 'etudiants' ? String(params.lignes ?? '') : ''} />
        </Suspense>
      </div>
    </>
  );
}

// Test payments (mock checkout, Stripe test mode) are left out of every figure and list of the admin (14/11).
const NOT_TEST = `coalesce(payment_id, '') not like 'mock\\_%' and coalesce(payment_id, '') not like 'cs\\_test\\_%'`;

// Tuile revenus « après frais Stripe » (26/11) : les frais sont gardés vente par vente dans la base ; seules les
// ventes arrivées depuis la dernière ouverture sont lues chez Stripe. Toujours en différé (Suspense) par prudence.
// Les frais d'une vente remboursée restent comptés : Stripe ne les rend pas.
async function RevenueTile({ grossCents, n }: { grossCents: number; n: number }) {
  await readNewStripeFees();
  const [f] = await sql(
    `select coalesce(sum(${await feeCentsSql()}), 0)::int as fees, count(*) filter (where ${FEE_ESTIMATED})::int as estimated
       from registrations where status in ('paid', 'refunded') and payment_id is distinct from '${GUEST_PAYMENT}' and ${NOT_TEST}`,
  );
  const fees = Number(f.fees);
  return (
    <Kpi label="Revenue after Stripe fees" value={money(grossCents - fees, 'EUR')}
      sub={`${n} sale${n === 1 ? '' : 's'} · ${money(fees, 'EUR')} fees${Number(f.estimated) ? ' (est.)' : ''}`} />
  );
}

/** Tuiles chiffrées (03/12 : requêtes en parallèle, chargées à part du reste du Dashboard). */
async function KpiTiles() {
  // One figure in euros (19/11): sales in other currencies are converted (lib/revenue.ts), after Stripe fees.
  const revenueQuery = eurCentsSql().then((eur) => sql(
    `select coalesce(sum(${eur}), 0)::int as cents, count(*)::int as n
     from registrations where status = 'paid' and payment_id is distinct from '${GUEST_PAYMENT}' and ${NOT_TEST}`,
  ));
  const [[revenue], [counts], [certs]] = await Promise.all([
    revenueQuery,
    sql(`
    select
      count(*) filter (where status = 'paid' and payment_id is distinct from '${GUEST_PAYMENT}')::int as paid,
      count(*) filter (where status = 'paid' and payment_id = '${GUEST_PAYMENT}')::int as guests,
      count(*) filter (where status = 'held' and hold_expires_at > now())::int as held,
      count(*) filter (where status in ('expired','canceled','failed') or (status = 'held' and hold_expires_at <= now()))::int as lost,
      count(*) filter (where email_domain_mismatch and status = 'paid')::int as mismatch,
      count(*) filter (where payment_id is distinct from '${GUEST_PAYMENT}')::int as total
    from registrations where ${NOT_TEST}`),
    sql('select count(*)::int as n from certificates'),
  ]);
  const conversion = counts.total ? Math.round((counts.paid / counts.total) * 100) : 0;
  return (
    <>
      {/* La tuile revenus se charge en différé (Suspense) : le reste de l'admin s'affiche tout de suite (24/11). */}
      <Suspense fallback={<Kpi label="Revenue" value={money(revenue.cents, 'EUR')} sub={`${revenue.n} sale${revenue.n === 1 ? '' : 's'} · computing fees…`} />}>
        <RevenueTile grossCents={revenue.cents} n={revenue.n} />
      </Suspense>
      <Kpi label="Paid registrations" value={String(counts.paid)} sub={`${conversion} % of registrations started`} />
      <Kpi label="Certificates issued" value={String(certs.n)} />
      <Kpi label="Guests (free access)" value={String(counts.guests)} sub="Signed up through the invite link" />
    </>
  );
}

async function InviteLink() {
  const invite = await guestCode();
  return <CopyLink url={guestUrl(invite)} />;
}

/** Le Dashboard (03/12) : plus rien n'est attendu ici ; chaque bloc a sa place et arrive dès qu'il est prêt. */
function Overview({ msg, params }: { msg: string; params: Params }) {
  return (
    <>
      <div className="cx-kpis">
        <LiveVisitors />
        <Suspense fallback={<>
          <Kpi label="Revenue" value="…" />
          <Kpi label="Paid registrations" value="…" />
          <Kpi label="Certificates issued" value="…" />
          <Kpi label="Guests (free access)" value="…" />
        </>}>
          <KpiTiles />
        </Suspense>
      </div>

      <Suspense fallback={<section className="cx-card cx-revenue"><div className="cx-revenue-top"><h2>Chiffre d’affaires</h2></div><p className="help">Chargement des frais Stripe…</p></section>}>
        <RevenueChart />
      </Suspense>

      {/* Conversion par école et calendrier des e-mails (29/11) : un seul bloc à onglets, chacun chargé à part (03/12). */}
      <ConversionEmails params={params} />

      <section className="cx-card" id="invite">
        <h2>Invite link · free access</h2>
        <p className="help">Anyone with this link can create an account and follow the course for free. Share it only with people you invite.{msg === 'guest-link' ? ' New link created: the previous one no longer works.' : ''}</p>
        <Suspense fallback={<p className="help">Chargement…</p>}>
          <InviteLink />
        </Suspense>
        <form action={resetGuestLinkAction} style={{ marginTop: 10 }}>
          <button className="btn btn-sm btn-ghost" type="submit">Create a new link (the current one stops working)</button>
        </form>
      </section>
    </>
  );
}

function Kpi({ label, value, sub, href }: { label: string; value: string; sub?: string; href?: string }) {
  const body = (
    <>
      <span>{label}</span>
      <strong>{value}</strong>
      {sub && <small>{sub}</small>}
    </>
  );
  return href ? <Link className="cx-kpi" href={href}>{body}</Link> : <div className="cx-kpi">{body}</div>;
}

/**
 * Everyone who started a registration, in one table: what they bought, where the payment stands (a place held
 * while paying), how far they are in the course, and the emails sent to them.
 */
// Plus de plafond caché à 500 (29/11) : le titre donne le vrai total, les filtres se font dans la base (avant, « Paid »
// ne cherchait que parmi les 500 inscriptions les plus récentes) et 500 lignes de plus s'affichent à la demande.
const STUDENTS_PAGE = 500;
const STUDENT_FILTERS: Record<string, string> = {
  paid: `r.status = 'paid' and r.payment_id is distinct from '${GUEST_PAYMENT}'`,
  guest: `r.status = 'paid' and r.payment_id = '${GUEST_PAYMENT}'`,
  unpaid: `(r.status in ('expired', 'canceled', 'failed') or (r.status = 'held' and r.hold_expires_at <= now()))`,
  certified: `exists (select 1 from certificates c where c.user_id = r.user_id and c.program = r.program)`,
};

async function Students({ q, status, lines }: { q: string; status: string; lines: string }) {
  // Payment reminders are automatic (23/11, lib/payReminder.ts): no button any more, only a line that says how they are
  // doing and warns when the task has stopped.
  const hm = (d: Date) => d.toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' });
  const pct = (n: number, of: number) => (of ? ` (${Math.round((n / of) * 100)} %)` : '');
  const filter = ['expired', 'canceled', 'failed'].includes(status) ? 'unpaid' : STUDENT_FILTERS[status] ? status : '';
  // Recherche sur toutes les inscriptions : nom, e-mail, numéro, téléphone, école.
  const where = `${NOT_TEST.replaceAll('payment_id', 'r.payment_id')}
     and ($1 = '' or lower(r.email) like $2 or lower(r.first_name || ' ' || r.last_name) like $2 or lower(r.reference) like $2
          or lower(coalesce(r.phone, '')) like $2 or lower(coalesce(u.name, '')) like $2)`;
  const want = lines === 'tout' ? Infinity : Math.min(100_000, Math.ceil((Number(lines) || STUDENTS_PAGE) / STUDENTS_PAGE) * STUDENTS_PAGE);
  // Tout d'un coup (03/12) : rappels, compteurs, lignes et clé Resend ne s'attendent plus l'un l'autre.
  const [rem, [counts], rows, resendKey] = await Promise.all([
    payReminderStatus(),
    sql(
      `select count(*)::int as total, ${Object.entries(STUDENT_FILTERS).map(([k, w]) => `count(*) filter (where ${w})::int as ${k}`).join(', ')}
       from registrations r left join universities u on u.id = r.university_id where ${where}`,
      [q, `%${q}%`],
    ),
    sql(
      `select r.*, u.name as uni, us.last_login_at,
         case when r.status = 'held' and r.hold_expires_at <= now() then 'expired' when r.status = 'paid' and r.payment_id = '${GUEST_PAYMENT}' then 'guest' else r.status end as live_status
       from registrations r
       left join universities u on u.id = r.university_id
       left join users us on us.id = r.user_id
       where ${where} ${filter ? `and ${STUDENT_FILTERS[filter]}` : ''}
       order by r.created_at desc limit $3`,
      [q, `%${q}%`, Number.isFinite(want) ? want : null],
    ),
    setting('RESEND_API_KEY'),
  ]);
  const total = Number(counts[filter || 'total']);
  const listHref = (more: Record<string, string>) => {
    const p = new URLSearchParams({ tab: 'etudiants', ...(filter ? { status: filter } : {}), ...(q ? { q } : {}), ...more });
    return `/admin?${p.toString()}`;
  };
  const fmt = (v: number) => v.toLocaleString('en-GB');
  const filtered = rows; // filtres déjà faits dans la base (29/11)
  const userIds = [...new Set(filtered.map((r) => r.user_id).filter(Boolean))];
  // Leçons faites et e-mails comptés dans la base (03/12) : avant, toutes les leçons de 500 élèves et tous leurs e-mails
  // venaient ici un par un, puis étaient filtrés ligne par ligne. Une ligne par élève (et par formation) désormais.
  const lessonsOf = new Map<string, string[]>(); // formation → ses leçons
  for (const r of filtered) {
    if (!r.user_id || lessonsOf.has(r.program)) continue;
    const course = getCourse(r.program, 'en-us');
    if (course) lessonsOf.set(r.program, lessonIdsOf(course));
  }
  type MailSum = { n: number; failed: boolean; last_id: string; last_at: string | Date };
  const [certs, doneRows, mailsByReg, mailsByEmail] = await Promise.all([
    userIds.length ? sql('select user_id, program from certificates where user_id = any($1)', [userIds]) : [],
    Promise.all([...lessonsOf].map(([program, ids]) => {
      const users = [...new Set(filtered.filter((r) => r.program === program && r.user_id).map((r) => r.user_id))];
      return sql(
        `select user_id, count(*)::int as n, max(completed_at) as last from lesson_progress
          where user_id = any($1) and lesson_id = any($2) group by user_id`,
        [users, ids],
      ).then((list) => list.map((d) => ({ user_id: String(d.user_id), n: Number(d.n), last: d.last as string | Date | null, program })));
    })).then((parts) => parts.flat()),
    sql(
      `select registration_id::text as k, count(*)::int as n, bool_or(status = 'failed') as failed,
         (array_agg(id::text order by created_at desc))[1] as last_id, max(created_at) as last_at
       from emails where registration_id = any($1) group by registration_id`,
      [filtered.map((r) => r.id)],
    ),
    // Connexions et tickets (aucune inscription) : sur chaque ligne de l'adresse, comme avant.
    sql(
      `select lower(to_email) as k, count(*)::int as n, bool_or(status = 'failed') as failed,
         (array_agg(id::text order by created_at desc))[1] as last_id, max(created_at) as last_at
       from emails where registration_id is null and lower(to_email) = any($1) group by 1`,
      [[...new Set(filtered.map((r) => String(r.email).toLowerCase()))]],
    ),
  ]);
  const certSet = new Set(certs.map((c) => `${c.user_id}|${c.program}`));
  const doneBy = new Map(doneRows.map((d) => [`${d.program}|${d.user_id}`, d]));
  const regMails = new Map(mailsByReg.map((m) => [String(m.k), m as MailSum]));
  const addrMails = new Map(mailsByEmail.map((m) => [String(m.k), m as MailSum]));
  const progress = (r: Record<string, any>) => {
    const ids = lessonsOf.get(r.program);
    if (!ids || !r.user_id) return null;
    const d = doneBy.get(`${r.program}|${r.user_id}`);
    return { done: Number(d?.n ?? 0), total: new Set(ids).size, last: d?.last ?? null, certified: certSet.has(`${r.user_id}|${r.program}`) };
  };
  /** E-mails d'une ligne : ceux de cette inscription, et ceux sans inscription envoyés à son adresse (le plus récent d'abord). */
  const mailsOf = (r: Record<string, any>) => {
    const a = regMails.get(String(r.id)), b = addrMails.get(String(r.email).toLowerCase());
    const n = (a?.n ?? 0) + (b?.n ?? 0);
    if (!n) return null;
    const latest = !a ? b! : !b ? a : new Date(b.last_at) > new Date(a.last_at) ? b : a;
    return { n, failed: Boolean(a?.failed || b?.failed), id: latest.last_id, at: latest.last_at };
  };
  return (
    <section className="cx-card">
      <div className="cx-toolbar">
        <h2>Students <small>({fmt(total)}{q ? ` for “${q}”` : ''})</small></h2>
        {/* Recherche dans TOUTES les inscriptions (29/11 : loupe, effacer, résultat dans le titre). */}
        <form className="cx-search cx-search-students" action="/admin#etudiants" role="search">
          <input type="hidden" name="tab" value="etudiants" />
          <span className="cx-search-field">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            <input type="search" name="q" defaultValue={q} placeholder="Name, email, reference, phone, school…" aria-label="Search all students" enterKeyHint="search" />
          </span>
          {filter && <input type="hidden" name="status" value={filter} />}
          <button className="btn btn-sm" type="submit">Search</button>
          {q && <Link className="btn btn-sm btn-ghost" href={`/admin?tab=etudiants${filter ? `&status=${filter}` : ''}#etudiants`}>Clear</Link>}
        </form>
      </div>
      <p className="help" title="Un seul rappel par personne, 1 h après une inscription restée sans paiement, entre 9 h et 22 h. Jamais à quelqu’un qui a payé, qui a un ticket ou qui a été remboursé. Témoin : 1 personne sur 5 n’est pas rappelée jusqu’au 7/12, pour mesurer l’effet.">
        Rappels de paiement automatiques :{' '}
        {rem.clock.late
          ? <strong className="cx-flag">⚑ la tâche ne tourne plus{rem.clock.last ? ` depuis le ${hm(rem.clock.last)}` : ''}</strong>
          : <>dernier passage {hm(rem.clock.last!)}</>}
        {!rem.open.ok && !rem.clock.late ? ` · en pause (${rem.open.why})` : ''}
        {' · '}{rem.reminded} rappelé{rem.reminded > 1 ? 's' : ''}, {rem.remindedPaid} {rem.remindedPaid > 1 ? 'ont' : 'a'} payé ensuite{pct(rem.remindedPaid, rem.reminded)}
        {' · '}témoin : {rem.control} non rappelé{rem.control > 1 ? 's' : ''}, {rem.controlPaid} {rem.controlPaid > 1 ? 'ont' : 'a'} payé{pct(rem.controlPaid, rem.control)}
        {rem.stuck > 0 ? ` · ${rem.stuck} envoi${rem.stuck > 1 ? 's' : ''} interrompu${rem.stuck > 1 ? 's' : ''}, non rejoué${rem.stuck > 1 ? 's' : ''}` : ''}
      </p>
      <nav className="cx-pills" aria-label="Status" style={{ marginBottom: 12 }}>
        {FILTERS.map(([k, label]) => (
          <Link key={k} href={`/admin?tab=etudiants${k ? `&status=${k}` : ''}${q ? `&q=${encodeURIComponent(q)}` : ''}#etudiants`} aria-current={filter === k ? 'page' : undefined}>{label} <small>{fmt(Number(counts[k || 'total']))}</small></Link>
        ))}
      </nav>
      {!resendKey && <p className="price-alert">No Resend key configured: emails are stored but not sent.</p>}
      <div className="cx-scroll">
        <table className="cx-table">
          <thead>
            <tr><th>Date</th><th>Student</th><th>School or certification</th><th className="num">Amount</th><th>Payment</th><th>Progress</th><th>Emails</th></tr>
          </thead>
          <tbody>
            {filtered.map((r, i) => {
              const p = progress(r);
              // A mail about one registration (confirmation, relance) shows on that line only (23/11): it used to show on every
              // line of the address, so a payer's relance looked sent to their old unpaid attempt. Login and ticket mails
              // (no registration) still show on every line of the address.
              const sent = mailsOf(r);
              return (
                <tr key={r.id} id={i && i % STUDENTS_PAGE === 0 ? `etudiant-${i}` : undefined}>
                  <td>{dt(r.created_at)}</td>
                  <td>
                    <strong>{fullNameOf(r.first_name, r.last_name)}</strong>
                    <small>{r.email}{r.email_domain_mismatch && <span className="cx-flag" title="The email does not match the school’s domain"> ⚑ domain</span>}</small>
                    <small>{r.reference}{r.phone ? ` · ${r.phone}` : ''} · /{lang(r.locale)}</small>
                  </td>
                  <td>{bought(r)}</td>
                  <td className="num">{money(r.amount_cents, r.currency)}</td>
                  <td>
                    <Badge status={r.live_status} />
                    {r.paid_at && <small>{dt(r.paid_at)}</small>}
                  </td>
                  <td>
                    {p ? (
                      <>
                        <div className="cx-meter"><span style={{ width: `${Math.round((p.done / Math.max(p.total, 1)) * 100)}%` }} /></div>
                        <small>{p.certified ? 'Certified ✓' : `${p.done} / ${p.total} lessons`}{p.last ? ` · ${dt(p.last)}` : ''}</small>
                      </>
                    ) : <small>—</small>}
                  </td>
                  <td>
                    {sent ? (
                      <>
                        <Link href={`/admin?tab=emails&id=${sent.id}`}>{sent.n} email{sent.n > 1 ? 's' : ''}</Link>
                        {sent.failed ? <small className="cx-flag">⚑ sending failed</small> : <small>Last: {dt(sent.at)}</small>}
                      </>
                    ) : <small>—</small>}
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && <tr><td colSpan={7} className="empty">{q ? `No student matches “${q}”.` : 'No student yet.'}</td></tr>}
          </tbody>
        </table>
      </div>
      {rows.length < total && (
        <p className="cx-more">
          {fmt(rows.length)} most recent shown out of {fmt(total)} ·{' '}
          <Link href={`${listHref({ lignes: String(rows.length + STUDENTS_PAGE) })}#etudiant-${rows.length}`}>Show {fmt(Math.min(STUDENTS_PAGE, total - rows.length))} more</Link>
          {total - rows.length > STUDENTS_PAGE && <>{' · '}<Link href={`${listHref({ lignes: 'tout' })}#etudiant-${rows.length}`}>Show all {fmt(total)}</Link></>}
        </p>
      )}
      <p className="help" style={{ marginTop: 10 }}><Link href="/admin?tab=emails">All emails sent</Link> (ambassadors and tickets included) · <Link href="/admin?onglet=emails#calendrier">Calendrier des e-mails Dear Students</Link> (Smart Mail, jour par jour)</p>
    </section>
  );
}

async function Emails({ id, q }: { id: string; q: string }) {
  if (id) {
    const [email] = await sql('select * from emails where id::text = $1', [id]);
    if (email) {
      // Every mail sent to this person (23/11), latest first, one under the other: the page scrolls through them.
      const all = await sql('select * from emails where lower(to_email) = lower($1) order by created_at desc limit 60', [email.to_email]);
      const kindLabel: Record<string, string> = {
        login: 'Connexion', confirmation: 'Confirmation d’achat', finish_nudge: 'Relance formation', pay_reminder_1: 'Rappel de paiement',
        ticket_received: 'Ticket reçu', ticket_reply: 'Réponse à un ticket', ambassador_welcome: 'Bienvenue ambassadeur', call_booked: 'Appel réservé',
        outreach_alert: 'Alerte prospection', relance_alert: 'Alerte rappels', test: 'Test',
      };
      const badge = (m: Record<string, any>) => (
        <span className={`cx-badge tone-${m.status === 'sent' ? 'ok' : m.status === 'failed' ? 'bad' : 'muted'}`}>{m.status === 'sent' ? 'Envoyé' : m.status === 'failed' ? 'Refusé' : 'Non envoyé'}</span>
      );
      return (
        <section className="cx-card">
          <p><Link href="/admin?tab=emails">Tous les emails</Link></p>
          <h2>Mails envoyés à {email.to_email} <small>({all.length})</small></h2>
          <ol className="cx-mail-index">
            {all.map((m) => (
              <li key={m.id} className={m.id === email.id ? 'on' : ''}>
                <a href={`#mail-${m.id}`}><span>{dt(m.created_at)}</span><strong>{m.subject}</strong></a>
                <small>{kindLabel[m.kind] ?? m.kind}</small>
                {badge(m)}
              </li>
            ))}
          </ol>
          {all.map((m, n) => (
            <article key={m.id} id={`mail-${m.id}`} className="cx-mail">
              <h3><small>{all.length - n} / {all.length}</small> {m.subject}</h3>
              <p className="help">{dt(m.created_at)} · {kindLabel[m.kind] ?? m.kind} · {badge(m)}{m.error ? ` · ${m.error}` : ''}</p>
              {/* Rendered sandboxed: no scripts. */}
              <MailFrame html={m.html} title={m.subject} />
            </article>
          ))}
        </section>
      );
    }
  }
  const rows = await sql(
    `select id, to_email, subject, kind, status, created_at from emails
     where ($1 = '' or lower(to_email) like $2 or lower(subject) like $2)
     order by created_at desc limit 500`,
    [q, `%${q}%`],
  );
  return (
    <section className="cx-card">
      <div className="cx-toolbar">
        <h2>Emails <small>({rows.length})</small></h2>
        <form className="cx-search" action="/admin">
          <input type="hidden" name="tab" value="emails" />
          <input name="q" defaultValue={q} placeholder="Recipient or subject…" aria-label="Search" />
          <button className="btn btn-sm" type="submit">Filter</button>
        </form>
      </div>
      {!(await setting('RESEND_API_KEY')) && (
        <p className="price-alert">No Resend key configured: emails are stored here but not sent.</p>
      )}
      <div className="cx-scroll">
        <table className="cx-table">
          <thead><tr><th>Date</th><th>Recipient</th><th>Subject</th><th>Type</th><th>Status</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{dt(r.created_at)}</td>
                <td>{r.to_email}</td>
                <td><Link href={`/admin?tab=emails&id=${r.id}#mail-${r.id}`}>{r.subject}</Link></td>
                <td>{r.kind === 'login' ? 'Sign-in' : r.kind === 'confirmation' ? 'Confirmation' : r.kind}</td>
                <td><span className={`cx-badge tone-${r.status === 'sent' ? 'ok' : r.status === 'failed' ? 'bad' : 'muted'}`}>{r.status === 'sent' ? 'Sent' : r.status === 'failed' ? 'Failed' : 'Stored'}</span></td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={5} className="empty">No email.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}

async function SchoolRequests({ msg }: { msg: string }) {
  const requests = await sql(
    `select sr.id, sr.created_at, sr.new_name, sr.new_city, u.name as school, u.state, us.first_name, us.last_name, us.email,
       (select string_agg(x.name, ', ') from school_claims c join universities x on x.id = c.university_id where c.user_id = sr.user_id) as holds
     from school_requests sr join users us on us.id = sr.user_id left join universities u on u.id = sr.university_id
     where sr.status = 'pending' order by sr.created_at`,
  );
  const notice: Record<string, string> = { accepted: 'Request accepted: the school is theirs.', refused: 'Request refused.', taken: 'That school was taken in the meantime.', gone: 'Request already handled.' };

  return (
    <>
      {requests.length > 0 && (
        <section className="cx-card">
          <h2>School requests <small>({requests.length})</small></h2>
          <p className="help">Each ambassador holds one school. To get another one, they ask for it here.</p>
          <div className="cx-scroll">
            <table className="cx-table">
              <thead><tr><th>Ambassador</th><th>Already holds</th><th>Asks for</th><th></th></tr></thead>
              <tbody>
                {requests.map((r) => (
                  <tr key={r.id}>
                    <td><strong>{fullNameOf(r.first_name, r.last_name)}</strong><small>{String(r.email).endsWith('@no-email.invalid') ? 'Biz Dev · no email' : r.email}</small></td>
                    <td>{r.holds ?? '—'}</td>
                    <td>{r.school ? <>{r.school}{r.state && <small>{r.state}</small>}</> : <>{r.new_name} <small>New school{r.new_city ? ` · ${r.new_city}` : ''}</small></>}</td>
                    <td>
                      <div className="cx-actions">
                        <form action={decideSchoolRequestAction}><input type="hidden" name="request_id" value={r.id} /><input type="hidden" name="accept" value="1" /><button className="btn btn-sm btn-green" type="submit">Accept</button></form>
                        <form action={decideSchoolRequestAction}><input type="hidden" name="request_id" value={r.id} /><button className="btn btn-sm" type="submit">Refuse</button></form>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}

/** Journal of the admin (15/11): who signed in, from where, what was opened and done. Most recent first. */
function device(ua: string) {
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : '';
  const nav = /Edg\//.test(ua) ? 'Edge' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /FxiOS|Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : ua ? ua.slice(0, 40) : '';
  return [os, nav].filter(Boolean).join(' · ') || '—';
}

