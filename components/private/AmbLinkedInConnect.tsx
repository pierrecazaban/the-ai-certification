'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ambConnectAction } from '@/lib/prospectionActions';
import LinkedInLive from '@/components/private/LinkedInLive';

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
};

// La page plein écran est en français (29/11, demande de Pierre : « tout le texte en français à part Connect my LinkedIn »).
const ERRORS_FR: Record<string, string> = {
  reserved: 'Seuls les ambassadeurs peuvent connecter un compte LinkedIn.',
  off: 'La prospection avec LinkedIn est en pause pour le moment.',
  full: 'Toutes les places du pilote sont prises pour le moment. Réessaie dans quelques jours.',
  stopping: 'Ta connexion précédente est encore en train d’être effacée. Réessaie dans une minute.',
  key: 'Le service de connexion n’est pas prêt. Réessaie plus tard.',
};

const TEXTS_FR = {
  opening: 'Ouverture de LinkedIn…',
  hint: 'C’est la vraie page de connexion LinkedIn. Tape ton e-mail, ton mot de passe et ton code comme d’habitude : ils ne vont qu’à LinkedIn.',
  connected: 'Ton LinkedIn est connecté{nom}. L’assistant commence à son prochain passage.',
  failed: 'La connexion n’a pas marché. Réessaie.',
  closed: 'La connexion est fermée.',
  network: 'La connexion avec le serveur a été coupée.',
  retry: 'Réessayer',
  cancel: 'Annuler',
  screen: 'Page de connexion LinkedIn',
};

// Création d'un compte (02/12, demande de Pierre : « l'ambassadeur peut soit connecter son compte soit créer un compte
// LinkedIn ») : même connexion en direct, mais le serveur ouvre la vraie page d'inscription de LinkedIn et n'enregistre le
// compte qu'à la fin des étapes d'accueil. Le compte est créé depuis l'IP attribuée à l'ambassadeur (un compte = un proxy).
const TEXTS_CREATE = {
  ...TEXTS,
  hint: 'This is the real LinkedIn sign-up page. Create your account with your real name and your email: everything goes to LinkedIn only. Go through LinkedIn’s welcome steps to the end.',
  connected: 'Your LinkedIn account is created and connected{nom}. The assistant starts with its next pass.',
  screen: 'LinkedIn sign-up page',
};
const TEXTS_CREATE_FR = {
  ...TEXTS_FR,
  hint: 'C’est la vraie page d’inscription LinkedIn. Crée ton compte avec ton vrai nom et ton e-mail : tout va directement à LinkedIn. Va jusqu’au bout des étapes d’accueil de LinkedIn.',
  connected: 'Ton compte LinkedIn est créé et connecté{nom}. L’assistant commence à son prochain passage.',
  screen: 'Page d’inscription LinkedIn',
};

// Un seul bouton (26/11, demande de Pierre : plus de case à cocher) : l'appui vaut accord, il est daté sur le site
// (consent_at) et ouvre tout de suite la connexion LinkedIn. Dans l'aperçu de l'admin, l'appui dit pourquoi rien ne s'ouvre.
// `icon` (page plein écran, 29/11) : le logo LinkedIn dans le bouton, comme sur la maquette de Pierre. `fr` : textes en
// français, sauf « Connect my LinkedIn ».
export default function AmbLinkedInConnect({ mode, preview = false, icon = false, fr = false }: { mode: 'start' | 'resume'; preview?: boolean; icon?: boolean; fr?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<'' | 'connect' | 'create'>('');
  const [error, setError] = useState('');
  const [pass, setPass] = useState<{ token: string; url: string; create: boolean } | null>(null);

  const start = async (create = false) => {
    setError('');
    if (preview) { setError('Aperçu : la connexion LinkedIn se fait depuis un compte ambassadeur, pas depuis le compte admin.'); return; }
    setBusy(create ? 'create' : 'connect');
    try {
      const r = await ambConnectAction(true);
      if (r.ok) setPass({ token: r.token, url: r.url, create });
      else setError((fr ? ERRORS_FR : ERRORS)[r.error] ?? (fr ? 'Un problème est survenu. Réessaie.' : 'Something went wrong. Try again.'));
    } catch {
      setError(fr ? 'Un problème est survenu. Réessaie.' : 'Something went wrong. Try again.');
    } finally {
      setBusy('');
    }
  };

  if (pass) {
    return (
      <LinkedInLive
        wsUrl={pass.url}
        token={pass.token}
        texts={pass.create ? (fr ? TEXTS_CREATE_FR : TEXTS_CREATE) : fr ? TEXTS_FR : TEXTS}
        creation={pass.create}
        onConnected={() => router.refresh()}
        // A pass opens only once: “Try again” asks the site for a new one (same choice: sign in or create).
        onRetry={() => { const create = pass.create; setPass(null); void start(create); }}
      />
    );
  }
  return (
    <div className="lk-start">
      <div className="lk-start-btns">
        <button type="button" className={icon ? 'btn btn-green lk-gate-btn' : 'btn btn-green'} disabled={!!busy} onClick={() => start(false)}>
          {icon && (
            <svg className="lk-btn-logo" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <rect width="24" height="24" rx="4" fill="currentColor" />
              <path fill="#FFB626" d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452z" />
            </svg>
          )}
          {busy === 'connect' ? (fr ? 'Ouverture…' : 'Opening…') : mode === 'start' ? 'Connect my LinkedIn' : fr ? 'Me reconnecter à LinkedIn' : 'Sign in to LinkedIn again'}
        </button>
        {mode === 'start' && (
          <button type="button" className="btn btn-ghost lk-create-btn" disabled={!!busy} onClick={() => start(true)}>
            {busy === 'create' ? (fr ? 'Ouverture…' : 'Opening…') : fr ? 'Créer un compte LinkedIn' : 'Create a LinkedIn account'}
          </button>
        )}
      </div>
      {error && <p className="help" role="alert">{error}</p>}
    </div>
  );
}
