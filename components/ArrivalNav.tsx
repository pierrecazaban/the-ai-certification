'use client';

import { useEffect } from 'react';

// Journal des arrivées (29/11) : une fois par chargement complet d'une page de connexion, de confirmation ou du cours, dit au
// serveur comment la page a été chargée (clic ou adresse, rechargement, retour, onglet endormi par Chrome puis réveillé).
// Les changements de page à l'intérieur du site ne rechargent rien et ne sont pas envoyés : seul le premier affichage compte.
export default function ArrivalNav() {
  useEffect(() => {
    const path = location.pathname;
    if (!/^\/(confirmation|login|space)(\/|$)/.test(path)) return;
    const entry = performance.getEntriesByType?.('navigation')?.[0] as PerformanceNavigationTiming | undefined;
    const nav = entry?.type;
    if (!nav) return;
    const discarded = (document as Document & { wasDiscarded?: boolean }).wasDiscarded === true;
    const ref = new URLSearchParams(location.search).get('ref') ?? '';
    // A little later, so the server has written the arrival line first.
    const t = setTimeout(() => {
      fetch('/api/arrivals/nav', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path, nav, discarded, ref }),
        keepalive: true,
      }).catch(() => {});
    }, 2500);
    return () => clearTimeout(t);
  }, []);
  return null;
}
