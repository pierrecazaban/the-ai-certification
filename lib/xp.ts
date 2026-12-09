import 'server-only';
import { sql } from '@/lib/db';
import { GRADE_XP, gradeOf, nextGrade, type Grade } from '@/lib/grades';

// Barre d'XP des ambassadeurs (03/12, demande de Pierre : « une barre de XP comme dans les jeux, en haut sur ordi »).
// L'XP vient seulement de ce que l'ambassadeur a vraiment fait, relu à chaque affichage : rien n'est stocké, rien ne se
// perd. Depuis le soir du 03/12 (sa demande) : +100 XP par personne amenée et +100 XP pour le LinkedIn relié, rien
// d'autre ; le badge montre le grade (Beginner, Intermediate…), qui vient de l'XP (seuils GRADE_XP de lib/grades.ts).
// Le cadeau de 100 € à 400 XP est retiré depuis le 10/12 (demande de Pierre).

export const XP_RULES = [
  { key: 'brought', label: 'Person you brought (your link or code)', each: 100 },
  { key: 'linkedin', label: 'LinkedIn connected', each: 100 },
] as const;

type Key = (typeof XP_RULES)[number]['key'];

export type AmbassadorXp = {
  xp: number;
  grade: Grade;
  /** The bar goes from the XP of the current grade to the XP of the next one (null at the top: Legend). */
  from: number;
  next: Grade | null;
  to: number | null;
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
       (select count(*)::int from prospect_accounts p where p.id = $2 and p.linkedin_url <> '') as linkedin
     from ambassadors a join users u on u.id = a.user_id where a.user_id = $1`,
    [userId, account],
  );
  const count = (k: Key) => Math.max(0, Number(r?.[k] ?? 0));
  const lines = XP_RULES.map((rule) => ({ label: rule.label, each: rule.each, count: count(rule.key) }));
  const xp = lines.reduce((s, l) => s + l.each * l.count, 0);
  // Le grade vient de l'XP (03/12) ; une Legend nommée et l'admin restent Legend.
  const grade = gradeOf({ admin: r?.role === 'admin', master: Boolean(r?.master), xp });
  const next = nextGrade(grade);
  return { xp, grade, from: GRADE_XP[grade], next, to: next ? GRADE_XP[next] : null, lines };
}
