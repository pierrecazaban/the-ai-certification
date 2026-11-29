'use client';
import { useEffect } from 'react';

// Contacts donnés (29/11) : les deux vues (À contacter, Contactés) sont déjà dans la page et basculent sans rechargement
// (boutons radio, CSS), comme la conversion par école. Ce petit bout garde seulement l'adresse à jour (?contacts=faits),
// pour qu'un rechargement ou un lien copié rouvre la même vue.
export default function ContactsView() {
  useEffect(() => {
    const onChange = (e: Event) => {
      const t = e.target as HTMLInputElement | null;
      if (!t || t.name !== 'pr-view' || !t.checked) return;
      const url = new URL(window.location.href);
      if (t.value === 'faits') url.searchParams.set('contacts', 'faits');
      else url.searchParams.delete('contacts');
      window.history.replaceState(window.history.state, '', url.toString());
    };
    document.addEventListener('change', onChange);
    return () => document.removeEventListener('change', onChange);
  }, []);
  return null;
}
