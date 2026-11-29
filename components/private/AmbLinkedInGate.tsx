import { linkedInGate } from '@/lib/prospection';
import { sql } from '@/lib/db';
import AmbLinkedInConnect from '@/components/private/AmbLinkedInConnect';

// Page plein écran LinkedIn (26/11, demande de Pierre) : elle s'ouvre chaque fois que l'ambassadeur arrive dans son
// espace tant que son LinkedIn ne prospecte pas (lib/prospection.ts linkedInGate).
// « Not now » mène à l'espace pour cette visite seulement (?ensuite=1) : la page revient à la visite suivante.
// `preview` : l'admin la voit telle quelle en arrivant sur la vue ambassadeur, bouton de connexion inactif ; « Not now »
// le mène à la vue habituelle (en gardant l'ambassadeur choisi avec ?voir=).
// 29/11 : refaite d'après la maquette de Pierre (illustration LinkedIn, texte centré, bouton doré avec le logo). La phrase
// sous le titre dit ce que fait la connexion (l'appui vaut accord) et nomme l'école de l'ambassadeur quand on la connaît.

// L'école : celle qu'il a prise dans son espace, sinon celle du domaine de son adresse.
async function schoolOf(userId: string) {
  const [r] = await sql(
    `select coalesce(
       (select coalesce(nullif(un.short_name, ''), un.name) from school_claims c join universities un on un.id = c.university_id
         where c.user_id = u.id order by c.claimed_at limit 1),
       (select coalesce(nullif(un.short_name, ''), un.name) from universities un
         where un.active and lower(split_part(u.email, '@', 2)) = any(un.email_domains) limit 1)
     ) as school
     from users u where u.id::text = $1`,
    [userId],
  );
  return r?.school ? String(r.school) : '';
}

function Orbit() {
  return (
    <svg className="lk-gate-art" viewBox="0 0 500 240" aria-hidden="true" focusable="false">
      <ellipse cx="248" cy="136" rx="246" ry="62" transform="rotate(-15 248 136)" fill="none" stroke="#C9D6F0" strokeWidth="2.5" />
      <ellipse cx="248" cy="136" rx="226" ry="50" transform="rotate(-15 248 136)" fill="none" stroke="#DFE7F7" strokeWidth="1.5" />
      <path d="M108 60 L138 80 M148 28 L160 60" stroke="#F5B82E" strokeWidth="7" strokeLinecap="round" />
      <g transform="translate(182 58)">
        <rect width="128" height="128" rx="20" fill="#0A66C2" />
        <path
          transform="translate(6 6) scale(4.83)"
          fill="#fff"
          d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452z"
        />
      </g>
      {[[58, 152], [386, 38], [428, 204]].map(([x, y]) => (
        <g key={`${x}-${y}`} transform={`translate(${x} ${y})`}>
          <circle r="32" fill="#DBE5F7" stroke="#fff" strokeWidth="3" />
          <circle cy="-8" r="9" fill="#17274C" />
          <path d="M-16 15 a16 13 0 0 1 32 0 z" fill="#17274C" />
        </g>
      ))}
    </svg>
  );
}

export default async function AmbLinkedInGate({ userId, preview = false, voir }: { userId: string; preview?: boolean; voir?: string }) {
  const p = await linkedInGate(userId);
  if (!p && !preview) return null;
  const status = p?.account?.status ?? 'none';
  const resume = status === 'connecting' || status === 'paused';
  const skip = `?ensuite=1${preview && voir ? `&voir=${encodeURIComponent(voir)}` : ''}`;
  const school = await schoolOf(userId);
  const students = school ? `other ${school} students` : 'other students from your school';
  return (
    <main id="main" className="lk-gate">
      <div className="container lk-gate-box" id="linkedin">
        <Orbit />
        <h1>Find your fellow students with&nbsp;LinkedIn</h1>
        <p className="lead">Connect your LinkedIn account: it reaches out to {students} for you and grows your network.</p>
        {status === 'paused' && <p className="price-alert" role="status">Paused: {p?.account?.reason || 'safety stop'}. Sign in to LinkedIn again to start again.</p>}
        <AmbLinkedInConnect mode={resume ? 'resume' : 'start'} preview={preview} icon />
        <p className="lk-gate-skip">
          <a href={skip}>Not now, go to my space</a>
        </p>
      </div>
    </main>
  );
}
