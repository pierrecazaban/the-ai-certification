'use client';

import { useEffect, useState } from 'react';
import { useInviteUrl } from '@/components/private/useInviteUrl';

// Cadeau de bienvenue (29/11) : le message à partager et la fenêtre montrée à l'arrivée (une fois par session du navigateur).

export function GiftInvite({ inviteUrl: firstUrl }: { inviteUrl: string }) {
  const [copied, setCopied] = useState(false);
  // Lien du jour (01/12) : il change chaque jour, celui d'hier ne marche plus ; le message le dit à la personne invitée.
  // Plus de code d'accès affiché ni recopié (03/12, à sa demande) : le lien du jour l'emmène tout seul dans Smart Mail.
  const inviteUrl = useInviteUrl(firstUrl);
  const message = `Hi! Become an ambassador of The AI Certification for your school: ${inviteUrl} (link valid today only)\nChoose “my school email”, program your e-mails, then open your Dashboard.`;
  async function copy() {
    try { await navigator.clipboard.writeText(message); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* the text stays readable */ }
  }
  async function share() {
    try { await navigator.share({ text: message }); } catch { copy(); }
  }
  return (
    <div className="gift-invite">
      <div className="gift-invite-link">
        <code>{inviteUrl}</code>
        <small>Link valid today only: copy a new one each day</small>
      </div>
      <div className="gift-invite-actions">
        <button type="button" className={`btn btn-sm ${copied ? 'btn-ghost' : 'btn-green'}`} onClick={copy}>{copied ? '✓ Copied' : 'Copy the invitation'}</button>
        {typeof navigator !== 'undefined' && 'share' in navigator && <button type="button" className="btn btn-sm btn-ghost" onClick={share}>Share…</button>}
      </div>
    </div>
  );
}

export function GiftPopup({ amount, xp, need }: { amount: string; xp: number; need: number }) {
  // 400 XP (03/12) : une case par tranche de 100 XP ; le bouton mène à « Invite someone » de la pyramide (carte masquée).
  const steps = Math.max(1, Math.round(need / 100));
  const count = Math.min(steps, Math.floor(xp / 100));
  const [open, setOpen] = useState(false);
  useEffect(() => {
    try {
      if (sessionStorage.getItem('tac-gift-seen')) return;
      sessionStorage.setItem('tac-gift-seen', '1');
    } catch { /* private mode: shown anyway */ }
    setOpen(true);
  }, []);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open]);
  if (!open) return null;
  return (
    <div className="gift-pop" onClick={() => setOpen(false)}>
      <div className="gift-pop-card" role="dialog" aria-modal="true" aria-labelledby="gift-pop-title" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="gift-pop-close" aria-label="Close" onClick={() => setOpen(false)}>×</button>
        <img className="gift-pop-hero" src="/cadeau/kai-billets.webp" alt="" width={900} height={1005} />
        <span className="eyebrow">Welcome gift</span>
        <strong id="gift-pop-title" className="gift-pop-amount">{amount}</strong>
        <p>Reach <b>{need} XP</b> to get it: +100 XP for each person you bring, +100 XP for connecting your LinkedIn.</p>
        <div className="gift-steps" aria-label={`${Math.min(xp, need)} of ${need} XP`}>
          {Array.from({ length: steps }, (_, i) => <span key={i} className={i < count ? 'on' : ''} />)}
        </div>
        <a className="btn btn-green" href="#network" onClick={() => setOpen(false)}>Invite people</a>
      </div>
    </div>
  );
}
