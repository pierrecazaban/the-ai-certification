'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

// Carte d'un jour du calendrier (29/11) : Échap la ferme, comme un clic sur le fond. Le reste est dessiné sur le serveur.
export default function ModalEscape({ close }: { close: string }) {
  const router = useRouter();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') router.replace(close, { scroll: false }); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close, router]);
  return null;
}
