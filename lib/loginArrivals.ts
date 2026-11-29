import 'server-only';
import { headers } from 'next/headers';
import { after } from 'next/server';
import { sessionInfo } from './auth';
import { sql } from './db';
import { STAFF_COOKIE } from './staffDevice';
import { browserAndOs, deviceOf } from './ua';

// Arrivées sur la connexion, la confirmation et l'espace élève (28/11, demandé par un associé) : d'où vient chaque visite
// de /login, /login/password, /confirmation et /space, pour repérer un renvoi depuis un autre site. Rien qui identifie la personne : ni adresse IP ni cookie.
// La page d'origine est réduite à son adresse sans paramètres (code d'invitation masqué) et les valeurs des paramètres
// sont masquées, sauf lang, sso, reset et expired. Lignes gardées 90 jours. Affiché dans /admin › Réglages.

export type ArrivalKind = 'stripe' | 'reetma' | 'externe' | 'connu' | 'messagerie' | 'interne' | 'sans-provenance' | 'directe';

// ref = numéro d'inscription de la page de confirmation (le jeton t, lui, reste masqué).
const KEEP = new Set(['lang', 'sso', 'reset', 'expired', 'ref', 'canceled']);
const SITE = /^(www\.)?the-ai-certification\.com$|^the-ai-certification(-[a-z0-9]+)*\.vercel\.app$/;
const KNOWN =
  /(^|\.)(google\.[a-z.]+|bing\.com|duckduckgo\.com|yahoo\.[a-z.]+|ecosia\.org|qwant\.com|linkedin\.com|lnkd\.in|instagram\.com|facebook\.com|t\.co|x\.com|whatsapp\.com|snapchat\.com|tiktok\.com|youtube\.com|live\.com|office\.com|office365\.com|outlook\.com|microsoft\.com|microsoftonline\.com|gmail\.com|icloud\.com|sslip\.io|chatgpt\.com|claude\.ai)$/i;
const MAIL = /^(webmail|mail|outlook|courrier|messagerie|owa|zimbra|sogo|roundcube)\d*\./i;

/** Where a visit comes from, by the host of the page it came from (empty: no page given by the browser). */
export function arrivalKind(host: string, fetchSite: string): ArrivalKind {
  if (!host) return fetchSite === 'cross-site' ? 'sans-provenance' : 'directe';
  if (host === 'stripe.com' || host.endsWith('.stripe.com')) return 'stripe';
  if (host.includes('reetma')) return 'reetma';
  if (SITE.test(host)) return 'interne';
  if (KNOWN.test(host)) return 'connu';
  if (MAIL.test(host)) return 'messagerie';
  return 'externe';
}

type Search = Record<string, string | string[] | undefined>;

