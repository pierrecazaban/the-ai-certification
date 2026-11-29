import 'server-only';
import { randomUUID } from 'node:crypto';
import { sql } from './db';
import { GENERIC, schoolsOfDomains } from './conversion';

// Cadeau de bienvenue (29/11) : chaque ambassadeur voit 100 € bloqués sur son solde. Ils passent dans son solde (une ligne
// de commission, retirable comme les autres) quand 3 personnes qu'il a invitées sont devenues ambassadeurs : elles ont
// relié leur messagerie d'école dans Smart Mail, programmé leurs e-mails et ouvert leur Dashboard (connexion par le jeton
// Smart Mail, donné seulement après la programmation). Ne comptent que les écoles où Smart Mail n'avait encore rien envoyé
// ni programmé à leur arrivée (hors leur propre compte), différentes de celle de l'ambassadeur, et chaque nouvelle école
// une seule fois. Chaque filleul est figé à sa première arrivée (gift_invitees) : ses propres envois ne le font pas sortir.

export const GIFT_CENTS = 10_000;
export const GIFT_CURRENCY = 'EUR';
export const GIFT_NEEDED = 3;
export const GIFT_LABEL = 'Welcome gift: 3 ambassadors from new schools';
// Numéros Smart Mail du second serveur (Paris) décalés côté site (SMARTMAIL_UID_DECALAGE).
const PARIS_OFFSET = 1_000_000;
const ownAccount = (uid: number) => (uid >= PARIS_OFFSET ? `smartmail-paris:${uid - PARIS_OFFSET}` : `smartmail-ovh:${uid}`);

export type GiftReason = '' | 'personal' | 'same_school' | 'smartmail' | 'taken';

/** Les comptes Smart Mail qui ont envoyé ou programmé des e-mails, avec leur domaine. */
async function smartMailAccounts() {
  const [feeds, sent] = await Promise.all([
    sql('select source, accounts, planning from smartmail_send_feed'),
    sql('select distinct source, account from smartmail_sends'),
  ]);
  const used = new Set(sent.map((r) => `${r.source}:${r.account}`));
  const out: { key: string; domain: string }[] = [];
  for (const f of feeds) {
    const planned = new Set(((f.planning as { id: number }[]) ?? []).map((p) => Number(p.id)));
    for (const a of (f.accounts as { id: number; domain: string }[]) ?? []) {
      const key = `${f.source}:${a.id}`;
      if (used.has(key) || planned.has(Number(a.id))) out.push({ key, domain: String(a.domain ?? '').toLowerCase() });
    }
  }
  return out;
}

/** Fige les filleuls arrivés sur leur Dashboard par Smart Mail et pas encore jugés (tous, ou un seul). */
export async function freezeInvitees(onlyUser?: string) {
  const rows = await sql(
    `select a.user_id::text as id, a.parent_user_id::text as inviter, lower(split_part(u.email, '@', 2)) as domain, a.smartmail_id
       from ambassadors a join users u on u.id = a.user_id join users p on p.id = a.parent_user_id
      where a.smartmail_id is not null and u.role = 'ambassador' and p.role = 'ambassador'
        and not exists (select 1 from gift_invitees g where g.invitee = 'u:' || a.user_id::text)
        ${onlyUser ? 'and a.user_id::text = $1' : ''}
      order by a.created_at`,
    onlyUser ? [onlyUser] : [],
  );
  if (!rows.length) return;
  const accounts = await smartMailAccounts();
  const inviters = await sql(
    `select a.user_id::text as id, lower(split_part(u.email, '@', 2)) as domain,
            coalesce((select array_agg(c.university_id::text) from school_claims c where c.user_id = a.user_id), '{}') as claims
       from ambassadors a join users u on u.id = a.user_id where a.user_id::text = any($1::text[])`,
    [[...new Set(rows.map((r) => String(r.inviter)))]],
  );
  const domains = [...new Set([...rows, ...accounts, ...inviters].map((r) => String(r.domain ?? '')).filter((d) => d && !GENERIC.test(d)))];
  const schools = await schoolsOfDomains(domains);
  const schoolOf = (d: string) => {
    const x = schools.get(d);
    return x?.id ? { key: x.id, name: x.name } : { key: `domaine:${d}`, name: d };
  };
  const taken = new Set((await sql('select school_key from gift_invitees where eligible')).map((r) => String(r.school_key)));
  for (const r of rows) {
    const domain = String(r.domain ?? '');
    let reason: GiftReason = '';
    let school = { key: '', name: '' };
    if (!domain || GENERIC.test(domain)) reason = 'personal';
    else {
      school = schoolOf(domain);
      const inv = inviters.find((i) => i.id === r.inviter);
      const mine = new Set<string>([...((inv?.claims as string[]) ?? []), ...(inv?.domain && !GENERIC.test(String(inv.domain)) ? [schoolOf(String(inv.domain)).key] : [])]);
      const own = ownAccount(Number(r.smartmail_id));
      if (mine.has(school.key)) reason = 'same_school';
      else if (accounts.some((a) => a.key !== own && a.domain && !GENERIC.test(a.domain) && schoolOf(a.domain).key === school.key)) reason = 'smartmail';
      else if (taken.has(school.key)) reason = 'taken';
    }
    const [made] = await sql(
      `insert into gift_invitees (invitee, inviter_id, domain, school_key, school_name, eligible, reason)
       values ($1, $2::uuid, $3, $4, $5, $6, $7) on conflict do nothing returning eligible`,
      [`u:${r.id}`, r.inviter, domain, school.key, school.name, reason === '', reason],
    );
    if (made?.eligible) taken.add(school.key);
  }
}

