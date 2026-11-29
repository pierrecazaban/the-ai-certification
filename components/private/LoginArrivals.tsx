import {
  arrivalsByOrigin, hypothesisCheck, latestArrivals,
  type Arrival, type ArrivalKind, type HypothesisCheck, type NewDeviceLogin, type OriginCount, type Suspect,
} from '@/lib/loginArrivals';
import RefreshButton from '@/components/private/RefreshButton';

// Comment la session du visiteur est née (29/11, lib/auth.ts openSession) et comment la page a été chargée (ArrivalNav).
const HOW: Record<string, string> = {
  paiement: 'ouverte au paiement (mot de passe choisi sur la confirmation)',
  'mot-de-passe': 'connexion par mot de passe',
  'lien-mail': 'connexion par le lien du mail',
  smartmail: 'connexion par Smart Mail (adresse de l’école)',
  invitation: 'compte d’invitation',
  inscription: 'inscription ambassadeur',
  'compte-cree': 'compte créé par l’équipe',
  'premier-mot-de-passe': 'premier mot de passe',
};
const NAV: Record<string, string> = {
  navigate: 'ouverture (clic sur un lien, adresse tapée ou redirection)',
  reload: 'rechargement de l’onglet (actualiser, ou Chrome qui rouvre ses onglets)',
  back_forward: 'retour arrière ou onglet restauré',
  endormi: 'onglet endormi par Chrome puis réveillé',
  prerender: 'préchargée par le navigateur',
};
// Les sessions d'avant le 29/11 ne disent pas comment elles sont nées : ouverte dans les 15 min après le paiement = au paiement.
function howOf(how: string, born: string | null, paidAt: string | null) {
  if (HOW[how]) return HOW[how];
  if (born && paidAt) {
    const d = new Date(born).getTime() - new Date(paidAt).getTime();
    if (d >= 0 && d < 15 * 60_000) return 'ouverte au paiement (mot de passe choisi sur la confirmation)';
  }
  return 'ouverte avant le 29/11';
}
function sessionLine(a: Arrival) {
  if (a.sess_how === '-') return 'navigateur sans session : connecté à aucun compte';
  if (a.sess_how) {
    const same = a.sess_same === true ? ' · c’est le compte de cette inscription' : a.sess_same === false ? ' · ⚠ un AUTRE compte que celui de cette inscription' : '';
    return `session du visiteur : née le ${at(a.sess_at ?? a.at)}, ${howOf(a.sess_how, a.sess_at, a.who_paid_at)}${a.sess_device ? ` · ${a.sess_device}` : ''}${same}`;
  }
  // Lignes d'avant la mesure : on montre les sessions du compte, dont celle qui a servi.
  const list = a.user_sessions ?? [];
  if (!list.length) return '';
  const shownList = list.slice(-3).map((s) => `${at(s.at)} (${howOf(s.how, s.at, a.who_paid_at)}${s.dev ? `, ${s.dev}` : ''})`).join(' ; ');
  return `${list.length === 1 ? 'seule session du compte' : `${list.length} sessions du compte`} : ${shownList}`;
}

// /admin › Réglages (28/11) : d'où arrivent les visiteurs de la connexion et de l'espace élève (lib/loginArrivals.ts). Lecture seule.
const KIND: Record<ArrivalKind, { label: string; tone: string }> = {
  stripe: { label: 'Page Stripe', tone: 'tone-bad' },
  reetma: { label: 'Site Reetma', tone: 'tone-bad' },
  externe: { label: 'Autre site', tone: 'tone-warn' },
  connu: { label: 'Moteur, réseau ou messagerie', tone: 'tone-info' },
  messagerie: { label: 'Messagerie d’école', tone: 'tone-info' },
  interne: { label: 'Le site', tone: 'tone-ok' },
  'sans-provenance': { label: 'Lien externe, origine cachée', tone: 'tone-muted' },
  directe: { label: 'Directe (tapée, favori, appli)', tone: 'tone-muted' },
};
const kind = (k: ArrivalKind) => KIND[k] ?? { label: k, tone: 'tone-muted' };
// Sur /confirmation, venir de Stripe est le retour normal d'un paiement.
const shown = (k: ArrivalKind, path: string | boolean) =>
  k === 'stripe' && (path === true || (typeof path === 'string' && path.startsWith('/confirmation')))
    ? { label: 'Retour de paiement Stripe', tone: 'tone-ok' }
    : kind(k);

