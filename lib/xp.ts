import 'server-only';
import { sql } from '@/lib/db';

// Barre d'XP des ambassadeurs (03/12, demande de Pierre : « une barre de XP comme dans les jeux, en haut sur ordi »).
// L'XP vient seulement de ce que l'ambassadeur a vraiment fait, relu à chaque affichage : rien n'est stocké, rien ne se
// perd. Niveau 1 au départ ; il faut 100 XP pour le 2, 200 de plus pour le 3, 300 de plus pour le 4…

export const XP_RULES = [
  { key: 'mails', label: 'Email sent with Smart Mail', each: 1 },
  { key: 'schools', label: 'School you hold', each: 50 },
  { key: 'brought', label: 'Person you brought (your link or code)', each: 100 },
  { key: 'linkedin', label: 'LinkedIn connected', each: 100 },
  { key: 'accepted', label: 'LinkedIn invitation accepted', each: 10 },
  { key: 'buyers', label: 'Student who got the certification', each: 300 },
] as const;

type Key = (typeof XP_RULES)[number]['key'];

/** XP needed to reach a level, from 0: 0, 100, 300, 600, 1000… */
export const xpForLevel = (level: number) => 50 * level * (level - 1);

export function levelOf(xp: number) {
  let level = 1;
  while (xpForLevel(level + 1) <= xp) level++;
  return { level, from: xpForLevel(level), to: xpForLevel(level + 1) };
}

export type AmbassadorXp = ReturnType<typeof levelOf> & {
  xp: number;
  lines: { label: string; each: number; count: number }[];
};

/** What the ambassador did, counted from the data, and the XP and level it makes. */
export async function ambassadorXp(userId: string): Promise<AmbassadorXp> {
  const account = `amb-${userId.toLowerCase()}`;
  const [r] = await sql(
    `select
       (select count(*)::int from school_claims c where c.user_id = a.user_id) as schools,
       -- Amenés : ambassadeurs invités avec son lien, et ambassadeurs d'école (Smart Mail) qui ont tapé son code,
       -- comptés comme dans la pyramide (sans ceux supprimés ni ceux qui ont depuis un compte, déjà comptés).
       (select count(*)::int from ambassadors c where c.parent_user_id = a.user_id)
       + (select count(*)::int from short_ambassadors s
            where coalesce(a.tool_code, '') <> '' and s.recruiter_code = a.tool_code and (s.active or s.sent > 0)
              and not exists (select 1 from short_removed x where x.smartmail_id = s.smartmail_id)
              and not exists (select 1 from ambassadors b where b.smartmail_id = s.smartmail_id)) as brought,
       coalesce((select s.sent from short_ambassadors s where s.smartmail_id = a.smartmail_id), 0) as mails,
       -- Élèves qui ont payé : ceux de ses écoles, ou ceux que Smart Mail lui attribue (le plus grand des deux, jamais additionnés).
       greatest(
         (select count(*)::int from registrations r join school_claims c on c.university_id = r.university_id
           where c.user_id = a.user_id and r.status = 'paid'),
         coalesce((select s.buyers from short_ambassadors s where s.smartmail_id = a.smartmail_id), 0)) as buyers,
       (select count(*)::int from prospect_accounts p where p.id = $2 and p.linkedin_url <> '') as linkedin,
       (select count(*)::int from outreach_prospects o where o.account = $2 and o.accepted_at is not null) as accepted
     from ambassadors a where a.user_id = $1`,
    [userId, account],
  );
  const count = (k: Key) => Math.max(0, Number(r?.[k] ?? 0));
  const lines = XP_RULES.map((rule) => ({ label: rule.label, each: rule.each, count: count(rule.key) }));
  const xp = lines.reduce((s, l) => s + l.each * l.count, 0);
  return { ...levelOf(xp), xp, lines };
}
