import 'server-only';
import { sql } from './db';
import { GENERIC, HIDDEN_SCHOOLS, schoolsOfDomains } from './conversion';
import { sendPlan, type FeedAccount, type PlannedAccount, type PlanState } from './sendCalendar';

// Avancement des envois par école (01/12, à sa demande) : la part des élèves d'une école qui ont déjà reçu le mail Smart
// Mail, jusqu'à 100 %. Tout vient de ce que les serveurs Smart Mail envoient déjà toutes les 10 minutes (envois.py) :
// - contactés = mails reçus par les élèves, tous comptes de l'école réunis, depuis le début (smartmail_sends) ;
// - restants = élèves encore « à envoyer » dans la liste (programmation, champ restants). Les sessions de secours d'une
//   école gardent la même liste que celle qui envoie : on prend la plus longue liste de l'école (comptes actifs d'abord),
//   jamais la somme, sinon une école à deux ambassadeurs compterait ses élèves deux fois.
// Avancement = contactés / (contactés + restants). Une liste encore en collecte fausse le total : signalé.

export type ProgressState = 'termine' | PlanState;

export type SchoolProgress = {
  key: string; // id de l'école du site, ou « domaine:… »
  name: string;
  fullName: string;
  sent: number;
  today: number; // contactés aujourd'hui (heure de Paris)
  yesterday: number; // contactés hier
  remaining: number;
  total: number;
  pct: number; // 0 à 100
  collecting: boolean;
  state: ProgressState;
  stopped: boolean; // tous les comptes de l'école sont arrêtés ou fermés
  held: boolean; // en reconnexion, en pause ou bloquée (Microsoft) : rangée en bas, juste avant les arrêtées (03/12)
  perDay: number; // rythme du compte programmé (0 s'il n'y en a pas)
  endsAt: number | null; // fin estimée de la liste au rythme actuel (ms), si moins de 2 ans
  message: string; // texte d'état Smart Mail du compte retenu (sans adresse)
  accounts: number;
};

// Le compte qui décrit l'école : programmé d'abord, puis ce qui demande une action, l'arrêt en dernier.
const RANK: Record<PlanState, number> = { programme: 0, reconnexion: 1, retard: 2, erreur: 3, pause: 4, secours: 5, arrete: 6 };

const parisStartOfToday = `(((now() at time zone 'Europe/Paris')::date)::timestamp at time zone 'Europe/Paris')`;
const parisStartOfYesterday = `(((now() at time zone 'Europe/Paris')::date - 1)::timestamp at time zone 'Europe/Paris')`;