const at = (d: string | Date) =>
  new Date(d).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' });

// Achat fait plus de 2 h avant la visite (29/11) : l'onglet de l'achat est resté ouvert. Le cours change de page sans
// recharger, donc le navigateur garde la confirmation (ou Stripe) comme page d'origine de l'onglet et la renvoie à chaque
// rechargement (Chrome recharge seul les onglets endormis). Ce n'est pas une nouvelle vente.
const day = (d: string | Date) => new Date(d).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'short' });
function oldPurchase(a: Pick<Arrival, 'at' | 'who_paid_at'>) {
  if (!a.who_paid_at) return null;
  return new Date(a.at).getTime() - new Date(a.who_paid_at).getTime() > 2 * 3600_000 ? day(a.who_paid_at) : null;
}
const reopened = (d: string) => `onglet ouvert depuis son achat du ${d}, rechargé par le navigateur : pas une nouvelle vente`;
const shownRow = (a: Arrival) =>
  a.path.startsWith('/confirmation') && oldPurchase(a) ? { label: 'Confirmation rechargée', tone: 'tone-muted' } : shown(a.kind, a.path);

// Pages du site qui envoient vers /login d'elles-mêmes : c'est attendu, on le dit à côté de la ligne.
function note(a: Arrival) {
  const old = oldPurchase(a);
  if (a.path.startsWith('/confirmation') && old) return reopened(old);
  if (a.kind !== 'interne') return '';
  const path = a.ref.replace(/^https?:\/\/[^/]+/, '');
  if (a.path.startsWith('/space')) {
    if (path.startsWith('/confirmation')) return old ? reopened(old) : 'depuis sa page de confirmation (le mot de passe choisi est noté à part dans le registre)';
    if (path === '/login' || path.startsWith('/login/')) return 'juste après la connexion';
    return '';
  }
  if (path.startsWith('/confirmation')) return 'après un paiement, compte qui existait déjà (bouton « Ouvrir mon espace »)';
  if (path.startsWith('/finish')) return 'lien de relance d’une personne qui a déjà payé';
  if (path.startsWith('/space') || path.startsWith('/admin') || path.startsWith('/ambassador')) return 'espace ouvert sans être connecté';
  if (path === '/login' || path.startsWith('/login/')) return 'depuis la page de connexion elle-même';
  return '';
}

