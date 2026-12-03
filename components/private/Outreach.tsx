import { leadContactedAction } from '@/lib/privateActions';
import { contacts } from '@/lib/outreach';
import { leadCounts, leads } from '@/lib/ambassadorLeads';
import { leadLink, leadNetworkLabel } from '@/lib/leadNetworks';
import OutreachLive from '@/components/private/OutreachLive';
import OutreachVisual from '@/components/private/OutreachVisual';
import SchoolBase, { ContactsGiven, ProspectingAccounts } from '@/components/private/ProspectionPanel';
import ContactsView from '@/components/private/ContactsView';
import { logoKey, NetworkLogo } from '@/components/private/NetworkLogo';
import { linkedinsWithContacts } from '@/lib/prospection';
import { lignes as liensAmbassadrices } from '@/lib/ambLinks';
import AmbLinks from '@/components/private/AmbLinks';

// /admin › Prospection: the LinkedIn plan the script on the Mac follows, and where every prospect stands.
const when = (v: string | Date | null) => (v ? new Date(v).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');

export default async function Outreach({ params }: { params: Record<string, string | string[] | undefined> }) {
  const [allGiven, wanting, answers, structured, liens] = await Promise.all([contacts(), leads(), leadCounts(), linkedinsWithContacts(), liensAmbassadrices()]);
  // Les contacts d'avant le 26/11 (relevés avant l'agent) : fondus dans « Contactés » de Contacts donnés (29/11).
  const given = allGiven.filter((p) => !structured.has(p.linkedin));
  const wantingTodo = wanting.filter((p) => !p.contacted_at);

  const certif = params.liste === 'certifies';

  // Prospection (29/11, réorganisé à sa demande) : en haut, Contacts donnés et Certifiés intéressés en un seul bloc à
  // onglets « classeur » ; puis la base d'écoles (trois onglets), les comptes qui prospectent et le tableau de bord ; à
  // droite, « En direct ». Les onglets basculent sans rechargement (boutons radio cachés) ; ContactsView garde l'adresse.
  return (
    <>
    {/* Liens LinkedIn des ambassadrices (03/12) : tout en haut, le temps d'envoyer la liste. */}
    <AmbLinks initiale={liens} surPlaceDemande={params.surplace === '1'} />
    <div className="ft" id="contacts">
      <ContactsView />
      <input type="radio" name="pr-liste" value="donnes" id="prt-donnes" className="ft-radio" defaultChecked={!certif} autoComplete="off" />
      <input type="radio" name="pr-liste" value="certifies" id="prt-certif" className="ft-radio" defaultChecked={certif} autoComplete="off" />
      <div className="ft-bar" role="tablist" aria-label="Contacts">
        <label htmlFor="prt-donnes" role="tab">Contacts donnés</label>
        <label htmlFor="prt-certif" role="tab">Certifiés intéressés{wantingTodo.length > 0 && <span className="cx-dot">{wantingTodo.length}</span>}</label>
      </div>
      <div className="ft-panel prt-p-donnes"><ContactsGiven params={params} older={given} /></div>
      {/* Certifiés qui ont répondu oui à « Tu veux devenir ambassadeur ? », posée avant le certificat (24/11). */}
      <section className="cx-card ft-panel prt-p-certif" id="certifies">
        <p className="help prc-q">
          Question « Tu veux devenir ambassadeur ? » posée avant le certificat : {answers.yes} oui, {answers.no} non.
        </p>
        {wanting.length ? (
          <>
            {/* À contacter / Contactés (29/11, à sa demande), comme Contacts donnés ; ?certifies=faits rouvre la seconde vue. */}
            <input type="radio" name="pr-certif" value="afaire" id="prc-afaire" className="prc-radio" defaultChecked={params.certifies !== 'faits'} autoComplete="off" />
            <input type="radio" name="pr-certif" value="faits" id="prc-faits" className="prc-radio" defaultChecked={params.certifies === 'faits'} autoComplete="off" />
            <div className="cx-toolbar pr-head">
              <nav className="cx-pills" aria-label="Certifiés intéressés">
                <label htmlFor="prc-afaire">À contacter{wantingTodo.length > 0 && <span className="cx-dot">{wantingTodo.length}</span>}</label>
                <label htmlFor="prc-faits">Contactés<span className="cx-dot pr-dot-done">{wanting.length - wantingTodo.length}</span></label>
              </nav>
            </div>
            <div className="prc-view-afaire">{wantingTodo.length ? <CertTable rows={wantingTodo} /> : <p className="help">Personne à contacter pour l’instant.</p>}</div>
            <div className="prc-view-faits">{wanting.length - wantingTodo.length ? <CertTable rows={wanting.filter((p) => p.contacted_at)} /> : <p className="help">Personne n’a encore été contacté.</p>}</div>
          </>
        ) : <p className="help">Personne pour l’instant : dès qu’un certifié répond oui et laisse son réseau social, il apparaît ici (et tu reçois un mail).</p>}
      </section>
    </div>
    {/* Comptes qui prospectent juste sous Contacts donnés (29/11, à sa demande). */}
    <ProspectingAccounts params={params} />
    <div className="ol-layout">
    <div className="ol-main">
      <SchoolBase params={params} />
      <OutreachVisual />
    </div>
    <OutreachLive />
    </div>
    </>
  );
}

/** Tableau des certifiés intéressés (à contacter ou contactés). */
function CertTable({ rows }: { rows: Awaited<ReturnType<typeof leads>> }) {
  return (
    <div style={{ overflowX: 'auto' }}>
            <table className="cx-table">
              <thead><tr><th>Certifié</th><th>École</th><th>Contact</th><th>Écoles citées</th><th>Note</th><th>Répondu le</th><th /></tr></thead>
              <tbody>
                {rows.map((p) => {
                  const link = leadLink(p.network, p.handle);
                  return (
                    <tr key={p.user_id} style={p.contacted_at ? { opacity: 0.55 } : undefined}>
                      <td>{p.holder_name || '—'}<small>{p.email}</small></td>
                      <td>{p.school ?? '—'}</td>
                      <td>
                        <span className="nw">
                          <NetworkLogo network={p.network} value={p.handle} />
                          <span>
                            {!logoKey(p.network, p.handle) && <>{leadNetworkLabel(p.network)} :{' '}</>}
                            {link ? <a href={link} target="_blank" rel="noopener noreferrer"><strong>{p.handle}</strong></a> : <strong>{p.handle}</strong>}
                          </span>
                        </span>
                      </td>
                      <td>{p.schools || '—'}</td>
                      <td>{p.rating != null ? `${p.rating}/5` : '—'}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>{when(p.answered_at)}</td>
                      <td>
                        <form action={leadContactedAction}>
                          <input type="hidden" name="user_id" value={p.user_id} />
                          <input type="hidden" name="done" value={p.contacted_at ? '0' : '1'} />
                          <button className={`btn btn-sm ${p.contacted_at ? 'btn-ghost' : 'btn-green'}`} style={p.contacted_at ? undefined : { whiteSpace: 'nowrap' }} type="submit">{p.contacted_at ? `Contacté le ${when(p.contacted_at)} · annuler` : 'C’est fait'}</button>
                        </form>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
  );
}