export type GiftStatus = {
  claimedAt: string | null;
  count: number;
  ready: boolean;
  waiting: number;
  people: { name: string; school: string; eligible: boolean; reason: GiftReason }[];
};

/** Où en est le cadeau d'un ambassadeur. */
export async function giftStatus(userId: string): Promise<GiftStatus> {
  await freezeInvitees().catch((e) => console.error('[gift] freeze', e));
  const [[claimed], people, [w]] = await Promise.all([
    sql('select claimed_at from ambassador_gifts where user_id::text = $1', [userId]),
    sql(
      `select g.school_name, g.eligible, g.reason, u.first_name, u.last_name
         from gift_invitees g join users u on g.invitee = 'u:' || u.id::text
        where g.inviter_id::text = $1 and g.reason <> 'before' order by g.eligible desc, g.seen_at`,
      [userId],
    ),
    sql(`select count(*)::int as n from ambassadors where parent_user_id::text = $1 and smartmail_id is null`, [userId]),
  ]);
  const count = people.filter((p) => p.eligible).length;
  return {
    claimedAt: claimed ? String(claimed.claimed_at) : null,
    count,
    ready: count >= GIFT_NEEDED,
    waiting: Number(w?.n ?? 0),
    people: people.map((p) => ({ name: `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim() || 'Ambassador', school: String(p.school_name ?? ''), eligible: Boolean(p.eligible), reason: String(p.reason ?? '') as GiftReason })),
  };
}

/** L'ambassadeur récupère son cadeau : 100 € ajoutés à son solde, une seule fois, seulement avec 3 filleuls comptés. */
export async function claimGift(userId: string): Promise<'gift_claimed' | 'gift_locked' | 'gift_already'> {
  const [u] = await sql(`select role from users where id::text = $1`, [userId]);
  if (u?.role !== 'ambassador') return 'gift_locked';
  const [c] = await sql(`select count(*)::int as n from gift_invitees where inviter_id::text = $1 and eligible`, [userId]);
  if (Number(c?.n ?? 0) < GIFT_NEEDED) return 'gift_locked';
  const id = randomUUID();
  const [made] = await sql(
    `insert into ambassador_gifts (user_id, commission_id) values ($1::uuid, $2::uuid) on conflict do nothing returning user_id`,
    [userId, id],
  );
  if (!made) return 'gift_already';
  try {
    await sql(
      `insert into commissions (id, user_id, level, rate_bp, amount_cents, currency, label) values ($1::uuid, $2::uuid, 0, 0, $3, $4, $5)`,
      [id, userId, GIFT_CENTS, GIFT_CURRENCY, GIFT_LABEL],
    );
  } catch (e) {
    await sql('delete from ambassador_gifts where user_id::text = $1 and commission_id::text = $2', [userId, id]);
    throw e;
  }
  return 'gift_claimed';
}
