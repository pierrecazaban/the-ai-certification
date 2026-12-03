import type { CSSProperties } from 'react';
import { SchoolLogo } from '@/components/private/SchoolLogo';
import { feedFreshness } from '@/lib/sendCalendar';
import { progressGroup, type SchoolProgress } from '@/lib/sendProgress';
import { dashProgress } from '@/lib/dashCache';
import DashFresh from '@/components/private/DashFresh';

// Dashboard › Avancement (01/12, à sa demande, d'après son image) : pour chaque école, la part de ses élèves qui ont déjà
// reçu le mail, sur une jauge rouge → orange → jaune → vert ; un curseur rond porte le pourcentage et avance chaque jour
// jusqu'à 100 %. Chiffres : lib/sendProgress.ts. Dessiné sur le serveur, sans script ; le curseur glisse à l'ouverture.

const n = (v: number) => new Intl.NumberFormat('fr-FR').format(Math.round(v)).replace(/ /g, ' ');
/** 0,4 % ; 7,6 % ; 23 % ; 100 % (jamais 100 % tant qu'il reste un élève). */
const pctText = (p: number) => (p >= 100 ? '100 %'
  : `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: p < 10 ? 1 : 0 }).format(p < 10 ? Math.floor(p * 10) / 10 : Math.floor(p))} %`);
const dayFr = (ms: number) => new Date(ms).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'short', year: 'numeric' });

// Couleurs de la jauge (son image) : rouge à 0 %, orange, jaune au milieu, vert à 100 %. Le curseur prend la couleur de
// l'endroit où il se trouve.
const STOPS: [number, [number, number, number]][] = [
  [0, [229, 72, 61]], [30, [239, 128, 56]], [58, [247, 205, 70]], [80, [182, 214, 88]], [100, [67, 170, 78]],
];
function colorAt(p: number) {
  const x = Math.max(0, Math.min(100, p));
  const i = Math.max(1, STOPS.findIndex(([s]) => s >= x));
  const [s0, c0] = STOPS[i - 1], [s1, c1] = STOPS[i];
  const t = s1 === s0 ? 0 : (x - s0) / (s1 - s0);
  return `rgb(${c0.map((v, k) => Math.round(v + (c1[k] - v) * t)).join(', ')})`;
}

/** La jauge : piste blanche en relief, dégradé (la partie pas encore atteinte est voilée), curseur avec le pourcentage. */
function Gauge({ pct, label, muted = false }: { pct: number; label: string; muted?: boolean }) {
  const style = { '--f': Math.max(0, Math.min(1, pct / 100)), '--c': muted ? '#A0A8BC' : colorAt(pct) } as CSSProperties;
  return (
    <div className={`av-gauge${muted ? ' muted' : ''}`} style={style} role="meter" aria-valuemin={0} aria-valuemax={100}
      aria-valuenow={Math.round(pct)} aria-label={label}>
      <div className="av-track"><span className="av-fill" /><span className="av-rest" /></div>
      <span className="av-knob"><span>{pctText(pct)}</span></span>
    </div>
  );
}

/** L'état de l'école en deux ou trois mots, d'après son compte Smart Mail. */
function Status({ s }: { s: SchoolProgress }) {
  if (s.state === 'termine') return <span className="cx-badge tone-ok">Terminé</span>;
  if (s.stopped) return <span className="cx-badge tone-muted" title={s.message || undefined}>Arrêtée</span>;
  if (s.state === 'programme') {
    return (
      <span className="av-eta">
        <span>{s.collecting ? 'liste en cours de collecte'
          : s.endsAt ? <>100 % le <b>{dayFr(s.endsAt)}</b></> : '100 % dans plus de 2 ans'}</span>
        {s.perDay > 0 && <small>{n(s.perDay)} par jour</small>}
      </span>
    );
  }
  const m = s.message;
  const [label, tone] = /Microsoft a bloqué/i.test(m) ? ['Bloqué par Microsoft', 'bad']
    : /Google demande de se reconnecter|Gmail/i.test(m) ? ['Gmail à reconnecter', 'warn']
    : s.state === 'reconnexion' || /reconnex/i.test(m) ? ['Reconnexion', 'warn']
    : s.state === 'retard' ? ['En retard', 'warn']
    : s.state === 'erreur' ? ['Erreur', 'bad']
    : s.state === 'secours' ? ['En secours', 'muted']
    : ['En pause', 'muted'];
  return <span className={`cx-badge tone-${tone}`} title={m || undefined}>{label}</span>;
}

