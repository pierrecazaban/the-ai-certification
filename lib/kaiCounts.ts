import 'server-only';
import { sql } from './db';

// Questions posées à Kai : COMPTÉES, jamais enregistrées (30/11). La politique de confidentialité promet que les questions
// ne sont pas gardées : on note donc seulement « une question de plus » pour le jour (date de Paris), la source et le module
// ou la page. Ni le texte, ni la réponse, ni le compte, ni l'adresse IP. L'admin y voit où les étudiants demandent de
// l'aide (onglet Communication, components/private/KaiQuestions.tsx).

/** « cours » = l'assistant des modules (étudiants connectés) ; « site » = la bulle des pages publiques. */
export type KaiSource = 'cours' | 'site';

/** La page de la bulle, réduite à ce qui ne dit rien du visiteur : « /ecole », « /certifications/claude ». */
export function kaiPlaceOfPage(page: string): string {
  const path = String(page).split(/[?#]/)[0];
  if (!/^\/[a-z0-9/_-]*$/i.test(path)) return '/';
  const parts = path.split('/').filter(Boolean).slice(0, 2);
  // Le 2e segment n'est gardé que pour les fiches du catalogue : ailleurs c'est une référence ou un code (verify, invite…).
  if (parts.length === 2 && parts[0] !== 'certifications') parts.pop();
  return `/${parts.join('/')}`.slice(0, 60).toLowerCase();
}

/** Une question de plus. Ne lève jamais d'erreur : Kai doit répondre même si le compteur est en panne. */
export async function countKaiQuestion(source: KaiSource, program: string, place: string): Promise<void> {
  try {
    await sql(
      `insert into kai_question_counts (day, source, program, place, n)
       values ((now() at time zone 'Europe/Paris')::date, $1, $2, $3, 1)
       on conflict (day, source, program, place) do update set n = kai_question_counts.n + 1`,
      [source, program.slice(0, 60), place.slice(0, 80)],
    );
  } catch (err) {
    console.error('[kai-compteur]', err);
  }
}

export type KaiCount = { source: KaiSource; program: string; place: string; today: number; week: number; total: number };

/** Les compteurs pour l'admin : par source, cours et module (ou page), aujourd'hui, sur 7 jours et depuis le début. */
export async function kaiQuestionStats(): Promise<{ since: string | null; rows: KaiCount[] }> {
  const [rows, first] = await Promise.all([
    sql(
      `select source, program, place, sum(n)::int as total,
              coalesce(sum(n) filter (where day = (now() at time zone 'Europe/Paris')::date), 0)::int as today,
              coalesce(sum(n) filter (where day > (now() at time zone 'Europe/Paris')::date - 7), 0)::int as week
         from kai_question_counts group by source, program, place`,
    ),
    sql(`select min(day)::text as day from kai_question_counts`),
  ]);
  return {
    since: first[0]?.day ? String(first[0].day).slice(0, 10) : null,
    rows: rows.map((r) => ({
      source: r.source === 'site' ? 'site' : 'cours', program: String(r.program ?? ''), place: String(r.place ?? ''),
      today: Number(r.today ?? 0), week: Number(r.week ?? 0), total: Number(r.total ?? 0),
    })),
  };
}
