'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { lienArreterAction, lienConnecterAction } from '@/lib/ambLinksActions';
import LinkedInLive, { type ProfilCreation } from '@/components/private/LinkedInLive';
import { GoogleLogo, TEXTS_FR, TEXTS_GOOGLE_FR } from '@/components/private/AmbLinkedInConnect';

// Page du lien LinkedIn d'une ambassadrice (03/12, lib/ambLinks.ts) : un seul bouton, « Continuer avec Google ». Le serveur
// de Paris ouvre l'inscription LinkedIn avec Google, elle se connecte à son compte Google, puis le serveur remplit les étapes
// d'accueil et son profil (déjà connu : rien à saisir). Un compte déjà relié une fois (en pause, arrêté) se reconnecte.
const ERREURS: Record<string, string> = {
  lien: 'Ce lien n’est plus valable. Demande un nouveau lien à la personne qui te l’a envoyé.',
  stopping: 'Ta connexion précédente est encore en train d’être effacée. Réessaie dans une minute.',
  key: 'Le service de connexion n’est pas prêt. Réessaie dans quelques minutes.',
};
const OUPS = 'Un problème est survenu. Réessaie.';

type Pass = { token: string; url: string; mode: 'google' | 'connect'; profil: ProfilCreation };

// `nomGoogle` : le nom de son compte LinkedIn, créé avec Google (jamais celui de la liste de Pierre, 03/12).
export default function LienLinkedIn({ token, nomGoogle, statut, linkedin, raison, dejaConnectee }: {
  token: string; nomGoogle: string; statut: string; linkedin: string; raison: string; dejaConnectee: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [erreur, setErreur] = useState('');
  const [pass, setPass] = useState<Pass | null>(null);
  const [fait, setFait] = useState(false);
  const [nomFait, setNomFait] = useState(''); // le nom que LinkedIn affiche à la fin de la connexion
  const nom = nomGoogle || nomFait;

  const ouvrir = async () => {
    setErreur('');
    setBusy(true);
    try {
      const r = await lienConnecterAction(token);
      if (r.ok) setPass({ token: r.token, url: r.url, mode: r.mode, profil: r.profil });
      else if (r.error === 'deja') router.refresh();
      else setErreur(ERREURS[r.error] ?? OUPS);
    } catch {
      setErreur(OUPS);
    } finally {
      setBusy(false);
    }
  };

  const arreter = async () => {
    if (!window.confirm('Arrêter la prospection avec ton compte LinkedIn ? Ta connexion est effacée de notre serveur. Ton compte LinkedIn, lui, reste à toi.')) return;
    setBusy(true);
    try { await lienArreterAction(token); } finally { setBusy(false); router.refresh(); }
  };

  if (pass) {
    return (
      <LinkedInLive
        wsUrl={pass.url}
        token={pass.token}
        texts={pass.mode === 'google' ? TEXTS_GOOGLE_FR : TEXTS_FR}
        creation={pass.mode === 'google'}
        google={pass.mode === 'google'}
        profil={pass.mode === 'google' ? pass.profil : undefined}
        onConnected={(n) => { setNomFait(n); setFait(true); setPass(null); router.refresh(); }}
        // Un laissez-passer n'ouvre qu'une fois : « Réessayer » en demande un nouveau.
        onRetry={() => { setPass(null); void ouvrir(); }}
      />
    );
  }

  if (fait || statut === 'active') {
    return (
      <div className="lkl-fait" role="status">
        <p className="lkl-fait-titre">
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="11" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
          C’est fait{nom ? `, ${nom}` : ''} !
        </p>
        <p>Ton compte LinkedIn est créé et connecté. Tu n’as plus rien à faire : l’assistant démarre doucement dans les prochains jours.</p>
        {linkedin && <p><a className="btn btn-ghost" href={linkedin} target="_blank" rel="noopener noreferrer">Voir mon profil LinkedIn</a></p>}
        {!fait && <p className="lkl-petit"><button type="button" className="lk-create-email" onClick={() => void arreter()} disabled={busy}>Arrêter la prospection</button></p>}
      </div>
    );
  }

  if (statut === 'stop_requested') {
    return <p className="lkl-info" role="status">Arrêt en cours : ta connexion est en train d’être effacée de notre serveur.</p>;
  }

  // En pause (signal de LinkedIn) ou arrêtée après avoir été reliée : elle se reconnecte au même compte.
  const reprise = dejaConnectee && (statut === 'paused' || statut === 'stopped');
  return (
    <div className="lk-start">
      {statut === 'paused' && <p className="price-alert" role="status">En pause : {raison || 'arrêt de sécurité'}. Reconnecte-toi à LinkedIn pour reprendre.</p>}
      <div className="lk-start-btns">
        <button type="button" className="btn btn-green lk-gate-btn lkl-btn" disabled={busy} onClick={() => void ouvrir()}>
          {!reprise && <GoogleLogo />}
          {busy ? 'Ouverture…' : reprise ? 'Me reconnecter à LinkedIn' : 'Continuer avec Google'}
        </button>
      </div>
      {erreur && <p className="help" role="alert">{erreur}</p>}
    </div>
  );
}
