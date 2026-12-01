// Logo d'une école (29/11), partagé par la conversion et le calendrier des envois. `s.key` = id de l'école.
// Logos des écoles (29/11, fournis par lui) : public/ecoles/<nom>.png (128 px, carrés), par id d'école de la conversion.
// Ils remplacent la lettre A à E sur chaque ligne ; la note reste dans la tuile du taux global et le barème.
const LOGO: Record<string, string> = {
  '798eec0b-ef1d-41dc-98bb-872dbe857c1c': 'bsb', '826a2869-d10b-49e0-a6fa-1a525f42523d': 'neoma',
  'cc5a68c4-d50c-4fc5-805b-76788601b320': 'skema', '5490c8e0-9271-419e-820c-e67d5d751220': 'ieseg',
  '7a6a5b54-32c3-4d88-bd1d-160b155e20a9': 'essec', 'd5f25c47-3b8e-491a-b721-3ba5a2a72523': 'ece',
  'f308addc-3aa5-4713-93f9-a628716aba1d': 'mbs', 'b83534ff-eeb8-4a97-b728-8616de8cfe17': 'mcgill',
  'f954d4d8-574a-473d-8169-6630b38427b1': 'ipsa', '34839d62-d3f4-4fe1-8319-4d2d126b570a': 'escp',
  '707f203c-6246-4b77-96ea-fa8876dcad39': 'sdsu', 'ec9d0ebf-c205-4d16-8471-7532a0dd902f': 'ynov',
  // 29/11 : Southwestern College (SWCCD, États-Unis), EDHEC, ICN.
  '5b02d9cc-458f-49e4-8fbd-bee5239c291e': 'swc', 'domaine:swccd.edu': 'swc',
  '94c51031-69d5-43e5-aad0-20ec89e239b0': 'edhec', '57c58a5b-4305-4ab0-a9d0-b17c1ca3332a': 'icn',
  // 29/11 : Dauphine (Paris Dauphine-PSL), KU Leuven, Rennes School of Business.
  '96576cd0-3728-56f5-a38f-51e42925320a': 'dauphine', '638fc07e-7a5d-5381-888c-e70e40244217': 'kuleuven',
  'ae122cd8-24c7-4d4c-827c-af35ec0abdeb': 'rsb',
  // 01/12 : ISEG (ses comptes iseg.fr sont rattachés par DOMAIN_SCHOOL de lib/conversion.ts), Aix-Marseille Université.
  '12962f72-735d-401f-a72f-cf2507683cb9': 'iseg', 'a2fda746-601f-5c8e-bcd5-4e633490dca6': 'amu',
};

/** Le logo de l'école ; sans logo, son initiale sur une vignette grise. */
export function SchoolLogo({ s, size = 32 }: { s: { key: string; name: string }; size?: number }) {
  const file = LOGO[s.key];
  const big = size !== 32 ? { width: size, height: size, fontSize: Math.round(size * 0.4) } : undefined; // podiums (29/11)
  // eslint-disable-next-line @next/next/no-img-element
  if (file) return <img className="cv-logo" src={`/ecoles/${file}.png`} alt="" width={size} height={size} style={big} loading="lazy" decoding="async" />;
  return <span className="cv-logo cv-logo-none" style={big} aria-hidden="true">{(s.name.match(/[A-Za-zÀ-ÿ0-9]/)?.[0] ?? '?').toUpperCase()}</span>;
}