export async function sendProgress(): Promise<SchoolProgress[]> {
  const [sends, feeds, plan] = await Promise.all([
    sql(`select source, account, sum(sent)::int as n, coalesce(sum(sent) filter (where hour >= ${parisStartOfToday}), 0)::int as t,
           coalesce(sum(sent) filter (where hour >= ${parisStartOfYesterday} and hour < ${parisStartOfToday}), 0)::int as y
         from smartmail_sends group by 1, 2`),
    sql(`select source, accounts from smartmail_send_feed`),
    sendPlan().catch((e) => { console.error('[avancement] programmation', e); return [] as PlannedAccount[]; }),
  ]);

  type Acc = FeedAccount & { source: string; key: string };
  const accounts = new Map<string, Acc>();
  for (const f of feeds) for (const a of (f.accounts as FeedAccount[]) ?? []) accounts.set(`${f.source}:${a.id}`, { ...a, source: String(f.source), key: `${f.source}:${a.id}` });
  const sentBy = new Map(sends.map((r) => [`${r.source}:${r.account}`, { n: Number(r.n), t: Number(r.t), y: Number(r.y) }]));
  const planBy = new Map(plan.map((p) => [p.key, p]));

  const domains = [...new Set([...accounts.values()].map((a) => a.domain.toLowerCase()).filter((d) => d && !GENERIC.test(d)))];
  const schoolOf = await schoolsOfDomains(domains);
  const names = new Map<string, string>();
  if (schoolOf.size) {
    for (const u of await sql(`select id::text as id, name from universities where id::text = any($1::text[])`, [[...new Set([...schoolOf.values()].map((s) => s.id))]])) {
      names.set(String(u.id), String(u.name));
    }
  }

  const groups = new Map<string, { name: string; fullName: string; list: Acc[] }>();
  for (const a of accounts.values()) {
    const domain = a.domain.toLowerCase();
    if (!domain || GENERIC.test(domain)) continue; // boîtes personnelles : aucune école
    const s = schoolOf.get(domain);
    const key = s?.id || `domaine:${domain}`;
    if (HIDDEN_SCHOOLS.has(key)) continue;
    const g = groups.get(key) ?? { name: s?.name || domain, fullName: (s && names.get(s.id)) || '', list: [] };
    g.list.push(a);
    groups.set(key, g);
  }

  const out: SchoolProgress[] = [];
  for (const [key, g] of groups) {
    let sent = 0, today = 0, yesterday = 0;
    for (const a of g.list) {
      const x = sentBy.get(a.key);
      sent += x?.n ?? 0;
      today += x?.t ?? 0;
      yesterday += x?.y ?? 0;
    }
    const plans = g.list.map((a) => ({ a, p: planBy.get(a.key) })).filter((x): x is { a: Acc; p: PlannedAccount } => !!x.p);
    const live = plans.filter((x) => x.a.active);
    const remaining = Math.max(0, ...(live.length ? live : plans).map((x) => x.p.remaining));
    const collecting = plans.some((x) => x.a.active && x.p.collecting !== null);
    const total = sent + remaining;
    if (total <= 0 && !collecting) continue; // rien envoyé, liste vide : rien à suivre
    // Compte fermé (inactif) = arrêté, quel que soit l'état de sa tâche.
    const states = plans.map((x) => ({ ...x, state: (x.a.active ? x.p.state : 'arrete') as PlanState }))
      .sort((u, v) => RANK[u.state] - RANK[v.state] || v.p.remaining - u.p.remaining);
    const best = states[0];
    const stopped = !states.length || states.every((x) => x.state === 'arrete');
    const done = remaining === 0 && sent > 0 && !collecting;
    const state: ProgressState = done ? 'termine' : best?.state ?? 'arrete';
    const message = best?.p.message ?? '';
    // Mêmes règles que les étiquettes du widget (SendProgress.tsx) : « Bloqué par Microsoft », « Gmail à reconnecter »,
    // « Reconnexion », « En pause ».
    const held = !done && !stopped && state !== 'programme'
      && (/Microsoft a bloqué|Google demande de se reconnecter|Gmail|reconnex/i.test(message) || state === 'reconnexion' || state === 'pause');
    out.push({
      key, name: g.name, fullName: g.fullName, sent, today, yesterday, remaining, total,
      pct: total ? (done ? 100 : Math.min(99.9, (sent / total) * 100)) : 0,
      collecting, state, stopped: !done && stopped, held,
      perDay: best?.state === 'programme' ? (Number.isFinite(best.p.perDay) ? best.p.perDay : 0) : 0,
      endsAt: best?.state === 'programme' ? best.p.endsAt : null,
      message,
      accounts: g.list.length,
    });
  }
  // Les écoles qui avancent d'abord (de la plus avancée à la moins avancée), puis celles en reconnexion, en pause ou
  // bloquées, et les arrêtées tout en bas (03/12).
  return out.sort((a, b) => progressGroup(a) - progressGroup(b) || b.pct - a.pct || b.sent - a.sent);
}

/** 0 : avance (ou terminée) ; 1 : reconnexion, pause, bloquée ; 2 : arrêtée. */
export const progressGroup = (s: Pick<SchoolProgress, 'stopped' | 'held'>) => (s.stopped ? 2 : s.held ? 1 : 0);
