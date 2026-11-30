import { getCourse } from '@/lib/learning';
import { STUDENT_PROGRAM } from '@/lib/catalog';
import { kaiQuestionStats, type KaiCount } from '@/lib/kaiCounts';

// Questions posées à Kai (30/11), onglet « Communication » : COMPTÉES par module, jamais enregistrées (ni le texte, ni
// l'auteur), comme le promet la politique de confidentialité. Sert à voir où les étudiants demandent de l'aide.

const nf = (n: number) => n.toLocaleString('fr-FR');
const SHOWN_PAGES = 8;

type Line = { key: string; tag?: string; name: string; week: number; total: number };

function Lines({ lines, max }: { lines: Line[]; max: number }) {
  return (
    <>
      {lines.map((l) => (
        <li key={l.key}>
          <span className="kq-what">
            <span className="kq-name">{l.tag && <small>{l.tag}</small>}<span title={l.name}>{l.name}</span></span>
            <i className="kq-bar" aria-hidden="true"><i style={{ width: l.total ? `${Math.max(3, (l.total / max) * 100)}%` : 0 }} /></i>
          </span>
          <span className="kq-n">{nf(l.week)}</span>
          <span className="kq-n kq-total">{nf(l.total)}</span>
        </li>
      ))}
    </>
  );
}

export default async function KaiQuestions() {
  const { since, rows } = await kaiQuestionStats();
  const sum = (list: KaiCount[], k: 'today' | 'week' | 'total') => list.reduce((n, r) => n + r[k], 0);
  const courseRows = rows.filter((r) => r.source === 'cours');
  const siteRows = rows.filter((r) => r.source === 'site');

  // Les modules du cours étudiant, dans l'ordre du cours, même à zéro : on voit d'un coup d'œil lequel fait poser le plus
  // de questions. Les autres cours, et les questions posées hors d'un module, ne s'affichent que s'il y en a.
  const programs = [STUDENT_PROGRAM, ...new Set(courseRows.map((r) => r.program).filter((p) => p !== STUDENT_PROGRAM))];
  const course: Line[] = [];
  for (const program of programs) {
    const mine = courseRows.filter((r) => r.program === program);
    const modules = getCourse(program, 'fr')?.modules ?? [];
    const known = new Set(modules.map((m) => m.id));
    modules.forEach((m, i) => {
      const r = mine.find((x) => x.place === m.id);
      if (program === STUDENT_PROGRAM || r) course.push({ key: `${program}:${m.id}`, tag: `Module ${i + 1}`, name: m.title, week: r?.week ?? 0, total: r?.total ?? 0 });
    });
    const other = mine.filter((r) => !known.has(r.place));
    if (other.length) course.push({ key: `${program}:autres`, name: 'Hors module', week: sum(other, 'week'), total: sum(other, 'total') });
  }
  const pages: Line[] = siteRows.sort((a, b) => b.total - a.total).map((r) => ({ key: `site:${r.place}`, name: r.place || '/', week: r.week, total: r.total }));
  const max = Math.max(1, ...course.map((l) => l.total), ...pages.map((l) => l.total));
  const total = sum(rows, 'total');
  const sinceLabel = since ? new Date(`${since}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' }) : null;

  return (
    <section className="cx-card kq">
      <h2>Questions à Kai</h2>
      <p className="help">Compteur anonyme{sinceLabel ? `, depuis le ${sinceLabel}` : ''} : seul le nombre de questions est gardé, par module. Le texte et l’auteur ne sont jamais enregistrés.</p>
      <div className="kq-stats">
        <div><span>Aujourd’hui</span><strong>{nf(sum(rows, 'today'))}</strong></div>
        <div><span>7 jours</span><strong>{nf(sum(rows, 'week'))}</strong></div>
        <div><span>Total</span><strong>{nf(total)}</strong></div>
      </div>
      {total === 0 && <p className="help kq-empty">Le compteur vient de démarrer : les premières questions apparaîtront ici.</p>}

      <h3>Dans le cours <small>({nf(sum(courseRows, 'total'))})</small></h3>
      <div className="kq-head" aria-hidden="true"><span>Module</span><span>7 jours</span><span>Total</span></div>
      <ul className="kq-list"><Lines lines={course} max={max} /></ul>

      {/* La bulle des pages publiques (visiteurs, avant l'achat) : repliée, la carte reste courte. */}
      {pages.length > 0 && (
        <details className="kq-site">
          <summary><span>Bulle du site <small>visiteurs, avant l’achat</small></span><b>{nf(sum(siteRows, 'total'))}</b></summary>
          <div className="kq-head" aria-hidden="true"><span>Page</span><span>7 jours</span><span>Total</span></div>
          <ul className="kq-list"><Lines lines={pages.slice(0, SHOWN_PAGES)} max={max} /></ul>
          {pages.length > SHOWN_PAGES && (
            <details className="kq-more">
              <summary>Voir les {pages.length - SHOWN_PAGES} autres pages</summary>
              <ul className="kq-list"><Lines lines={pages.slice(SHOWN_PAGES)} max={max} /></ul>
            </details>
          )}
        </details>
      )}
    </section>
  );
}
