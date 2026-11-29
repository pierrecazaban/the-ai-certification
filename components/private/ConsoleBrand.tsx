import Link from 'next/link';
import Logo from '@/components/Logo';

// Logo of the private consoles: the white logo and the space’s badge.
// `prefetch={false}` pour l'admin (29/11) : son petit préchargement partiel de /admin gênait le préchargement complet
// des vues (même clé dans le cache de Next) et le clic sur « Admin view » repartait au serveur.
export default function ConsoleBrand({ href, badge, prefetch }: { href: string; badge: string; prefetch?: boolean }) {
  return (
    <Link className="cx-brand" href={href} prefetch={prefetch}>
      <Logo height={34} />
      <span className="cx-badge-space">{badge}</span>
    </Link>
  );
}
