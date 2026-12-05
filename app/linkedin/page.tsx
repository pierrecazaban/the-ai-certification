import type { Metadata } from 'next';
import { Brand } from '@/components/Header';
import LinkedinConnexion from '@/components/LinkedinConnexion';
import '@/components/private/LinkedInLive.css';

// Page publique /linkedin (05/12, demande de Pierre) : connecter seulement son LinkedIn à la prospection, sans compte sur
// le site ni boîte mail d'école (Smart Mail). Même page que celle de l'espace ambassadeur (AmbLinkedInGate), à sa demande,
// avec l'en-tête du site au-dessus ; une coche une fois connectée. Toujours la même page : rien n'est lu du navigateur ici
// (un rechargement repropose de connecter un LinkedIn). Logique : lib/ambLinks.ts (pageOuvrir).
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Connecte ton LinkedIn · The AI Certification', robots: { index: false, follow: false } };

// ?compte=amb-… (05/12) : reconnexion d'un compte précis par Pierre, depuis sa session d'admin (voir linkedinOuvrirAction).
export default async function Page({ searchParams }: { searchParams: Promise<{ compte?: string | string[] }> }) {
  const { compte } = await searchParams;
  return (
    <div lang="fr">
      <header className="site-header">
        <nav className="container nav" aria-label="Main"><Brand /></nav>
      </header>
      <main id="main" className="lk-gate">
        <div className="container lk-gate-box" id="linkedin">
          <LinkedinConnexion compte={typeof compte === 'string' ? compte : undefined} />
        </div>
      </main>
    </div>
  );
}
