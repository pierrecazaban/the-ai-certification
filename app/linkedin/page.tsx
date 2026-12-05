import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { Brand } from '@/components/Header';
import { Orbit } from '@/components/private/LinkedInOrbit';
import AmbLinkedInConnect from '@/components/private/AmbLinkedInConnect';
import LinkedinArreter from '@/components/LinkedinArreter';
import { PAGE_COOKIE, pageEtat } from '@/lib/ambLinks';
import { linkedinInfoAction, linkedinOuvrirAction } from '@/lib/linkedinPageActions';
import '@/components/private/LinkedInLive.css';
import '@/components/LienLinkedIn.css';

// Page publique /linkedin (05/12, demande de Pierre) : connecter seulement son LinkedIn à la prospection, sans compte sur
// le site ni boîte mail d'école (Smart Mail). Même page que celle de l'espace ambassadeur (AmbLinkedInGate : illustration,
// titre, « Connect my LinkedIn », « Créer un compte avec Google »), à sa demande, avec l'en-tête du site au-dessus.
// Logique : lib/ambLinks.ts (pageEtat, pageOuvrir, pageArreter) ; la personne est reconnue par un cookie de son navigateur.
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Connecte ton LinkedIn · The AI Certification', robots: { index: false, follow: false } };

export default async function Page() {
  const e = await pageEtat((await cookies()).get(PAGE_COOKIE)?.value);
  const actif = e.statut === 'active';

  return (
    <div lang="fr">
      <header className="site-header">
        <nav className="container nav" aria-label="Main"><Brand /></nav>
      </header>
      <main id="main" className="lk-gate">
        <div className="container lk-gate-box" id="linkedin">
          <Orbit />
          {actif ? (
            <>
              <h1>Ton LinkedIn est connecté{e.nom ? `, ${e.nom.split(' ')[0]}` : ''}</h1>
              <p className="lead">Il contacte pour toi des étudiants d’autres écoles, doucement au début. Tu n’as plus rien à faire.</p>
              {e.linkedin && <p><a className="btn btn-ghost lk-create-btn" href={e.linkedin} target="_blank" rel="noopener noreferrer">Voir mon profil LinkedIn</a></p>}
              <LinkedinArreter />
            </>
          ) : e.statut === 'stop_requested' ? (
            <>
              <h1>Arrêt en cours</h1>
              <p className="lead">Ta connexion LinkedIn est en train d’être effacée de notre serveur. Ton compte LinkedIn, lui, reste à toi.</p>
            </>
          ) : (
            <>
              <h1>Trouve de nouveaux étudiants avec&nbsp;LinkedIn</h1>
              <p className="lead">Connecte ton compte LinkedIn : il contacte pour toi des étudiants d’autres écoles et fait venir de nouvelles écoles.</p>
              {e.statut === 'paused' && <p className="price-alert" role="status">En pause : {e.raison || 'arrêt de sécurité'}. Reconnecte-toi à LinkedIn pour reprendre.</p>}
              <AmbLinkedInConnect mode={e.statut === 'paused' && e.dejaReliee ? 'resume' : 'start'} icon fr
                ouvrirAction={linkedinOuvrirAction} infoAction={linkedinInfoAction} />
              {/* Pas de compte ambassadeur ni de conditions signées : ce que vaut l'appui, en une ligne. */}
              <p className="lkl-accord">
                En continuant, tu acceptes que ton compte LinkedIn serve à la prospection de The AI Certification : il invite et
                contacte en ton nom des étudiants d’autres écoles, doucement au début. Tu peux tout arrêter à tout moment depuis cette page.
              </p>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
