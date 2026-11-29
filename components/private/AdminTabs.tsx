'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { logSeen } from '@/components/private/PageSeen';

// Dashboard, Communication et Prospection à bascule instantanée (29/11, à sa demande) : les trois onglets sont déjà dans
// la page (AdminConsole les rend ensemble), un clic sur l'onglet montre l'un et cache les autres, sans aller-retour au
// serveur. Chaque onglet garde sa place, son défilement et son adresse (?podium=taux, ?contacts=faits…) quand on revient.
// Un rechargement repart du serveur ; après plus d'une minute, une bascule rafraîchit aussi les chiffres en arrière-plan.
const STALE_MS = 60_000;
/** The journal line of an admin page (same as app/[locale]/page.tsx): tab, search, filter, open item. */
const seenOf = (search: string) => {
  const p = new URLSearchParams(search);
  return ['tab', 'q', 'status', 'id'].filter((k) => p.get(k)).map((k) => `${k}=${(p.get(k) ?? '').slice(0, 60)}`).join(' · ') || 'tab=apercu';
};

export default function AdminTabs({ current: initial, panels, urls, merged }: {
  current: string;
  panels: Record<string, ReactNode>;
  /** The address (search part) each tab was rendered with: the asked one with all its parameters, the others plain. */
  urls: Record<string, string>;
  /** Former tab names and the tab they now open (MERGED of AdminConsole). */
  merged: Record<string, string>;
}) {
  const ids = Object.keys(panels);
  const router = useRouter();
  const search = useSearchParams();
  const [current, setCurrent] = useState(initial);
  const currentRef = useRef(initial);
  const last = useRef<Record<string, string>>({ ...urls });
  const scroll = useRef<Record<string, number>>({});
  const renderedAt = useRef(Date.now());

  // A new render from the server (refresh, action, link inside a tab): its addresses become the reference.
  const urlsKey = JSON.stringify(urls);
  useEffect(() => {
    last.current = { ...last.current, ...urls };
    renderedAt.current = Date.now();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlsKey]);

  const show = (t: string, push: boolean) => {
    const from = currentRef.current;
    if (t === from) return;
    scroll.current[from] = window.scrollY;
    if (push) {
      last.current[from] = window.location.search;
      window.history.pushState(null, '', window.location.pathname + (last.current[t] || `?tab=${t}`));
    }
    currentRef.current = t;
    setCurrent(t);
    logSeen('Page admin ouverte', seenOf(window.location.search));
    requestAnimationFrame(() => window.scrollTo(0, scroll.current[t] ?? 0));
    if (Date.now() - renderedAt.current > STALE_MS) {
      renderedAt.current = Date.now();
      router.refresh();
    }
  };

  // Back and forward buttons: the address says which tab to show.
  const raw = search.get('tab') ?? '';
  const asked = merged[raw] ?? raw;
  // Like the server: an unknown name opens the Dashboard (first tab); settings and e-mails are pages of their own.
  const inUrl = ids.includes(asked) ? asked : asked === 'reglages' || asked === 'emails' ? null : ids[0];
  useEffect(() => {
    if (inUrl && inUrl !== currentRef.current) show(inUrl, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inUrl]);

  // The tabs of the header: caught before Next's own link handler (capture phase on window). The tab already open
  // keeps its usual link (back to its plain page, e.g. from an open ticket to the list).
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[data-admin-tab]');
      const t = a?.getAttribute('data-admin-tab') ?? '';
      if (!t || !ids.includes(t) || t === currentRef.current) return;
      e.preventDefault();
      show(t, true);
    };
    window.addEventListener('click', onClick, true);
    return () => window.removeEventListener('click', onClick, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The highlighted tab of the header follows.
  useEffect(() => {
    document.querySelectorAll('a[data-admin-tab]').forEach((a) => {
      if (a.getAttribute('data-admin-tab') === current) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
  }, [current]);

  return (
    <>
      {ids.map((t) => (
        <div key={t} className="adm-tab" hidden={t !== current}>{panels[t]}</div>
      ))}
    </>
  );
}
