'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { GradeIcon } from '@/components/private/GradeBadge';
import { claimGiftAction } from '@/lib/privateActions';
import { ADVANCED_AT, type Grade } from '@/lib/grades';

// Barre d'XP de l'ambassadeur (03/12) : son grade dans un badge (gris Beginner, bleu clair Intermediate, bleu Advanced, or
// Legend : plus de niveau 1, 2, 3, demande de Pierre), la barre qui se remplit vers la prochaine récompense (le cadeau de
// 100 € à 400 XP, ou le grade suivant), dans l'en-tête, en haut. Un clic ouvre le détail : comment gagner de l'XP, le
// cadeau (le bouton pour l'ajouter au solde est ici depuis que sa carte est masquée). Un grade passé ou le cadeau atteint
// depuis la dernière visite : le badge saute et une étiquette s'affiche, une fois.

const RANK: Record<Grade, number> = { dog: 0, intermediate: 1, advanced: 2, master: 3 };

function Hex({ grade, size }: { grade: Grade; size: number }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg className={`xp-hex xp-g-${grade}`} viewBox="0 0 48 48" width={size} height={size} aria-hidden="true">
      <defs>
        <linearGradient id={`xpg${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="xp-stop-a" />
          <stop offset="1" className="xp-stop-b" />
        </linearGradient>
      </defs>
      <path className="xp-hex-edge" d="M24 2.5 43 13.2v21.6L24 45.5 5 34.8V13.2Z" />
      <path d="M24 5.5 40.5 14.8v18.4L24 42.5 7.5 33.2V14.8Z" fill={`url(#xpg${id})`} className="xp-hex-face" />
      <path d="M24 5.5 40.5 14.8v6.6C30 18 18 18 7.5 21.4v-6.6Z" fill="#fff" opacity=".3" />
      <g transform="translate(24 24) scale(1.25) translate(-13 -11)"><GradeIcon grade={grade} /></g>
    </svg>
  );
}

export default function XpBar({ grade, gradeLabel, xp, goal, giftAt, gift, amount, preview, lines }: {
  grade: Grade;
  gradeLabel: string;
  xp: number;
  goal: { kind: 'gift' | 'grade'; at: number; label: string; grade?: Grade } | null;
  giftAt: number;
  gift: 'locked' | 'ready' | 'claimed';
  amount: string;
  preview: boolean;
  lines: { label: string; each: number; count: number }[];
}) {
  const [open, setOpen] = useState(false);
  const [cheer, setCheer] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  const pct = goal ? Math.min(100, Math.max(0, (xp / goal.at) * 100)) : 100;
  const n = (v: number) => v.toLocaleString('en-US');

  useEffect(() => {
    try {
      const prev = JSON.parse(localStorage.getItem('tac-xp') || 'null') as { g: number; x: number } | null;
      if (prev && RANK[grade] > prev.g) setCheer('New grade!');
      else if (prev && prev.x < giftAt && xp >= giftAt) setCheer(`${amount.replace(/\.00$/, '')} unlocked!`);
      localStorage.setItem('tac-xp', JSON.stringify({ g: RANK[grade], x: xp }));
    } catch { /* private browsing: no jump, nothing else changes */ }
  }, [grade, xp, giftAt, amount]);
  useEffect(() => {
    if (!cheer) return;
    const t = setTimeout(() => setCheer(''), 2600);
    return () => clearTimeout(t);
  }, [cheer]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [open]);

  const goalText = goal ? `Next: ${goal.label} at ${n(goal.at)} XP` : grade === 'advanced' ? 'Next: Legend. Only a Legend can make you one.' : 'Top grade reached.';
  return (
    <div className={`xp${cheer ? ' is-up' : ''}`} ref={ref}>
      <button type="button" className="xp-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        aria-label={`${gradeLabel}, ${n(xp)} XP. ${goalText}. How to earn XP`}>
        <span className="xp-badge"><Hex grade={grade} size={48} /></span>
        <span className="xp-track" role="progressbar" aria-valuemin={0} aria-valuemax={goal?.at ?? xp} aria-valuenow={xp}>
          <span className="xp-fill" style={{ ['--pn' as string]: (pct / 100).toFixed(4) }} />
          <span className="xp-text"><span className="xp-grade">{gradeLabel}</span><span>{goal ? `${n(xp)} / ${n(goal.at)} XP` : `${n(xp)} XP`}</span></span>
        </span>
        {gift === 'ready' ? (
          <span className="xp-goal is-ready" title="Welcome gift unlocked"><img src="/cadeau/cadeau.webp" alt="" width={34} height={32} /></span>
        ) : goal?.kind === 'gift' ? (
          <span className="xp-goal" title={goalText}><img src="/cadeau/cadeau.webp" alt="" width={34} height={32} /></span>
        ) : goal?.grade ? (
          <span className="xp-goal" title={goalText}><Hex grade={goal.grade} size={34} /></span>
        ) : null}
        {cheer && <span className="xp-up" aria-live="polite">{cheer}</span>}
      </button>
      {open && (
        <div className="xp-panel" role="dialog" aria-label="Your XP">
          <div className="xp-panel-head">
            <Hex grade={grade} size={40} />
            <div><strong>{gradeLabel}</strong><span>{n(xp)} XP · {goalText}</span></div>
          </div>
          <div className={`xp-gift is-${gift}`}>
            <img src="/cadeau/cadeau.webp" alt="" width={40} height={38} />
            <div>
              <strong>{gift === 'claimed' ? `${amount} welcome gift: in your balance` : gift === 'ready' ? `${amount} welcome gift unlocked!` : `${amount} welcome gift at ${n(giftAt)} XP`}</strong>
              {gift === 'locked' && <small>{n(Math.max(0, giftAt - xp))} XP to go</small>}
              {gift === 'ready' && (
                <form action={claimGiftAction}><button className="btn btn-green btn-sm" type="submit" disabled={preview}>Add {amount} to my balance</button></form>
              )}
            </div>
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
          <p className="xp-ladder">Grades: Beginner → Intermediate (1 person brought) → Advanced ({ADVANCED_AT} people) → Legend (named by a Legend).</p>
        </div>
      )}
    </div>
  );
}
