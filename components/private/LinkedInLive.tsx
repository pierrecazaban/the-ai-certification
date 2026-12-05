'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChangeEvent as ReactChange, KeyboardEvent as ReactKey, PointerEvent as ReactPointer } from 'react';
import { createPortal } from 'react-dom';
import './LinkedInLive.css';

// Connexion LinkedIn en direct (26/11) : la vraie page de connexion de LinkedIn, ouverte sur le serveur des ambassadeurs
// (prospection.2-25-7-244.sslip.io), s'affiche ici en direct. On touche et on tape comme sur linkedin.com : un clic est
// envoyé à la page, et un vrai champ est posé exactement sur le champ actif de la page (clavier du téléphone, codes à
// chiffres, gestionnaire de mots de passe de l'appareil). Le mot de passe ne passe que vers LinkedIn, jamais vers le site.
// Plein écran (02/12, demande de Pierre : « que la page de connexion du serveur, rien autour, tout l'écran », iPhone et app
// installée) : pendant l'ouverture et la connexion, la page du serveur couvre tout l'écran, à la taille exacte de l'écran,
// sans ligne d'aide, ni cadre, ni bouton. Le retour arrière du navigateur (ou le geste de retour) annule. À la fin
// (connecté, échec, fermé), le calque disparaît et le message s'affiche à sa place habituelle.
// Ordi (03/12, Pierre : « pas responsive sur ordi ») : l'image est toujours ajustée à l'écran, entière et centrée, quelle que
// soit la taille de la page du serveur (fenêtre plus large que 1280, page reprise depuis un autre appareil…).
// Exception (03/12, point 5 du plan validé par Pierre) : une ligne passagère en haut de l'écran aux moments où la personne
// doit agir ou attendre (code de LinkedIn, défi, écran laissé, profil en cours), voir Aide.

export type LinkedInLiveTexts = {
  opening: string; // « Ouverture de LinkedIn… »
  hint: string; // plus affiché depuis le plein écran (02/12)
  connected: string; // « Ton LinkedIn est connecté{nom}. » ({nom} devient « (Prénom Nom) » ou rien)
  failed: string; // message d'échec quand le serveur n'en donne pas
  closed: string; // « La connexion est fermée. »
  network: string; // « La connexion au serveur a été coupée. »
  retry: string; // « Réessayer »
  cancel: string; // « Annuler » (plus affiché depuis le plein écran, 02/12 : le retour arrière annule)
  screen: string; // nom de l'écran pour les lecteurs d'écran : « Page de connexion LinkedIn »
  aides?: Partial<Record<Aide, string>>; // une ligne en haut de l'écran à certains moments (03/12), voir Aide
};

/**
 * Moments signalés par le serveur de Paris (03/12) : vérification de LinkedIn (défi, code, téléphone), fenêtre Google,
 * étapes d'accueil faites par le serveur, écran qu'il laisse à la personne, profil en cours de remplissage.
 */
export type Aide = 'google' | 'google_auto' | 'defi' | 'code' | 'telephone' | 'accueil' | 'a_toi' | 'profil' | 'proton' | 'proton_auto' | 'proton_verif' | 'proton_linkedin' | 'li_auto';
const AIDES: readonly Aide[] = ['google', 'google_auto', 'defi', 'code', 'telephone', 'accueil', 'a_toi', 'profil', 'proton', 'proton_auto', 'proton_verif', 'proton_linkedin', 'li_auto'];
type Onglet = 'proton' | 'linkedin';

/**
 * Infos de création d'un compte (02/12) : le serveur s'en sert pour les étapes d'accueil de LinkedIn (lieu, études, photo),
 * puis (03/12) pour compléter le profil : titre et section « Infos ».
 */
export type ProfilCreation = { ecole: string; ville: string; debut: number; fin: number; photo?: string; titre?: string; infos?: string; accord?: boolean; codePostal?: string };

