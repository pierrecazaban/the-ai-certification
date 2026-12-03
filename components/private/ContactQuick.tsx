'use client';

import { createContext, useContext, useState, useTransition, type CSSProperties, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { contactStatusQuickAction } from '@/lib/prospectionActions';

// Contacts donnés (03/12, Pierre : « quand je clique sur C'est fait ça prend beaucoup trop de temps ») : le bouton ne
// recharge plus toute la page admin avant de répondre. La ligne disparaît tout de suite de sa liste, l'enregistrement part
// en arrière-plan, puis la page se met à jour sans bloquer (la ligne apparaît dans l'autre liste, les compteurs suivent).
// En cas d'échec, la ligne revient.

const RowCtx = createContext<((gone: boolean) => void) | null>(null);

/** Une ligne du tableau, que ses boutons peuvent faire disparaître tout de suite. */
export function ContactRowShell({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  const [gone, setGone] = useState(false);
  return (
    <RowCtx.Provider value={setGone}>
      <tr style={gone ? { display: 'none' } : style}>{children}</tr>
    </RowCtx.Provider>
  );
}

/** C'est fait, Invalide, C'est bon, Annuler : `leaves` quand la ligne change de liste. */
export function ContactQuickButton({ id, status, label, green = false, leaves = true }: {
  id: string; status: 'contacted' | 'invalid' | 'new'; label: string; green?: boolean; leaves?: boolean;
}) {
  const hide = useContext(RowCtx);
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button className={`btn btn-sm ${green ? 'btn-green' : 'btn-ghost'}`} type="button" disabled={pending}
      onClick={() => {
        if (leaves) hide?.(true);
        start(async () => {
          const ok = await contactStatusQuickAction(id, status).catch(() => false);
          if (!ok) hide?.(false);
          router.refresh();
        });
      }}>
      {label}
    </button>
  );
}
