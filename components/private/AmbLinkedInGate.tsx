import { linkedInGate } from '@/lib/prospection';
import AmbLinkedInConnect from '@/components/private/AmbLinkedInConnect';
import { Orbit } from '@/components/private/LinkedInOrbit';

// Page plein écran LinkedIn (26/11, demande de Pierre) : elle s'ouvre chaque fois que l'ambassadeur arrive dans son
// espace tant que son LinkedIn ne prospecte pas (lib/prospection.ts linkedInGate).
// « Not now » mène à l'espace pour cette visite seulement (?ensuite=1) : la page revient à la visite suivante.
// L'admin la voit dans sa vue ambassadeur dans les mêmes cas, pour son propre compte, bouton actif (02/12 : plus d'aperçu).
// 29/11 : refaite d'après la maquette de Pierre (illustration LinkedIn, texte centré, bouton doré avec le logo). La phrase
// sous le titre dit ce que fait la connexion (l'appui vaut accord) : le compte prospecte d'AUTRES écoles, celles qui n'ont
// pas encore d'ambassadeur (lib/prospection.ts), jamais la sienne (Pierre : « on a besoin que les gens ramènent d'autres écoles »).

export default async function AmbLinkedInGate({ userId }: { userId: string }) {
  const p = await linkedInGate(userId);
  if (!p) return null;
  const status = p.account?.status ?? 'none';
  // « Me reconnecter » seulement pour un compte déjà connecté puis mis en pause. Un compte jamais connecté (« connecting » :
  // bouton appuyé sans aller au bout) garde les trois choix, création de compte comprise (03/12, Pierre : « quand quelqu'un
  // ajoute un nouveau compte LinkedIn »).
  const resume = status === 'paused';
  const skip = '?ensuite=1';
  return (
    <main id="main" className="lk-gate" lang="fr">
      <div className="container lk-gate-box" id="linkedin">
        <Orbit />
        <h1>Trouve de nouveaux étudiants avec&nbsp;LinkedIn</h1>
        <p className="lead">Connecte ton compte LinkedIn : il contacte pour toi des étudiants d’autres écoles et fait venir de nouvelles écoles.</p>
        {status === 'paused' && <p className="price-alert" role="status">En pause : {p.account?.reason || 'arrêt de sécurité'}. Reconnecte-toi à LinkedIn pour reprendre.</p>}
        <AmbLinkedInConnect mode={resume ? 'resume' : 'start'} icon fr />
        <p className="lk-gate-skip">
          <a href={skip}>Pas maintenant, aller à mon espace</a>
        </p>
      </div>
    </main>
  );
}
