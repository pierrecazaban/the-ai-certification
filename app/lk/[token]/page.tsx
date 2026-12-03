import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { Brand } from '@/components/Header';
import { Orbit } from '@/components/private/LinkedInOrbit';
import LienLinkedIn from '@/components/LienLinkedIn';
import { pageLien } from '@/lib/ambLinks';
import '@/components/private/LinkedInLive.css';
import '@/components/LienLinkedIn.css';

// Lien LinkedIn d'une ambassadrice (03/12, lib/ambLinks.ts), envoyé par Pierre sur WhatsApp : elle se connecte avec son
// compte Google et son compte LinkedIn est créé et relié à la prospection, profil déjà rempli.
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Ton compte LinkedIn · The AI Certification', robots: { index: false, follow: false } };

type Props = { params: Promise<{ token: string }> };

// L'aperçu que WhatsApp (ou un autre service) fabrique en lisant le lien n'est pas une ouverture par l'ambassadrice.
const APERCU = /whatsapp|facebookexternalhit|facebot|twitterbot|slackbot|telegrambot|discordbot|linkedinbot|skypeuripreview|bot\b|crawl|spider|preview|curl|wget|python|headless/i;

export default async function Page({ params }: Props) {
  const { token } = await params;
  const h = await headers();
  const prefetch = `${h.get('purpose') ?? ''} ${h.get('sec-purpose') ?? ''}`.includes('prefetch');
  const vue = !prefetch && !APERCU.test(h.get('user-agent') ?? '');
  const p = await pageLien(token, vue);

  return (
    <div lang="fr">
      <header className="site-header">
        <nav className="container nav" aria-label="Main"><Brand /></nav>
      </header>
      <main id="main" className="lk-gate lkl">
        <div className="container lk-gate-box">
          <Orbit />
          {!p ? (
            <>
              <h1>Ce lien n’est plus valable</h1>
              <p className="lead">Demande un nouveau lien à la personne qui te l’a envoyé.</p>
            </>
          ) : (
            <>
              <h1>{p.statut === 'active' ? 'Ton compte LinkedIn est prêt' : 'Ton compte LinkedIn en un clic'}</h1>
              {p.statut !== 'active' && (
                <p className="lead">
                  Bonjour ! Connecte-toi avec ton compte Google : ton compte LinkedIn est créé tout de suite, avec ton profil déjà rempli.
                </p>
              )}
              {/* Aucun nom tiré de la liste de Pierre (03/12) : celui de son compte Google, une fois connectée. */}
              <div className="lkl-carte">
                <span className="lkl-initiale lkl-icone" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><circle cx="12" cy="9" r="4" fill="currentColor" /><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" fill="currentColor" /></svg></span>
                <div>
                  {p.nomGoogle && <p className="lkl-nom">{p.nomGoogle}</p>}
                  {p.titre && <p className={p.nomGoogle ? 'lkl-titre' : 'lkl-nom lkl-nom-titre'}>{p.titre}</p>}
                  <p className="lkl-ecole">{[p.ecole, p.diplome].filter(Boolean).join(' · ')}</p>
                </div>
              </div>
              <LienLinkedIn token={token} nomGoogle={p.nomGoogle} statut={p.statut} linkedin={p.linkedin} raison={p.raison} dejaConnectee={p.dejaConnectee} />
              {p.statut !== 'active' && p.statut !== 'stop_requested' && (
                <p className="lkl-accord">
                  Ton mot de passe ne va qu’à Google. En continuant, tu acceptes que ton compte LinkedIn serve à la prospection de
                  The AI Certification : il invite pour toi des étudiants d’autres écoles, doucement au début. Tu peux tout arrêter à
                  tout moment depuis ce lien.
                </p>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
