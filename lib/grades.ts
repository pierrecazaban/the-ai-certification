// Ambassador grades (19/11). Beginner at the start (key 'dog', on purpose the least flattering), Intermediate once you brought
// someone (an ambassador invited with your link, or a Smart Mail ambassador who entered your code), Advanced from
// ADVANCED_AT people, and Master only when a Master names you. Pierre et Hippolyte (the admin) are Master.
// Depuis le 03/12 au soir (demande de Pierre : « tu bascules en autre niveau à partir des XP ») : le grade vient de l'XP
// (lib/xp.ts : +100 par personne amenée, +100 pour le LinkedIn relié) aux seuils GRADE_XP. Une Legend nommée par une
// Legend, et l'admin, restent Legend quel que soit leur XP.
export type Grade = 'dog' | 'intermediate' | 'advanced' | 'master';

/** XP from which each grade starts. */
export const GRADE_XP: Record<Grade, number> = { dog: 0, intermediate: 100, advanced: 500, master: 1000 };
export const GRADE_ORDER: Grade[] = ['dog', 'intermediate', 'advanced', 'master'];

export const GRADE_LABEL: Record<Grade, string> = {
  dog: 'Beginner', // « Dog » renamed Beginner (19/11); the key stays 'dog' in code and data
  intermediate: 'Intermediate',
  advanced: 'Advanced',
  master: 'Legend', // « Master » renamed Legend (19/11); the key stays 'master' in code and data
};

export function gradeOf(p: { admin?: boolean; master?: boolean; xp: number }): Grade {
  if (p.admin || p.master || p.xp >= GRADE_XP.master) return 'master';
  if (p.xp >= GRADE_XP.advanced) return 'advanced';
  if (p.xp >= GRADE_XP.intermediate) return 'intermediate';
  return 'dog';
}

/** The grade after this one, or null at the top. */
export const nextGrade = (g: Grade): Grade | null => GRADE_ORDER[GRADE_ORDER.indexOf(g) + 1] ?? null;

/** How each rank is reached, for the ranks panel (tap a badge in the pyramid). */
export const GRADE_RULE: Record<Grade, string> = {
  master: `From ${GRADE_XP.master.toLocaleString('en-US')} XP, or named by a Legend.`,
  advanced: `From ${GRADE_XP.advanced} XP.`,
  intermediate: `From ${GRADE_XP.intermediate} XP: connect your LinkedIn or bring one person.`,
  dog: 'Where everyone starts. +100 XP for each person you bring, +100 XP for your LinkedIn.',
};