export default async function SendProgress() {
  // Dernier calcul gardé (lib/dashCache.ts) : affiché tout de suite, rafraîchi en arrière-plan s'il a plus d'une minute.
  const [{ data: schools, stale: cacheStale }, fresh] = await Promise.all([
    dashProgress().catch((e) => { console.error('[avancement]', e); return { data: [] as SchoolProgress[], stale: false }; }),
    feedFreshness().catch(() => []),
  ]);
  const sent = schools.reduce((t, s) => t + s.sent, 0);
  const remaining = schools.reduce((t, s) => t + s.remaining, 0);
  const today = schools.reduce((t, s) => t + s.today, 0);
  const stale = fresh.filter((f) => Date.now() - f.at.getTime() > 30 * 60_000);
  // Un trait avant chaque groupe du bas : reconnexion / pause / bloquées, puis arrêtées (03/12).
  const groupStart = (i: number) => i > 0 && progressGroup(schools[i]) !== progressGroup(schools[i - 1]);

  return (
    <section className="cx-card av" id="avancement">
      <DashFresh stale={cacheStale} />
      <div className="sc-head">
        <h2 className="av-title">Avancement par école</h2>
        <p className="sc-stats">
          <span><b>{n(sent)}</b> élèves contactés</span>
          <span><b>{n(remaining)}</b> restants</span>
          {today > 0 && <span className="av-today-sum"><b>+{n(today)}</b> aujourd’hui</span>}
        </p>
      </div>

      {schools.length ? (
        <ol className="av-list">
          {schools.map((s, i) => (
            <li key={s.key} className={`av-row${s.stopped ? ' stopped' : ''}${groupStart(i) ? ' group-start' : ''}`}>
              <div className="av-school">
                <SchoolLogo s={s} />
                <div className="av-name">
                  <span title={s.fullName || s.name}>{s.name}</span>
                  <small>
                    {n(s.sent)} sur {n(s.total)} élèves
                    {s.collecting && ' · liste en cours'}
                  </small>
                </div>
              </div>
              <Gauge pct={s.pct} muted={s.stopped} label={`${s.name} : ${pctText(s.pct)} des élèves contactés`} />
              <div className="av-side">
                {/* Le pas du jour ; avant le premier envoi du jour, celui d'hier. */}
                <span className={`av-today${s.today > 0 ? ' on' : ''}`}>
                  {s.today > 0 ? `+${n(s.today)} aujourd’hui` : s.yesterday > 0 ? `+${n(s.yesterday)} hier` : 'rien depuis hier'}
                </span>
                <Status s={s} />
              </div>
            </li>
          ))}
        </ol>
      ) : <p className="help">Aucune école à suivre pour l’instant{fresh.length ? '' : ' (les chiffres Smart Mail ne sont pas encore arrivés)'}.</p>}

      {stale.length > 0 && (
        <p className="help"><strong className="cx-flag">⚑ {stale.map((f) => (f.source === 'smartmail-paris' ? 'Paris' : f.source === 'smartmail-ovh' ? 'OVH' : f.source)).join(' et ')} ne donne plus ses chiffres depuis plus de 30 min : l’avancement n’est pas à jour.</strong></p>
      )}
      <p className="help av-note">Élèves qui ont reçu le mail, sur tous les élèves de la liste de l’école (ceux déjà contactés et ceux qui restent). Les sessions de secours d’une même école ne sont comptées qu’une fois.</p>
    </section>
  );
}