type Champ = { type: string; auto: string; id: string; x: number; y: number; l: number; h: number; fs: number; pg: number; valeur: string };
type Etat = 'ouverture' | 'ouvert' | 'connecte' | 'echec' | 'ferme' | 'coupure';
type Message =
  | { t: 'image'; d: string; w: number; h: number }
  | { t: 'etat'; etat: 'ouvert' | 'connecte' | 'echec' | 'ferme'; message?: string; nom?: string }
  | { t: 'clavier'; champ: Champ | null }
  | { t: 'aide'; cle: Aide | null }
  | { t: 'onglet'; ou: Onglet }
  | { t: 'proton'; adresse: string; pret: boolean };

const borne = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

function lire(brut: unknown): Message | null {
  if (typeof brut !== 'string') return null;
  let m: unknown;
  try { m = JSON.parse(brut); } catch { return null; }
  if (!m || typeof m !== 'object') return null;
  const o = m as Record<string, unknown>;
  if (o.t === 'image' && typeof o.d === 'string' && typeof o.w === 'number' && typeof o.h === 'number') return { t: 'image', d: o.d, w: o.w, h: o.h };
  if (o.t === 'etat' && (o.etat === 'ouvert' || o.etat === 'connecte' || o.etat === 'echec' || o.etat === 'ferme')) {
    return { t: 'etat', etat: o.etat, message: typeof o.message === 'string' ? o.message : undefined, nom: typeof o.nom === 'string' ? o.nom : undefined };
  }
  if (o.t === 'clavier') {
    const c = o.champ as Record<string, unknown> | null;
    if (c === null) return { t: 'clavier', champ: null };
    if (c && typeof c === 'object' && typeof c.id === 'string' && ['x', 'y', 'l', 'h', 'fs', 'pg'].every((k) => typeof c[k] === 'number')) {
      return { t: 'clavier', champ: { type: String(c.type ?? 'text'), auto: String(c.auto ?? ''), id: c.id, x: c.x as number, y: c.y as number, l: c.l as number, h: c.h as number, fs: c.fs as number, pg: c.pg as number, valeur: String(c.valeur ?? '') } };
    }
  }
  if (o.t === 'aide') return { t: 'aide', cle: AIDES.includes(o.cle as Aide) ? (o.cle as Aide) : null };
  if (o.t === 'onglet' && (o.ou === 'proton' || o.ou === 'linkedin')) return { t: 'onglet', ou: o.ou };
  if ((o.t === 'proton_adresse' || o.t === 'proton_pret') && typeof o.adresse === 'string') return { t: 'proton', adresse: o.adresse.slice(0, 80), pret: o.t === 'proton_pret' };
  return null;
}

/** Type, clavier et remplissage automatique du champ posé par-dessus, d'après le champ de la page.
 *  Mot de passe : ce que dit la page d'abord (la fenêtre Google demande le mot de passe enregistré, current-password) ;
 *  sinon, pendant une inscription LinkedIn (02/12), le téléphone propose un nouveau mot de passe. */
