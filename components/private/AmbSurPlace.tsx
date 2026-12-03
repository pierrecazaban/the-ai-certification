'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { lienPasserAction, surPlaceConnecterAction } from '@/lib/ambLinksActions';
import type { LienLigne } from '@/lib/ambLinks';
import LinkedInLive, { type ProfilCreation } from '@/components/private/LinkedInLive';
import { GoogleLogo, TEXTS_FR, TEXTS_GOOGLE_FR } from '@/components/private/AmbLinkedInConnect';
import { Orbit } from '@/components/private/LinkedInOrbit';
import '@/components/private/LinkedInLive.css';
import '@/components/LienLinkedIn.css';

// Mode « Sur place » (03/12, demande de Pierre : « je peux appeler l'ambassadrice dans mon bureau une par une ; elle se
// connecte puis ça me met direct la suivante »). Plein écran sur l'ordinateur de Pierre : l'ambassadrice en cours de la
// liste et un seul bouton, « Continuer avec Google ». Elle tape elle-même son compte Google (fenêtre du serveur de Paris,
// session Google effacée à la fin) ; le navigateur de Pierre ne propose ni n'enregistre rien (LinkedInLive partage).
// Connectée : « C'est fait » quelques secondes, puis la suivante. Même liste et même ordre que les liens WhatsApp.

const ERREURS: Record<string, string> = {
  ordre: 'Ce n’est pas son tour dans la liste : la précédente doit d’abord être connectée (ou passée).',
  ip: 'Plus d’IP libre sur le serveur de Paris (un compte = une IP) : en acheter une de plus chez Decodo, puis réessayer.',
  inconnue: 'Cette ambassadrice n’est plus dans la liste.',
  stopping: 'Sa connexion précédente est encore en train d’être effacée. Réessaie dans une minute.',
  key: 'Le service de connexion n’est pas prêt. Réessaie dans quelques minutes.',
  admin: 'Session admin expirée : recharge la page.',
};
const OUPS = 'Un problème est survenu. Réessaie.';
const SUIVANTE_APRES_MS = 6000;

type Pass = { token: string; url: string; mode: 'google' | 'connect'; profil: ProfilCreation };

