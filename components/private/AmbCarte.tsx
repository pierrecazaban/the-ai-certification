'use client';

import { useEffect, useRef, useState, type ChangeEvent, type DragEvent, type ReactNode } from 'react';
import { campusAction, surPlaceConnecterAction } from '@/lib/ambLinksActions';
import type { Campus } from '@/lib/campus';
import { searchSchools } from '@/lib/schoolSearch';
import type { LienLigne } from '@/lib/ambLinks';
import LinkedInLive, { type ProfilCreation } from '@/components/private/LinkedInLive';
import { GoogleLogo, reduirePhoto, TEXTS_FR, TEXTS_GOOGLE_FR } from '@/components/private/AmbLinkedInConnect';
import '@/components/private/LinkedInLive.css';
import '@/components/LienLinkedIn.css';

// La carte de l'ambassadrice en cours, directement dans /admin › Prospection (03/12, demande de Pierre : « ça doit juste
// afficher la carte et continuer avec Google, puis la suivante, etc. ») : elle vient dans le bureau de Pierre, appuie sur
// « Continuer avec Google » et tape elle-même son compte Google (fenêtre en direct du serveur de Paris, session Google
// effacée à la fin). Le navigateur de Pierre ne propose ni n'enregistre rien (LinkedInLive partage). Connectée : « C'est
// fait » quelques secondes, puis la carte de la suivante. `bas` : « Passer à la suivante ». Pas de phrase sous le bouton
// (03/12, demande de Pierre : il explique lui-même, sur place).

const ERREURS: Record<string, string> = {
  ordre: 'Ce n’est pas son tour dans la liste : la précédente doit d’abord être connectée (ou passée).',
  ip: 'Plus d’IP libre sur le serveur de Paris (un compte = une IP) : en acheter une de plus chez Decodo, puis réessayer.',
  inconnue: 'Cette ambassadrice n’est plus dans la liste.',
  stopping: 'Sa connexion précédente est encore en train d’être effacée. Réessaie dans une minute.',
  key: 'Le service de connexion n’est pas prêt. Réessaie dans quelques minutes.',
  admin: 'Session admin expirée : recharge la page.',
  accord: 'Elle doit d’abord cocher la case de son accord.',
  deja: 'Son compte LinkedIn est déjà relié : la liste vient d’être mise à jour.',
};
const OUPS = 'Un problème est survenu. Réessaie.';
const SUIVANTE_APRES_MS = 6000;

type ProtonIds = { prenom: string; nom: string; mdp: string; adresse?: string };
// Ses réponses pour LinkedIn (05/12) : préremplies d'après sa liste, corrigées par elle ; envoyées au serveur de Paris avec le profil.
type InfosLinkedIn = { ecole: string; ville: string; codePostal: string; debut: number; fin: number };
type Pass = { token: string; url: string; mode: 'google' | 'connect' | 'proton'; profil: ProfilCreation; identifiants?: { email: string; mdp: string }; protonIds?: ProtonIds; infos?: InfosLinkedIn };

// Adresse Proton (05/12, Pierre : « prenom.nom.tac@proton.me ») : même règle que le serveur de Paris (nomProton), qui
// prend …tac2, …tac3 si le nom est déjà pris.
const morceau = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const adresseProton = (prenom: string, nom: string) => `${`${morceau(prenom)}.${morceau(nom)}`.slice(0, 34).replace(/[.-]+$/, '')}.tac@proton.me`;
// Son mot de passe (05/12, choix de Pierre : « un seul pour tout ») : le même pour Proton et LinkedIn, choisi par elle.
const MDP_MIN = 10;
// Son école (05/12, Pierre : « qu'elle choisisse plutôt son école dans l'annuaire des écoles ») : la liste du site, la même
// que pour l'inscription des étudiants (POST /api/school « universities ») ; le nom officiel part à LinkedIn.
type Ecole = { id: string; name: string; short_name?: string; state?: string; email_domains?: string[] };
const simple = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const annee = (v: string) => { const n = Number(v); return Number.isInteger(n) && n >= 1980 && n <= 2045 ? n : null; };

