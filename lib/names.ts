// Prénoms et noms affichés dans l'admin (29/11) : première lettre de chaque mot en majuscule, aussi après un tiret
// ou une apostrophe (« jean-pierre DUPONT » → « Jean-Pierre Dupont », « o'neil » → « O'Neil »). Un mot tout en
// minuscules ou tout en capitales est remis en minuscules derrière sa majuscule ; une casse mêlée voulue (« McDonald »)
// est gardée. Seulement à l'affichage : rien n'est changé en base.
export function nameCase(value: unknown): string {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[^\s'’-]+/g, (w) => {
      // Casse voulue : une majuscule au début et une autre plus loin après des minuscules (« McDonald ») ; pas « mARIE ».
      const first = w.charAt(0), rest = w.slice(1);
      const mixed = first !== first.toLowerCase() && rest !== rest.toLowerCase() && rest !== rest.toUpperCase();
      const body = mixed ? w : w.toLowerCase();
      return body.charAt(0).toUpperCase() + body.slice(1);
    });
}

/** « Prénom Nom » mis en forme ; vide si les deux le sont. */
export const fullNameOf = (first: unknown, last: unknown) => `${nameCase(first)} ${nameCase(last)}`.trim();
