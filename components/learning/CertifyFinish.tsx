'use client';

import { useEffect, useRef, useState } from 'react';
import { trustpilotEventAction } from '@/lib/learnActions';

type Texts = { title: string; button: string; copyBtn: string; copied: string; thanks: string };

// Invitation Trustpilot, sous le certificat (10/12, audit juridique). Elle est facultative et identique pour tous les
// certifiés qui ont laissé un avis, quelle que soit leur note. Avant, seuls les 5 étoiles y étaient envoyés et le
// certificat attendait ce clic : trier les avis selon la note est une pratique trompeuse, et Trustpilot l'interdit.
// Compté comme avant : l'écran vu, puis chaque clic sur le bouton (un clic dit que Trustpilot a été ouvert, pas qu'un
// avis y a été déposé). Après le premier clic, l'invitation ne revient plus (tp_clicked_at).
export default function CertifyFinish({ t, domain, comment, program }: { t: Texts; domain: string; comment: string; program: string }) {
  const [clicked, setClicked] = useState(false);
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const url = `https://www.trustpilot.com/evaluate/${domain}`;
  const hasComment = comment.trim().length > 0;
  const preview = comment.trim().length > 110 ? comment.trim().slice(0, 110).replace(/\s+\S*$/, '') + '…' : comment.trim();
  useEffect(() => () => { if (copyTimer.current) clearTimeout(copyTimer.current); }, []);
  const note = (event: 'shown' | 'click') => {
    const fd = new FormData();
    fd.set('program', program);
    fd.set('event', event);
    return trustpilotEventAction(fd).catch(() => {});
  };
  const seen = useRef(false);
  useEffect(() => {
    if (seen.current) return;
    seen.current = true;
    note('shown');
  });
  const onGo = () => {
    note('click');
    setClicked(true);
    if (hasComment) {
      navigator.clipboard?.writeText(comment).then(() => {
        setCopied(true);
        if (copyTimer.current) clearTimeout(copyTimer.current);
        copyTimer.current = setTimeout(() => setCopied(false), 4000);
      }).catch(() => {});
    }
  };
  return (
    <section className="tp-card">
      <img className="tp-dog" src="/assets/trustpilot-dog.png" alt="" width={130} height={142} />
      <h2>{t.title}</h2>
      {hasComment && (
        <blockquote className="tp-quote">
          <span className="tp-quote-mark" aria-hidden="true">&ldquo;</span>
          {preview}
        </blockquote>
      )}
      <a className="tp-btn" href={url} target="_blank" rel="noreferrer" onClick={onGo}>
        {hasComment ? t.copyBtn : t.button}
      </a>
      {copied && <p className="tp-copied" role="status">✓ {t.copied}</p>}
      {clicked && !copied && <p className="tp-copied" role="status">{t.thanks}</p>}
    </section>
  );
}
