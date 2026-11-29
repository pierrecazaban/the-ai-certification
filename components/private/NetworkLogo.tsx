// Logos des réseaux à côté des contacts donnés (admin › Prospection, 29/11, logos fournis par lui) : public/reseaux/.
// Instagram, Snapchat, Telegram, Teams, Skype, LinkedIn et la caméra « Visio » sont les siens ; WhatsApp et TikTok
// viennent de Simple Icons (couleurs officielles), téléphone et e-mail sont deux vignettes marine du site.
const LOGOS = {
  instagram: { file: 'instagram.png', label: 'Instagram' },
  snapchat: { file: 'snapchat.svg', label: 'Snapchat' },
  telegram: { file: 'telegram.png', label: 'Telegram' },
  teams: { file: 'teams.png', label: 'Teams' },
  skype: { file: 'skype.png', label: 'Skype' },
  linkedin: { file: 'linkedin.png', label: 'LinkedIn' },
  visio: { file: 'visio.png', label: 'Visio' },
  whatsapp: { file: 'whatsapp.svg', label: 'WhatsApp' },
  tiktok: { file: 'tiktok.svg', label: 'TikTok' },
  phone: { file: 'phone.svg', label: 'Téléphone' },
  email: { file: 'email.svg', label: 'E-mail' },
} as const;
type LogoKey = keyof typeof LOGOS;

// Ce que l'étudiant a écrit, quand le réseau n'est pas rangé (« Autre », contacts d'avant le 26/11) : le premier mot
// reconnu gagne, puis une adresse e-mail, puis un numéro.
const WORDS: [RegExp, LogoKey][] = [
  [/whats\s?app|wa\.me\b|\bwhats\b|\bwsp\b/i, 'whatsapp'],
  [/linkedin/i, 'linkedin'],
  [/skype|\blive:/i, 'skype'],
  [/\bteams\b|teams\.microsoft|teams\.live/i, 'teams'],
  [/telegram|\bt\.me\//i, 'telegram'],
  [/insta(gram)?\b|\big\s*:/i, 'instagram'],
  [/snap(chat)?\b/i, 'snapchat'],
  [/tik\s?tok/i, 'tiktok'],
  [/visio|zoom\.us|\bzoom\b|meet\.google|google\s?meet|facetime|whereby|webex/i, 'visio'],
];
const EMAIL = /[^\s@:]+@[^\s@]+\.[a-z]{2,}/i;
const PHONE = /(?:\+|00)\d[\d\s.\-()]{7,}\d|\b0[1-9](?:[\s.\-]?\d{2}){4}\b/;

/** The logo of a contact: its network when it has one, otherwise guessed from what was written; null when unknown. */
export function logoKey(network: string, value = ''): LogoKey | null {
  const n = network.trim().toLowerCase();
  if (n in LOGOS) return n as LogoKey;
  const v = value.trim();
  if (!v) return null;
  for (const [re, key] of WORDS) if (re.test(v)) return key;
  if (EMAIL.test(v)) return 'email';
  if (PHONE.test(v)) return 'phone';
  return null;
}

/** The label to show in words when there is no logo (or as the logo's tooltip). */
export const logoLabel = (network: string, value = '') => {
  const k = logoKey(network, value);
  return k ? LOGOS[k].label : '';
};

/** 20 px logo of the network, with its name as tooltip and for screen readers; nothing when the network is unknown. */
export function NetworkLogo({ network, value = '', size = 20 }: { network: string; value?: string; size?: number }) {
  const k = logoKey(network, value);
  if (!k) return null;
  const { file, label } = LOGOS[k];
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="nw-logo" src={`/reseaux/${file}`} alt={label} title={label} width={size} height={size} loading="lazy" decoding="async" />;
}
