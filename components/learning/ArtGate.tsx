'use client';

import { useEffect, useState } from 'react';

// Écran de chargement de l'espace élève (1/12) : le logo tourne, plein écran, jusqu'à ce que toutes les images de la page
// (illustrations des cartes, mascotte) soient téléchargées et décodées ; la page apparaît alors d'un coup, complète.
// Garde-fou : au bout de maxMs, la page s'affiche quand même (réseau lent), les images finissent d'arriver ensuite.
export default function ArtGate({ maxMs = 8000 }: { maxMs?: number }) {
  const [ready, setReady] = useState(false);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    let done = false;
    const finish = () => { if (!done) { done = true; setReady(true); } };
    // toutes les images de la page (illustrations des cartes, mascotte…), sauf le logo de l'écran de chargement
    const imgs = Array.from(document.querySelectorAll<HTMLImageElement>('main img')).filter((img) => !img.closest('.art-gate'));
    const loaded = imgs.map((img) =>
      img.complete
        ? Promise.resolve()
        : new Promise<void>((resolve) => {
            img.addEventListener('load', () => resolve(), { once: true });
            img.addEventListener('error', () => resolve(), { once: true });
          }),
    );
    const fonts = document.fonts?.ready ?? Promise.resolve();
    Promise.all([...loaded, fonts])
      .then(() => Promise.all(imgs.map((img) => img.decode?.().catch(() => undefined))))
      .then(finish, finish);
    const timer = window.setTimeout(finish, maxMs);
    return () => window.clearTimeout(timer);
  }, [maxMs]);

  useEffect(() => {
    if (!ready) return;
    const timer = window.setTimeout(() => setGone(true), 320);
    return () => window.clearTimeout(timer);
  }, [ready]);

  if (gone) return null;
  return (
    <>
      <noscript><style>{'.art-gate{display:none}'}</style></noscript>
      <div className={`page-loading art-gate${ready ? ' is-done' : ''}`} aria-hidden="true">
        <img src="/assets/mark.svg" alt="" width={56} height={56} />
      </div>
    </>
  );
}
