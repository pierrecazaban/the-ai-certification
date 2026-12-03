'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { surPlaceConnecterAction } from '@/lib/ambLinksActions';
import type { LienLigne } from '@/lib/ambLinks';
import LinkedInLive, { type ProfilCreation } from '@/components/private/LinkedInLive';
import { GoogleLogo, TEXTS_FR, TEXTS_GOOGLE_FR } from '@/components/private/AmbLinkedInConnect';
import '@/components/private/LinkedInLive.css';
import '@/components/LienLinkedIn.css';

// La carte de l'ambassadrice en cours, directement dans /admin › Prospection (03/12, demande de Pierre : « ça doit juste
// afficher la carte et continuer avec Google, puis la suivante, etc. ») : elle vient dans le bureau de Pierre, appuie sur
// « Continuer avec Google » et tape elle-même son compte Google (fenêtre en direct du serveur de Paris, session Google
// effacée à la fin). Le navigateur de Pierre ne propose ni n'enregistre rien (LinkedInLive partage). Connectée : « C'est
// fait » quelques secondes, puis la carte de la suivante. `bas` : l'autre façon, le lien à envoyer sur WhatsApp.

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

// Aucun nom tiré de la liste de Pierre (03/12, orthographe pas sûre) : le numéro, le titre et l'école. Son nom exact
// vient de son compte Google, affiché une fois connectée.
function Carte({ l }: { l: LienLigne }) {
  return (
    <div className="lkl-carte al-carte">
      <span className="lkl-initiale lkl-icone" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><circle cx="12" cy="9" r="4" fill="currentColor" /><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" fill="currentColor" /></svg></span>
      <div>
        <p className="al-carte-rang">n°{l.rang}</p>
        {l.titre && <p className="lkl-nom lkl-nom-titre">{l.titre}</p>}
        <p className="lkl-ecole">{[l.ecole, l.diplome].filter(Boolean).join(' · ')}</p>
      </div>
    </div>
  );
}

export default function AmbCarte({ courante, restePassees, relire, bas }: {
  courante: LienLigne | null;
  restePassees: number;
  relire: () => Promise<void>;
  bas?: ReactNode;
}) {
  const [cible, setCible] = useState<LienLigne | null>(null); // celle qui se connecte en ce moment
  const [pass, setPass] = useState<Pass | null>(null);
  const [fait, setFait] = useState<{ nom: string } | null>(null); // celle qui vient de se connecter (nom de son compte Google)
  const [busy, setBusy] = useState(false);
  const [erreur, setErreur] = useState('');

  // « C'est fait » quelques secondes, puis la carte de la suivante.
  useEffect(() => {
    if (!fait) return;
    const t = setTimeout(() => setFait(null), SUIVANTE_APRES_MS);
    return () => clearTimeout(t);
  }, [fait]);
  // Une autre ambassadrice en cours (connectée par son lien, passée) : l'erreur de la précédente ne reste pas affichée.
  useEffect(() => { setErreur(''); }, [courante?.id]);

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

  if (pass && cible) {
    return (
      <div className="al-zone">
        <Carte l={cible} />
        <LinkedInLive
          wsUrl={pass.url}
          token={pass.token}
          texts={pass.mode === 'google' ? TEXTS_GOOGLE_FR : TEXTS_FR}
          creation={pass.mode === 'google'}
          google={pass.mode === 'google'}
          profil={pass.mode === 'google' ? pass.profil : undefined}
          partage
          onConnected={(nom) => { setFait({ nom }); setPass(null); setCible(null); void relire(); }}
          // Un laissez-passer n'ouvre qu'une fois : « Réessayer » en demande un nouveau.
          onRetry={() => { const l = cible; setPass(null); void ouvrir(l); }}
        />
        <p className="al-petits"><button type="button" onClick={() => { setPass(null); setCible(null); void relire(); }}>Retour à sa carte</button></p>
      </div>
    );
  }

  if (fait) {
    return (
      <div className="al-zone">
        <div className="lkl-fait al-fait" role="status">
          <p className="lkl-fait-titre">
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="11" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
            C’est fait{fait.nom ? `, ${fait.nom}` : ''} !
          </p>
          <p>Ton compte LinkedIn est créé et connecté. Tu n’as plus rien à faire.</p>
          {courante ? (
            <p className="al-petits"><button type="button" onClick={() => setFait(null)}>Suivante maintenant : n°{courante.rang}</button></p>
          ) : <p className="al-sub">C’était la dernière de la liste.</p>}
        </div>
      </div>
    );
  }

  if (!courante) {
    return <p className="al-suivi">{restePassees ? 'Toutes les autres sont connectées. Reste celles passées, plus bas.' : 'Toute la liste est connectée.'}</p>;
  }

  return (
    <div className="al-zone">
      <Carte l={courante} />
      <div className="al-google">
        <button type="button" className="btn btn-green lk-gate-btn lkl-btn" disabled={busy} onClick={() => void ouvrir(courante)}>
          <GoogleLogo />
          {busy ? 'Ouverture…' : 'Continuer avec Google'}
        </button>
        {erreur && <p className="help" role="alert">{erreur}</p>}
        <p className="lkl-accord">
          Ton mot de passe ne va qu’à Google et rien n’est gardé sur cet ordinateur. En continuant, tu acceptes que ton compte
          LinkedIn serve à la prospection de The AI Certification : il invite pour toi des étudiants d’autres écoles, doucement
          au début. Tu peux tout arrêter à tout moment.
        </p>
      </div>
      {bas}
    </div>
  );
}
