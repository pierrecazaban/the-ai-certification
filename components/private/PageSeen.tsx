'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { pageSeenAction } from '@/lib/seenActions';

// Une page de l'admin vraiment affichée (29/11) : la ligne du journal part d'ici, pas du rendu serveur (préchargement).
// Deux fois de suite la même ligne n'est écrite qu'une fois (rafraîchissement en arrière-plan, bascule d'onglet).
let lastSeen = '';
export function logSeen(action: string, detail: string) {
  const key = `${action}|${detail}`;
  if (key === lastSeen) return;
  lastSeen = key;
  pageSeenAction(action, detail).catch(() => {});
}

/** Writes the journal line once the page is on screen; a page shown from a preload older than a minute is refreshed. */
export default function PageSeen({ action, detail, stamp }: { action?: string; detail?: string; stamp?: number }) {
  const router = useRouter();
  useEffect(() => {
    if (action) logSeen(action, detail ?? '');
  }, [action, detail]);
  useEffect(() => {
    // Lien d'une vue (?vue=…, ConsoleHeaders) : l'adresse redevient propre, sans recharger.
    const url = new URL(window.location.href);
    if (url.searchParams.has('vue')) {
      url.searchParams.delete('vue');
      window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
    }
  }, []);
  useEffect(() => {
    // Préchargée il y a plus d'une minute : affichée tout de suite, chiffres remis à jour en arrière-plan.
    if (stamp && Date.now() - stamp > 60_000) router.refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stamp]);
  return null;
}
