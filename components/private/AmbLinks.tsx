'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { liensAjouterAction, liensEtatAction, lienPasserAction } from '@/lib/ambLinksActions';
import type { LienEtat, LienLigne } from '@/lib/ambLinks';
import { NetworkLogo } from '@/components/private/NetworkLogo';
import AmbCarte from '@/components/private/AmbCarte';
import './AmbLinks.css';

// /admin › Prospection › Connexion LinkedIn des ambassadrices (03/12, lib/ambLinks.ts) : la carte de l'ambassadrice en
// cours ; elle se connecte sur place, sur l'ordinateur de Pierre (« Continuer avec Google », AmbCarte), puis la carte de la
// suivante. Plus de lien à envoyer (03/12, demande de Pierre : « enlève complètement la partie lien »). Lecture toutes les 4 s.

const ETATS: Record<LienEtat, { label: string; tone: string }> = {
  a_venir: { label: 'À venir', tone: 'muted' },
  en_cours: { label: 'Connexion en cours', tone: 'warn' },
  connectee: { label: 'Connectée', tone: 'ok' },
  pause: { label: 'En pause', tone: 'bad' },
  arretee: { label: 'Arrêtée', tone: 'muted' },
};
const jourHeure = (iso: string | null) => (iso ? new Date(iso).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

function Badge({ l }: { l: LienLigne }) {
  const e = l.passee ? { label: 'Passée', tone: 'muted' } : ETATS[l.etat];
  return <span className={`cx-badge tone-${e.tone}`}>{e.label}</span>;
}

export default function AmbLinks({ initiale }: { initiale: LienLigne[] }) {
  const [liste, setListe] = useState<LienLigne[]>(initiale);
  const [ip, setIp] = useState<{ reserve: number; libres: number } | null | undefined>(undefined);
  const [busy, setBusy] = useState('');
  const [texte, setTexte] = useState('');
  const [ajout, setAjout] = useState('');
  const section = useRef<HTMLElement>(null);
  // L'onglet Prospection est préchargé caché (onglets instantanés de l'admin) : on ne lit que s'il est affiché.
  const affiche = () => document.visibilityState === 'visible' && !!section.current?.offsetParent;

  const lire = useCallback(async () => {
    try {
      const r = await liensEtatAction();
      if (!r) return;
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

  const passerOuReprendre = async (l: LienLigne, oui: boolean) => {
    setBusy(l.id);
    try { await lienPasserAction(l.id, oui); await lire(); } finally { setBusy(''); }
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
      <h2 className="pa-title"><NetworkLogo network="linkedin" size={30} />Connexion LinkedIn des ambassadrices</h2>
      {liste.length > 0 && (
        <p className="al-resume">
          <strong>{connectees} / {liste.length}</strong> connectée{connectees > 1 ? 's' : ''}
          <span aria-hidden="true"> · </span>
          IP libres sur Paris : {ip === undefined ? '…' : ip ? <strong className={ip.libres <= 1 ? 'al-alerte' : undefined}>{ip.libres} / {ip.reserve}</strong> : 'inconnu'}
        </p>
      )}

      {liste.length > 0 && (
        <AmbCarte
          courante={courante}
          restePassees={passees.length}
          relire={lire}
          bas={courante && (
            <p className="al-petits">
              <button type="button" onClick={() => void passerOuReprendre(courante, true)} disabled={!!busy}>Passer à la suivante</button>
            </p>
          )}
        />
      )}

      {passees.length > 0 && (
        <div className="al-passees">
          <p className="al-sub">Passées ({passees.length}) : remets-en une dans l’ordre quand elle est là.</p>
          <ul>
            {passees.map((l) => (
              <li key={l.id}>
                <span><strong>{l.libelle}</strong> <Badge l={l} /></span>
                <span className="al-petits">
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
