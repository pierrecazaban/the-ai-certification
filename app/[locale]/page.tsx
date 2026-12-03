import type { Metadata } from 'next';
import { cache } from 'react';
import { notFound, redirect } from 'next/navigation';
import Landing from '@/components/Landing';
import AdminConsole from '@/components/private/AdminConsole';
import PageSeen from '@/components/private/PageSeen';
import TeamConsole from '@/components/private/TeamConsole';
import JoinPage from '@/components/private/JoinPage';
import { currentUser, type User } from '@/lib/auth';
import { dict } from '@/lib/i18n';
import { LOCALES, localeFromSlug, type Locale } from '@/lib/locales';
import { PRIVATE_SLUGS } from '@/lib/private';
import { EXPIRED_INVITE_PATH, inviteCodeExpired, inviterByCode } from '@/lib/team';

export const dynamic = 'force-dynamic';
// The admin's « Relancer les non-certifiés » button sends for up to 45 s in one request (23/11).
export const maxDuration = 60;

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

type Private =
  | { kind: 'admin'; user: User }
  | { kind: 'team'; user: User }
  | { kind: 'join'; code: string; inviterName: string }
  | { kind: 'expired' }
  | null;

/**
 * What a non-language slug shows: the admin console, the ambassador space, an invite page, or nothing
 * (then a plain 404). The session and the invite lookup run for every such slug, so private and unknown
 * addresses take the same path.
 * Depuis le 01/12 le code d'un lien d'invitation change chaque jour : un lien périmé (jour passé, ancien code fixe)
 * mène aux conditions du programme ambassadeurs.
 * Une seule fois par ouverture (03/12) : le titre de l'onglet et la page la partagent, session et lien lus ensemble.
 */
const privatePage = cache(async (slug: string): Promise<Private> => {
  const [user, inviter] = await Promise.all([currentUser(), inviterByCode(slug)]);
  if (slug === PRIVATE_SLUGS.admin && user?.role === 'admin') return { kind: 'admin', user };
  if (slug === PRIVATE_SLUGS.ambassador && (user?.role === 'ambassador' || user?.role === 'admin')) return { kind: 'team', user };
  if (inviter) return { kind: 'join', code: slug, inviterName: inviter.first_name ?? '' };
  if (await inviteCodeExpired(slug)) return { kind: 'expired' };
  return null;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const slug = (await params).locale;
  const locale = localeFromSlug(slug);
  if (!locale) {
    const page = await privatePage(slug);
    // The admin's ambassador view is where the home-screen app opens (19/11): installable from there too.
    if (page?.kind === 'admin' || (page?.kind === 'team' && page.user.role === 'admin')) {
      // Installable on its own: "Add to Home Screen" opens the admin directly, with the logo.
      return { title: 'AI Cert Admin', robots: { index: false, follow: false }, manifest: '/admin.webmanifest',
               appleWebApp: { title: 'AI Cert Admin', capable: true, statusBarStyle: 'black-translucent' } };
    }
    return page ? { title: 'The AI Certification', robots: { index: false, follow: false } } : {};
  }
  const { meta } = dict(locale);
  return {
    title: meta.title,
    description: meta.description,
    alternates: {
      // (23/11) L'adresse officielle de la page (sans ?lang= ni autre paramètre), et la version par défaut entre les langues.
      canonical: `/${LOCALES[locale].slug}`,
      languages: {
        ...Object.fromEntries((Object.keys(LOCALES) as Locale[]).map((l) => [LOCALES[l].intl, `/${LOCALES[l].slug}`])),
        'x-default': '/school',
      },
    },
  };
}

export default async function LocalePage({ params, searchParams }: Props) {
  const slug = (await params).locale;
  const locale = localeFromSlug(slug);
  if (locale) return <Landing locale={locale} />;

  const page = await privatePage(slug);
  // The admin and ambassador addresses send signed-out visitors to the sign-in page.
  if (!page && (slug === PRIVATE_SLUGS.admin || slug === PRIVATE_SLUGS.ambassador)) redirect(`/login?lang=${slug === PRIVATE_SLUGS.admin ? 'fr' : 'en-us'}`);
  if (!page) notFound();
  if (page.kind === 'expired') redirect(EXPIRED_INVITE_PATH);
  const query = await searchParams;
  // Every admin page opened is written in the journal (/admin › Journal), with what was looked at. Depuis le 29/11 la
  // ligne part de la page affichée (PageSeen) et non de ce rendu : les vues sont préchargées, un préchargement n'est pas
  // une ouverture.
  const seen = ['tab', 'q', 'status', 'id'].filter((k) => query[k]).map((k) => `${k}=${String(query[k]).slice(0, 60)}`).join(' · ');
  if (page.kind === 'admin') {
    return <><PageSeen action="Page admin ouverte" detail={seen || 'tab=apercu'} /><AdminConsole admin={page.user} params={query} /></>;
  }
  if (page.kind === 'team') {
    return <>{page.user.role === 'admin' && <PageSeen action="Vue ambassadeur ouverte" detail={seen} />}<TeamConsole user={page.user} params={query} /></>;
  }
  return <JoinPage code={page.code} inviterName={page.inviterName} params={query} />;
}
