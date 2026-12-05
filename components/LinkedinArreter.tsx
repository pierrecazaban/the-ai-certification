'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { linkedinArreterAction } from '@/lib/linkedinPageActions';

// Page /linkedin (05/12) : arrêter la prospection depuis la page (rien ne part plus en son nom, connexion effacée de Paris).
export default function LinkedinArreter() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const arreter = async () => {
    if (!window.confirm('Arrêter la prospection avec ton compte LinkedIn ? Ta connexion est effacée de notre serveur. Ton compte LinkedIn, lui, reste à toi.')) return;
    setBusy(true);
    try { await linkedinArreterAction(); } finally { setBusy(false); router.refresh(); }
  };
  return (
    <p className="lk-gate-skip">
      <button type="button" className="lk-create-email" onClick={() => void arreter()} disabled={busy}>Arrêter la prospection</button>
    </p>
  );
}