export default function AmbSurPlace({ liste, ip, relire, onFermer }: {
  liste: LienLigne[];
  ip: { reserve: number; libres: number } | null | undefined;
  relire: () => Promise<void>;
  onFermer: () => void;
}) {
  const [cible, setCible] = useState<LienLigne | null>(null); // celle qui se connecte en ce moment
  const [pass, setPass] = useState<Pass | null>(null);
  const [fait, setFait] = useState<LienLigne | null>(null); // celle qui vient de se connecter
  const [busy, setBusy] = useState(false);
  const [erreur, setErreur] = useState('');
  const [monte, setMonte] = useState(false);

  const courante = liste.find((l) => l.courante) ?? null;
  const connectees = liste.filter((l) => l.etat === 'connectee' || l.etat === 'pause').length;

  useEffect(() => {
    setMonte(true);
    const avant = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = avant; };
  }, []);

  // « C'est fait » quelques secondes, puis la suivante.
  useEffect(() => {
    if (!fait) return;
    const t = setTimeout(() => setFait(null), SUIVANTE_APRES_MS);
    return () => clearTimeout(t);
  }, [fait]);

  const ouvrir = async (l: LienLigne) => {
    setErreur('');
    setBusy(true);
    try {
      const r = await surPlaceConnecterAction(l.id);
      if (r.ok) { setCible(l); setPass({ token: r.token, url: r.url, mode: r.mode, profil: r.profil }); }
      else if (r.error === 'deja') await relire();
      else setErreur(ERREURS[r.error] ?? OUPS);
    } catch {
      setErreur(OUPS);
    } finally {
      setBusy(false);
    }
  };
  const passer = async (l: LienLigne) => {
    if (!window.confirm(`Passer ${l.nom} ? Elle reste dans la liste et tu pourras la reprendre.`)) return;
    setErreur('');
    setBusy(true);
    try { await lienPasserAction(l.id, true); await relire(); } finally { setBusy(false); }
  };
  const retour = () => { setPass(null); setCible(null); setErreur(''); void relire(); };

  let contenu;
  if (pass && cible) {
    contenu = (
      <>
        <p className="sp-rang">n°{cible.rang} · {cible.nom}</p>
        <LinkedInLive
          wsUrl={pass.url}
          token={pass.token}
          texts={pass.mode === 'google' ? TEXTS_GOOGLE_FR : TEXTS_FR}
          creation={pass.mode === 'google'}
          google={pass.mode === 'google'}
          profil={pass.mode === 'google' ? pass.profil : undefined}
          partage
          onConnected={() => { setFait(cible); setPass(null); setCible(null); void relire(); }}
          // Un laissez-passer n'ouvre qu'une fois : « Réessayer » en demande un nouveau.
          onRetry={() => { const l = cible; setPass(null); void ouvrir(l); }}
        />
        <p className="sp-petit"><button type="button" className="lk-create-email" onClick={retour}>Retour</button></p>
      </>
    );
  } else if (fait) {
    contenu = (
      <div className="lkl-fait" role="status">
        <p className="lkl-fait-titre">
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="11" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
          C’est fait, {fait.prenom} !
        </p>
        <p>Ton compte LinkedIn est créé et connecté. Tu n’as plus rien à faire.</p>
        {courante ? (
          <>
            <p className="sp-ensuite">Ensuite : n°{courante.rang} · <strong>{courante.nom}</strong></p>
            <p><button type="button" className="btn btn-green" onClick={() => setFait(null)}>Suivante maintenant</button></p>
          </>
        ) : <p className="sp-ensuite">C’était la dernière de la liste.</p>}
      </div>
    );
  } else if (!courante) {
    contenu = (
      <>
        <Orbit />
        <h1>Tout le monde est connecté</h1>
        <p className="lead">{liste.some((l) => l.passee) ? 'Il reste celles que tu as passées : reprends-les depuis l’admin.' : 'Toute la liste est connectée.'}</p>
        <p><button type="button" className="btn btn-ghost" onClick={onFermer}>Quitter le mode sur place</button></p>
      </>
    );
  } else {
    contenu = (
      <>
        <Orbit />
        <p className="sp-rang">n°{courante.rang} sur {liste.length}</p>
        <h1>Bienvenue {courante.prenom} !</h1>
        <p className="lead">Connecte-toi avec ton compte Google : ton compte LinkedIn est créé tout de suite, avec ton profil déjà rempli.</p>
        <div className="lkl-carte">
          <span className="lkl-initiale" aria-hidden="true">{(courante.prenom.trim()[0] ?? 'A').toUpperCase()}</span>
          <div>
            <p className="lkl-nom">{courante.nom}</p>
            {courante.titre && <p className="lkl-titre">{courante.titre}</p>}
            <p className="lkl-ecole">{[courante.ecole, courante.diplome].filter(Boolean).join(' · ')}</p>
          </div>
        </div>
        <div className="lk-start">
          <div className="lk-start-btns">
            <button type="button" className="btn btn-green lk-gate-btn lkl-btn" disabled={busy} onClick={() => void ouvrir(courante)}>
              {!courante.linkedin && <GoogleLogo />}
              {busy ? 'Ouverture…' : courante.linkedin ? 'Me reconnecter à LinkedIn' : 'Continuer avec Google'}
            </button>
          </div>
          {erreur && <p className="help" role="alert">{erreur}</p>}
        </div>
        <p className="lkl-accord">
          Ton mot de passe ne va qu’à Google et rien n’est gardé sur cet ordinateur. En continuant, tu acceptes que ton compte
          LinkedIn serve à la prospection de The AI Certification : il invite pour toi des étudiants d’autres écoles, doucement
          au début. Tu peux tout arrêter à tout moment.
        </p>
      </>
    );
  }

  if (!monte) return null;
  return createPortal(
    <div className="sp lk-gate lkl" role="dialog" aria-modal="true" aria-label="Connexion sur place">
      <div className="sp-barre">
        <span>
          Sur place · <strong>{connectees} / {liste.length}</strong> connectée{connectees > 1 ? 's' : ''}
          {ip ? <> · IP libres : <strong>{ip.libres} / {ip.reserve}</strong></> : null}
        </span>
        <span className="sp-barre-actions">
          {courante && !pass && !fait && <button type="button" onClick={() => void passer(courante)} disabled={busy}>Passer n°{courante.rang}</button>}
          <button type="button" onClick={onFermer}>Quitter</button>
        </span>
      </div>
      <div className="container lk-gate-box">{contenu}</div>
    </div>,
    document.body,
  );
}