/** Called by /login, /login/password and /space: notes the visit once the page is sent. Never blocks or breaks the page. */
export async function noteLoginArrival(path: string, search: Search, opts: { staff?: boolean; who?: string } = {}) {
  try {
    if (opts.staff) return;
    const h = await headers();
    if (new RegExp(`(^|;\\s*)${STAFF_COOKIE}=1(;|$)`).test(h.get('cookie') ?? '')) return;
    const purpose = `${h.get('purpose') ?? ''} ${h.get('sec-purpose') ?? ''}`;
    if (h.has('next-router-prefetch') || purpose.includes('prefetch')) return;
    const query = Object.keys(search)
      .map((k) => (KEEP.has(k) ? `${k}=${String(search[k] ?? '').slice(0, 20)}` : `${k}=…`))
      .join('&');
    let ref = '';
    let host = '';
    let kind: ArrivalKind;
    const raw = h.get('referer') ?? '';
    const fetchSite = h.get('sec-fetch-site') ?? '';
    if (raw) {
      try {
        const u = new URL(raw);
        host = u.hostname.toLowerCase();
        ref = u.origin + u.pathname.replace(/^\/invite\/.+/, '/invite/…');
        kind = arrivalKind(host, fetchSite);
      } catch {
        ref = 'illisible';
        kind = 'externe';
      }
    } else {
      kind = arrivalKind('', fetchSite);
    }
    const ua = h.get('user-agent') ?? '';
    // La session que porte ce navigateur (29/11) : de quel compte, née quand et comment. Tiret : aucune session.
    const sess = await sessionInfo().catch(() => null);
    const row = [
      path.slice(0, 60),
      query.slice(0, 200),
      ref.slice(0, 200),
      host.slice(0, 120),
      kind,
      fetchSite.slice(0, 20),
      (h.get('x-vercel-ip-country') ?? '').toUpperCase().slice(0, 4),
      deviceOf(ua),
      browserAndOs(ua),
      /bot|crawl|spider|preview|curl|python|headless|wget/i.test(ua),
      (opts.who ?? '').slice(0, 200),
      sess?.user_id ?? null,
      sess?.created_at ?? null,
      sess ? (sess.how || 'avant-29-11') : '-',
      sess ? `${sess.device} ${sess.browser}`.trim().slice(0, 80) : '',
    ];
    after(async () => {
      try {
        await sql(
          `insert into login_arrivals (path, query, ref, host, kind, fetch_site, country, device, browser, bot, who, sess_user, sess_at, sess_how, sess_device)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
          row,
        );
        if (Math.random() < 0.02) await sql(`delete from login_arrivals where at < now() - interval '90 days'`);
      } catch (err) {
        console.error('[login-arrivals]', err);
      }
    });
  } catch {
    // never block the login page
  }
}

export type Arrival = {
  at: string; path: string; query: string; ref: string; host: string; kind: ArrivalKind;
  fetch_site: string; country: string; device: string; browser: string; bot: boolean;
  /** Numéros d'inscription du membre (espace) ou de la page de confirmation, et les noms correspondants. */
  who_ref: string; who_name: string | null;
  /** Heure du paiement de ces inscriptions (29/11) : une visite bien après l'achat n'est pas une vente. */
  who_paid_at: string | null;
  /** Session du visiteur (29/11) : vide sur les lignes d'avant, « - » quand le navigateur n'en porte aucune. */
  sess_how: string; sess_at: string | null; sess_device: string;
  /** La session du visiteur est-elle celle du compte de ces inscriptions ? (null : rien à comparer) */
  sess_same: boolean | null;
  /** Comment la page a été chargée, dit par le navigateur : navigate, reload, back_forward, endormi. Vide : pas reçu. */
  nav: string;
  /** Toutes les sessions du compte, de la plus ancienne à la plus récente (aussi pour les lignes d'avant le 29/11). */
  user_sessions: { at: string; how: string; dev: string; country: string }[] | null;
};
export type OriginCount = { kind: ArrivalKind; host: string; conf: boolean; day: number; week: number; last: string };

/** The latest visits, newest first (robots included, marked). Hosts in .invalid are test visits, left out. */
export async function latestArrivals(limit = 150): Promise<Arrival[]> {
  return (await sql(
    `select a.at, a.path, a.query, a.ref, a.host, a.kind, a.fetch_site, a.country, a.device, a.browser, a.bot, w.who_ref,
            (select string_agg(r.first_name || ' ' || r.last_name, ', ') from registrations r
              where r.reference = any(x.refs)) as who_name,
            (select max(r.paid_at) from registrations r
              where r.reference = any(x.refs) and r.status = 'paid') as who_paid_at,
            a.sess_how, a.sess_at, a.sess_device, a.nav,
            (select bool_or(r.user_id = a.sess_user) from registrations r
              where r.reference = any(x.refs) and a.sess_user is not null) as sess_same,
            (select json_agg(json_build_object('at', s.created_at, 'how', s.how, 'dev', trim(s.device || ' ' || s.browser), 'country', s.country)
                    order by s.created_at)
               from sessions s where s.user_id in (select r.user_id from registrations r where r.reference = any(x.refs))) as user_sessions
     from login_arrivals a
     cross join lateral (select coalesce(nullif(a.who, ''), substring(a.query from 'ref=([A-Za-z0-9-]+)'), '') as who_ref) w
     cross join lateral (select string_to_array(nullif(w.who_ref, ''), ' ') as refs) x
     where a.host not like '%.invalid' order by a.at desc limit $1`,
    [limit],
  )) as unknown as Arrival[];
}

export type Suspect = {
  at: string; path: string; query: string; kind: ArrivalKind; host: string; country: string; device: string; browser: string;
  sess_how: string; sess_device: string; nav: string; who_ref: string; who_name: string | null; who_paid_at: string | null; purchase_dev: string | null;
};
export type NewDeviceLogin = { at: string; how: string; dev: string; country: string; who_ref: string; who_name: string | null; paid_at: string; purchase_dev: string | null };
export type HypothesisCheck = {
  measured_since: string | null;
  sales_24h: number;
  stripe_returns_24h: number;
  registrations_24h: { started: number; to_stripe: number; paid: number };
  stripe_without_sale: Suspect[];
  foreign_browser: Suspect[];
  new_device_logins: NewDeviceLogin[];
};

/**
 * Contrôle de l'hypothèse « un nouvel acheteur paie ailleurs et reçoit l'identifiant d'un ancien » (29/11), sur 7 jours,
 * robots exclus. Trois listes qui restent vides tant que personne n'utilise l'identifiant d'un autre :
 *  - un retour de Stripe sur une confirmation sans paiement chez nous dans l'heure (abandons « canceled=1 » exclus, et
 *    l'onglet de l'acheteur rechargé aussi : son navigateur porte la session du compte) ;
 *  - une confirmation d'un achat de plus de 2 h ouverte par un navigateur qui ne porte pas la session de ce compte ;
 *  - une nouvelle session (mot de passe, lien du mail…) ouverte sur le compte d'un ancien acheteur : normal quand il change
 *    d'appareil, mais c'est là qu'apparaîtrait quelqu'un d'autre ; l'appareil de l'achat est montré à côté.
 */
export async function hypothesisCheck(): Promise<HypothesisCheck> {
  const purchaseDev = `(select trim(s.device || ' ' || s.browser || ' ' || s.country) from sessions s join registrations r2 on r2.user_id = s.user_id
     where r2.reference = any(x.refs) and r2.paid_at is not null and s.created_at between r2.paid_at and r2.paid_at + interval '15 minutes'
     order by s.created_at limit 1)`;
  const base = `select a.at, a.path, a.query, a.kind, a.host, a.country, a.device, a.browser, a.sess_how, a.sess_device, a.nav, w.who_ref,
            (select string_agg(r.first_name || ' ' || r.last_name, ', ') from registrations r where r.reference = any(x.refs)) as who_name,
            (select max(r.paid_at) from registrations r where r.reference = any(x.refs) and r.status = 'paid') as who_paid_at,
            ${purchaseDev} as purchase_dev
     from login_arrivals a
     cross join lateral (select coalesce(nullif(a.who, ''), substring(a.query from 'ref=([A-Za-z0-9-]+)'), '') as who_ref) w
     cross join lateral (select string_to_array(nullif(w.who_ref, ''), ' ') as refs) x
     where a.at > now() - interval '7 days' and not a.bot and a.host not like '%.invalid' and a.path like '/confirmation%'`;
  const [stripeWithoutSale, foreignBrowser, logins, [counts], [since]] = await Promise.all([
    sql(`${base} and a.kind = 'stripe' and a.query not like '%canceled=1%'
           and not exists (select 1 from registrations r where r.reference = any(x.refs) and r.user_id = a.sess_user)
           and not exists (select 1 from registrations r where r.reference = any(x.refs)
                             and r.paid_at between a.at - interval '2 hours' and a.at + interval '15 minutes')
         order by a.at desc limit 30`),
    sql(`${base} and a.sess_how <> ''
           and exists (select 1 from registrations r where r.reference = any(x.refs) and r.paid_at < a.at - interval '2 hours')
           and not exists (select 1 from registrations r where r.reference = any(x.refs) and r.user_id = a.sess_user)
         order by a.at desc limit 30`),
    sql(`select s.created_at as at, s.how, trim(s.device || ' ' || s.browser) as dev, s.country, x.refs[1] as who_ref,
                (select r.first_name || ' ' || r.last_name from registrations r where r.reference = x.refs[1]) as who_name,
                x.paid_at,
                (select trim(p.device || ' ' || p.browser || ' ' || p.country) from sessions p
                  where p.user_id = s.user_id and p.created_at between x.paid_at and x.paid_at + interval '15 minutes'
                  order by p.created_at limit 1) as purchase_dev
         from sessions s
         cross join lateral (select array_agg(r.reference order by r.paid_at) as refs, min(r.paid_at) as paid_at
                               from registrations r where r.user_id = s.user_id and r.status = 'paid') x
         where s.created_at > now() - interval '7 days' and s.how <> '' and s.how <> 'paiement'
           and x.paid_at is not null and x.paid_at < s.created_at - interval '2 hours'
         order by s.created_at desc limit 30`),
    sql(`select
           (select count(*) from registrations where status = 'paid' and payment_id like 'cs\\_live\\_%' and paid_at > now() - interval '1 day')::int as sales,
           (select count(*) from login_arrivals l where l.kind = 'stripe' and l.path like '/confirmation%' and not l.bot
              and l.query not like '%canceled=1%' and l.at > now() - interval '1 day'
              -- sans les rechargements par l acheteur lui-meme de la confirmation d un achat ancien
              and not exists (select 1 from registrations r where r.reference = substring(l.query from 'ref=([A-Za-z0-9-]+)')
                                and r.user_id = l.sess_user and r.paid_at < l.at - interval '2 hours'))::int as returns,
           (select count(*) from registrations where created_at > now() - interval '1 day')::int as started,
           (select count(*) from registrations where created_at > now() - interval '1 day' and payment_id like 'cs\\_live\\_%')::int as to_stripe,
           (select count(*) from registrations where created_at > now() - interval '1 day' and status = 'paid' and payment_id like 'cs\\_live\\_%')::int as paid`),
    sql(`select min(at) as since from login_arrivals where sess_how <> ''`),
  ]);
  return {
    measured_since: (since?.since as string | null) ?? null,
    sales_24h: Number(counts?.sales ?? 0),
    stripe_returns_24h: Number(counts?.returns ?? 0),
    registrations_24h: { started: Number(counts?.started ?? 0), to_stripe: Number(counts?.to_stripe ?? 0), paid: Number(counts?.paid ?? 0) },
    stripe_without_sale: stripeWithoutSale as unknown as Suspect[],
    foreign_browser: foreignBrowser as unknown as Suspect[],
    new_device_logins: logins as unknown as NewDeviceLogin[],
  };
}

/** Comment la page a été chargée (29/11), dit par le navigateur peu après l'arrivée : posé sur la ligne la plus proche. */
export async function noteArrivalNav(input: { path: string; ref: string; nav: string; userId: string | null }) {
  await sql(
    `update login_arrivals set nav = $1 where id = (
       select id from login_arrivals
        where nav = '' and at > now() - interval '90 seconds'
          and (path = $2 or path like $2 || ' (%')
          and (case when $3 <> '' then query like '%ref=' || $3 || '%'
                    when $4::uuid is not null then sess_user = $4::uuid
                    else sess_user is null end)
        order by at desc limit 1)`,
    [input.nav, input.path, input.ref, input.userId],
  );
}

/** Visits per origin over 24 h and 7 days, robots left out. */
export async function arrivalsByOrigin(): Promise<OriginCount[]> {
  return (await sql(
    `select kind, host, path like '/confirmation%' as conf,
            count(*) filter (where at > now() - interval '1 day')::int as day,
            count(*)::int as week,
            max(at) as last
     from login_arrivals where at > now() - interval '7 days' and not bot and host not like '%.invalid'
     group by kind, host, conf order by week desc, last desc limit 60`,
  )) as unknown as OriginCount[];
}

/** When the journal started (first line kept). */
export async function arrivalsSince(): Promise<string | null> {
  const [r] = await sql('select min(at) as since from login_arrivals');
  return (r?.since as string | null) ?? null;
}