function attributs(c: Champ, creation = false, partage = false): { type: string; inputMode?: 'numeric' | 'email' | 'tel' | 'text'; autoComplete: string; secret?: boolean } {
  // Appareil partagé (03/12, connexion sur place sur l'ordinateur de Pierre) : le navigateur ne doit rien proposer (les
  // adresses et mots de passe de Pierre) ni rien enregistrer (ceux de l'ambassadrice). Le mot de passe est un champ texte
  // masqué (lk-secret) : sans type « password », aucun gestionnaire de mots de passe ne s'en saisit.
  if (partage) {
    if (c.type === 'password') return { type: 'text', inputMode: 'text', autoComplete: 'off', secret: true };
    if (c.auto.includes('one-time-code') || c.type === 'number') return { type: 'text', inputMode: 'numeric', autoComplete: 'off' };
    if (c.type === 'email' || c.auto.includes('username') || c.auto.includes('email')) return { type: 'text', inputMode: 'email', autoComplete: 'off' };
    if (c.type === 'tel') return { type: 'tel', inputMode: 'tel', autoComplete: 'off' };
    return { type: 'text', inputMode: 'text', autoComplete: 'off' };
  }
  if (c.type === 'password') {
    const auto = c.auto.includes('current-password') ? 'current-password' : c.auto.includes('new-password') ? 'new-password' : creation ? 'new-password' : 'current-password';
    return { type: 'password', autoComplete: auto };
  }
  if (c.auto.includes('one-time-code') || c.type === 'number') return { type: 'text', inputMode: 'numeric', autoComplete: 'one-time-code' };
  if (c.type === 'email' || c.auto.includes('username') || c.auto.includes('email')) return { type: 'email', inputMode: 'email', autoComplete: 'username' };
  if (c.type === 'tel') return { type: 'tel', inputMode: 'tel', autoComplete: 'tel' };
  return { type: 'text', inputMode: 'text', autoComplete: 'off' };
}

