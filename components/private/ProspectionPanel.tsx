import { prospectAccountAction, prospectSchoolAction } from '@/lib/prospectionActions';
import { outreachContactedAction } from '@/lib/privateActions';
import type { Prospect } from '@/lib/outreach';
import type { ReactNode } from 'react';
import { accountsOverview, contactList, schoolBaseSummary } from '@/lib/prospection';
import { contactLink, NETWORK_LABEL, type ContactNetwork } from '@/lib/contactNormalize';
import { logoKey, NetworkLogo } from '@/components/private/NetworkLogo';
import { ContactQuickButton, ContactRowShell } from '@/components/private/ContactQuick';
import { sql } from '@/lib/db';

// /admin › Prospection (26/11, réorganisé le 29/11) : les contacts donnés, la base d'écoles (trois onglets), les comptes
// qui prospectent. Rendu côté serveur, sans JavaScript. (Le registre des réponses n'est plus affiché
// depuis le 26/11 au soir, demande de Pierre : il reste dans la base et sert au contrôle de la nuit.)
const when = (v: unknown) => (v ? new Date(String(v)).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
const ACCOUNT_STATUS: Record<string, { label: string; tone: string }> = {
  connecting: { label: 'Connexion en cours', tone: 'warn' }, active: { label: 'Actif', tone: 'ok' }, paused: { label: 'En pause', tone: 'warn' },
  stop_requested: { label: 'Arrêt demandé', tone: 'muted' }, stopped: { label: 'Arrêté', tone: 'muted' },
};
const CONTACT_STATUS: Record<string, { label: string; tone: string }> = {
  new: { label: 'Nouveau', tone: 'ok' }, verify: { label: 'À vérifier', tone: 'warn' }, contacted: { label: 'Écrit', tone: 'muted' }, invalid: { label: 'Invalide', tone: 'muted' },
};

type AccountView = Awaited<ReturnType<typeof accountsOverview>>[number];
/** Nom complet (05/12, à sa demande) : celui du compte sur le site ou de la liste des ambassadrices, sinon celui que LinkedIn
 *  affiche, sinon le nom gardé à la connexion. Un nom avec prénom et nom de famille passe avant un prénom seul. */
function accountName(a: AccountView) {
  if (a.id === 'pierre') return 'Pierre Cazaban';
  const names = [a.full_name, a.linkedin_name, a.name].map((v) => String(v ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  return names.find((n) => n.includes(' ')) ?? names[0] ?? 'Ambassadeur';
}
/** Photo ronde : la sienne pour Pierre, la photo LinkedIn relevée par Paris (05/12), sinon l'initiale (29/11). */
function AccountAvatar({ a }: { a: AccountView }) {
  const src = a.id === 'pierre' ? '/equipe/pierre.jpg'
    : a.has_photo ? `/api/admin/photo-compte?id=${encodeURIComponent(String(a.id))}&v=${Number(a.photo_v) || 0}` : null;
  // eslint-disable-next-line @next/next/no-img-element
  if (src) return <img className="pa-avatar" src={src} alt="" width={36} height={36} loading="lazy" decoding="async" />;
  return <span className="pa-avatar pa-initial" aria-hidden="true">{(accountName(a)[0] ?? 'A').toUpperCase()}</span>;
}

/** « Comptes qui prospectent » (29/11 : tout en bas de l'onglet, juste au-dessus du tableau de bord, sans texte d'aide).
 *  05/12 : seulement les comptes actifs, chacun avec son nom complet et sa photo LinkedIn, relevés tout seuls. */
export async function ProspectingAccounts({ params }: { params: Record<string, string | string[] | undefined> }) {
  const accounts = await accountsOverview();
  const picked = typeof params.compte === 'string' ? accounts.find((a) => a.id === params.compte) : undefined;
  // Un clic sur le nom ouvre la liste du compte, un second la referme (29/11).
  const toggleHref = (id: string) => (picked?.id === id ? '?tab=prospection#comptes' : `?tab=prospection&compte=${encodeURIComponent(id)}#comptes`);
  return (
    <section className="cx-card" id="comptes">
      {/* Tous les comptes sont des comptes LinkedIn (29/11) : un grand logo LinkedIn devant le titre, plus de logo par ligne. */}
      <h2 className="pa-title"><NetworkLogo network="linkedin" size={30} />Comptes qui prospectent</h2>
      <div className="pa-table" style={{ overflowX: 'auto' }}>
        <table className="cx-table">
          <thead><tr><th>Compte</th><th>État</th><th className="num">Invitations (jour / 7 j)</th><th className="num">Acceptées</th><th className="num">Contacts</th><th>Écoles en cours</th><th>Dernier passage</th><th /></tr></thead>
          <tbody>
            {accounts.map((a) => {
              const st = ACCOUNT_STATUS[String(a.status)] ?? { label: String(a.status), tone: 'muted' };
              return (
                <tr key={String(a.id)}>
                  <td>
                    {/* Photo ronde (Pierre, photo LinkedIn du compte) ou initiale. */}
                    <div className="pa-who">
                      <AccountAvatar a={a} />
                      <div>
                        <a href={toggleHref(String(a.id))} aria-expanded={picked?.id === a.id}><strong>{accountName(a)}</strong></a>
                        <small className="pa-sub">{a.id === 'pierre' ? 'ton compte' : String(a.email ?? '')}</small>
                      </div>
                    </div>
                  </td>
                  <td><span className={`cx-badge tone-${st.tone}`}>{st.label}</span>{a.reason ? <small>{String(a.reason)}</small> : null}</td>
                  <td className="num">{Number(a.invites_today)} / {Number(a.invites_week)}</td>
                  <td className="num">{Number(a.accepted)} / {Number(a.invited)}</td>
                  <td className="num">{Number(a.contacts)}</td>
                  <td>{String(a.schools ?? '') || '—'}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{when(a.last_pass_at)}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    {(a.status === 'active' || a.status === 'paused') && (
                      <form action={prospectAccountAction}>
                        <input type="hidden" name="id" value={String(a.id)} />
                        <input type="hidden" name="op" value={a.status === 'active' ? 'pause' : 'resume'} />
                        <button className="btn btn-sm btn-ghost" type="submit">{a.status === 'active' ? 'Mettre en pause' : 'Relancer'}</button>
                      </form>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {/* Téléphone (29/11) : une ligne compacte par compte au lieu du tableau trop large. */}
      <ul className="pa-list">
        {accounts.map((a) => {
          const st = ACCOUNT_STATUS[String(a.status)] ?? { label: String(a.status), tone: 'muted' };
          return (
            <li key={String(a.id)}>
              <AccountAvatar a={a} />
              <div className="pa-list-main">
                <div className="pa-list-top">
                  <a href={toggleHref(String(a.id))} aria-expanded={picked?.id === a.id}><strong>{accountName(a)}</strong></a>
                  <span className={`cx-badge tone-${st.tone}`}>{st.label}</span>
                </div>
                <small>{Number(a.invites_today)} invit. aujourd’hui · {Number(a.accepted)}/{Number(a.invited)} acceptées · {Number(a.contacts)} contact{Number(a.contacts) > 1 ? 's' : ''} · {when(a.last_pass_at)}</small>
              </div>
            </li>
          );
        })}
      </ul>
      {picked && <AccountDetail id={String(picked.id)} name={accountName(picked)} />}
    </section>
  );
}

/**
 * Base d'écoles (29/11, à sa demande) : trois onglets « classeur » qui changent toute la vue, Écoles couvertes, En cours de
 * prospection, Dernières écoles ajoutées ; bascule instantanée (boutons radio cachés). Plus de texte, de compteur ni de
 * formulaire d'ajout. ?ecoles=en-cours|dernieres rouvre un onglet.
 */
/** Deux écoles visibles par onglet, les autres au dépliage (29/11, à sa demande) : case à cocher cachée, sans script. */
const SHOWN = 2;
function MoreToggle({ id, count }: { id: string; count: number }) {
  return count > SHOWN ? <input type="checkbox" id={id} className="ft-more-toggle" /> : null;
}
function MoreLabel({ id, count }: { id: string; count: number }) {
  if (count <= SHOWN) return null;
  return (
    <label htmlFor={id} className="ft-more">
      <span className="ft-more-show">Voir les {count - SHOWN} autre{count - SHOWN > 1 ? 's' : ''} école{count - SHOWN > 1 ? 's' : ''}</span>
      <span className="ft-more-hide">Réduire</span>
    </label>
  );
}
const extra = (i: number) => (i >= SHOWN ? 'ft-extra' : undefined);

export default async function SchoolBase({ params }: { params: Record<string, string | string[] | undefined> }) {
  const base = await schoolBaseSummary();
  const asked = String(params.ecoles ?? '');
  const tab = asked === 'en-cours' || asked === 'dernieres' ? asked : 'couvertes';
  return (
    <div className="ft" id="ecoles">
      <input type="radio" name="pr-ecoles" value="couvertes" id="pre-couvertes" className="ft-radio" defaultChecked={tab === 'couvertes'} autoComplete="off" />
      <input type="radio" name="pr-ecoles" value="en-cours" id="pre-encours" className="ft-radio" defaultChecked={tab === 'en-cours'} autoComplete="off" />
      <input type="radio" name="pr-ecoles" value="dernieres" id="pre-dernieres" className="ft-radio" defaultChecked={tab === 'dernieres'} autoComplete="off" />
      <div className="ft-bar" role="tablist" aria-label="Base d’écoles">
        <label htmlFor="pre-couvertes" role="tab">Écoles couvertes <span className="ft-n">{base.covered.length}</span></label>
        <label htmlFor="pre-encours" role="tab">En cours de prospection <span className="ft-n">{base.active.length}</span></label>
        <label htmlFor="pre-dernieres" role="tab">Dernières écoles ajoutées</label>
      </div>
      <section className="cx-card ft-panel pre-p-couvertes">
        <MoreToggle id="pre-more-couvertes" count={base.covered.length} />
        {base.covered.length ? (
          <div style={{ overflowX: 'auto' }}>
            <table className="cx-table">
              <thead><tr><th>École</th><th>Pourquoi</th><th /></tr></thead>
              <tbody>
                {base.covered.map((s, i) => (
                  <tr key={s.id} className={extra(i)}>
                    <td>{s.name}</td>
                    <td><small>{s.reason}</small></td>
                    <td>
                      {s.manual === true
                        ? <SchoolButton id={s.id} op="auto" label="Repasser en automatique" />
                        : <SchoolButton id={s.id} op="uncovered" label="La prospecter quand même" />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="help">Aucune école couverte pour l’instant.</p>}
        <MoreLabel id="pre-more-couvertes" count={base.covered.length} />
      </section>
      <section className="cx-card ft-panel pre-p-encours">
        <MoreToggle id="pre-more-encours" count={base.active.length} />
        {base.active.length ? (
          <ul className="ft-list">
            {base.active.map((s, i) => <li key={s.id} className={extra(i)}><b>{s.name}</b><span>compte {s.account === 'pierre' ? 'Pierre' : s.account.slice(0, 12)} · {s.found} étudiants trouvés en {s.searches} recherches</span></li>)}
          </ul>
        ) : <p className="help">Aucune école en cours de prospection.</p>}
        <MoreLabel id="pre-more-encours" count={base.active.length} />
      </section>
      <section className="cx-card ft-panel pre-p-dernieres">
        <MoreToggle id="pre-more-dernieres" count={base.latest.length} />
        {base.latest.length ? (
          <ul className="ft-list">
            {base.latest.map((s, i) => <li key={s.id} className={extra(i)}><b>{s.name}{s.city ? ` (${s.city})` : ''}</b><span>{s.source} · {when(s.added_at)} · {s.state}</span></li>)}
          </ul>
        ) : <p className="help">Aucune école ajoutée récemment.</p>}
        <MoreLabel id="pre-more-dernieres" count={base.latest.length} />
      </section>
    </div>
  );
}

/**
 * Contacts donnés (29/11) : deux pastilles, « À contacter » (nouveaux et à vérifier, par défaut) et « Contactés » (écrits,
 * puis les invalides grisés), qui basculent sans rechargement (boutons radio cachés). Les contacts d'avant le 26/11
 * (relevés avant l'agent, `older`) sont fondus dans « Contactés » (à sa demande). ?contacts=faits rouvre la seconde vue.
 * Le titre est porté par l'onglet « Contacts donnés » (ProspectTabs).
 */
export async function ContactsGiven({ params, older = [] }: { params: Record<string, string | string[] | undefined>; older?: Prospect[] }) {
  const contacts = await contactList(undefined, 300);
  const todo = contacts.filter((c) => c.status === 'new' || c.status === 'verify');
  const showDone = params.contacts === 'faits';
  // Contactés : le dernier écrit en haut (relevés par l'agent et ceux d'avant le 26/11 mélangés), les invalides après.
  type Done = { at: number; invalid: boolean; node: ReactNode };
  const done: Done[] = [
    ...contacts.filter((c) => c.status === 'contacted' || c.status === 'invalid')
      .map((c) => ({ at: +new Date(String(c.updated_at)), invalid: c.status === 'invalid', node: <ContactRowView key={`c${c.id}`} c={c} done /> })),
    ...older.filter((p) => p.status !== 'declined')
      .map((p) => ({ at: p.contacted_at ? +new Date(String(p.contacted_at)) : +new Date(String(p.contact_at ?? 0)), invalid: false, node: <OlderRow key={`o${p.linkedin}`} p={p} /> })),
  ].sort((a, b) => Number(a.invalid) - Number(b.invalid) || b.at - a.at);
  return (
    <section className="cx-card pr-contacts">
      <input type="radio" name="pr-view" value="afaire" id="pr-show-afaire" className="pr-view-radio" defaultChecked={!showDone} autoComplete="off" />
      <input type="radio" name="pr-view" value="faits" id="pr-show-faits" className="pr-view-radio" defaultChecked={showDone} autoComplete="off" />
      <div className="cx-toolbar pr-head">
        <nav className="cx-pills" aria-label="Contacts donnés">
          <label htmlFor="pr-show-afaire">À contacter{todo.length > 0 && <span className="cx-dot">{todo.length}</span>}</label>
          <label htmlFor="pr-show-faits">Contactés<span className="cx-dot pr-dot-done">{done.length}</span></label>
        </nav>
      </div>
      <div className="pr-view pr-view-afaire">
        {todo.length ? <ContactsTable>{todo.map((c) => <ContactRowView key={String(c.id)} c={c} />)}</ContactsTable>
          : <p className="help">Personne à contacter pour l’instant.</p>}
      </div>
      <div className="pr-view pr-view-faits">
        {done.length ? <ContactsTable done>{done.map((d) => d.node)}</ContactsTable> : <p className="help">Personne n’a encore été contacté.</p>}
      </div>
    </section>
  );
}

type ContactRow = Awaited<ReturnType<typeof contactList>>[number];

/** Un tableau de « Contacts donnés » : à contacter (actions) ou contactés (date d'écriture, Annuler). */
function ContactsTable({ children, done = false }: { children: ReactNode; done?: boolean }) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <table className="cx-table">
        <thead><tr><th>Étudiant</th><th>Contact</th><th>Sa phrase</th><th>Compte</th><th>{done ? 'Contacté le' : 'État'}</th><th /></tr></thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function ContactRowView({ c, done = false }: { c: ContactRow; done?: boolean }) {
  const link = contactLink(String(c.network), String(c.normalized));
  const st = CONTACT_STATUS[String(c.status)] ?? { label: String(c.status), tone: 'muted' };
  return (
    <ContactRowShell style={c.status === 'invalid' ? { opacity: 0.55 } : undefined}>
      <td><a href={String(c.linkedin)} target="_blank" rel="noopener noreferrer">{String(c.name || 'Profil')}</a><small>{String(c.school ?? '')}</small></td>
      <td>
        <span className="nw">
          <NetworkLogo network={String(c.network)} value={String(c.value)} />
          <span>
            {!logoKey(String(c.network), String(c.value)) && <>{NETWORK_LABEL[c.network as ContactNetwork] ?? String(c.network)} :{' '}</>}
            {link ? <a href={link} target="_blank" rel="noopener noreferrer"><strong>{String(c.value)}</strong></a> : <strong>{String(c.value)}</strong>}
            {c.source === 'image' ? <small>lu sur une image</small> : null}
          </span>
        </span>
      </td>
      <td style={{ maxWidth: 320 }}><small>« {String(c.quote).slice(0, 220)} »</small></td>
      <td>{c.account === 'pierre' ? 'Pierre' : String(c.account_name || 'Ambassadeur')}</td>
      <td style={{ whiteSpace: 'nowrap' }}>
        {done && c.status === 'contacted'
          ? <>{when(c.updated_at)}<small>donné le {when(c.created_at)}</small></>
          : <><span className={`cx-badge tone-${st.tone}`}>{st.label}</span><small>{when(c.created_at)}</small></>}
      </td>
      <td style={{ whiteSpace: 'nowrap' }}>
        {/* Instantané (03/12) : la ligne part tout de suite, la page se met à jour derrière (ContactQuick.tsx). */}
        {!done && <ContactQuickButton id={String(c.id)} status="contacted" label="C’est fait" green />}
        {c.status === 'verify' && <ContactQuickButton id={String(c.id)} status="new" label="C’est bon" leaves={false} />}
        {!done && <ContactQuickButton id={String(c.id)} status="invalid" label="Invalide" />}
        {done && <ContactQuickButton id={String(c.id)} status="new" label="Annuler" />}
      </td>
    </ContactRowShell>
  );
}

/** Un contact d'avant le 26/11 (relevé avant l'agent), dans « Contactés » : mêmes colonnes, son bouton d'origine. */
function OlderRow({ p }: { p: Prospect }) {
  return (
    <tr>
      <td><a href={p.linkedin} target="_blank" rel="noopener noreferrer">{p.name || 'Profil'}</a><small>{p.school}</small></td>
      <td><span className="nw"><NetworkLogo network="" value={p.contact} /><strong>{p.contact}</strong></span></td>
      <td><small>—</small></td>
      <td>Pierre<small>avant le 26/11</small></td>
      <td style={{ whiteSpace: 'nowrap' }}>{p.contacted_at ? <>{when(p.contacted_at)}<small>donné le {when(p.contact_at)}</small></> : <><span className="cx-badge tone-warn">Pas encore</span><small>donné le {when(p.contact_at)}</small></>}</td>
      <td style={{ whiteSpace: 'nowrap' }}>
        <form action={outreachContactedAction} style={{ display: 'inline' }}>
          <input type="hidden" name="linkedin" value={p.linkedin} />
          <input type="hidden" name="done" value={p.contacted_at ? '0' : '1'} />
          <button className={`btn btn-sm ${p.contacted_at ? 'btn-ghost' : 'btn-green'}`} type="submit">{p.contacted_at ? 'Annuler' : 'C’est fait'}</button>
        </form>
      </td>
    </tr>
  );
}

function SchoolButton({ id, op, label }: { id: string; op: string; label: string }) {
  return (
    <form action={prospectSchoolAction} style={{ display: 'inline' }}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="op" value={op} />
      <button className="btn btn-sm btn-ghost" type="submit">{label}</button>
    </form>
  );
}

/** One account: its schools now, and its students with where each one stands. */
async function AccountDetail({ id, name }: { id: string; name: string }) {
  const [schools, rows] = await Promise.all([
    sql(`select name, found, searches from prospect_schools where assigned_to = $1 order by name`, [id]),
    sql(`select linkedin, name, school, status, invited_at, accepted_at, messaged_at, contact from outreach_prospects where account = $1
          order by coalesce(messaged_at, accepted_at, invited_at, found_at) desc limit 150`, [id]),
  ]);
  return (
    <div className="cx-card" style={{ marginTop: 14 }}>
      <div className="pa-detail-head">
        <h3 style={{ margin: 0 }}>{name} : qui il doit contacter et où en est chacun</h3>
        <a className="btn btn-sm btn-ghost" href="?tab=prospection#comptes">Fermer ×</a>
      </div>
      <p className="help">Écoles en cours : {schools.length ? schools.map((s) => `${s.name} (${s.found} trouvés)`).join(', ') : 'aucune pour l’instant'}.</p>
      <div style={{ overflowX: 'auto' }}>
        <table className="cx-table">
          <thead><tr><th>Étudiant</th><th>École</th><th>Où il en est</th><th>Contact</th></tr></thead>
          <tbody>
            {rows.map((p) => (
              <tr key={String(p.linkedin)}>
                <td><a href={String(p.linkedin)} target="_blank" rel="noopener noreferrer">{String(p.name || 'Profil')}</a></td>
                <td>{String(p.school ?? '')}</td>
                <td>{String(p.status)}<small>{p.messaged_at ? `message ${when(p.messaged_at)}` : p.accepted_at ? `acceptée ${when(p.accepted_at)}` : p.invited_at ? `invité ${when(p.invited_at)}` : ''}</small></td>
                <td>{p.contact ? <span className="nw"><NetworkLogo network="" value={String(p.contact)} /><span>{String(p.contact)}</span></span> : '—'}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={4} className="empty">Personne encore pour ce compte.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
