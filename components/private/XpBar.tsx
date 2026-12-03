'use client';

import { useEffect, useRef, useState } from 'react';
import { GradeIcon } from '@/components/private/GradeBadge';
import { claimGiftAction } from '@/lib/privateActions';
import type { Grade } from '@/lib/grades';

// Barre d'XP de l'ambassadeur (03/12), dans l'en-tête, en haut. Version sobre du soir (demande de Pierre : « plus pro et
// stylé ») : pastille du grade, nom du grade et XP, barre fine dorée. Le grade vient de l'XP (lib/grades.ts GRADE_XP) : la
// barre va du seuil du grade actuel à celui du suivant. Le cadeau de 100 € (400 XP) n'est qu'un repère sur le chemin, pas
// un plafond. Un clic ouvre le détail : les grades et leurs seuils, le cadeau (et le bouton pour l'ajouter au solde),
// comment gagner de l'XP. Un grade passé depuis la dernière visite : la pastille s'illumine, une fois.

type Step = { grade: Grade; label: string; at: number };

const RANK: Record<Grade, number> = { dog: 0, intermediate: 1, advanced: 2, master: 3 };

function Emblem({ grade, size = 34 }: { grade: Grade; size?: number }) {
  return (
    <span className={`xp-em xp-em-${grade}`} style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox="5 3 16 16" width={Math.round(size * 0.55)} height={Math.round(size * 0.55)}><GradeIcon grade={grade} /></svg>
    </span>
  );
}

const GiftIcon = ({ size = 12 }: { size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="8" width="18" height="4" rx="1" /><path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7" />
    <path d="M7.5 8a2.5 2.5 0 0 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 0 1 0 5" />
  </svg>
);

export default function XpBar({ grade, xp, from, to, steps, giftAt, gift, amount, preview, lines }: {
  grade: Grade;
  xp: number;
  from: number;
  /** XP of the next grade, null at the top. */
  to: number | null;
  steps: Step[];
  giftAt: number;
  gift: 'locked' | 'ready' | 'claimed';
  amount: string;
  preview: boolean;
  lines: { label: string; each: number; count: number }[];
}) {
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const n = (v: number) => v.toLocaleString('en-US');
  const label = steps.find((s) => s.grade === grade)?.label ?? '';
  const next = steps.find((s) => s.at === to && to !== null);
  const span = to !== null ? to - from : 0;
  const pct = to !== null && span > 0 ? Math.min(1, Math.max(0, (xp - from) / span)) : 1;
  // Le cadeau sur la barre, seulement s'il tombe entre le grade actuel et le suivant (et pas encore ajouté au solde).
  const giftPos = gift !== 'claimed' && to !== null && giftAt > from && giftAt < to ? (giftAt - from) / span : null;
  const short = amount.replace(/\.00$/, '');

  useEffect(() => {
    try {
      const seen = Number(localStorage.getItem('tac-xp-rank') ?? -1);
      if (seen >= 0 && RANK[grade] > seen) { setUp(true); setTimeout(() => setUp(false), 2400); }
      localStorage.setItem('tac-xp-rank', String(RANK[grade]));
    } catch { /* private browsing: nothing else changes */ }
  }, [grade]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [open]);

  const nextText = next ? `${n(Math.max(0, next.at - xp))} XP to ${next.label}` : 'Top grade';
  return (
    <div className={`xp${up ? ' is-up' : ''}${open ? ' is-open' : ''}`} ref={ref}>
      <button type="button" className="xp-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        aria-label={`${label}, ${n(xp)} XP. ${nextText}. Details`}>
        <Emblem grade={grade} />
        <span className="xp-body">
          <span className="xp-row">
            <span className="xp-name">{label}</span>
            {gift === 'ready' && <span className="xp-ready" title={`${short} welcome gift ready: open to add it to your balance`}><GiftIcon size={11} />{short}</span>}
            <span className="xp-val">{to !== null ? <>{n(xp)}<i> / {n(to)} XP</i></> : <>{n(xp)}<i> XP</i></>}</span>
          </span>
          <span className="xp-track" role="progressbar" aria-valuemin={from} aria-valuemax={to ?? xp} aria-valuenow={xp}>
            <span className="xp-fill" style={{ width: `${(pct * 100).toFixed(2)}%` }} />
            {giftPos !== null && (
              <span className={`xp-mark${gift === 'ready' ? ' is-on' : ''}`} style={{ left: `${(giftPos * 100).toFixed(2)}%` }} title={`${short} welcome gift at ${n(giftAt)} XP`}>
                <GiftIcon size={9} />
              </span>
            )}
          </span>
        </span>
      </button>
      {up && <span className="xp-sr" aria-live="polite">New grade: {label}</span>}
      {open && (
        <div className="xp-panel" role="dialog" aria-label="Your grade and XP">
          <div className="xp-panel-head">
            <Emblem grade={grade} size={44} />
            <div>
              <strong>{label}</strong>
              <span>{n(xp)} XP · {nextText}</span>
            </div>
          </div>
          <ol className="xp-ladder">
            {steps.flatMap((s, i) => {
              const after = steps[i + 1];
              const state = RANK[s.grade] < RANK[grade] ? 'done' : s.grade === grade ? 'now' : 'todo';
              const row = (
                <li key={s.grade} className={`is-${state}`}>
                  <Emblem grade={s.grade} size={26} />
                  <span>{s.label}</span>
                  <small>{state === 'now' ? 'You are here' : s.grade === 'master' ? `${n(s.at)} XP or named` : `${n(s.at)} XP`}</small>
                </li>
              );
              // Le cadeau à sa place dans l'échelle, entre les deux grades qui l'entourent.
              const giftHere = giftAt >= s.at && (!after || giftAt < after.at);
              if (!giftHere) return [row];
              return [row, (
                <li key="gift" className={`xp-gift-row is-${gift}`}>
                  <span className="xp-gift-ic"><GiftIcon size={13} /></span>
                  <span>{short} welcome gift</span>
                  {gift === 'ready' ? (
                    <form action={claimGiftAction}><button className="btn btn-green btn-sm" type="submit" disabled={preview}>Add to balance</button></form>
                  ) : (
                    <small>{gift === 'claimed' ? 'In your balance' : `${n(giftAt)} XP`}</small>
                  )}
                </li>
              )];
            })}
          </ol>
          <div className="xp-earn">
            <span className="xp-earn-title">How to earn XP</span>
            {lines.map((l) => (
              <div key={l.label} className="xp-earn-row">
                <span>{l.label}</span>
                <b>+{n(l.each)}</b>
                {l.count > 0 && <small>You: {n(l.count)} · {n(l.count * l.each)} XP</small>}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
