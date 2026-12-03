import 'server-only';
import { sql } from '@/lib/db';
import { ADVANCED_AT, GRADE_LABEL, gradeOf, type Grade } from '@/lib/grades';

// Barre d'XP des ambassadeurs (03/12, demande de Pierre : « une barre de XP comme dans les jeux, en haut sur ordi »).
// L'XP vient seulement de ce que l'ambassadeur a vraiment fait, relu à chaque affichage : rien n'est stocké, rien ne se
// perd. Depuis le soir du 03/12 (sa demande) : +100 XP par personne amenée et +100 XP pour le LinkedIn relié, rien
// d'autre ; le badge montre le grade (Beginner, Intermediate…) au lieu d'un niveau 1, 2, 3 ; le cadeau de 100 € se
// débloque à 400 XP (plus de règle « 3 nouvelles écoles »).

export const XP_RULES = [
  { key: 'brought', label: 'Person you brought (your link or code)', each: 100 },
  { key: 'linkedin', label: 'LinkedIn connected', each: 100 },
] as const;

/** XP that unlock the welcome gift (lib/gift.ts). */
export const GIFT_XP = 400;

type Key = (typeof XP_RULES)[number]['key'];

/** The next thing the bar fills towards: the welcome gift, or the next grade (Legend is given, never earned with XP). */
export type XpGoal = { kind: 'gift'; at: number; label: string } | { kind: 'grade'; at: number; label: string; grade: Grade } | null;

export type AmbassadorXp = {
  xp: number;
  grade: Grade;
  goal: XpGoal;
  giftClaimed: boolean;
  lines: { label: string; each: number; count: number }[];
};

/** What the ambassador did, counted from the data, and the XP, grade and next goal it makes. */
export async function ambassadorXp(userId: string): Promise<AmbassadorXp> {
  const account = `amb-${userId.toLowerCase()}`;
  const [r] = await sql(
    `select
       u.role, a.master_by is not null as master,
       -- Amenés, comptés comme dans la pyramide (et donc comme pour le grade) : ambassadeurs invités avec son lien, et
       -- ambassadeurs d'école (Smart Mail) qui ont tapé son code, sans ceux supprimés ni ceux qui ont depuis un compte.
       (select count(*)::int from ambassadors c where c.parent_user_id = a.user_id)
       + (select count(*)::int from short_ambassadors s
            where coalesce(a.tool_code, '') <> '' and s.recruiter_code = a.tool_code and (s.active or s.sent > 0)
              and not exists (select 1 from short_removed x where x.smartmail_id = s.smartmail_id)
              and not exists (select 1 from ambassadors b where b.smartmail_id = s.smartmail_id)) as brought,
       (select count(*)::int from prospect_accounts p where p.id = $2 and p.linkedin_url <> '') as linkedin,
       exists (select 1 from ambassador_gifts g where g.user_id = a.user_id) as gift_claimed
     from ambassadors a join users u on u.id = a.user_id where a.user_id = $1`,
    [userId, account],
  );
  const count = (k: Key) => Math.max(0, Number(r?.[k] ?? 0));
  const lines = XP_RULES.map((rule) => ({ label: rule.label, each: rule.each, count: count(rule.key) }));
  const xp = lines.reduce((s, l) => s + l.each * l.count, 0);
  const brought = count('brought');
  const grade = gradeOf({ admin: r?.role === 'admin', master: Boolean(r?.master), brought });
  const giftClaimed = Boolean(r?.gift_claimed);

  // Prochain objectif : le plus proche entre le cadeau (tant qu'il n'est pas atteint) et le grade suivant
  // (Intermediate à 1 personne amenée, Advanced à ADVANCED_AT ; chaque personne de plus vaut 100 XP).
  const goals: NonNullable<XpGoal>[] = [];
  if (!giftClaimed && xp < GIFT_XP) goals.push({ kind: 'gift', at: GIFT_XP, label: '€100 welcome gift' });
  const next: Grade | null = grade === 'dog' ? 'intermediate' : grade === 'intermediate' ? 'advanced' : null;
  if (next) {
    const missing = (next === 'intermediate' ? 1 : ADVANCED_AT) - brought;
    goals.push({ kind: 'grade', at: xp + 100 * Math.max(1, missing), label: GRADE_LABEL[next], grade: next });
  }
  const goal = goals.sort((a, b) => a.at - b.at)[0] ?? null;
  return { xp, grade, goal, giftClaimed, lines };
}
