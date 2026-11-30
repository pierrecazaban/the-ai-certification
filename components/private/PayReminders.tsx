import Link from 'next/link';
import { sql } from '@/lib/db';
import { nameCase } from '@/lib/names';
import { payReminderList, payReminderRows, type PayReminderRow } from '@/lib/payReminder';

// Admin › Rappels de paiement (30/11, « pourquoi je vois pas les mails de relance sur Admin ? ») : qui a reçu le rappel
// automatique, qui est dans le groupe témoin, les échecs, et ceux qui restent à rappeler. Ouvert depuis la ligne
// « Rappels de paiement automatiques » du Dashboard (/admin?tab=emails&type=rappels).

const GROUPS = [
  { id: 'rappele', label: 'Rappelés' },
  { id: 'temoin', label: 'Témoin (pas rappelés)' },
  { id: 'echec', label: 'Échecs' },
  { id: 'avenir', label: 'À rappeler' },
] as const;
type Group = (typeof GROUPS)[number]['id'];

const when = (v: string | null) =>
  v ? new Date(v).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }) : '—';
const person = (name: string, email: string) => (
  <><strong>{name ? nameCase(name) : email}</strong>{name && <small>{email}</small>}</>
);

export default async function PayReminders({ groupe }: { groupe: string }) {
  const group: Group = (GROUPS.some((g) => g.id === groupe) ? groupe : 'rappele') as Group;
  const [rows, queue] = await Promise.all([payReminderRows(), payReminderList()]);
  const of = (g: Group) => rows.filter((r) => r.group === g);
  const reminded = of('rappele');
  const control = of('temoin');
  const due = queue.targets.filter((t) => !t.control);
  // Les écartés n'ont que leur adresse : leur nom et leur école, pour la liste.
  const exEmails = queue.excluded.map((x) => x.email.toLowerCase());
  const exInfo = exEmails.length
    ? await sql(
        `select distinct on (lower(r.email)) lower(r.email) as email, r.first_name, r.last_name, coalesce(nullif(u.short_name, ''), u.name) as school
           from registrations r left join universities u on u.id = r.university_id where lower(r.email) = any($1) order by lower(r.email), r.created_at desc`,
        [exEmails],
      )
    : [];
  const count: Record<Group, number> = { rappele: reminded.length, temoin: control.length, echec: of('echec').length, avenir: due.length + queue.excluded.length };
  const paid = (list: PayReminderRow[]) => list.filter((r) => r.paidAfter).length;
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : '—');

  return (
    <section className="cx-card">
      <h2>Rappels de paiement</h2>
      <p className="help">Un seul rappel par personne, 1 h après une inscription restée sans paiement, entre 9 h et 22 h. Jusqu’au 7/12, 1 personne sur 5 n’est pas rappelée (témoin), pour mesurer l’effet.</p>
      <div className="cx-kpis">
        <div className="cx-kpi"><span>Rappelés</span><strong>{reminded.length}</strong><small>{paid(reminded)} {paid(reminded) > 1 ? 'ont' : 'a'} payé ensuite ({pct(paid(reminded), reminded.length)})</small></div>
        <div className="cx-kpi"><span>Témoin</span><strong>{control.length}</strong><small>{paid(control)} {paid(control) > 1 ? 'ont' : 'a'} payé quand même ({pct(paid(control), control.length)})</small></div>
        <div className="cx-kpi"><span>À rappeler</span><strong>{due.length}</strong><small>{queue.waiting} inscrit{queue.waiting > 1 ? 's' : ''} depuis moins d’1 h</small></div>
      </div>
      <nav className="cx-pills" aria-label="Groupe" style={{ margin: '16px 0 12px' }}>
        {GROUPS.map((g) => (
          <Link key={g.id} href={`/admin?tab=emails&type=rappels${g.id === 'rappele' ? '' : `&groupe=${g.id}`}`} aria-current={group === g.id ? 'page' : undefined}>
            {g.label} <small>{count[g.id]}</small>
          </Link>
        ))}
      </nav>
      {group === 'avenir' ? (
        <div className="cx-scroll">
          <table className="cx-table pr-table">
            <thead><tr><th>Personne</th><th>Statut</th></tr></thead>
            <tbody>
              {due.map((t) => (
                <tr key={t.id}><td>{person(t.first_name, t.email)}</td><td><span className="cx-badge tone-warn">Part au prochain passage (9 h - 22 h)</span></td></tr>
              ))}
              {queue.excluded.map((x) => {
                const i = exInfo.find((e) => e.email === x.email.toLowerCase());
                return (
                  <tr key={x.email}>
                    <td>{person(`${i?.first_name ?? ''} ${i?.last_name ?? ''}`.trim(), x.email)}{i?.school && <small>{i.school}</small>}</td>
                    <td><span className="cx-badge tone-muted">Écarté : {x.why}</span></td>
                  </tr>
                );
              })}
              {due.length + queue.excluded.length === 0 && (
                <tr><td colSpan={2} className="empty">Personne à rappeler pour l’instant{queue.waiting ? ` (${queue.waiting} inscrit${queue.waiting > 1 ? 's' : ''} depuis moins d’1 h : rappel dans l’heure)` : ''}.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="cx-scroll">
          <table className="cx-table pr-table">
            <thead><tr><th>{group === 'temoin' ? 'Écarté le' : 'Rappel'}</th><th>Personne</th><th>École</th><th>Inscription</th><th>Ensuite</th></tr></thead>
            <tbody>
              {of(group).map((r) => (
                <tr key={r.email}>
                  <td>{r.mailId ? <Link href={`/admin?tab=emails&id=${r.mailId}#mail-${r.mailId}`}>{when(r.at)}</Link> : when(r.at)}</td>
                  <td>{person(r.name, r.email)}</td>
                  <td>{r.school || '—'}</td>
                  <td>{when(r.registeredAt)}</td>
                  <td>{r.paidAfter ? <span className="cx-badge tone-ok">A payé</span> : r.group === 'echec' ? <span className="cx-badge tone-bad" title={r.mailError}>Mail refusé</span> : '—'}</td>
                </tr>
              ))}
              {of(group).length === 0 && <tr><td colSpan={5} className="empty">Personne.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
