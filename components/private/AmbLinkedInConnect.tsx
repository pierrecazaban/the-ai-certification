'use client';

import { useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { ambConnectAction, ambCreationInfoAction } from '@/lib/prospectionActions';
import LinkedInLive, { type LinkedInLiveTexts, type ProfilCreation } from '@/components/private/LinkedInLive';

// L'accord de l'ambassadeur puis la vraie page de connexion LinkedIn, affichée en direct depuis le serveur de Paris
// (26/11). Le laissez-passer signé vaut 10 minutes. Une fois connecté, la page se relit : la carte montre le compte actif.
const ERRORS: Record<string, string> = {
  reserved: 'Only ambassadors can connect a LinkedIn account.',
  off: 'Prospection with LinkedIn is paused for now.',
  full: 'All the places of the pilot are taken for now. Try again in a few days.',
  stopping: 'Your previous connection is still being erased. Try again in a minute.',
  key: 'The connection service is not ready. Try again later.',
};

const TEXTS = {
  opening: 'Opening LinkedIn…',
  hint: 'This is the real LinkedIn sign-in page. Type your email, password and code as usual: they go to LinkedIn only.',
  connected: 'Your LinkedIn is connected{nom}. The assistant starts with its next pass.',
  failed: 'The connection did not work. Try again.',
  closed: 'The connection is closed.',
  network: 'The connection to the server was cut.',
  retry: 'Try again',
  cancel: 'Cancel',
  screen: 'LinkedIn sign-in page',
  aides: {
    defi: 'LinkedIn checks that you are not a robot: complete the check on the screen.',
    code: 'LinkedIn sent you a code (email, text or app): type it here.',
    telephone: 'LinkedIn asks for your phone number to send you a code.',
  } as LinkedInLiveTexts['aides'],
};

// La page plein écran est en français (29/11, demande de Pierre : « tout le texte en français à part Connect my LinkedIn »).
const ERRORS_FR: Record<string, string> = {
  reserved: 'Seuls les ambassadeurs peuvent connecter un compte LinkedIn.',
  off: 'La prospection avec LinkedIn est en pause pour le moment.',
  full: 'Toutes les places du pilote sont prises pour le moment. Réessaie dans quelques jours.',
  stopping: 'Ta connexion précédente est encore en train d’être effacée. Réessaie dans une minute.',
  key: 'Le service de connexion n’est pas prêt. Réessaie plus tard.',
  // Page publique /linkedin (05/12).
  ip: 'Toutes les places sont prises pour le moment. Réessaie dans quelques jours.',
  trop: 'Beaucoup de connexions en ce moment. Réessaie dans une heure.',
  deja: 'Ton LinkedIn est déjà connecté.',
};

export const TEXTS_FR = {
  opening: 'Ouverture de LinkedIn…',
  hint: 'C’est la vraie page de connexion LinkedIn. Tape ton e-mail, ton mot de passe et ton code comme d’habitude : ils ne vont qu’à LinkedIn.',
  connected: 'Ton LinkedIn est connecté{nom}. L’assistant commence à son prochain passage.',
  failed: 'La connexion n’a pas marché. Réessaie.',
  closed: 'La connexion est fermée.',
  network: 'La connexion avec le serveur a été coupée.',
  retry: 'Réessayer',
  cancel: 'Annuler',
  screen: 'Page de connexion LinkedIn',
  aides: {
    defi: 'LinkedIn vérifie que tu n’es pas un robot : fais la petite vérification affichée.',
    code: 'LinkedIn t’a envoyé un code (e-mail, SMS ou appli) : tape-le ici.',
    telephone: 'LinkedIn demande ton numéro de téléphone pour t’envoyer un code.',
  } as LinkedInLiveTexts['aides'],
};

// Création d'un compte (02/12, demande de Pierre : « l'ambassadeur peut soit connecter son compte soit créer un compte
// LinkedIn ») : même connexion en direct, mais le serveur ouvre la vraie page d'inscription de LinkedIn et n'enregistre le
// compte qu'à la fin des étapes d'accueil. Le compte est créé depuis l'IP attribuée à l'ambassadeur (un compte = un proxy).
const TEXTS_CREATE = {
  ...TEXTS,
  hint: 'This is the real LinkedIn sign-up page. Create your account with your real name and your email: everything goes to LinkedIn only. Then the server fills in LinkedIn’s welcome steps for you; touch the screen at any time to take over.',
  connected: 'Your LinkedIn account is created and connected{nom}. The assistant starts with its next pass.',
  screen: 'LinkedIn sign-up page',
  aides: {
    ...TEXTS.aides,
    accueil: 'The server fills in LinkedIn’s welcome steps for you. Touch the screen to take over.',
    a_toi: 'Your turn: the server could not fill in this screen. Complete it, then continue.',
    profil: 'The server adds your photo and completes your profile… a few more seconds.',
  },
};
const TEXTS_CREATE_FR = {
  ...TEXTS_FR,
  hint: 'C’est la vraie page d’inscription LinkedIn. Crée ton compte avec ton vrai nom et ton e-mail : tout va directement à LinkedIn. Ensuite, le serveur remplit pour toi les étapes d’accueil de LinkedIn ; touche l’écran à tout moment pour reprendre la main.',
  connected: 'Ton compte LinkedIn est créé et connecté{nom}. L’assistant commence à son prochain passage.',
  screen: 'Page d’inscription LinkedIn',
  aides: {
    ...TEXTS_FR.aides,
    accueil: 'Le serveur remplit les étapes d’accueil de LinkedIn pour toi. Touche l’écran pour reprendre la main.',
    a_toi: 'À toi : le serveur n’a pas pu remplir cet écran. Complète-le, puis continue.',
    profil: 'Le serveur pose ta photo et complète ton profil… encore quelques secondes.',
  },
};
// Avec Google (02/12, demande de Pierre : « plus rapide ») : le serveur appuie lui-même sur « Continuer avec Google » de la
// page d'inscription ; l'ambassadeur arrive sur la fenêtre Google (son téléphone propose son adresse et son mot de passe).
// La session Google est effacée du serveur à la fin de la connexion (server.mjs, oublierGoogle).
const TEXTS_GOOGLE = {
  ...TEXTS_CREATE,
  hint: 'Sign in to your Google account in the Google window (your password goes to Google only). Then the server fills in LinkedIn’s welcome steps for you; touch the screen at any time to take over.',
  screen: 'LinkedIn sign-up with Google',
  aides: { ...TEXTS_CREATE.aides, google: 'Choose your Google account and sign in: your password goes to Google only.' },
};
export const TEXTS_GOOGLE_FR = {
  ...TEXTS_CREATE_FR,
  hint: 'Connecte-toi à ton compte Google dans la fenêtre Google (ton mot de passe ne va qu’à Google). Ensuite, le serveur remplit pour toi les étapes d’accueil de LinkedIn ; touche l’écran à tout moment pour reprendre la main.',
  screen: 'Inscription LinkedIn avec Google',
  aides: {
    ...TEXTS_CREATE_FR.aides,
    google: 'Choisis ton compte Google et connecte-toi : ton mot de passe ne va qu’à Google.',
    google_auto: 'Le serveur te connecte à Google. Si Google te demande de confirmer sur ton téléphone, fais-le.',
  },
};
type Mode = 'connect' | 'email' | 'google';

// Avant de créer un compte (02/12, demande de Pierre : « ça doit lui créer un compte directement » et « un champ d'image de
// profil… tu la mets auto sur le compte ») : un petit formulaire prérempli avec l'école et sa ville. Le serveur de Paris
// s'en sert pour les étapes d'accueil de LinkedIn qui n'ont pas de bouton « Passer » (lieu, « Je suis étudiant »), et pose
// la photo sur le compte. Rien n'est enregistré sur le site : tout part au serveur avec la connexion en direct.
// 03/12 (demande de Pierre : « des champs nécessaires dans le formulaire que tu puisses compléter automatiquement ») : le
// titre et la section « Infos » du profil, préremplis d'après l'école et l'année de fin, posés par le serveur à la fin.
// Le formulaire est gardé dans ce navigateur (MEMOIRE) jusqu'à ce que le compte soit relié : rien à refaire après un échec.
const FORM = {
  title: 'Your LinkedIn profile',
  intro: 'Everything is filled in already: check it and continue. The server fills in LinkedIn’s sign-up steps with it, then completes your profile. You can change everything later on LinkedIn.',
  photo: 'Add my profile photo', photoChange: 'Change the photo', photoHint: 'Recommended: invitations with a photo are accepted far more often.',
  photoBad: 'This photo could not be read. Choose a JPEG or PNG photo.', photoSmall: 'This photo is too small: choose one of at least 300 × 300 pixels.',
  school: 'School', city: 'City', start: 'Start year', end: 'End year (expected)', year: 'Year',
  years: 'The end year must come after the start year.', google: 'Continue with Google', email: 'Continue', back: 'Back',
  headline: 'Profile headline', headlineHint: 'Shown under your name on LinkedIn.',
  about: 'About', aboutHint: 'Your short introduction at the top of your profile. Leave it empty to skip it.',
};
const FORM_FR: typeof FORM = {
  title: 'Ton profil LinkedIn',
  intro: 'Tout est déjà rempli : vérifie et continue. Le serveur s’en sert pour les étapes d’inscription de LinkedIn, puis complète ton profil. Tu pourras tout changer ensuite sur LinkedIn.',
  photo: 'Ajouter ma photo de profil', photoChange: 'Changer la photo', photoHint: 'Recommandée : une invitation avec photo est bien plus souvent acceptée.',
  photoBad: 'Cette photo n’a pas pu être lue. Choisis une photo JPEG ou PNG.', photoSmall: 'Cette photo est trop petite : choisis-en une d’au moins 300 × 300 pixels.',
  school: 'École', city: 'Ville', start: 'Année d’entrée', end: 'Année de fin (prévue)', year: 'Année',
  years: 'L’année de fin doit venir après l’année d’entrée.', google: 'Continuer avec Google', email: 'Continuer', back: 'Retour',
  headline: 'Titre du profil', headlineHint: 'Affiché sous ton nom sur LinkedIn.',
  about: 'Infos', aboutHint: 'Ta courte présentation, en haut de ton profil. Vide : rien n’est ajouté.',
};

/** Titre et « Infos » proposés (sans genre ni ville : l'école et la promotion suffisent, la personne les change à son gré). */
const titreAuto = (fr: boolean, ecole: string, fin: string) => (ecole.trim() ? `${ecole.trim()}${fin ? ` · ${fr ? 'Promo' : 'Class of'} ${fin}` : ''}` : '');
const infosAuto = (fr: boolean, ecole: string, fin: string) => {
  const e = ecole.trim();
  if (!e) return '';
  return fr
    ? `J’étudie à ${e}${fin ? ` (promotion ${fin})` : ''}. Je m’intéresse à l’intelligence artificielle et à ce qu’elle change dans les études et le monde du travail.`
    : `I study at ${e}${fin ? ` (class of ${fin})` : ''}. I am interested in artificial intelligence and how it changes studies and work.`;
};

// Le formulaire gardé dans ce navigateur jusqu'à ce que le compte soit relié, sans la photo (rien de personnel ne reste
// sur un appareil prêté ; dans la même page, « Réessayer » la garde déjà).
const MEMOIRE = 'lk-profil-creation';
type Memoire = { ecole?: string; ville?: string; debut?: string; fin?: string; titre?: string | null; infos?: string | null };
function lireMemoire(): Memoire {
  try {
    const m = JSON.parse(window.localStorage.getItem(MEMOIRE) || '{}') as Record<string, unknown>;
    const texte = (v: unknown) => (typeof v === 'string' ? v : undefined);
    const ouNul = (v: unknown) => (typeof v === 'string' ? v : v === null ? null : undefined);
    return { ecole: texte(m.ecole), ville: texte(m.ville), debut: texte(m.debut), fin: texte(m.fin), titre: ouNul(m.titre), infos: ouNul(m.infos) };
  } catch { return {}; }
}
function ecrireMemoire(m: Memoire) {
  try { window.localStorage.setItem(MEMOIRE, JSON.stringify(m)); } catch { /* navigateur privé */ }
}
export function oublierProfilCreation() {
  try { window.localStorage.removeItem(MEMOIRE); } catch { /* rien */ }
}

/** La photo choisie, recadrée en carré au centre (LinkedIn l'affiche dans un rond) et réduite : environ 100 à 200 Ko. */
export async function reduirePhoto(fichier: File): Promise<string | 'petite'> {
  const url = URL.createObjectURL(fichier);
  try {
    const img = await new Promise<HTMLImageElement>((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = url; });
    const cote = Math.min(img.naturalWidth, img.naturalHeight);
    if (cote < 300) return 'petite';
    const taille = Math.min(cote, 800);
    const c = document.createElement('canvas');
    c.width = taille; c.height = taille;
    const ctx = c.getContext('2d');
    if (!ctx) throw new Error('canvas');
    ctx.drawImage(img, (img.naturalWidth - cote) / 2, (img.naturalHeight - cote) / 2, cote, cote, 0, 0, taille, taille);
    return c.toDataURL('image/jpeg', 0.88);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function ProfilForm({ mode, fr, ecoles, busy, onSubmit, onBack }: {
  mode: 'google' | 'email'; fr: boolean; ecoles: { nom: string; ville: string }[]; busy: boolean;
  onSubmit: (p: ProfilCreation) => void; onBack: () => void;
}) {
  const T = fr ? FORM_FR : FORM;
  const an = new Date().getFullYear();
  const [memoire] = useState(lireMemoire);
  const [ecole, setEcole] = useState(memoire.ecole ?? ecoles[0]?.nom ?? '');
  const [ville, setVille] = useState(memoire.ville ?? ecoles[0]?.ville ?? '');
  const [debut, setDebut] = useState(memoire.debut ?? '');
  const [fin, setFin] = useState(memoire.fin ?? '');
  const [photo, setPhoto] = useState('');
  // null : le texte proposé, qui suit l'école et l'année de fin ; sinon ce que la personne a écrit (vide compris).
  const [titreSaisi, setTitreSaisi] = useState<string | null>(memoire.titre ?? null);
  const [infosSaisies, setInfosSaisies] = useState<string | null>(memoire.infos ?? null);
  const [erreur, setErreur] = useState('');
  const titre = titreSaisi ?? titreAuto(fr, ecole, fin);
  const infos = infosSaisies ?? infosAuto(fr, ecole, fin);

  const choisirEcole = (v: string) => {
    setEcole(v);
    const e = ecoles.find((x) => x.nom === v);
    if (e && (!ville || ecoles.some((x) => x.ville === ville))) setVille(e.ville);
  };
  const choisirPhoto = async (ev: ChangeEvent<HTMLInputElement>) => {
    const f = ev.target.files?.[0];
    ev.target.value = '';
    if (!f) return;
    setErreur('');
    try {
      const r = await reduirePhoto(f);
      if (r === 'petite') setErreur(T.photoSmall);
      else setPhoto(r);
    } catch {
      setErreur(T.photoBad);
    }
  };
  const envoyer = (ev: FormEvent) => {
    ev.preventDefault();
    if (Number(fin) < Number(debut)) { setErreur(T.years); return; }
    ecrireMemoire({ ecole, ville, debut, fin, titre: titreSaisi, infos: infosSaisies });
    const t = titre.replace(/\s+/g, ' ').trim().slice(0, 220);
    const i = infos.trim().slice(0, 2600);
    onSubmit({ ecole: ecole.trim(), ville: ville.trim(), debut: Number(debut), fin: Number(fin), ...(photo ? { photo } : {}), ...(t ? { titre: t } : {}), ...(i ? { infos: i } : {}) });
  };
  const annees = (de: number, a: number) => Array.from({ length: a - de + 1 }, (_, i) => a - i);

  return (
    <form className="lk-profil" onSubmit={envoyer}>
      <h2 className="lk-profil-title">{T.title}</h2>
      {/* Sans école connue (page /linkedin, 05/12) : les champs sont vides, pas de « Tout est déjà rempli ». */}
      <p className="lk-profil-intro">{ecoles.length ? T.intro : T.intro.replace(/^[^.]*?:[^.]*\.\s*/, '')}</p>
      <label className="lk-photo">
        <span className="lk-photo-rond" aria-hidden="true">
          {photo ? <img src={photo} alt="" /> : (
            <svg viewBox="0 0 24 24" focusable="false"><circle cx="12" cy="9" r="4" fill="currentColor" /><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" fill="currentColor" /></svg>
          )}
        </span>
        <span className="lk-photo-texte">
          <span className="lk-photo-btn">{photo ? T.photoChange : T.photo}</span>
          <span className="lk-photo-hint">{T.photoHint}</span>
        </span>
        <input type="file" accept="image/jpeg,image/png,image/heic,image/heif,image/webp" onChange={choisirPhoto} className="lk-photo-input" />
      </label>
      <label className="lk-champ">
        <span>{T.school}</span>
        <input value={ecole} onChange={(e) => choisirEcole(e.target.value)} list="lk-ecoles" required maxLength={150} autoComplete="off" />
        <datalist id="lk-ecoles">{ecoles.map((e) => <option key={e.nom} value={e.nom} />)}</datalist>
      </label>
      <label className="lk-champ">
        <span>{T.city}</span>
        <input value={ville} onChange={(e) => setVille(e.target.value)} required maxLength={80} autoComplete="address-level2" />
      </label>
      <div className="lk-annees">
        <label className="lk-champ">
          <span>{T.start}</span>
          <select value={debut} onChange={(e) => setDebut(e.target.value)} required>
            <option value="">{T.year}</option>
            {annees(an - 8, an).map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
        <label className="lk-champ">
          <span>{T.end}</span>
          <select value={fin} onChange={(e) => setFin(e.target.value)} required>
            <option value="">{T.year}</option>
            {annees(an - 1, an + 6).map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
      </div>
      <label className="lk-champ">
        <span>{T.headline}</span>
        <input value={titre} onChange={(e) => setTitreSaisi(e.target.value)} maxLength={220} autoComplete="off" />
        <span className="lk-champ-hint">{T.headlineHint}</span>
      </label>
      <label className="lk-champ">
        <span>{T.about}</span>
        <textarea value={infos} onChange={(e) => setInfosSaisies(e.target.value)} maxLength={2600} rows={4} />
        <span className="lk-champ-hint">{T.aboutHint}</span>
      </label>
      {erreur && <p className="help" role="alert">{erreur}</p>}
      <div className="lk-profil-btns">
        <button type="submit" className={mode === 'google' ? 'btn btn-ghost lk-create-btn' : 'btn btn-green'} disabled={busy}>
          {mode === 'google' && <GoogleLogo />}
          {busy ? (fr ? 'Ouverture…' : 'Opening…') : mode === 'google' ? T.google : T.email}
        </button>
        <button type="button" className="lk-create-email" onClick={onBack} disabled={busy}>{T.back}</button>
      </div>
    </form>
  );
}

export function GoogleLogo() {
  return (
    <svg className="lk-g-logo" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

// Un seul bouton (26/11, demande de Pierre : plus de case à cocher) : l'appui vaut accord, il est daté sur le site
// (consent_at) et ouvre tout de suite la connexion LinkedIn. L'admin s'en sert comme un ambassadeur (02/12 : plus d'aperçu).
// `icon` (page plein écran, 29/11) : le logo LinkedIn dans le bouton, comme sur la maquette de Pierre. `fr` : textes en
// français, sauf « Connect my LinkedIn ».
// Page publique /linkedin (05/12) : même bouton et même connexion en direct, mais sans compte sur le site. `ouvrirAction`
// et `infoAction` remplacent alors les actions de l'ambassadeur (lib/linkedinPageActions.ts) ; la photo reste ici.
// `creation={false}` : pas de « Créer un compte avec Google ». `onConnected` : la page montre elle-même la réussite (une
// coche), au lieu de se relire ; la fenêtre en direct n'écrit alors rien à la fin.
type Ouvrir = (m: Mode, profil?: Omit<ProfilCreation, 'photo'> | null) => Promise<{ ok: true; token: string; url: string } | { ok: false; error: string }>;

export default function AmbLinkedInConnect({ mode, icon = false, fr = false, ouvrirAction, infoAction, creation = true, onConnected }: {
  mode: 'start' | 'resume'; icon?: boolean; fr?: boolean; ouvrirAction?: Ouvrir; infoAction?: () => Promise<{ ecoles: { nom: string; ville: string }[] }>;
  creation?: boolean; onConnected?: (nom: string) => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<'' | Mode>('');
  const [error, setError] = useState('');
  const [pass, setPass] = useState<{ token: string; url: string; mode: Mode; profil?: ProfilCreation } | null>(null);
  const [form, setForm] = useState<'google' | 'email' | null>(null);
  const [ecoles, setEcoles] = useState<{ nom: string; ville: string }[] | null>(null);

  // Créer un compte : d'abord le petit formulaire (écoles de l'ambassadeur lues une fois).
  const ouvrirFormulaire = async (m: 'google' | 'email') => {
    setError('');
    if (ecoles === null) {
      setBusy(m);
      try { setEcoles((await (infoAction ?? ambCreationInfoAction)()).ecoles); } catch { setEcoles([]); }
      setBusy('');
    }
    setForm(m);
  };

  const start = async (m: Mode = 'connect', profil?: ProfilCreation) => {
    setError('');
    setBusy(m);
    try {
      const sansPhoto = profil ? (({ photo: _photo, ...p }) => p)(profil) : null;
      const r = ouvrirAction ? await ouvrirAction(m, sansPhoto) : await ambConnectAction(true);
      if (r.ok) { setPass({ token: r.token, url: r.url, mode: m, profil }); setForm(null); }
      else setError((fr ? ERRORS_FR : ERRORS)[r.error] ?? (fr ? 'Un problème est survenu. Réessaie.' : 'Something went wrong. Try again.'));
    } catch {
      setError(fr ? 'Un problème est survenu. Réessaie.' : 'Something went wrong. Try again.');
    } finally {
      setBusy('');
    }
  };

  if (pass) {
    const textes = pass.mode === 'google' ? (fr ? TEXTS_GOOGLE_FR : TEXTS_GOOGLE) : pass.mode === 'email' ? (fr ? TEXTS_CREATE_FR : TEXTS_CREATE) : fr ? TEXTS_FR : TEXTS;
    return (
      <LinkedInLive
        wsUrl={pass.url}
        token={pass.token}
        texts={onConnected ? { ...textes, connected: '' } : textes}
        creation={pass.mode !== 'connect'}
        google={pass.mode === 'google'}
        profil={pass.mode !== 'connect' ? pass.profil : undefined}
        onConnected={(nom) => { oublierProfilCreation(); if (onConnected) onConnected(nom); else router.refresh(); }}
        // A pass opens only once: “Try again” asks the site for a new one (same choice and same profile info).
        onRetry={() => { const { mode: m, profil } = pass; setPass(null); void start(m, profil); }}
      />
    );
  }
  if (form) {
    return (
      <div className="lk-start">
        <ProfilForm mode={form} fr={fr} ecoles={ecoles ?? []} busy={!!busy} onSubmit={(p) => void start(form, p)} onBack={() => { setForm(null); setError(''); }} />
        {error && <p className="help" role="alert">{error}</p>}
      </div>
    );
  }
  return (
    <div className="lk-start">
      <div className="lk-start-btns">
        <button type="button" className={icon ? 'btn btn-green lk-gate-btn' : 'btn btn-green'} disabled={!!busy} onClick={() => start('connect')}>
          {icon && (
            <svg className="lk-btn-logo" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <rect width="24" height="24" rx="4" fill="currentColor" />
              <path fill="#FFB626" d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452z" />
            </svg>
          )}
          {busy === 'connect' ? (fr ? 'Ouverture…' : 'Opening…') : mode === 'start' ? 'Connect my LinkedIn' : fr ? 'Me reconnecter à LinkedIn' : 'Sign in to LinkedIn again'}
        </button>
        {mode === 'start' && creation && (
          <button type="button" className="btn btn-ghost lk-create-btn" disabled={!!busy} onClick={() => void ouvrirFormulaire('google')}>
            <GoogleLogo />
            {busy === 'google' ? (fr ? 'Ouverture…' : 'Opening…') : fr ? 'Créer un compte avec Google' : 'Create an account with Google'}
          </button>
        )}
        {/* Plus de « Créer un compte avec une adresse e-mail » (03/12, demande de Pierre) : connexion ou création avec Google. */}
      </div>
      {error && <p className="help" role="alert">{error}</p>}
    </div>
  );
}
