'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

// Dashboard instantané (03/12) : un bloc servi depuis le dernier calcul gardé (lib/dashCache.ts) le dit ici quand ce
// calcul a plus d'une minute. Le serveur le refait déjà en arrière-plan ; quelques secondes plus tard la page va chercher
// les nouveaux chiffres sans se recharger (onglets, défilement et saisie gardés). Une seule demande à la fois pour toute
// la page, trois au plus de suite.
const WAIT_MS = 5000;
const MAX_TRIES = 3;
let pending = false;
let tries = 0;

export default function DashFresh({ stale }: { stale: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!stale) {
      tries = 0;
      return;
    }
    if (pending || tries >= MAX_TRIES) return;
    pending = true;
    tries += 1;
    const timer = setTimeout(() => {
      pending = false;
      router.refresh();
    }, WAIT_MS);
    return () => {
      clearTimeout(timer);
      pending = false;
    };
  }, [stale, router]);
  return null;
}
