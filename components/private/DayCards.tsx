'use client';
import { useEffect } from 'react';

// Cartes des jours du calendrier (29/11) : le serveur les dessine toutes d'avance, cachées. Ici, un clic sur un jour en
// ouvre une TOUT DE SUITE, montée du bas (avant : un aller-retour au serveur et toute la page redessinée à chaque clic).
// Fermeture : le fond, la croix ou Échap. L'adresse suit (?jour=…) sans recharger, pour qu'un lien direct ouvre le jour.
export default function DayCards({ close }: { close: string }) {
  useEffect(() => {
    const root = document.documentElement;
    // Écran tactile (iPhone…) : pas de focus sur la carte à l'ouverture, Safari peut faire défiler la page pour la montrer.
    const touch = window.matchMedia('(hover: none), (pointer: coarse)').matches;
    const opened = () => document.querySelector<HTMLElement>('.md.open');
    const select = (day: string | null) => {
      document.querySelectorAll('.sc-day.sel').forEach((el) => el.classList.remove('sel'));
      if (day) document.querySelector(`[data-open-day="${day}"]`)?.classList.add('sel');
    };
    const shut = () => {
      const m = opened();
      if (!m) return;
      m.classList.remove('open');
      m.setAttribute('aria-hidden', 'true');
      root.classList.remove('md-lock');
      history.replaceState(history.state, '', close);
      select(null);
      if (!touch) document.querySelector<HTMLElement>(`[data-open-day="${m.dataset.dayCard}"]`)?.focus({ preventScroll: true });
    };
    const show = (day: string, href: string) => {
      const m = document.getElementById(`md-${day}`);
      if (!m) return false;
      const other = opened();
      if (other && other !== m) { other.classList.remove('open'); other.setAttribute('aria-hidden', 'true'); }
      m.removeAttribute('aria-hidden');
      m.classList.add('open');
      root.classList.add('md-lock');
      history.replaceState(history.state, '', href);
      select(day);
      if (!touch) m.querySelector<HTMLElement>('.md-card')?.focus({ preventScroll: true }); // Tab mène ensuite à la croix
      return true;
    };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const t = e.target as Element | null;
      const day = t?.closest<HTMLAnchorElement>('a[data-open-day]');
      if (day && show(day.dataset.openDay ?? '', day.href)) { e.preventDefault(); return; }
      if (t?.closest('[data-close-day]')) { e.preventDefault(); shut(); }
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') shut(); };
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey);
    if (opened()) root.classList.add('md-lock'); // ouverte dès l'arrivée (?jour=…)
    return () => {
      document.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKey);
      root.classList.remove('md-lock');
    };
  }, [close]);
  return null;
}
