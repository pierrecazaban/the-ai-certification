// Illustration LinkedIn des pages de connexion (29/11, maquette de Pierre) : page plein écran de l'espace ambassadeur,
// page du lien d'une ambassadrice et écran « Sur place » (03/12). Sans état : utilisable côté serveur comme côté navigateur.
export function Orbit() {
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
