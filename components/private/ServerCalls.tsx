import { latestServerCalls, type ServerCall } from '@/lib/serverCalls';

// /admin › Réglages (29/11) : les serveurs inconnus qui appellent le site (ni navigateur, ni nos serveurs Smart Mail).
// Une copie de Smart Mail installée ailleurs appelle par défaut /api/admin/whoami et /api/relances. Lecture seule.
const at = (d: string) =>
  new Date(d).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' });

export default async function ServerCalls() {
  let rows: ServerCall[] = [];
  try {
    rows = await latestServerCalls(50);
  } catch {
    // table not ready yet
  }
  const muted = { color: 'var(--muted)', fontSize: 13 };
  const item = { padding: '10px 0', borderBottom: '1px solid var(--line)', display: 'grid', gap: 2, minWidth: 0, overflowWrap: 'anywhere' as const };
  return (
    <details className="cx-card" id="serveurs-inconnus" style={{ minWidth: 0 }}>
      <summary style={{ cursor: 'pointer', listStyle: 'revert' }}>
        <span style={{ display: 'inline-flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, verticalAlign: 'middle' }}>
          <strong style={{ fontSize: 18 }}>Serveurs inconnus qui appellent le site</strong>
          <span className={`cx-badge ${rows.length ? 'tone-warn' : 'tone-ok'}`}>{rows.length ? `${rows.length} appel(s) noté(s)` : 'Aucun'}</span>
        </span>
      </summary>
      <p style={{ ...muted, marginTop: 12 }}>
        Appels de /api/admin/whoami et /api/relances venus d’un serveur qui n’est ni un navigateur ni nos serveurs Smart Mail
        (OVH, Paris) : typiquement une copie de Smart Mail installée ailleurs. Ni cookie ni clé ne sont gardés.
      </p>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {rows.length === 0 && <li style={{ ...item, ...muted }}>Aucun appel pour l’instant.</li>}
        {rows.map((r, i) => (
          <li key={i} style={item}>
            <strong>{r.ip} <small style={muted}>· {r.country || '?'} · {at(r.at)}</small></strong>
            <small style={muted}>{r.route} · {r.ua || 'sans signature'}{r.note ? ` · ${r.note}` : ''}</small>
          </li>
        ))}
      </ul>
    </details>
  );
}
