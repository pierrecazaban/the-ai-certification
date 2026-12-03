'use client';

import { useEffect, useRef, useState } from 'react';

// Barre d'XP de l'ambassadeur (03/12) : le niveau dans un badge doré, la barre qui se remplit vers le niveau suivant,
// dans l'en-tête (en haut, sur ordi comme sur téléphone). Un clic ouvre le détail : comment gagner de l'XP et ce qui a
// déjà compté. Passé un niveau depuis la dernière visite, le badge saute (« Level up! »), une fois.
export default function XpBar({ level, xp, from, to, lines }: {
  level: number;
  xp: number;
  from: number;
  to: number;
  lines: { label: string; each: number; count: number }[];
}) {
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const done = xp - from;
  const need = to - from;
  const pct = need > 0 ? Math.min(100, Math.max(0, (done / need) * 100)) : 100;
  const n = (v: number) => v.toLocaleString('en-US');

  useEffect(() => {
    try {
      const seen = Number(localStorage.getItem('tac-xp-level') || 0);
      if (seen && seen < level) { setUp(true); setTimeout(() => setUp(false), 2600); }
      localStorage.setItem('tac-xp-level', String(level));
    } catch { /* private browsing: no level-up jump, nothing else changes */ }
  }, [level]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [open]);

  return (
    <div className={`xp${up ? ' is-up' : ''}${open ? ' is-open' : ''}`} ref={ref}>
      <button type="button" className="xp-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        aria-label={`Level ${level}: ${n(done)} of ${n(need)} XP to level ${level + 1}. How to earn XP`}>
        <span className="xp-badge" aria-hidden="true">
          <svg viewBox="0 0 48 48" width="48" height="48">
            <defs>
              <linearGradient id="xp-gold" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#FFE7A3" />
                <stop offset=".55" stopColor="#F2B636" />
                <stop offset="1" stopColor="#C98A12" />
              </linearGradient>
            </defs>
            <path d="M24 2.5 43 13.2v21.6L24 45.5 5 34.8V13.2Z" fill="#7A4E05" />
            <path d="M24 5.5 40.5 14.8v18.4L24 42.5 7.5 33.2V14.8Z" fill="url(#xp-gold)" stroke="#FFF3CC" strokeWidth="1.4" />
            <path d="M24 5.5 40.5 14.8v6.6C30 18 18 18 7.5 21.4v-6.6Z" fill="#fff" opacity=".28" />
          </svg>
          <span className="xp-num">{level}</span>
        </span>
        <span className="xp-track" role="progressbar" aria-valuemin={0} aria-valuemax={need} aria-valuenow={done}>
          <span className="xp-fill" style={{ ['--pn' as string]: (pct / 100).toFixed(4) }} />
          <span className="xp-text">{n(done)} / {n(need)} XP</span>
        </span>
        {up && <span className="xp-up" aria-live="polite">Level up!</span>}
      </button>
      {open && (
        <div className="xp-panel" role="dialog" aria-label="Your XP">
          <div className="xp-panel-head">
            <strong>Level {level}</strong>
            <span>{n(xp)} XP · {n(to - xp)} XP to level {level + 1}</span>
          </div>
          <ul className="xp-rules">
            {lines.map((l) => (
              <li key={l.label}>
                <span>{l.label}</span>
                <b>+{n(l.each)} XP</b>
                <small>{l.count ? `You: ${n(l.count)} → ${n(l.count * l.each)} XP` : 'Not yet'}</small>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
