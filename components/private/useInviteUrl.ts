'use client';

import { useEffect, useState } from 'react';
import { inviteUrlOfDayAction } from '@/lib/inviteActions';

// Lien d'invitation du jour (01/12) : le code au bout du lien change chaque jour à minuit, heure de Paris, et celui de la
// veille ne marche plus. Une page restée ouverte reprend donc d'elle-même le lien du jour : à l'affichage, juste après
// minuit, et dès qu'on y revient un autre jour. Le bouton « copier » a ainsi toujours un lien valable sous la main, sans
// attendre le serveur au moment du clic (Safari refuse de copier après une attente).
const parisDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());

function msToParisMidnight() {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
  const v = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return (86_400 - (v('hour') * 3600 + v('minute') * 60 + v('second'))) * 1000;
}

// Une seule demande pour toute la page quand plusieurs blocs montrent le lien au même moment (carte du cadeau, pyramide) ;
// jamais une réponse de la veille : la demande est refaite dès que le jour a changé ou que 5 secondes ont passé.
let last: { at: number; day: string; link: Promise<string> } | null = null;
function linkOfDay() {
  const day = parisDay();
  if (!last || last.day !== day || Date.now() - last.at > 5000) last = { at: Date.now(), day, link: inviteUrlOfDayAction() };
  return last.link;
}

export function useInviteUrl(initial: string) {
  const [url, setUrl] = useState(initial);
  useEffect(() => setUrl(initial), [initial]);
  useEffect(() => {
    let day = '';
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const refresh = async () => {
      const asked = parisDay();
      try {
        const fresh = await linkOfDay();
        if (!stopped && fresh) { setUrl(fresh); day = asked; }
      } catch { /* hors ligne : nouvel essai au prochain passage */ }
    };
    // Un passage juste après minuit, et au moins un toutes les demi-heures (ordinateur sorti de veille, changement d'heure).
    const plan = () => {
      timer = setTimeout(async () => {
        if (parisDay() !== day) await refresh();
        if (!stopped) plan();
      }, Math.min(msToParisMidnight() + 1500, 30 * 60_000));
    };
    const onShow = () => { if (document.visibilityState === 'visible' && parisDay() !== day) void refresh(); };
    // À l'affichage aussi : la page a pu être préparée la veille (préchargement, retour arrière du navigateur).
    void refresh();
    plan();
    document.addEventListener('visibilitychange', onShow);
    window.addEventListener('pageshow', onShow);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', onShow);
      window.removeEventListener('pageshow', onShow);
    };
  }, []);
  return url;
}