export default async function LoginArrivals() {
  let rows: Arrival[] = [];
  let origins: OriginCount[] = [];
  let check: HypothesisCheck | null = null;
  try {
    [rows, origins] = await Promise.all([latestArrivals(100), arrivalsByOrigin()]);
  } catch {
    // table not ready yet: shown empty
  }
  try {
    check = await hypothesisCheck();
  } catch (err) {
    console.error('[login-arrivals] check', err);
  }
  const alerts = check ? check.stripe_without_sale.length + check.foreign_browser.length : 0;
  const suspicious = origins.filter((o) => (o.kind === 'stripe' && !o.conf) || o.kind === 'reetma').reduce((s, o) => s + o.week, 0);
  const paymentsBack = origins.filter((o) => o.kind === 'stripe' && o.conf).reduce((s, o) => s + o.day, 0);

  const wrap = { overflowWrap: 'anywhere' as const, wordBreak: 'break-word' as const };
  const muted = { color: 'var(--muted)', fontSize: 13 };
  const list = { listStyle: 'none', margin: 0, padding: 0 };
  const item = { padding: '12px 0', borderBottom: '1px solid var(--line)', display: 'grid', gap: 4, minWidth: 0 };
  const top = { display: 'flex', flexWrap: 'wrap' as const, alignItems: 'center', gap: 8, justifyContent: 'space-between' };

  return (
    <details className="cx-card" id="arrivees-login" style={{ minWidth: 0 }}>
      <summary style={{ cursor: 'pointer', listStyle: 'revert' }}>
        <span style={{ display: 'inline-flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, verticalAlign: 'middle' }}>
          <strong style={{ fontSize: 18 }}>Arrivées sur la connexion, la confirmation et l’espace</strong>
          {check && (alerts > 0
            ? <span className="cx-badge tone-bad">Contrôle : {alerts} à vérifier (7 j)</span>
            : <span className="cx-badge tone-ok">Contrôle : aucun identifiant réutilisé</span>)}
          {paymentsBack > 0 && <span className="cx-badge tone-info">{paymentsBack} retour(s) de paiement en 24 h</span>}
          {suspicious > 0 ? (
            <span className="cx-badge tone-bad">{suspicious} depuis Stripe ou Reetma (7 j)</span>
          ) : (
            <span className="cx-badge tone-ok">Aucune depuis Stripe ou Reetma</span>
          )}
        </span>
      </summary>

      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginTop: 14 }}>
        <RefreshButton />
        <small style={{ color: 'var(--muted)', fontSize: 13 }}>données lues à {new Date().toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris' })}</small>
      </div>

      {check && <HypothesisBlock check={check} />}

      <h3 style={{ marginTop: 16 }}>D’où arrivent les gens</h3>
      <ul style={list}>
        {origins.length === 0 && <li style={{ ...item, ...muted }}>Aucune arrivée pour l’instant.</li>}
        {origins.map((o) => (
          <li key={`${o.kind}|${o.host}`} style={item}>
            <div style={top}>
              <span className={`cx-badge ${shown(o.kind, o.conf).tone}`}>{shown(o.kind, o.conf).label}</span>{o.conf && o.kind !== 'stripe' && <small style={muted}> → confirmation</small>}
              <strong style={{ fontVariantNumeric: 'tabular-nums' }}>{o.day} <small style={muted}>24 h</small> · {o.week} <small style={muted}>7 j</small></strong>
            </div>
            <div style={wrap}>{o.host || '—'}</div>
            <small style={muted}>Dernière : {at(o.last)}</small>
          </li>
        ))}
      </ul>

      <h3 style={{ marginTop: 24 }}>Dernières arrivées</h3>
      <ul style={list}>
        {rows.length === 0 && <li style={{ ...item, ...muted }}>Aucune arrivée pour l’instant.</li>}
        {rows.map((a, i) => (
          <li key={`${a.at}-${i}`} style={item}>
            <div style={top}>
              <span className={`cx-badge ${shownRow(a).tone}`}>{shownRow(a).label}</span>
              <small style={{ ...muted, fontVariantNumeric: 'tabular-nums' }}>{at(a.at)}</small>
            </div>
            <div style={wrap}>{a.ref || '—'}</div>
            <div style={{ ...wrap, ...muted }}>
              → {a.path}{a.query ? `?${a.query}` : ''} · {a.country || '?'} · {a.device} {a.browser}{a.bot ? ' · robot' : ''}
            </div>
            {a.who_ref && <small style={{ ...muted, ...wrap }}>qui : {a.who_ref}{a.who_name ? ` · ${a.who_name}` : ''}</small>}
            {sessionLine(a) && <small style={{ ...muted, ...wrap }}>{sessionLine(a)}</small>}
            {a.nav && <small style={muted}>chargement : {NAV[a.nav] ?? a.nav}</small>}
            {note(a) && <small style={muted}>{note(a)}</small>}
          </li>
        ))}
      </ul>
    </details>
  );
}

// Contrôle de l'hypothèse « un nouvel acheteur paie ailleurs et reçoit l'identifiant d'un ancien » (29/11).
function HypothesisBlock({ check }: { check: HypothesisCheck }) {
  const muted = { color: 'var(--muted)', fontSize: 13 };
  const wrap = { overflowWrap: 'anywhere' as const, wordBreak: 'break-word' as const };
  const box = { padding: '12px 0', borderBottom: '1px solid var(--line)', display: 'grid', gap: 6, minWidth: 0 };
  const head = { display: 'flex', flexWrap: 'wrap' as const, alignItems: 'center', gap: 8, justifyContent: 'space-between' };
  const r = check.registrations_24h;
  const count = (n: number, bad = true) => <span className={`cx-badge ${n === 0 ? 'tone-ok' : bad ? 'tone-bad' : 'tone-info'}`}>{n}</span>;
  const suspect = (s: Suspect, i: number) => (
    <li key={`${s.at}-${i}`} style={{ ...muted, ...wrap }}>
      {at(s.at)} · {s.who_ref}{s.who_name ? ` (${s.who_name})` : ''}{s.who_paid_at ? `, payé le ${at(s.who_paid_at)}` : ', jamais payé'} · arrivé de {s.host || 'aucune page'} · {s.country || '?'} · {s.device} {s.browser}
      {' · '}{s.sess_how === '-' ? 'sans session' : s.sess_how ? `session : ${s.sess_device || '?'}` : 'session non mesurée'}
      {s.nav ? ` · ${NAV[s.nav] ?? s.nav}` : ''}
      {s.purchase_dev ? ` · appareil de l’achat : ${s.purchase_dev}` : ''}
    </li>
  );
  const login = (l: NewDeviceLogin, i: number) => (
    <li key={`${l.at}-${i}`} style={{ ...muted, ...wrap }}>
      {at(l.at)} · {l.who_ref}{l.who_name ? ` (${l.who_name})` : ''}, payé le {at(l.paid_at)} · {HOW[l.how] ?? l.how} · {l.dev || '?'} {l.country}
      {' · '}appareil de l’achat : {l.purchase_dev || 'inconnu (achat d’avant le 29/11)'}
    </li>
  );
  return (
    <div style={{ marginTop: 16 }}>
      <h3 style={{ margin: 0 }}>Contrôle : un identifiant d’ancien acheteur est-il réutilisé ?</h3>
      <p style={{ ...muted, margin: '6px 0 0' }}>
        Sur 7 jours, robots exclus. Les listes 1 et 2 restent vides tant que personne n’utilise l’identifiant d’un autre.
        Navigateurs et sessions mesurés depuis {check.measured_since ? at(check.measured_since) : 'la prochaine visite'}.
      </p>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        <li style={box}>
          <div style={head}><strong>Ventes chez nous et retours de paiement (24 h)</strong></div>
          <small style={muted}>
            {check.sales_24h} vente(s) payée(s) par notre compte Stripe · {check.stripe_returns_24h} retour(s) de la page Stripe sur une confirmation
            (Safari cache souvent la page d’origine : moins de retours que de ventes est normal, plus de retours que de ventes ne l’est pas)
          </small>
          <small style={muted}>Inscriptions commencées en 24 h : {r.started} · passées par notre page Stripe : {r.to_stripe} · payées : {r.paid}</small>
        </li>
        <li style={box}>
          <div style={head}><strong>1. Retour de Stripe sans paiement chez nous dans l’heure</strong>{count(check.stripe_without_sale.length)}</div>
          <small style={muted}>Quelqu’un qui revient d’une page Stripe sur une confirmation alors qu’aucun paiement de notre compte ne correspond, et dont le navigateur ne porte pas la session de l’acheteur.</small>
          {check.stripe_without_sale.length > 0 && <ul style={{ margin: 0, paddingLeft: 18 }}>{check.stripe_without_sale.map(suspect)}</ul>}
        </li>
        <li style={box}>
          <div style={head}><strong>2. Confirmation d’un ancien achat ouverte par un autre navigateur</strong>{count(check.foreign_browser.length)}</div>
          <small style={muted}>Page de confirmation d’un achat de plus de 2 h ouverte par un navigateur qui n’est pas connecté au compte de l’acheteur (l’acheteur lui-même sur un autre appareil, ou quelqu’un d’autre).</small>
          {check.foreign_browser.length > 0 && <ul style={{ margin: 0, paddingLeft: 18 }}>{check.foreign_browser.map(suspect)}</ul>}
        </li>
        <li style={box}>
          <div style={head}><strong>3. Nouvelles connexions sur le compte d’un ancien acheteur</strong>{count(check.new_device_logins.length, false)}</div>
          <small style={muted}>Normal quand un élève change d’appareil. C’est là qu’apparaîtrait un nouvel acheteur à qui on aurait donné cet identifiant : comparer avec l’appareil de l’achat.</small>
          {check.new_device_logins.length > 0 && <ul style={{ margin: 0, paddingLeft: 18 }}>{check.new_device_logins.map(login)}</ul>}
        </li>
      </ul>
    </div>
  );
}
