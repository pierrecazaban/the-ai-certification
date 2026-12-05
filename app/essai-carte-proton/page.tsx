'use client';
// PAGE D'ESSAI TEMPORAIRE (05/12) : rendu de la carte (école dans l'annuaire). À supprimer avant toute mise en ligne.
import AmbCarte from '@/components/private/AmbCarte';
import '@/components/private/AmbLinks.css';

export default function Page() {
  const l = { id: 'essai', rang: 7, libelle: 'n°7', nomGoogle: '', ecole: 'EDHEC', ville: '', diplome: 'Master in Management, 2024 → 2026', titre: 'Étudiante en Master in Management à l’EDHEC', etat: 'a_venir', passee: false, courante: true, connecteeLe: null, linkedin: '', raison: '', debut: 2024, fin: 2026 } as never;
  return <main style={{ maxWidth: 640, margin: '40px auto', padding: 20 }}><AmbCarte courante={l} restePassees={0} relire={async () => {}} /></main>;
}