// « Créer avec une adresse Proton » (05/12, demande de Pierre) : la fenêtre en direct de Paris s'ouvre sur l'inscription
// Proton (onglet « Boîte Proton »), dans le navigateur et avec l'IP du proxy qui serviront à sa prospection ; elle crée
// elle-même sa boîte, puis s'inscrit sur LinkedIn avec cette adresse (onglet « Inscription LinkedIn »). Le serveur ne
// remplit rien chez Proton ; ensuite, il fait les étapes d'accueil de LinkedIn comme avec Google.
const TEXTS_PROTON_FR = {
  ...TEXTS_GOOGLE_FR,
  opening: 'Ouverture de Proton…',
  screen: 'Inscription Proton puis LinkedIn',
  aides: {
    ...TEXTS_GOOGLE_FR.aides,
    proton: 'Ta boîte Proton : le code de LinkedIn arrivera ici. Reviens ensuite à l’onglet « Inscription LinkedIn ».',
    proton_auto: 'Le serveur crée ta boîte Proton. S’il y a une vérification, c’est à toi de la faire.',
    proton_verif: 'Proton vérifie que tu n’es pas un robot : fais le puzzle (fais glisser la pièce) ou choisis « E-mail » pour recevoir un code.',
    proton_linkedin: 'Termine ton inscription LinkedIn avec ton adresse Proton (affichée en haut) et ton mot de passe. Le code de LinkedIn arrive dans l’onglet « Boîte Proton ».',
    li_auto: 'Le serveur remplit ton inscription LinkedIn. Puzzle, code ou téléphone : c’est toi qui les fais.',
  },
};

// Aucun nom tiré de la liste de Pierre (03/12, orthographe pas sûre) : le numéro, le titre et l'école. Son nom exact
// vient de son compte Google, affiché une fois connectée.
function Carte({ l, photo = '' }: { l: LienLigne; photo?: string }) {
  return (
    <div className="lkl-carte al-carte">
      <span className="lkl-initiale lkl-icone" aria-hidden="true">{photo ? <img src={photo} alt="" /> : <svg viewBox="0 0 24 24" focusable="false"><circle cx="12" cy="9" r="4" fill="currentColor" /><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" fill="currentColor" /></svg>}</span>
      <div>
        <p className="al-carte-rang">n°{l.rang}</p>
        {l.titre && <p className="lkl-nom lkl-nom-titre">{l.titre}</p>}
        <p className="lkl-ecole">{[l.ecole, l.diplome].filter(Boolean).join(' · ')}</p>
      </div>
    </div>
  );
}

// Un champ de la carte (05/12) : jamais proposé ni enregistré par le navigateur de Pierre (appareil partagé, sur place).
function Champ({ nom, libelle, valeur, changer, secret = false, chiffres = false, large = false }: {
  nom: string; libelle: string; valeur: string; changer: (v: string) => void; secret?: boolean; chiffres?: boolean; large?: boolean;
}) {
  return (
    <label className={large ? 'al-large' : undefined}>
      <span>{libelle}</span>
      <input type="text" className={secret ? 'lk-secret' : undefined} name={nom} inputMode={chiffres ? 'numeric' : undefined}
        autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false}
        data-1p-ignore="true" data-lpignore="true" data-bwignore="true" data-form-type="other"
        value={valeur} onChange={(e) => changer(e.target.value)} />
    </label>
  );
}

