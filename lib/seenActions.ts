'use server';
import { currentUser } from './auth';
import { logAdmin } from './adminLog';

// Journal des pages ouvertes par un admin (29/11) : écrit quand la page est vraiment affichée, plus pendant son rendu.
// Les vues (Admin, Student, Ambassador) sont préchargées pour s'ouvrir sans attendre, et un préchargement ne se
// distingue pas d'une ouverture côté serveur : il aurait laissé de fausses lignes. Les onglets instantanés de l'admin
// passent aussi par ici à chaque bascule. Seuls ces deux libellés, et seulement pour un admin connecté.
const ACTIONS = ['Page admin ouverte', 'Vue ambassadeur ouverte'] as const;

export async function pageSeenAction(action: string, detail: string) {
  if (!(ACTIONS as readonly string[]).includes(action)) return;
  const user = await currentUser();
  if (!user || user.role !== 'admin') return;
  await logAdmin(action, String(detail ?? '').slice(0, 500), user);
}
