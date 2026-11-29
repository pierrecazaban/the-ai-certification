import { sql } from '@/lib/db';
import { GUEST_PAYMENT } from '@/lib/guest';

// /admin › Réglages (29/11) : qui a utilisé le cours sans paiement Stripe. Le cours s'ouvre à un compte qui a une
// inscription payée, à l'admin, et aux ambassadeurs pour le cours étudiant (components/learning/learner.ts,
// lib/learnActions.ts, lib/learning/bookletAccess.ts, app/api/tutor). Lecture seule.
type Row = {
  role: string; first_name: string; last_name: string; domain: string; created_at: string;
  lessons: number; last_lesson: string | null; quizzes: number; exam_passed: boolean; cert: string | null;
  guest: boolean; via: string;
};

const at = (d: string | Date) => new Date(d).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'short' });

export default async function FreeAccess() {
  let rows: Row[] = [];
  let ambassadors = 0;
  let guests = 0;
  try {
    rows = (await sql(
      `select u.role, u.first_name, u.last_name, split_part(u.email, '@', 2) as domain, u.created_at,
              (select count(*) from lesson_progress lp where lp.user_id = u.id)::int as lessons,
              (select max(lp.completed_at) from lesson_progress lp where lp.user_id = u.id) as last_lesson,
              (select count(*) from quiz_attempts q where q.user_id = u.id)::int as quizzes,
              exists (select 1 from exam_attempts e where e.user_id = u.id and e.passed) as exam_passed,
              (select c.reference from certificates c where c.user_id = u.id limit 1) as cert,
              exists (select 1 from registrations r where r.user_id = u.id and r.status = 'paid' and r.payment_id = $1) as guest,
              coalesce((select s.how from sessions s where s.user_id = u.id and s.how <> '' order by s.created_at limit 1), '') as via
       from users u
       where u.role <> 'admin'
         and not exists (select 1 from registrations r where r.user_id = u.id and r.status = 'paid' and r.payment_id like 'cs\\_live\\_%')
         and (exists (select 1 from lesson_progress lp where lp.user_id = u.id)
              or exists (select 1 from quiz_attempts q where q.user_id = u.id)
              or exists (select 1 from exam_attempts e where e.user_id = u.id)
              or exists (select 1 from certificates c where c.user_id = u.id))
       order by (select c.reference from certificates c where c.user_id = u.id limit 1) is null, lessons desc, u.created_at desc
       limit 300`,
      [GUEST_PAYMENT],
    )) as unknown as Row[];
    const [c] = await sql(
      `select (select count(*) from users where role = 'ambassador')::int as amb,
              (select count(distinct user_id) from registrations where status = 'paid' and payment_id = $1)::int as guests`,
      [GUEST_PAYMENT],
    );
    ambassadors = Number(c?.amb ?? 0);
    guests = Number(c?.guests ?? 0);
  } catch (err) {
    console.error('[free-access]', err);
  }
  const certified = rows.filter((r) => r.cert).length;
  const ambUsers = rows.filter((r) => r.role === 'ambassador').length;
  const muted = { color: 'var(--muted)', fontSize: 13 };
  const item = { padding: '10px 0', borderBottom: '1px solid var(--line)', display: 'grid', gap: 2, minWidth: 0 };

  return (
    <details className="cx-card" id="acces-gratuits" style={{ minWidth: 0 }}>
      <summary style={{ cursor: 'pointer', listStyle: 'revert' }}>
        <span style={{ display: 'inline-flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, verticalAlign: 'middle' }}>
          <strong style={{ fontSize: 18 }}>Accès au cours sans paiement</strong>
          <span className={`cx-badge ${rows.length ? 'tone-warn' : 'tone-ok'}`}>{rows.length} compte(s) ont utilisé le cours sans payer</span>
          {certified > 0 && <span className="cx-badge tone-bad">{certified} certificat(s) sans paiement</span>}
        </span>
      </summary>
      <p style={{ ...muted, marginTop: 12 }}>
        Le cours s’ouvre seulement à un compte qui a payé, à l’admin, et aux comptes ambassadeur (cours étudiant entier,
        examen et certificat compris). {ambassadors} compte(s) ambassadeur, dont {ambUsers} ont utilisé le cours ;
        {' '}{guests} accès gratuit(s) par le lien d’invitation. Les visiteurs sans compte n’ont accès à rien (vérifié le 29/11).
      </p>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {rows.length === 0 && <li style={{ ...item, ...muted }}>Personne.</li>}
        {rows.map((r, i) => (
          <li key={i} style={item}>
            <strong>{r.first_name} {r.last_name} <small style={muted}>· @{r.domain}</small></strong>
            <small style={muted}>
              {r.role === 'ambassador' ? 'compte ambassadeur' : r.guest ? 'invité (lien gratuit)' : r.role}
              {' '}créé le {at(r.created_at)}{r.via ? ` (${r.via})` : ''} · {r.lessons} leçon(s){r.last_lesson ? `, dernière le ${at(r.last_lesson)}` : ''}
              {' '}· {r.quizzes} quiz{r.exam_passed ? ' · examen réussi' : ''}{r.cert ? ` · certificat ${r.cert}` : ''}
            </small>
          </li>
        ))}
      </ul>
    </details>
  );
}
