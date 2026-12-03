import 'server-only';
import { randomUUID } from 'node:crypto';
import { sql } from './db';
import { GENERIC, schoolsOfDomains } from './conversion';
import { ambassadorXp, GIFT_XP } from './xp';

// Cadeau de bienvenue (29/11) : chaque ambassadeur voit 100 € bloqués sur son solde. Ils passent dans son solde (une ligne
// de commission, retirable comme les autres) quand 3 personnes qu'il a invitées sont devenues ambassadeurs : elles ont
// relié leur messagerie d'école dans Smart Mail, programmé leurs e-mails et ouvert leur Dashboard (connexion par le jeton
// Smart Mail, donné seulement après la programmation). Ne comptent que les écoles où Smart Mail n'avait encore rien envoyé
// ni programmé à leur arrivée (hors leur propre compte), différentes de celle de l'ambassadeur, et chaque nouvelle école
// une seule fois. Chaque filleul est figé à sa première arrivée (gift_invitees) : ses propres envois ne le font pas sortir.
// Depuis le 03/12 au soir (demande de Pierre) : le cadeau se débloque à GIFT_XP (400 XP) de la barre d'XP (lib/xp.ts), plus
// avec « 3 nouvelles écoles » ; gift_invitees reste noté (freezeInvitees) mais ne décide plus rien.

export const GIFT_CENTS = 10_000;
export const GIFT_CURRENCY = 'EUR';
export const GIFT_LABEL = `Welcome gift: ${GIFT_XP} XP`;

export type GiftReason = '' | 'personal' | 'same_school' | 'smartmail' | 'taken';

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
  // Tout le monde est éligible (29/11, sa demande) : un filleul d'une école déjà couverte devient une session de secours
  // dans Smart Mail. Le cadeau compte les écoles différentes (1 au plus par école) : seule l'école est notée.
  const domains = [...new Set(rows.map((r) => String(r.domain ?? '')).filter((d) => d && !GENERIC.test(d)))];
  const schools = await schoolsOfDomains(domains);
  for (const r of rows) {
    const domain = String(r.domain ?? '');
    const x = schools.get(domain);
    const school = x?.id ? { key: x.id, name: x.name } : { key: `domaine:${domain}`, name: GENERIC.test(domain) ? '' : domain };
    await sql(
      `insert into gift_invitees (invitee, inviter_id, domain, school_key, school_name, eligible, reason)
       values ($1, $2::uuid, $3, $4, $5, true, '') on conflict do nothing`,
      [`u:${r.id}`, r.inviter, domain, school.key, school.name],
    );
  }
}

export type GiftStatus = {
  claimedAt: string | null;
  /** XP of the ambassador (lib/xp.ts), at most GIFT_XP counted towards the gift. */
  xp: number;
  ready: boolean;
};

/** Où en est le cadeau d'un ambassadeur : son XP (déjà lue pour la barre d'en-tête) contre GIFT_XP. */
export async function giftStatus(userId: string, xp: number): Promise<GiftStatus> {
  const [claimed] = await sql('select claimed_at from ambassador_gifts where user_id::text = $1', [userId]);
  return { claimedAt: claimed ? String(claimed.claimed_at) : null, xp, ready: xp >= GIFT_XP };
}

/** L'ambassadeur récupère son cadeau : 100 € ajoutés à son solde, une seule fois, seulement à GIFT_XP (400 XP). */
export async function claimGift(userId: string): Promise<'gift_claimed' | 'gift_locked' | 'gift_already'> {
  const [u] = await sql(`select role from users where id::text = $1`, [userId]);
  if (u?.role !== 'ambassador') return 'gift_locked';
  if ((await ambassadorXp(userId)).xp < GIFT_XP) return 'gift_locked';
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
