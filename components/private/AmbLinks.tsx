'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { liensAjouterAction, liensEtatAction, lienGenererAction, lienPasserAction } from '@/lib/ambLinksActions';
import type { LienEtat, LienLigne } from '@/lib/ambLinks';
import { NetworkLogo } from '@/components/private/NetworkLogo';
import AmbCarte from '@/components/private/AmbCarte';
import './AmbLinks.css';

// /admin › Prospection › Liens LinkedIn des ambassadrices (03/12, lib/ambLinks.ts) : la carte de l'ambassadrice en cours.
// Elle se connecte sur place (« Continuer avec Google », AmbCarte), ou Pierre lui envoie son lien sur WhatsApp et voit en
// direct (lecture toutes les 4 s) quand elle l'ouvre puis se connecte. Connectée (ou passée) : la carte de la suivante.
// Les numéros restent chez Pierre : WhatsApp s'ouvre sans destinataire.

const ETATS: Record<LienEtat, { label: string; tone: string }> = {
  a_venir: { label: 'À venir', tone: 'muted' },
  envoye: { label: 'Lien créé', tone: 'info' },
  ouvert: { label: 'Lien ouvert', tone: 'warn' },
  en_cours: { label: 'Connexion en cours', tone: 'warn' },
  connectee: { label: 'Connectée', tone: 'ok' },
  pause: { label: 'En pause', tone: 'bad' },
  arretee: { label: 'Arrêtée', tone: 'muted' },
};
const ERREURS: Record<string, string> = {
  ordre: 'Une à la fois : la précédente doit d’abord être connectée (ou passée).',
  ip: 'Plus d’IP libre sur le serveur de Paris pour ce lien (un compte = une IP) : en acheter une de plus chez Decodo, puis réessayer.',
  inconnue: 'Cette ambassadrice n’est plus dans la liste.',
  admin: 'Session admin expirée : recharge la page.',
};
const heure = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' }) : '');
const jourHeure = (iso: string | null) => (iso ? new Date(iso).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const message = (l: LienLigne) =>
  `Salut ! Voici ton lien pour créer ton compte LinkedIn en un clic : connecte-toi avec ton compte Google, ton profil est déjà rempli.\n${l.lien}`;

function Badge({ l }: { l: LienLigne }) {
  const e = l.passee ? { label: 'Passée', tone: 'muted' } : ETATS[l.etat];
  return <span className={`cx-badge tone-${e.tone}`}>{e.label}</span>;
}

/** Ce qui se passe pour la courante, en une ligne. */
function suivi(l: LienLigne) {
  if (l.etat === 'en_cours') return 'Elle est en train de se connecter…';
  if (l.etat === 'ouvert') return `Elle a ouvert le lien à ${heure(l.ouvertLe)}. En attente de sa connexion Google.`;
  if (l.etat === 'envoye') return `Lien créé à ${heure(l.lienLe)}. Pas encore ouvert.`;
  return 'Pas encore de lien.';
}

export default function AmbLinks({ initiale }: { initiale: LienLigne[] }) {
  const [liste, setListe] = useState<LienLigne[]>(initiale);
  const [ip, setIp] = useState<{ reserve: number; libres: number } | null | undefined>(undefined);
  const [busy, setBusy] = useState('');
  const [erreur, setErreur] = useState('');
  const [copie, setCopie] = useState('');
  const [texte, setTexte] = useState('');
  const [ajout, setAjout] = useState('');
  const [nouvelle, setNouvelle] = useState<LienLigne | null>(null); // la dernière connectée pendant que la page était ouverte
  const avant = useRef(new Map(initiale.map((l) => [l.id, l.etat])));
  const section = useRef<HTMLElement>(null);
  // L'onglet Prospection est préchargé caché (onglets instantanés de l'admin) : on ne lit que s'il est affiché.
  const affiche = () => document.visibilityState === 'visible' && !!section.current?.offsetParent;

  const lire = useCallback(async () => {
    try {
      const r = await liensEtatAction();
      if (!r) return;
      for (const l of r.liste) {
        const e = avant.current.get(l.id);
        if (e && e !== 'connectee' && l.etat === 'connectee') setNouvelle(l);
      }
      avant.current = new Map(r.liste.map((l) => [l.id, l.etat]));
      setListe(r.liste);
      setIp(r.ip);
    } catch { /* réseau : la prochaine lecture rattrape */ }
  }, []);

  useEffect(() => {
    if (affiche()) void lire();
    const t = setInterval(() => { if (affiche()) void lire(); }, 4000);
    const vis = () => { if (affiche()) void lire(); };
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', vis); };
  }, [lire]);

  const generer = async (l: LienLigne) => {
    if (l.lien && !window.confirm(`Créer un nouveau lien pour ${l.libelle} ? L’ancien ne marchera plus.`)) return;
    setErreur('');
    setBusy(l.id);
    try {
      const r = await lienGenererAction(l.id);
      if (!r.ok) setErreur(ERREURS[r.error] ?? 'Un problème est survenu.');
      await lire();
    } catch { setErreur('Un problème est survenu.'); } finally { setBusy(''); }
  };
  const passerOuReprendre = async (l: LienLigne, oui: boolean) => {
    setErreur('');
    setBusy(l.id);
    try { await lienPasserAction(l.id, oui); await lire(); } finally { setBusy(''); }
  };
  const copier = async (l: LienLigne, quoi: 'lien' | 'message') => {
    if (!l.lien) return;
    try {
      await navigator.clipboard.writeText(quoi === 'lien' ? l.lien : message(l));
      setCopie(`${l.id}-${quoi}`);
      setTimeout(() => setCopie((c) => (c === `${l.id}-${quoi}` ? '' : c)), 2000);
    } catch { window.prompt('Copie ce lien :', l.lien); }
  };
  const ajouter = async () => {
    setAjout('');
    setBusy('ajout');
    try {
      const r = await liensAjouterAction(texte);
      if (!r) setAjout('Session admin expirée : recharge la page.');
      else {
        setAjout(r.lues === 0 ? 'Aucune fiche reconnue : chaque fiche commence par « Prénom Nom : ».'
          : `${r.ajoutees} ajoutée${r.ajoutees > 1 ? 's' : ''}${r.doublons ? `, ${r.doublons} déjà dans la liste` : ''}.`);
        if (r.ajoutees) setTexte('');
        await lire();
      }
    } catch { setAjout('Un problème est survenu.'); } finally { setBusy(''); }
  };

  const courante = liste.find((l) => l.courante) ?? null;
  const connectees = liste.filter((l) => l.etat === 'connectee' || l.etat === 'pause').length;
  const passees = liste.filter((l) => l.passee);

  return (
    <section className="cx-card al" id="liens" ref={section}>
      <h2 className="pa-title"><NetworkLogo network="linkedin" size={30} />Liens LinkedIn des ambassadrices</h2>
      {liste.length > 0 && (
        <p className="al-resume">
          <strong>{connectees} / {liste.length}</strong> connectée{connectees > 1 ? 's' : ''}
          <span aria-hidden="true"> · </span>
          IP libres sur Paris : {ip === undefined ? '…' : ip ? <strong className={ip.libres <= 1 ? 'al-alerte' : undefined}>{ip.libres} / {ip.reserve}</strong> : 'inconnu'}
        </p>
      )}

      {nouvelle && (
        <p className="al-ok" role="status">
          <strong>{nouvelle.nomGoogle || nouvelle.libelle}</strong> est connectée{nouvelle.linkedin ? <> · <a href={nouvelle.linkedin} target="_blank" rel="noopener noreferrer">son profil</a></> : null}.
          {courante ? ` Au tour de ${courante.libelle}.` : ''}
          <button type="button" className="al-fermer" onClick={() => setNouvelle(null)} aria-label="Fermer">×</button>
        </p>
      )}

      {/* Deux façons (03/12) : elle se connecte ici, sur la carte (« Continuer avec Google »), ou Pierre lui envoie son lien. */}
      {liste.length > 0 && (
        <AmbCarte
          courante={courante}
          restePassees={passees.length}
          relire={lire}
          bas={courante && (
            <div className="al-bas">
              {courante.etat !== 'a_venir' && <p className="al-suivi">{suivi(courante)}</p>}
              {courante.lien ? (
                <>
                  <div className="al-lien">
                    <input readOnly value={courante.lien} onFocus={(e) => e.currentTarget.select()} aria-label={`Lien de ${courante.libelle}`} />
                    <button type="button" className="btn btn-ghost" onClick={() => void copier(courante, 'lien')}>{copie === `${courante.id}-lien` ? 'Copié' : 'Copier le lien'}</button>
                    <a className="btn btn-ghost al-wa" href={`https://wa.me/?text=${encodeURIComponent(message(courante))}`} target="_blank" rel="noopener noreferrer">
                      <NetworkLogo network="whatsapp" size={20} />WhatsApp
                    </a>
                  </div>
                  <p className="al-petits">
                    <button type="button" onClick={() => void copier(courante, 'message')}>{copie === `${courante.id}-message` ? 'Message copié' : 'Copier le message avec le lien'}</button>
                    <button type="button" onClick={() => void generer(courante)} disabled={!!busy}>Nouveau lien</button>
                    <button type="button" onClick={() => void passerOuReprendre(courante, true)} disabled={!!busy}>Passer à la suivante</button>
                  </p>
                </>
              ) : (
                <p className="al-petits">
                  <button type="button" onClick={() => void generer(courante)} disabled={!!busy}>{busy === courante.id ? 'Création du lien…' : 'Ou lui envoyer un lien WhatsApp'}</button>
                  <button type="button" onClick={() => void passerOuReprendre(courante, true)} disabled={!!busy}>Passer à la suivante</button>
                </p>
              )}
            </div>
          )}
        />
      )}
      {erreur && <p className="help al-erreur" role="alert">{erreur}</p>}

      {passees.length > 0 && (
        <div className="al-passees">
          <p className="al-sub">Passées ({passees.length}) : leur lien reste valable, et tu peux leur en créer un à tout moment.</p>
          <ul>
            {passees.map((l) => (
              <li key={l.id}>
                <span><strong>{l.libelle}</strong> <Badge l={l} /> {l.etat !== 'a_venir' && <small>{ETATS[l.etat].label.toLowerCase()}</small>}</span>
                <span className="al-petits">
                  {l.lien && <button type="button" onClick={() => void copier(l, 'lien')}>{copie === `${l.id}-lien` ? 'Copié' : 'Copier le lien'}</button>}
                  {l.lien && <a href={`https://wa.me/?text=${encodeURIComponent(message(l))}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
                  {!l.lien && <button type="button" onClick={() => void generer(l)} disabled={!!busy}>Générer le lien</button>}
                  <button type="button" onClick={() => void passerOuReprendre(l, false)} disabled={!!busy}>Remettre dans l’ordre</button>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {liste.length > 0 && (
        <details className="al-tout">
          <summary>Toute la liste ({liste.length})</summary>
          <div style={{ overflowX: 'auto' }}>
            <table className="cx-table">
              <thead><tr><th className="num">N°</th><th>Ambassadrice</th><th>École</th><th>État</th><th>Connectée le</th></tr></thead>
              <tbody>
                {liste.map((l) => (
                  <tr key={l.id} className={l.courante ? 'al-ligne-courante' : undefined}>
                    <td className="num">{l.rang}</td>
                    <td>{l.nomGoogle ? <strong>{l.nomGoogle}</strong> : <span className="al-sub">pas encore connectée</span>}{l.linkedin && <small><a href={l.linkedin} target="_blank" rel="noopener noreferrer">profil LinkedIn</a></small>}</td>
                    <td>{l.ecole}<small>{l.ville}</small></td>
                    <td><Badge l={l} />{l.etat === 'pause' && l.raison ? <small>{l.raison}</small> : null}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{jourHeure(l.connecteeLe) || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}

      <details className="al-ajout" open={liste.length === 0}>
        <summary>Ajouter des ambassadrices</summary>
        <p className="al-sub">Colle la liste telle qu’elles l’envoient (« Prénom Nom », « École », « Ville », « Diplôme », « Titre du profil », « Infos »). Elles s’ajoutent à la fin, dans l’ordre ; une personne déjà dans la liste n’est pas doublée.</p>
        <textarea value={texte} onChange={(e) => setTexte(e.target.value)} rows={8} placeholder={'━━━ AMBASSADRICE n°1 ━━━\nPrénom Nom : …\nÉcole : …'} />
        <p>
          <button type="button" className="btn btn-ghost" disabled={!texte.trim() || !!busy} onClick={() => void ajouter()}>{busy === 'ajout' ? 'Ajout…' : 'Ajouter à la liste'}</button>
          {ajout && <span className="al-sub" role="status"> {ajout}</span>}
        </p>
      </details>
    </section>
  );
}
