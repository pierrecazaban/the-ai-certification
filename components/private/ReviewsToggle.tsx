'use client';

import { useState, type ReactNode } from 'react';

// « Voir les avis » (29/11) : le bouton juste sous les barres 5 4 3 2 1, la liste des avis repliée dessous,
// en pleine largeur. Dépliée d'office quand un filtre d'étoiles est choisi (Reviews la recrée à chaque filtre).
export default function ReviewsToggle({ avg, bars, note, list, open: initial }: { avg: ReactNode; bars: ReactNode; note: ReactNode; list: ReactNode; open: boolean }) {
  const [open, setOpen] = useState(initial);
  return (
    <>
      <div className="rv-summary">
        {avg}
        <div className="rv-side">
          {bars}
          <button type="button" className="rv-more-btn" aria-expanded={open} aria-controls="rv-all" onClick={() => setOpen(!open)}>
            {open ? 'Masquer les avis' : 'Voir les avis'}
          </button>
        </div>
      </div>
      {note}
      <div id="rv-all" className="rv-all" hidden={!open}>{list}</div>
    </>
  );
}
