// Navigateur et système d'après la signature du navigateur (29/11). L'ordre compte : Edge, Opera et Samsung contiennent
// aussi « Chrome/ », Chrome contient aussi « Safari/ ». Avant, le premier mot trouvé l'emportait et Edge passait pour Chrome.
const BROWSERS: [RegExp, string][] = [
  [/FBAN|FBAV|FB_IAB/, 'Facebook (appli)'],
  [/Instagram/, 'Instagram (appli)'],
  [/LinkedInApp/, 'LinkedIn (appli)'],
  [/Snapchat/, 'Snapchat (appli)'],
  [/TikTok|musical_ly/i, 'TikTok (appli)'],
  [/Edg(A|iOS)?\//, 'Edge'],
  [/OPR\/|Opera/, 'Opera'],
  [/SamsungBrowser\//, 'Samsung Internet'],
  [/CriOS\//, 'Chrome'],
  [/FxiOS\/|Firefox\//, 'Firefox'],
  [/Chrome\//, 'Chrome'],
  [/Safari\//, 'Safari'],
];

export function browserOf(ua: string) {
  for (const [re, name] of BROWSERS) if (re.test(ua)) return name;
  return '';
}

export function osOf(ua: string) {
  if (/iPhone|iPod/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua)) return 'iPad';
  if (/Android/.test(ua)) return 'Android';
  if (/Windows/.test(ua)) return 'Windows';
  if (/CrOS/.test(ua)) return 'ChromeOS';
  if (/Macintosh|Mac OS X/.test(ua)) return 'Mac';
  if (/Linux/.test(ua)) return 'Linux';
  return '';
}

export const deviceOf = (ua: string) => (/mobile|iphone|android/i.test(ua) ? 'mobile' : 'ordinateur');

/** « Chrome · Windows » : navigateur et système, ce qui distingue deux appareils mieux que le navigateur seul. */
export function browserAndOs(ua: string) {
  const b = browserOf(ua);
  const o = osOf(ua);
  return b && o ? `${b} · ${o}` : b || o;
}
