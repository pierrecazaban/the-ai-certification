'use client';

import { useState } from 'react';
import { Orbit } from '@/components/private/LinkedInOrbit';
import AmbLinkedInConnect from '@/components/private/AmbLinkedInConnect';
import { linkedinOuvrirAction } from '@/lib/linkedinPageActions';
import './LinkedinConnexion.css';

// Page publique /linkedin (05/12, demande de Pierre) : le haut de la page LinkedIn de l'espace ambassadeur (illustration,
// titre, phrase, « Connect my LinkedIn »), sans « Créer un compte avec Google » ni texte en dessous. Connectée : seulement
// une coche animée façon LinkedIn, rien d'autre. Rien n'est gardé : un rechargement revient au début (la session reliée,
// elle, continue de vivre à Paris).
export default function LinkedinConnexion({ compte }: { compte?: string } = {}) {
  const [fait, setFait] = useState(false);
  // Remonter en haut quand la coche remplace la page (la fenêtre plein écran vient de se refermer).
  const reussi = () => { setFait(true); window.scrollTo(0, 0); };

  if (fait) {
    return (
      <div className="lkc" role="status">
        <svg className="lkc-coche" viewBox="0 0 120 120" aria-hidden="true" focusable="false">
          <circle className="lkc-onde" cx="60" cy="60" r="44" />
          <circle className="lkc-rond" cx="60" cy="60" r="44" />
          <path className="lkc-trait" d="M40 61.5l13.5 13.5L81 47.5" />
        </svg>
        <span className="lkc-texte">LinkedIn connecté</span>
      </div>
    );
  }
  return (
    <>
      <Orbit />
      <h1>Trouve de nouveaux étudiants avec&nbsp;LinkedIn</h1>
      <p className="lead">Connecte ton compte LinkedIn : il contacte pour toi des étudiants d’autres écoles et fait venir de nouvelles écoles.</p>
      <AmbLinkedInConnect mode="start" icon fr creation={false} ouvrirAction={() => linkedinOuvrirAction(compte)} onConnected={reussi} />
    </>
  );
}