export default function AmbCarte({ courante, restePassees, relire, bas }: {
  courante: LienLigne | null;
  restePassees: number;
  relire: () => Promise<void>;
  bas?: ReactNode;
}) {
  const [cible, setCible] = useState<LienLigne | null>(null); // celle qui se connecte en ce moment
  const [pass, setPass] = useState<Pass | null>(null);
  const [fait, setFait] = useState<{ nom: string } | null>(null); // celle qui vient de se connecter (nom de son compte Google)
  const [busy, setBusy] = useState(false);
  const [erreur, setErreur] = useState('');
  // Sa photo de profil (03/12, demande de Pierre : « un cadre pour qu'elle puisse mettre la photo de profil qu'elle veut »),
  // facultative : choisie ou glissée dans le cadre, recadrée en carré et réduite ici, puis posée sur LinkedIn par le serveur
  // de Paris (étape photo de l'accueil, sinon sur le profil). Rien n'est gardé : effacée à la carte suivante.
  const [photo, setPhoto] = useState('');
  const [erreurPhoto, setErreurPhoto] = useState('');
  const [survol, setSurvol] = useState(false);
  // Son accord (03/12, demande de Pierre) : coché par elle avant « Continuer avec Google » ; il autorise le serveur à
  // appuyer pour elle sur « Accepter et s'inscrire » de LinkedIn, puis à compléter son profil. Décoché à chaque carte.
  const [accord, setAccord] = useState(false);
  // « Tout faire pour elle » (03/12, demande de Pierre) : son adresse et son mot de passe Gmail, tapés ici par elle. Ils ne
  // passent que par la connexion en direct vers Paris (LinkedInLive identifiants), qui les tape dans la fenêtre Google ;
  // jamais par le site ni enregistrés. Vides : elle se connecte elle-même dans la fenêtre. Effacés à la fin.
  const [gmail, setGmail] = useState('');
  const [mdp, setMdp] = useState('');
  // Sa boîte Proton (05/12) : prénom et nom tapés par elle ; `protonCree` : la boîte existe déjà (un « Réessayer » ne la
  // recrée pas, elle est ouverte dans le même navigateur).
  const [prenom, setPrenom] = useState('');
  const [nomFamille, setNomFamille] = useState('');
  const [mdpChoisi, setMdpChoisi] = useState('');
  const [mdpBis, setMdpBis] = useState('');
  const [ecole, setEcole] = useState(''); // ce qu'elle tape dans la recherche
  const [ecoleChoisie, setEcoleChoisie] = useState<Ecole | null>(null); // l'école prise dans l'annuaire
  const [ecoles, setEcoles] = useState<Ecole[] | null>(null); // l'annuaire (null : pas encore chargé ou indisponible)
  // Son campus (05/12, Pierre : « fais que l'adresse corresponde à l'adresse du campus ») : la ville et le code postal de
  // l'écran « Lieu » de LinkedIn. null : recherche en cours ou impossible ; [] : aucun campus trouvé (ville et code tapés).
  const [campusListe, setCampusListe] = useState<Campus[] | null>(null);
  const [campusChoisi, setCampusChoisi] = useState<Campus | null>(null);
  const [ville, setVille] = useState('');
  const [codePostal, setCodePostal] = useState('');
  const [debut, setDebut] = useState('');
  const [fin, setFin] = useState('');
  const [adresseCreee, setAdresseCreee] = useState(''); // sa boîte, créée par un essai précédent : un « Réessayer » ne la recrée pas

  useEffect(() => {
    let fini = false;
    fetch('/api/school', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'universities' }) })
      .then((r) => (r.ok ? r.json() : null)).then((d) => { if (!fini && Array.isArray(d)) setEcoles(d as Ecole[]); }).catch(() => {});
    return () => { fini = true; };
  }, []);
  // L'école de sa liste, retrouvée dans l'annuaire quand le nom (ou le sigle) correspond exactement ; sinon elle la choisit.
  useEffect(() => {
    if (!ecoles || !courante) { setEcoleChoisie(null); return; }
    const voulu = simple(courante.ecole || '');
    const trouvee = voulu ? ecoles.find((e) => simple(e.name) === voulu || simple(e.short_name ?? '') === voulu) ?? null : null;
    setEcoleChoisie(trouvee);
    if (trouvee) setEcole(trouvee.name);
  }, [ecoles, courante?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const suggestions = ecoles && ecole.trim() && (!ecoleChoisie || ecoleChoisie.name !== ecole) ? searchSchools(ecoles, ecole).slice(0, 6) : [];
  const choisirEcole = (e: Ecole) => { setEcoleChoisie(e); setEcole(e.name); };
  const campusRef = useRef<Campus | null>(null); // la ville et le code postal viennent-ils d'un campus ?
  const choisirCampus = (c: Campus) => { campusRef.current = c; setCampusChoisi(c); setVille(c.ville); setCodePostal(c.codePostal); };
  // Les campus de l'école choisie ; celui de la ville de sa liste (ou le seul) est pris d'office.
  useEffect(() => {
    setCampusListe(null); setCampusChoisi(null);
    // Autre école : la ville et le code postal du campus d'avant ne valent plus.
    if (campusRef.current) { setVille(''); setCodePostal(''); campusRef.current = null; }
    if (!ecoleChoisie) return;
    let fini = false;
    campusAction(ecoleChoisie.name, ecoleChoisie.short_name ?? '', ecoleChoisie.state ?? '').then((liste) => {
      if (fini) return;
      const l = liste ?? [];
      setCampusListe(l);
      const voulu = simple(courante?.ville || '');
      const pris = (voulu && l.find((c) => simple(c.ville) === voulu)) || (l.length === 1 ? l[0] : null);
      if (pris) choisirCampus(pris);
    }).catch(() => { if (!fini) setCampusListe([]); });
    return () => { fini = true; };
  }, [ecoleChoisie?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // « C'est fait » quelques secondes, puis la carte de la suivante.
  useEffect(() => {
    if (!fait) return;
    const t = setTimeout(() => setFait(null), SUIVANTE_APRES_MS);
    return () => clearTimeout(t);
  }, [fait]);
  // Une autre ambassadrice en cours (connectée par son lien, passée) : l'erreur de la précédente ne reste pas affichée.
  useEffect(() => {
    setErreur(''); setPhoto(''); setErreurPhoto(''); setAccord(false); setGmail(''); setMdp('');
    setPrenom(''); setNomFamille(''); setMdpChoisi(''); setMdpBis(''); setAdresseCreee(''); setCodePostal('');
    setEcole(courante?.ecole ?? ''); setVille(courante?.ville ?? '');
    setDebut(courante?.debut ? String(courante.debut) : ''); setFin(courante?.fin ? String(courante.fin) : '');
  }, [courante?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const prendrePhoto = async (f: File | undefined) => {
    if (!f) return;
    setErreurPhoto('');
    if (!f.type.startsWith('image/') && !/\.(jpe?g|png|webp|heic|heif)$/i.test(f.name)) { setErreurPhoto('Ce fichier n’est pas une photo.'); return; }
    try {
      const r = await reduirePhoto(f);
      if (r === 'petite') setErreurPhoto('Cette photo est trop petite : choisis-en une d’au moins 300 × 300 pixels.');
      else setPhoto(r);
    } catch {
      setErreurPhoto('Cette photo n’a pas pu être lue. Choisis une photo JPEG ou PNG.');
    }
  };
  const choisir = (ev: ChangeEvent<HTMLInputElement>) => { const f = ev.target.files?.[0]; ev.target.value = ''; void prendrePhoto(f); };
  const deposer = (ev: DragEvent<HTMLElement>) => { ev.preventDefault(); setSurvol(false); void prendrePhoto(ev.dataTransfer.files?.[0]); };

  const ouvrir = async (l: LienLigne, proton = false, protonIds?: ProtonIds, infos?: InfosLinkedIn) => {
    setErreur('');
    setBusy(true);
    try {
      const r = await surPlaceConnecterAction(l.id, accord);
      const ids = r.ok && !proton && r.mode === 'google' && gmail.includes('@') && mdp ? { email: gmail.trim(), mdp } : undefined;
      if (r.ok) { setCible(l); setPass({ token: r.token, url: r.url, mode: proton ? 'proton' : r.mode, profil: { ...r.profil, ...(infos ?? {}), ...(photo ? { photo } : {}) }, identifiants: ids, protonIds, infos }); setMdp(''); }
      else { setErreur(ERREURS[r.error] ?? OUPS); if (r.error === 'deja') await relire(); }
    } catch {
      setErreur(OUPS);
    } finally {
      setBusy(false);
    }
  };

  if (pass && cible) {
    return (
      <div className="al-zone">
        <Carte l={cible} photo={photo} />
        <LinkedInLive
          wsUrl={pass.url}
          token={pass.token}
          texts={pass.mode === 'proton' ? TEXTS_PROTON_FR : pass.mode === 'google' ? TEXTS_GOOGLE_FR : TEXTS_FR}
          creation={pass.mode === 'google' || pass.mode === 'proton'}
          google={pass.mode === 'google'}
          proton={pass.mode === 'proton'}
          profil={pass.mode === 'google' || pass.mode === 'proton' ? pass.profil : undefined}
          partage
          identifiants={pass.mode === 'google' ? pass.identifiants : undefined}
          protonIds={pass.mode === 'proton' && pass.protonIds ? { ...pass.protonIds, ...(adresseCreee ? { adresse: adresseCreee } : {}) } : undefined}
          onProton={(adresse, pret) => { if (pret && adresse) setAdresseCreee(adresse); }}
          onConnected={(nom) => { setFait({ nom }); setPass(null); setCible(null); setPhoto(''); setAccord(false); setGmail(''); setMdp(''); setPrenom(''); setNomFamille(''); setMdpChoisi(''); setMdpBis(''); setAdresseCreee(''); void relire(); }}
          // Un laissez-passer n'ouvre qu'une fois : « Réessayer » en demande un nouveau.
          onRetry={() => { const l = cible; const { mode: m, protonIds, infos } = pass; setPass(null); void ouvrir(l, m === 'proton', protonIds, infos); }}
        />
        <p className="al-petits"><button type="button" onClick={() => { setPass(null); setCible(null); void relire(); }}>Retour à sa carte</button></p>
      </div>
    );
  }

  if (fait) {
    return (
      <div className="al-zone">
        <div className="lkl-fait al-fait" role="status">
          <p className="lkl-fait-titre">
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="11" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
            C’est fait{fait.nom ? `, ${fait.nom}` : ''} !
          </p>
          <p>Ton compte LinkedIn est créé et connecté. Tu n’as plus rien à faire.</p>
          {courante ? (
            <p className="al-petits"><button type="button" onClick={() => setFait(null)}>Suivante maintenant : n°{courante.rang}</button></p>
          ) : <p className="al-sub">C’était la dernière de la liste.</p>}
        </div>
      </div>
    );
  }

  // Ce qui manque encore pour lancer Proton + LinkedIn (une ligne, la première chose à corriger).
  const probleme = !morceau(prenom) || !morceau(nomFamille) ? 'Tape ton prénom et ton nom.'
    : mdpChoisi.length < MDP_MIN || !/[A-Za-z]/.test(mdpChoisi) || !/\d/.test(mdpChoisi) ? `Mot de passe : au moins ${MDP_MIN} caractères, avec des lettres et des chiffres.`
    : mdpBis !== mdpChoisi ? 'Les deux mots de passe ne sont pas identiques.'
    : ecoles && !ecoleChoisie ? 'Choisis ton école dans la liste de l’annuaire.'
    : campusListe && campusListe.length > 0 && !campusChoisi ? 'Choisis ton campus.'
    : !ecole.trim() || !ville.trim() ? 'Ton école et ta ville sont nécessaires pour LinkedIn.'
    : !annee(debut) || !annee(fin) || (annee(fin) as number) < (annee(debut) as number) ? 'Vérifie tes années de début et de fin.'
    : !accord ? 'Coche d’abord la case d’accord, plus haut (au-dessus de « Continuer avec Google »).'
    : '';

  if (!courante) {
    return <p className="al-suivi">{restePassees ? 'Toutes les autres sont connectées. Reste celles passées, plus bas.' : 'Toute la liste est connectée.'}</p>;
  }

  return (
    <div className="al-zone">
      <Carte l={courante} photo={photo} />
      <label
        className={`lk-photo al-photo${survol ? ' al-photo-survol' : ''}`}
        onDragOver={(ev) => { ev.preventDefault(); setSurvol(true); }}
        onDragLeave={() => setSurvol(false)}
        onDrop={deposer}
      >
        <span className="lk-photo-rond" aria-hidden="true">{photo ? <img src={photo} alt="" /> : <svg viewBox="0 0 24 24" focusable="false"><circle cx="12" cy="9" r="4" fill="currentColor" /><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" fill="currentColor" /></svg>}</span>
        <span className="lk-photo-texte">
          <span className="lk-photo-btn">{photo ? 'Changer la photo' : 'Ajouter ma photo de profil'}</span>
          <span className="lk-photo-hint">Facultatif. Choisis une photo ou glisse-la ici : elle sera ta photo LinkedIn.</span>
        </span>
        <input type="file" accept="image/jpeg,image/png,image/heic,image/heif,image/webp" onChange={choisir} className="lk-photo-input" />
      </label>
      {photo && <p className="al-petits"><button type="button" onClick={() => setPhoto('')}>Retirer la photo</button></p>}
      {erreurPhoto && <p className="help" role="alert">{erreurPhoto}</p>}
      <div className="al-google">
        <div className="al-gmail">
          <label>
            <span>Mon adresse Gmail</span>
            <input type="text" inputMode="email" name="al-g1" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false}
              data-1p-ignore="true" data-lpignore="true" data-bwignore="true" data-form-type="other"
              value={gmail} onChange={(e) => setGmail(e.target.value)} placeholder="prenom.nom@gmail.com" />
          </label>
          <label>
            <span>Mon mot de passe Gmail</span>
            <input type="text" className="lk-secret" name="al-g2" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false}
              data-1p-ignore="true" data-lpignore="true" data-bwignore="true" data-form-type="other"
              value={mdp} onChange={(e) => setMdp(e.target.value)} />
          </label>
          <p className="al-sub">Remplis-les et le serveur fait tout pour toi : tu n’auras qu’à confirmer sur ton téléphone si Google le demande. Ils ne sont ni enregistrés ni gardés. Laisse vide pour te connecter toi-même.</p>
        </div>
        <label className="al-accord">
          <input type="checkbox" checked={accord} onChange={(e) => { setAccord(e.target.checked); setErreur(''); }} />
          <span>
            J’accepte les <a href="https://www.linkedin.com/legal/user-agreement" target="_blank" rel="noopener noreferrer">Conditions d’utilisation</a>,
            la <a href="https://www.linkedin.com/legal/privacy-policy" target="_blank" rel="noopener noreferrer">Politique de confidentialité</a> et
            la <a href="https://www.linkedin.com/legal/cookie-policy" target="_blank" rel="noopener noreferrer">Politique relative aux cookies</a> de LinkedIn.
            J’autorise The AI Certification à me connecter à Google avec l’adresse et le mot de passe tapés ici, ou à créer ma boîte Proton et à remplir mon inscription LinkedIn avec les réponses tapées ici, à valider pour moi
            mon inscription (« Confirmer », « Accepter et s’inscrire »), à compléter mon profil
            (titre, infos, photo, bannière), puis à l’utiliser pour inviter et contacter des étudiants en mon nom.
          </span>
        </label>
        <button type="button" className="btn btn-green lk-gate-btn lkl-btn" disabled={busy || !accord} onClick={() => void ouvrir(courante)}>
          <GoogleLogo />
          {busy ? 'Ouverture…' : 'Continuer avec Google'}
        </button>
        <div className="al-proton">
          <p className="al-proton-titre">Ou : nouvelle adresse Proton, puis LinkedIn, remplis pour toi</p>
          <div className="al-gmail al-duo">
            <Champ nom="al-p1" libelle="Mon prénom" valeur={prenom} changer={setPrenom} />
            <Champ nom="al-p2" libelle="Mon nom" valeur={nomFamille} changer={setNomFamille} />
            <Champ nom="al-p3" libelle="Mot de passe souhaité" valeur={mdpChoisi} changer={setMdpChoisi} secret />
            <Champ nom="al-p4" libelle="Retape-le" valeur={mdpBis} changer={setMdpBis} secret />
          </div>
          <p className="al-sub">Le même pour ta boîte Proton et pour LinkedIn : au moins {MDP_MIN} caractères, avec des lettres et des chiffres. Il n’est enregistré nulle part.</p>
          <p className="al-proton-titre al-proton-sous">Pour ton profil LinkedIn</p>
          <div className="al-gmail al-duo">
            <div className="al-large al-ecole">
              <Champ nom="al-p5" libelle="Mon école (dans l’annuaire)" valeur={ecole}
                changer={(v) => { setEcole(v); if (ecoleChoisie && v !== ecoleChoisie.name) setEcoleChoisie(null); }} />
              {suggestions.length > 0 && (
                <ul className="uni-list al-ecoles" aria-label="Écoles de l’annuaire">
                  {suggestions.map((e) => (
                    <li key={e.id}><button type="button" onClick={() => choisirEcole(e)}>{e.name}{e.state ? <small>{e.state}</small> : null}</button></li>
                  ))}
                </ul>
              )}
              {ecoles && ecole.trim() && !ecoleChoisie && suggestions.length === 0 && <p className="al-sub al-manque">Aucune école de l’annuaire ne correspond : essaie le sigle (EDHEC, NEOMA…).</p>}
            </div>
            {ecoleChoisie && (
              <div className="al-large al-ecole">
                <span className="al-champ-titre">Mon campus</span>
                {campusListe === null ? <p className="al-sub">Recherche des campus…</p>
                  : campusListe.length === 0 ? <p className="al-sub">Aucun campus trouvé : tape la ville et le code postal de ton campus.</p>
                  : (
                    <ul className="uni-list al-ecoles" aria-label="Campus de l’école">
                      {campusListe.map((c) => (
                        <li key={`${c.codePostal} ${c.ville} ${c.adresse}`}>
                          <button type="button" aria-pressed={campusChoisi === c} onClick={() => choisirCampus(c)}>
                            {c.ville}{c.codePostal ? ` (${c.codePostal})` : ''}
                            <small>{c.adresse || (c.codePostal ? 'Ville de l’école dans l’annuaire' : 'Ville de l’école dans l’annuaire : tape le code postal')}{c.pays && c.pays !== 'France' ? ` · ${c.pays}` : ''}</small>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
              </div>
            )}
            <Champ nom="al-p6" libelle="Ville" valeur={ville} changer={setVille} />
            <Champ nom="al-p7" libelle="Code postal" valeur={codePostal} changer={setCodePostal} chiffres />
            <Champ nom="al-p8" libelle="Année de début" valeur={debut} changer={setDebut} chiffres />
            <Champ nom="al-p9" libelle="Année de fin (prévue)" valeur={fin} changer={setFin} chiffres />
          </div>
          {morceau(prenom) && morceau(nomFamille) && <p className="al-sub">Ta boîte sera <strong>{adresseProton(prenom, nomFamille)}</strong>. Le serveur la crée, puis remplit ton inscription LinkedIn avec cette adresse (statut : étudiante). Puzzle, code ou téléphone : c’est toi qui les fais.</p>}
          {probleme && <p className="al-sub al-manque">{probleme}</p>}
          <button type="button" className="btn btn-ghost lk-gate-btn lkl-btn" disabled={busy || !accord || !!probleme}
            onClick={() => void ouvrir(courante, true, { prenom: prenom.trim(), nom: nomFamille.trim(), mdp: mdpChoisi },
              { ecole: ecoleChoisie?.name ?? ecole.trim(), ville: ville.trim(), codePostal: codePostal.trim(), debut: annee(debut) as number, fin: annee(fin) as number })}>
            <svg className="lk-g-logo" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="3" y="5" width="18" height="14" rx="2" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M3.8 6.5l8.2 6.2 8.2-6.2" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" /></svg>
            {busy ? 'Ouverture…' : 'Créer ma boîte Proton et mon LinkedIn'}
          </button>
        </div>
        {erreur && <p className="help" role="alert">{erreur}</p>}
      </div>
      {bas}
    </div>
  );
}
