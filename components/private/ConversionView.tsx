'use client';
import { useEffect } from 'react';

// Conversion par école (29/11) : les deux vues (Ventes, Taux de conversion) sont déjà dans la page et basculent sans
// rechargement (boutons radio, CSS). Ce petit bout garde seulement l'adresse à jour (?podium=taux), pour qu'un
// rechargement ou un lien copié rouvre la même vue.
export default function ConversionView() {
  useEffect(() => {
    const onChange = (e: Event) => {
      const t = e.target as HTMLInputElement | null;
      if (!t || t.name !== 'cv-view' || !t.checked) return;
      const url = new URL(window.location.href);
      if (t.value === 'taux') url.searchParams.set('podium', 'taux');
      else url.searchParams.delete('podium');
      window.history.replaceState(window.history.state, '', url.toString());
    };
    document.addEventListener('change', onChange);
    return () => document.removeEventListener('change', onChange);
  }, []);
  return null;
}
