'use client';
import { useEffect } from 'react';

// Contacts donnés (29/11) : les deux vues (À contacter, Contactés) sont déjà dans la page et basculent sans rechargement
// (boutons radio, CSS), comme la conversion par école. Ce petit bout garde seulement l'adresse à jour (?contacts=faits),
// pour qu'un rechargement ou un lien copié rouvre la même vue.
export default function ContactsView() {
  useEffect(() => {
    const onChange = (e: Event) => {
      const t = e.target as HTMLInputElement | null;
      if (!t || !t.checked) return;
      // Onglets de Prospection (29/11) : contacts (pr-view), Contacts donnés / Certifiés (pr-liste), base d'écoles (pr-ecoles).
      const param: Record<string, [string, string]> = { 'pr-view': ['contacts', 'afaire'], 'pr-liste': ['liste', 'donnes'], 'pr-ecoles': ['ecoles', 'couvertes'], 'pr-certif': ['certifies', 'afaire'] };
      const p = param[t.name];
      if (!p) return;
      const url = new URL(window.location.href);
      if (t.value === p[1]) url.searchParams.delete(p[0]);
      else url.searchParams.set(p[0], t.value);
      window.history.replaceState(window.history.state, '', url.toString());
    };
    document.addEventListener('change', onChange);
    return () => document.removeEventListener('change', onChange);
  }, []);
  return null;
}
