import 'server-only';
import { after } from 'next/server';
import { sql } from './db';
import { conversionBySchool, parisDay, type Conversion } from './conversion';
import { calendarMonthDetail, sendPlan, type DayDetail, type PlannedAccount } from './sendCalendar';
import { sendProgress, type SchoolProgress } from './sendProgress';

// Dashboard instantané (03/12, à sa demande) : les blocs lourds du Dashboard (conversion par école, avancement, envois
// programmés, détail des jours du mois) ne sont plus calculés pendant que la page attend. Le dernier calcul est gardé
// dans la base (dashboard_cache) et servi tout de suite :
// - refait à chaque arrivée des chiffres Smart Mail (/api/smartmail/envois, toutes les 10 minutes par serveur) ;
// - refait en arrière-plan quand la page en sert un de plus d'une minute (la page se rafraîchit seule quelques secondes
//   après, DashFresh) ;
// - calculé pendant l'ouverture seulement s'il n'y en a pas, s'il a plus de 2 heures ou s'il date d'un autre jour.
// Un seul recalcul à la fois par bloc, tous serveurs confondus (claimed_at).

const FRESH_MS = 60_000; // au-delà, servi quand même mais recalculé en arrière-plan
const MAX_MS = 2 * 3_600_000; // au-delà, recalculé pendant l'ouverture
const WARM_MS = 4 * 60_000; // à l'arrivée des chiffres Smart Mail : rien à refaire si le calcul a moins de 4 minutes
const CLAIM_S = 120; // un recalcul en cours depuis plus longtemps est considéré comme perdu

export type Cached<T> = { data: T; at: number; stale: boolean };

let table: Promise<unknown> | undefined;
const ready = () =>
  (table ??= sql(`create table if not exists dashboard_cache (
      key text primary key, value jsonb, computed_at timestamptz not null, claimed_at timestamptz)`).catch((err) => {
    table = undefined;
    throw err;
  }));

async function store(key: string, value: unknown, startedAt: number) {
  try {
    await ready();
    await sql(
      `insert into dashboard_cache as c (key, value, computed_at, claimed_at) values ($1, $2::jsonb, to_timestamp($3::float8 / 1000), null)
       on conflict (key) do update set value = excluded.value, computed_at = excluded.computed_at, claimed_at = null
       where c.computed_at <= excluded.computed_at`,
      [key, JSON.stringify(value), startedAt],
    );
  } catch (err) {
    console.error('[dashboard] mise en cache', key, err);
  }
}

/** Réserve le recalcul d'un bloc (un seul à la fois, tous serveurs confondus) s'il a plus de `olderThanMs`. */
async function claim(key: string, olderThanMs: number): Promise<boolean> {
  await ready();
  const rows = await sql(
    `insert into dashboard_cache as c (key, value, computed_at, claimed_at) values ($1, null, 'epoch', now())
     on conflict (key) do update set claimed_at = now()
     where c.computed_at < now() - $2::float8 * interval '1 millisecond'
       and (c.claimed_at is null or c.claimed_at < now() - ${CLAIM_S} * interval '1 second')
     returning key`,
    [key, olderThanMs],
  );
  return rows.length > 0;
}

async function refresh<T>(key: string, compute: () => Promise<T>, olderThanMs: number) {
  try {
    if (!(await claim(key, olderThanMs))) return;
    const startedAt = Date.now();
    await store(key, await compute(), startedAt);
  } catch (err) {
    console.error('[dashboard] recalcul', key, err);
  }
}

/** Le dernier calcul gardé (`revive` le remet en forme), ou un calcul fait tout de suite s'il n'y en a pas d'utilisable. */
async function cached<T, S = T>(key: string, compute: () => Promise<T>, pack: (x: T) => S, revive: (x: S) => T): Promise<Cached<T>> {
  const row = await sql(`select value, (extract(epoch from computed_at) * 1000)::float8 as at from dashboard_cache where key = $1`, [key])
    .then((r) => r[0], () => undefined); // table pas encore créée : calculé tout de suite
  const at = Number(row?.at);
  const age = Date.now() - at;
  if (row?.value != null && Number.isFinite(at) && age < MAX_MS) {
    const stale = age > FRESH_MS;
    if (stale) after(refresh(key, async () => pack(await compute()), FRESH_MS)); // lancé tout de suite, fini après la page
    return { data: revive(row.value as S), at, stale };
  }
  const startedAt = Date.now();
  const data = await compute();
  after(store(key, pack(data), startedAt));
  return { data, at: startedAt, stale: false };
}

const same = <T,>(x: T) => x;
const today = () => parisDay();

// Clés datées du jour de Paris : à minuit, rien de la veille n'est servi (« aujourd'hui », « hier »).
const KEYS = {
  conversion: () => `conversion:${today()}`,
  progress: () => `progress:${today()}`,
  plan: () => `plan:${today()}`,
  detail: (month: string) => `detail:${month}:${today()}`,
};

/** Conversion par école, depuis le début. */
export const dashConversion = () => cached<Conversion>(KEYS.conversion(), () => conversionBySchool('tout'), same, same);
/** Avancement des envois par école. */
export const dashProgress = () => cached<SchoolProgress[]>(KEYS.progress(), () => sendProgress(), same, same);
/** Programmation des comptes Smart Mail. */
export const dashPlan = () => cached<PlannedAccount[]>(KEYS.plan(), () => sendPlan(), same, same);
/** Détail de chaque jour d'un mois (une Map, gardée en liste). */
export const dashMonthDetail = (month: string) =>
  cached<Map<string, DayDetail>, [string, DayDetail][]>(KEYS.detail(month), () => calendarMonthDetail(month), (m) => [...m], (l) => new Map(l));

/** À l'arrivée des chiffres Smart Mail : refait les blocs du Dashboard qui ont plus de quelques minutes, et oublie les
 *  calculs des jours passés. */
export async function warmDashboard() {
  const month = today().slice(0, 7);
  await Promise.all([
    refresh(KEYS.conversion(), () => conversionBySchool('tout'), WARM_MS),
    refresh(KEYS.progress(), () => sendProgress(), WARM_MS),
    refresh(KEYS.plan(), () => sendPlan(), WARM_MS),
    refresh(KEYS.detail(month), async () => [...(await calendarMonthDetail(month))], WARM_MS),
  ]);
  await sql(`delete from dashboard_cache where computed_at < now() - interval '2 days' and (claimed_at is null or claimed_at < now() - interval '1 day')`)
    .catch((err) => console.error('[dashboard] ménage du cache', err));
}
