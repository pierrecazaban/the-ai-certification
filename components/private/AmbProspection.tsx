import { ambassadorProspection } from '@/lib/prospection';
import { contactLink, NETWORK_LABEL, type ContactNetwork } from '@/lib/contactNormalize';
import { ambContactAction } from '@/lib/prospectionActions';
import AmbLinkedInConnect from '@/components/private/AmbLinkedInConnect';

// Espace ambassadeur (26/11) : prospecter avec son propre LinkedIn. L'ambassadeur donne son accord, se connecte à la
// vraie page LinkedIn affichée ici (serveur de Paris), puis voit ce que l'assistant fait en son nom et les contacts à
// recontacter. Il peut tout arrêter : sa connexion est alors effacée du serveur. Un <div>, pas une <section> : la règle
// du site sur téléphone (padding des sections) ne doit pas s'y appliquer.
const day = (v: unknown) => (v ? new Date(String(v)).toLocaleString('en-GB', { timeZone: 'Europe/Paris', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

// L'admin a la même carte dans sa vue ambassadeur, pour son propre compte, boutons actifs (02/12 : plus d'aperçu).
// Plus de bouton « Stop and disconnect my LinkedIn » (03/12, demande de Pierre). L'admin peut toujours mettre un compte en
// pause depuis /admin › Prospection.
export default async function AmbProspection({ userId, msg }: { userId: string; msg?: string }) {
  const p = await ambassadorProspection(userId);
  if (!p.enabled && !p.account) return null;
  const acc = p.account;
  const status = acc?.status ?? 'none';

  return (
    <div className="cx-card" id="linkedin">
      <h2>Prospect with your LinkedIn</h2>
      {/* Plus de bandeau « Stopped… » (03/12) : le bouton Stop n'existe plus, et une ancienne adresse ?msg=lk_stopped le
          remontrait à chaque rechargement, au-dessus des boutons de connexion. */}

      {(status === 'none' || status === 'stopped') && (
        <>
          <p className="help" style={{ marginTop: 0 }}>
            Connect your LinkedIn and grow your network: your account prospects for you, and your prospects show up here.
          </p>
          {p.enabled ? <AmbLinkedInConnect mode="start" /> : <p className="help">Prospection with LinkedIn is paused for now.</p>}
        </>
      )}

      {status === 'connecting' && (
        <>
          <p className="help" style={{ marginTop: 0 }}>Your LinkedIn is not connected yet. Sign in to LinkedIn below to start.</p>
          {/* Jamais connecté (03/12) : les mêmes choix qu'au départ, création d'un compte comprise. */}
          <AmbLinkedInConnect mode="start" />
        </>
      )}

      {status === 'paused' && (
        <>
          <p className="price-alert" role="status">Paused: {acc?.reason || 'safety stop'}. Nothing runs in your name until you sign in to LinkedIn again.</p>
          <AmbLinkedInConnect mode="resume" />
        </>
      )}

      {/* Arrêt en cours (03/12) : le serveur de Paris l'efface en une minute ; les boutons restent là (bug signalé par Pierre :
          « plus les boutons de connexion »). Trop tôt, la connexion répond « Try again in a minute ». */}
      {status === 'stop_requested' && (
        <>
          <p className="help" style={{ marginTop: 0 }}>Your previous LinkedIn connection is being erased from our server: you can connect again in a minute.</p>
          {p.enabled ? <AmbLinkedInConnect mode="start" /> : <p className="help">Prospection with LinkedIn is paused for now.</p>}
        </>
      )}

      {(status === 'active' || status === 'paused') && p.stats && (
        <>
          {status === 'active' && (
            <p className="help" style={{ marginTop: 0 }}>
              Prospecting with {acc?.name || 'your LinkedIn'} since {day(acc?.connected_at)}. Today: {p.stats.invitesToday} of {p.limits.invitesPerDay} invitations ·
              this week: {p.stats.invitesWeek} · accepted so far: {p.stats.accepted} of {p.stats.invited}.
              {p.limits.gentle && ' Your LinkedIn account is new: invitations start slowly (none the first 3 days, then a few more each week) so that LinkedIn trusts it.'}
            </p>
          )}
          <h3>Contacts to write to</h3>
          {p.contacts.length ? (
            <div className="cx-scroll">
              <table className="cx-table">
                <thead><tr><th>Student</th><th>Contact</th><th>Given</th><th /></tr></thead>
                <tbody>
                  {p.contacts.map((c) => {
                    const link = contactLink(String(c.network), String(c.normalized));
                    const done = c.status === 'contacted' || c.status === 'invalid';
                    return (
                      <tr key={String(c.id)} style={done ? { opacity: 0.55 } : undefined}>
                        <td><a href={String(c.linkedin)} target="_blank" rel="noopener noreferrer"><strong>{String(c.name || 'Profile')}</strong></a><small>{String(c.school ?? '')}</small></td>
                        <td>
                          {NETWORK_LABEL[c.network as ContactNetwork] ?? String(c.network)}:{' '}
                          {link ? <a href={link} target="_blank" rel="noopener noreferrer"><strong>{String(c.value)}</strong></a> : <strong>{String(c.value)}</strong>}
                          {c.status === 'verify' && <small>to check: read their message on LinkedIn</small>}
                        </td>
                        <td>{day(c.created_at)}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          {done ? <ContactButton id={String(c.id)} status="new" label="Undo" /> : (
                            <>
                              <ContactButton id={String(c.id)} status="contacted" label="Done" green />
                              <ContactButton id={String(c.id)} status="invalid" label="Does not work" />
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : <p className="help">No contact yet. As soon as a student gives one, it shows up here.</p>}
          {p.replies.length > 0 && (
            <>
              <h3>Students who wrote back (last 14 days)</h3>
              <p className="help" style={{ marginTop: 0 }}>Answer them yourself on LinkedIn: the assistant never replies in your name.</p>
              <ul className="help">
                {p.replies.map((r) => <li key={String(r.linkedin)}><a href={String(r.linkedin)} target="_blank" rel="noopener noreferrer">{String(r.name || 'Profile')}</a> ({String(r.school ?? '')}) · {day(r.analyzed_at)}</li>)}
              </ul>
            </>
          )}
        </>
      )}
    </div>
  );
}

function ContactButton({ id, status, label, green = false }: { id: string; status: string; label: string; green?: boolean }) {
  return (
    <form action={ambContactAction} style={{ display: 'inline' }}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={status} />
      <button className={`btn btn-sm ${green ? 'btn-green' : 'btn-ghost'}`} type="submit">{label}</button>
    </form>
  );
}