export default function LinkedInLive({ wsUrl, token, texts, onConnected, onRetry, creation = false, google = false, proton = false, protonIds, onProton, profil, partage = false, identifiants }: {
  wsUrl: string;
  token: string;
  texts: LinkedInLiveTexts;
  creation?: boolean; // « Créer un compte LinkedIn » (02/12) : le serveur ouvre la page d'inscription au lieu de la connexion
  google?: boolean; // « Créer un compte avec Google » (02/12) : même inscription, le serveur ouvre directement la fenêtre Google
  // « Créer avec une adresse Proton » (05/12, sur place) : le serveur ouvre l'inscription Proton dans un second onglet du
  // même navigateur (même IP que la prospection), puis elle s'inscrit sur LinkedIn avec cette adresse ; deux onglets
  // au-dessus de l'écran pour passer de l'un à l'autre (lire le code que LinkedIn envoie à sa boîte Proton).
  proton?: boolean;
  // Prénom, nom et mot de passe choisi par elle (05/12, Pierre : « prenom.nom.tac@proton.me », puis « toutes ces questions …
  // pour que ça lui crée Proton puis LinkedIn ») : le serveur de Paris remplit l'inscription Proton, puis celle de LinkedIn
  // avec la même adresse et le même mot de passe ; puzzles, codes et téléphone restent à elle. Envoyés au serveur seulement,
  // jamais au site. `adresse` : sa boîte, déjà créée lors d'un essai précédent (le serveur passe directement à LinkedIn).
  protonIds?: { prenom: string; nom: string; mdp: string; adresse?: string };
  onProton?: (adresse: string, pret: boolean) => void; // l'adresse retenue (…tac2 si le nom était pris), puis boîte ouverte
  profil?: ProfilCreation; // envoyé au serveur à chaque ouverture de la connexion (création seulement)
  partage?: boolean; // appareil partagé (sur place, 03/12) : rien de proposé ni d'enregistré par le navigateur
  // Son adresse et son mot de passe Gmail (03/12, sur place, avec son accord) : envoyés au serveur de Paris seulement, qui
  // les tape dans la fenêtre Google à sa place. Jamais au site, jamais enregistrés.
  identifiants?: { email: string; mdp: string };

  onConnected?: (nom: string) => void;
  onRetry?: () => void;
}) {
  const cadre = useRef<HTMLDivElement>(null);
  const ecran = useRef<HTMLImageElement>(null);
  const champRef = useRef<HTMLInputElement>(null);
  const socket = useRef<WebSocket | null>(null);
  const fin = useRef(false); // un état final est arrivé du serveur : pas de reconnexion
  const reprises = useRef(0);
  const enAttente = useRef<{ s: string; minuterie: ReturnType<typeof setTimeout> } | null>(null);
  // `deplace` : glisser à la souris (onglet Proton, 05/12 : la pièce du puzzle), au lieu de faire défiler.
  const glisse = useRef<{ id: number; x: number; y: number; dernierY: number; defile: boolean; souris?: boolean; deplace?: boolean; p0?: { x: number; y: number } | null; envoi?: number } | null>(null);
  const defileCumul = useRef(0);
  const defileImage = useRef<number | null>(null);
  const surConnexion = useRef(onConnected);
  surConnexion.current = onConnected;
  const profilRef = useRef(profil);
  profilRef.current = profil;
  const identifiantsRef = useRef(identifiants);
  identifiantsRef.current = identifiants;
  const protonIdsRef = useRef(protonIds);
  protonIdsRef.current = protonIds;
  const surProton = useRef(onProton);
  surProton.current = onProton;
  const marque = useRef(`lk-${Math.random().toString(36).slice(2)}`); // l'entrée d'historique du plein écran
  const retrait = useRef<Promise<void> | null>(null); // cette entrée en train d'être retirée (history.back)

  const [etat, setEtat] = useState<Etat>('ouverture');
  const [message, setMessage] = useState('');
  const [nom, setNom] = useState('');
  const [page, setPage] = useState<{ w: number; h: number } | null>(null);
  const [champ, setChamp] = useState<Champ | null>(null);
  const [boite, setBoite] = useState<{ w: number; h: number } | null>(null);
  const [image, setImage] = useState(false);
  // La page du serveur, entière dans l'écran (comme object-fit: contain) : même échelle en largeur et en hauteur, centrée.
  const echelle = page && boite ? Math.min(boite.w / page.w, boite.h / page.h) || 1 : 1;
  const vue = page && boite ? { w: page.w * echelle, h: page.h * echelle, x: (boite.w - page.w * echelle) / 2, y: (boite.h - page.h * echelle) / 2 } : null;
  const [aide, setAide] = useState<Aide | null>(null);
  const [aideVue, setAideVue] = useState(false); // la ligne s'efface seule au bout de quelques secondes, ou au toucher
  const aideRef = useRef<Aide | null>(null);
  const [onglet, setOnglet] = useState<Onglet>('proton');
  const [boiteProton, setBoiteProton] = useState<{ adresse: string; pret: boolean } | null>(null);

  const envoyerBrut = useCallback((m: Record<string, unknown>) => {
    const ws = socket.current;
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
  }, []);
  // Ce qui a été tapé part avant tout autre geste : sinon un clic ailleurs recevrait le texte du champ précédent.
  const vider = useCallback(() => {
    const p = enAttente.current;
    if (!p) return;
    clearTimeout(p.minuterie);
    enAttente.current = null;
    envoyerBrut({ t: 'remplir', s: p.s });
  }, [envoyerBrut]);
  const envoyer = useCallback((m: Record<string, unknown>) => { vider(); envoyerBrut(m); }, [vider, envoyerBrut]);

  // Connexion au serveur, une reprise automatique si le réseau coupe (même jeton : le serveur reprend la même page).
  useEffect(() => {
    fin.current = false;
    reprises.current = 0;
    let arrete = false;
    let minuterieReprise: ReturnType<typeof setTimeout> | null = null;
    // La page du serveur prend la taille de l'écran (le calque plein écran, marges de l'iPhone déduites) : même largeur,
    // même proportions. Bornes du serveur de Paris : 320 à 1280 de large, 480 à 1000 de haut.
    const vw = cadre.current?.clientWidth || window.innerWidth;
    const vh = cadre.current?.clientHeight || window.innerHeight;
    const largeur = Math.round(borne(vw, 320, 1280));
    const hauteur = Math.round(borne((vh * largeur) / vw, 480, 1000));
    const dpr = Math.round(borne(window.devicePixelRatio || 1, 1, 3) * 4) / 4;
    const url = `${wsUrl}?t=${encodeURIComponent(token)}&w=${largeur}&h=${hauteur}&dpr=${dpr}${creation ? (proton ? '&mode=proton' : google ? '&mode=google' : '&mode=creer') : ''}`;

    const ouvrir = () => {
      const ws = new WebSocket(url);
      socket.current = ws;
      // Infos de création (école, ville, années, photo) : renvoyées à chaque ouverture, une reprise compris.
      ws.onopen = () => {
        const p = profilRef.current;
        if (creation && p) ws.send(JSON.stringify({ t: 'profil', ...p }));
        const ids = identifiantsRef.current;
        if (creation && google && ids?.email && ids.mdp) ws.send(JSON.stringify({ t: 'identifiants', email: ids.email, mdp: ids.mdp }));
        const pi = protonIdsRef.current;
        if (proton && pi?.prenom && pi.nom && pi.mdp) ws.send(JSON.stringify({ t: 'proton_identite', prenom: pi.prenom, nom: pi.nom, mdp: pi.mdp, ...(pi.adresse ? { adresse: pi.adresse } : {}) }));
      };
      ws.onmessage = (ev) => {
        const m = lire(ev.data);
        if (!m) return;
        if (m.t === 'image') {
          if (ecran.current) ecran.current.src = `data:image/jpeg;base64,${m.d}`;
          setImage(true);
          setPage((p) => (p && p.w === m.w && p.h === m.h ? p : { w: m.w, h: m.h }));
        } else if (m.t === 'clavier') {
          setChamp((c) => {
            if (c && m.champ && c.id === m.champ.id) return { ...m.champ, valeur: c.valeur }; // même champ : il ne fait que bouger
            return m.champ;
          });
        } else if (m.t === 'aide') {
          if (aideRef.current !== m.cle) { aideRef.current = m.cle; setAide(m.cle); setAideVue(false); }
        } else if (m.t === 'onglet') {
          setOnglet(m.ou);
        } else if (m.t === 'proton') {
          setBoiteProton({ adresse: m.adresse, pret: m.pret });
          surProton.current?.(m.adresse, m.pret);
        } else if (m.etat === 'ouvert') {
          setEtat('ouvert');
        } else {
          fin.current = true;
          setChamp(null);
          if (m.etat === 'connecte') {
            setNom(m.nom ?? '');
            setEtat('connecte'); // onConnected : plus bas, une fois l'écran plein refermé
          } else {
            setMessage(m.message || (m.etat === 'echec' ? texts.failed : texts.closed));
            setEtat(m.etat);
          }
        }
      };
      ws.onclose = () => {
        if (socket.current === ws) socket.current = null;
        if (arrete || fin.current) return;
        if (reprises.current < 1) {
          reprises.current += 1;
          minuterieReprise = setTimeout(ouvrir, 1000);
        } else {
          setChamp(null);
          setEtat('coupure');
        }
      };
    };
    ouvrir();
    // Page quittée pour de bon : la connexion est rendue tout de suite au serveur (sinon elle attend 5 minutes).
    const quitter = () => { const ws = socket.current; if (ws && ws.readyState === WebSocket.OPEN && !fin.current) ws.send(JSON.stringify({ t: 'fin' })); };
    window.addEventListener('pagehide', quitter);
    return () => {
      arrete = true;
      window.removeEventListener('pagehide', quitter);
      if (minuterieReprise) clearTimeout(minuterieReprise);
      if (enAttente.current) { clearTimeout(enAttente.current.minuterie); enAttente.current = null; }
      const ws = socket.current;
      socket.current = null;
      if (ws) ws.close(); // sans « fin » : un deuxième montage (mode strict de React) reprend la même page
    };
  }, [wsUrl, token, texts.failed, texts.closed, creation, google, proton]);

  // Taille de l'écran disponible (le calque plein écran) : l'échelle en découle. Suivie quand la fenêtre change de taille.
  const plein = etat === 'ouverture' || etat === 'ouvert';
  useEffect(() => {
    const el = cadre.current;
    if (!el || !plein) return;
    const maj = () => setBoite((b) => (b && b.w === el.clientWidth && b.h === el.clientHeight ? b : { w: el.clientWidth, h: el.clientHeight }));
    maj();
    const ro = new ResizeObserver(maj);
    ro.observe(el);
    return () => ro.disconnect();
  }, [plein]);

  // Défilement (molette ou doigt) envoyé à la page une fois par image d'animation, en pixels de la page.
  const defiler = useCallback((dyEcran: number) => {
    defileCumul.current += dyEcran;
    if (defileImage.current !== null) return;
    defileImage.current = requestAnimationFrame(() => {
      defileImage.current = null;
      const dy = Math.round(defileCumul.current / (echelle || 1));
      defileCumul.current = 0;
      if (dy) envoyer({ t: 'defile', dy });
    });
  }, [echelle, envoyer]);
  useEffect(() => () => { if (defileImage.current !== null) cancelAnimationFrame(defileImage.current); }, []);

  // Molette : sans faire défiler la page du site.
  useEffect(() => {
    const el = cadre.current;
    if (!el) return;
    const roue = (e: WheelEvent) => {
      if (etat !== 'ouvert') return;
      e.preventDefault();
      defiler(e.deltaY * (e.deltaMode === 1 ? 16 : 1));
    };
    el.addEventListener('wheel', roue, { passive: false });
    return () => el.removeEventListener('wheel', roue);
  }, [etat, defiler]);

  // La ligne d'aide (03/12) s'efface seule après 9 s ; celle du profil en cours reste jusqu'à la fin (rien à faire qu'attendre).
  useEffect(() => {
    if (!aide || aideVue || aide === 'profil') return;
    const t = setTimeout(() => setAideVue(true), 9000);
    return () => clearTimeout(t);
  }, [aide, aideVue]);

  // Le champ posé par-dessus prend le focus dès qu'il apparaît (le clavier du téléphone s'ouvre).
  useEffect(() => { if (champ) champRef.current?.focus({ preventScroll: true }); }, [champ?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const point = (e: { clientX: number; clientY: number }) => {
    const r = ecran.current?.getBoundingClientRect();
    if (!r || !page) return null;
    return { x: Math.round((e.clientX - r.left) / echelle), y: Math.round((e.clientY - r.top) / echelle) };
  };
  // Doigt ou souris : un appui sans glisser est un clic, un glissé fait défiler la page.
  const appui = (e: ReactPointer<HTMLDivElement>) => {
    if (etat !== 'ouvert' || e.target === champRef.current) return;
    glisse.current = { id: e.pointerId, x: e.clientX, y: e.clientY, dernierY: e.clientY, defile: false, souris: proton && e.pointerType === 'mouse', p0: point(e) };
  };
  const bouge = (e: ReactPointer<HTMLDivElement>) => {
    const g = glisse.current;
    if (!g || g.id !== e.pointerId) return;
    if (g.souris) {
      // Souris, mode Proton : appui, déplacement, relâché sur la page du serveur (puzzle de vérification). La molette défile.
      if (!g.deplace && Math.hypot(e.clientX - g.x, e.clientY - g.y) > 4 && g.p0) {
        const p = point(e);
        if (!p) return;
        g.deplace = true; g.envoi = Date.now();
        envoyer({ t: 'glisser', e: 'debut', x0: g.p0.x, y0: g.p0.y, x: p.x, y: p.y });
      } else if (g.deplace && Date.now() - (g.envoi ?? 0) >= 30) {
        const p = point(e);
        if (p) { g.envoi = Date.now(); envoyer({ t: 'glisser', e: 'bouge', x: p.x, y: p.y }); }
      }
      return;
    }
    if (!g.defile && Math.hypot(e.clientX - g.x, e.clientY - g.y) > 8) g.defile = true;
    if (g.defile) {
      const dy = g.dernierY - e.clientY;
      g.dernierY = e.clientY;
      if (dy) defiler(dy);
    }
  };
  const relache = (e: ReactPointer<HTMLDivElement>) => {
    const g = glisse.current;
    glisse.current = null;
    if (g && g.id === e.pointerId && g.deplace) {
      const p = point(e) ?? g.p0;
      if (p) envoyer({ t: 'glisser', e: 'fin', x: p.x, y: p.y });
      return;
    }
    if (!g || g.id !== e.pointerId || g.defile || etat !== 'ouvert') return;
    const p = point(e);
    if (p) envoyer({ t: 'clic', x: p.x, y: p.y });
  };

  const saisie = (e: ReactChange<HTMLInputElement>) => {
    const s = e.target.value;
    setChamp((c) => (c ? { ...c, valeur: s } : c));
    if (enAttente.current) clearTimeout(enAttente.current.minuterie);
    enAttente.current = { s, minuterie: setTimeout(() => { enAttente.current = null; envoyerBrut({ t: 'remplir', s }); }, 200) };
  };
  const touche = (e: ReactKey<HTMLInputElement>) => {
    const s = e.currentTarget.value;
    if (e.key === 'Enter') {
      e.preventDefault();
      if (enAttente.current) { clearTimeout(enAttente.current.minuterie); enAttente.current = null; }
      envoyerBrut({ t: 'remplir', s, entree: true });
    } else if (e.key === 'Tab' || e.key === 'Escape') {
      e.preventDefault();
      envoyer({ t: 'touche', k: e.key });
    }
  };

  const recommencer = () => { if (onRetry) onRetry(); else window.location.reload(); };

  // Plein écran : la page du site ne défile plus dessous, et le retour arrière (bouton, geste de l'iPhone, touche Android)
  // ferme la connexion au lieu de quitter l'espace. L'entrée d'historique ajoutée est retirée quand le calque se ferme.
  const texteFerme = texts.closed;
  useEffect(() => {
    if (!plein) return;
    const m = marque.current;
    const racine = document.documentElement;
    const avant = { html: racine.style.overflow, body: document.body.style.overflow };
    racine.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    window.history.pushState({ ...(window.history.state ?? {}), lkLive: m }, '');
    const retour = () => {
      if ((window.history.state as { lkLive?: string } | null)?.lkLive === m) return;
      envoyer({ t: 'fin' });
      fin.current = true;
      setChamp(null);
      setMessage(texteFerme);
      setEtat('ferme');
    };
    window.addEventListener('popstate', retour);
    return () => {
      window.removeEventListener('popstate', retour);
      racine.style.overflow = avant.html;
      document.body.style.overflow = avant.body;
      if ((window.history.state as { lkLive?: string } | null)?.lkLive === m) {
        retrait.current = new Promise<void>((ok) => {
          const fini = () => { window.removeEventListener('popstate', fini); clearTimeout(t); setTimeout(ok, 30); };
          const t = setTimeout(fini, 800);
          window.addEventListener('popstate', fini);
        });
        window.history.back();
      }
    };
  }, [plein, envoyer, texteFerme]);

  // Connecté : la page du site se relit (onConnected → router.refresh) seulement après le retour arrière qui retire l'entrée
  // du plein écran (03/12). Lancées ensemble, la relecture était perdue : l'écran LinkedIn restait avec « Ton LinkedIn est
  // connecté » au lieu de laisser place à l'espace, jusqu'au rechargement de la page.
  useEffect(() => {
    if (etat !== 'connecte') return;
    let annule = false;
    void (retrait.current ?? Promise.resolve()).then(() => { if (!annule) surConnexion.current?.(nom); });
    return () => { annule = true; };
  }, [etat]); // eslint-disable-line react-hooks/exhaustive-deps

  if (etat === 'connecte') {
    return (
      <div className="lk-live">
        <p className="lk-status lk-ok" role="status">{texts.connected.replace('{nom}', nom ? ` (${nom})` : '')}</p>
      </div>
    );
  }
  if (etat === 'echec' || etat === 'ferme' || etat === 'coupure') {
    return (
      <div className="lk-live">
        <p className="lk-status" role="alert">{etat === 'coupure' ? texts.network : message}</p>
        <div className="lk-actions"><button type="button" className="btn btn-sm lk-btn" onClick={recommencer}>{texts.retry}</button></div>
      </div>
    );
  }
  const a = champ ? attributs(champ, creation, partage) : null;
  const texteAide = aide && !aideVue ? texts.aides?.[aide] : undefined;
  // Dans <body> directement : rien du site (en-tête, carte, animation d'un parent) ne peut le couper ni passer dessus.
  return createPortal(
    <div className="lk-live lk-plein" role="dialog" aria-modal="true" aria-label={texts.screen}>
      {proton && (
        <div className="lk-onglets" role="tablist">
          {(['proton', 'linkedin'] as const).map((o) => (
            <button key={o} type="button" role="tab" aria-selected={onglet === o} className={onglet === o ? 'lk-onglet lk-onglet-actif' : 'lk-onglet'}
              onClick={() => { if (onglet === o) return; setOnglet(o); setChamp(null); envoyer({ t: 'aller', ou: o }); }}>
              {o === 'proton' ? '1. Boîte Proton' : '2. Inscription LinkedIn'}
            </button>
          ))}
        </div>
      )}
      {proton && protonIds && (
        <p className="lk-boite" role="status">
          <span>Ta boîte : <strong>{boiteProton?.adresse || protonIds.adresse || 'en préparation…'}</strong>{boiteProton?.pret || protonIds.adresse ? ' (créée)' : ''}</span>
          <span>Mot de passe : celui que tu as choisi, pour Proton et LinkedIn</span>
        </p>
      )}
      <div
        ref={cadre}
        className="lk-frame"
        onPointerDown={appui}
        onPointerMove={bouge}
        onPointerUp={relache}
        onPointerCancel={() => { glisse.current = null; }}
        style={{ touchAction: 'none', userSelect: 'none', position: 'relative' }}
      >
        <div className="lk-page" style={vue ? { position: 'absolute', left: vue.x, top: vue.y, width: vue.w, height: vue.h } : { display: 'none' }}>
          <img ref={ecran} className="lk-screen" alt={texts.screen} draggable={false} style={{ display: image ? 'block' : 'none', width: '100%', height: '100%' }} />
          {champ && a && (
            <input
              key={champ.id}
              ref={champRef}
              className={a.secret ? 'lk-input lk-secret' : 'lk-input'}
              type={a.type}
              {...(partage ? { name: `lk-${champ.id}`, 'data-1p-ignore': 'true', 'data-lpignore': 'true', 'data-bwignore': 'true', 'data-form-type': 'other' } : {})}
              inputMode={a.inputMode}
              autoComplete={a.autoComplete}
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              defaultValue={champ.valeur}
              onChange={saisie}
              onKeyDown={touche}
              style={{
                position: 'absolute',
                left: champ.x * echelle,
                top: champ.y * echelle,
                width: Math.max(champ.l * echelle, 40),
                height: Math.max(champ.h * echelle, 28),
                fontSize: Math.max(16, champ.fs * echelle), // 16 px au moins : sinon Safari zoome sur iPhone
                paddingLeft: champ.pg * echelle,
                boxSizing: 'border-box',
              }}
            />
          )}
        </div>
        {!image && <div className="lk-wait" aria-busy="true">{texts.opening}</div>}
      </div>
      {/* Par-dessus le haut de l'écran, quelques secondes ; un toucher l'efface (sans toucher la page dessous). */}
      {texteAide && (
        <div className="lk-aide" role="status" onPointerDown={(e) => { e.stopPropagation(); setAideVue(true); }}>{texteAide}</div>
      )}
    </div>,
    document.body,
  );
}
