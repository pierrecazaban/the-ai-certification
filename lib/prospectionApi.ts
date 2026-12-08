import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import {
  accountPlan, accountsForServer, addDiscoveredSchools, recordAccountPhoto, dailyReport, discoveryInput, isAccountId, markSeen, prospectIndex, reconcile,
  recordAnalysis, recordSchoolSearch, recordUrn, setAccountStatus,
} from './prospection';
import { addProspects, firstAlert, log, prospects, type ProspectIn } from './outreach';
import { sendOutreachAlert } from './email';
import { ajouterListe, villeDuCompte } from './ambLinks';
import { expireOpenCheckouts, PAIEMENTS_BLOQUES } from './stripe';

// Routes du script de prospection et du service de Paris (26/11), à côté de celles d'avant (app/api/outreach/[action]).
// Même clé (Authorization: Bearer CALLS_API_KEY), vérifiée par la route avant d'arriver ici. Rend null quand l'action
// n'est pas d'ici : la route garde alors son ancien traitement.
//   GET  plan?account=…                       → quotas, écoles attribuées, écoles couvertes, ce que le compte peut faire
//   GET  queue?status=…&account=…&uncovered=1  → prospects du compte (sans les écoles couvertes si uncovered=1)
//   GET  index?account=…                      → tous les prospects du compte, pour reconnaître chaque conversation
//   GET  accounts?server=paris                → les comptes des ambassadeurs que le serveur de Paris fait tourner
//   GET  discovery                            → noms déjà dans la base, noms vus ailleurs (pour la découverte du jour)
//   GET  reconcile                            → messages vus sans décision depuis 2 h (alerte une fois par jour)
//   GET  bilan                                → bilan du soir de la prospection de Pierre (e-mail une fois par jour)
//   POST prospects {prospects, account}       → nouveaux prospects du compte (avec school_id)
//   POST urn {account, linkedin, urn}         → identifiant interne LinkedIn du prospect (lien de la messagerie)
//   POST seen {account, items:[{linkedin,msg}]}
//   POST analysis {linkedin, account, msg, outcome, contacts, text, fromImage, note}
//   POST photo {account, photo, name}           → photo (JPEG en data URL) et nom LinkedIn du compte, pour /admin (05/12)
//   POST school-search {school_id, account, cursor, foundNew, exhausted}
//   POST schools {schools:[…], source}
//   POST account {id, user_id, status, linkedin_url, name, reason}
//   POST amb-links {texte}                    → liste d'ambassadrices collée (lib/ambLinks.ts, comme dans /admin)
//   POST amb-ville {account, ville}           → ville d'une ambassadrice reliée par /linkedin : ses écoles d'abord là (05/12)

export async function prospectionGet(action: string, req: NextRequest): Promise<NextResponse | null> {
  const q = req.nextUrl.searchParams;
  const account = q.get('account') ?? undefined;
  if (action === 'plan' && account) return NextResponse.json(await accountPlan(account));
  if (action === 'queue' && (account || q.get('uncovered'))) {
    const status = q.get('status') ?? 'found';
    const limit = Math.min(200, Number(q.get('limit') ?? 50) || 50);
    const skip = q.get('uncovered') === '1' ? (await accountPlan(account)).covered.map((s) => s.id) : [];
    return NextResponse.json({ prospects: await prospects(status, limit, isAccountId(account) ? account : 'pierre', skip) });
  }
  if (action === 'index') return NextResponse.json({ prospects: await prospectIndex(account) });
  if (action === 'accounts') return NextResponse.json(await accountsForServer());
  if (action === 'discovery') return NextResponse.json(await discoveryInput());
  if (action === 'reconcile') {
    const r = await reconcile();
    if (r.pending > 0 && (await firstAlert('alerte-registre', 20))) {
      await sendOutreachAlert({
        subject: `Prospection : ${r.pending} message(s) d’étudiant sans décision`,
        lines: [`Ces messages ont été vus par l’agent il y a plus de 2 heures et n’ont pas encore été analysés :`, ...r.rows.slice(0, 15).map((m) => `${m.name ?? m.linkedin} (${m.school ?? ''}) · compte ${m.account}`), 'L’agent réessaie à chaque passage. S’ils restent là, la messagerie LinkedIn a peut-être changé.'],
      }).catch(() => {});
    }
    return NextResponse.json({ pending: r.pending, seen: r.seen, analyzed: r.analyzed });
  }
  // Bilan du soir (03/12) : demandé par l'agent à ses derniers passages (≥ 22 h), parti une fois par jour.
  if (action === 'bilan') {
    const b = await dailyReport();
    const silent = b.read48 > 0 && b.contacts48 === 0;
    let sent = false;
    if (await firstAlert('bilan', 20)) {
      sent = true;
      const ago = (iso: string) => { const h = Math.round((Date.now() - new Date(iso).getTime()) / 36e5); return h < 48 ? `${h} h` : `${Math.round(h / 24)} j`; };
      await sendOutreachAlert({
        subject: `Prospection du jour : ${b.contacts} contact${b.contacts > 1 ? 's' : ''}${b.waiting.length ? ` · ${b.waiting.length} à contacter` : ''}${silent ? ' · ⚠ aucun contact en 48 h' : ''}`,
        lines: [
          `Invitations ${b.invites} · acceptées ${b.accepted} · premiers messages ${b.messaged} · relances ${b.followups}`,
          `Réponses d’étudiants lues ${b.read} · réponses auto ${b.autoReplies} · relances et rappels auto ${b.nudges}`,
          `Contacts obtenus aujourd’hui : ${b.contacts}${b.toHandle ? ` · conversations pour toi : ${b.toHandle}` : ''}${b.errors ? ` · erreurs : ${b.errors}` : ''}`,
          ...(silent ? [`⚠ ${b.read48} réponse(s) d’étudiants lue(s) en 48 h mais aucun contact : quelque chose bloque peut-être (analyse, réponses auto, messagerie).`] : []),
          ...(b.waiting.length ? ['Contacts qui t’attendent (pas encore marqués « Contacté ») :', ...b.waiting.map((w) => `· ${w.name} (${w.school}) · ${w.network} : ${w.value} · depuis ${ago(w.since)}`)] : []),
        ],
      }).catch(() => {});
    }
    return NextResponse.json({ ...b, silent, sent });
  }
  return null;
}

export async function prospectionPost(action: string, body: Record<string, unknown>): Promise<NextResponse | null> {
  if (action === 'prospects' && body?.account !== undefined) {
    const account = isAccountId(body.account) ? body.account : 'pierre';
    const list = (Array.isArray(body.prospects) ? body.prospects : []) as ProspectIn[];
    return NextResponse.json({ added: await addProspects(list, account) });
  }
  if (action === 'urn') return NextResponse.json({ ok: await recordUrn(body.account, body.linkedin, body.urn) });
  if (action === 'photo') return NextResponse.json({ ok: await recordAccountPhoto(body.account, body.photo, body.name) });
  if (action === 'seen') return NextResponse.json({ added: await markSeen(body.account, body.items) });
  if (action === 'analysis') {
    const r = await recordAnalysis(body);
    return NextResponse.json(r, { status: r.ok ? 200 : 400 });
  }
  if (action === 'school-search') {
    const ok = await recordSchoolSearch({ schoolId: body.school_id, account: body.account, cursor: body.cursor, foundNew: body.foundNew, exhausted: body.exhausted });
    return NextResponse.json({ ok }, { status: ok ? 200 : 400 });
  }
  if (action === 'schools') {
    const added = await addDiscoveredSchools(Array.isArray(body.schools) ? body.schools : [], String(body.source ?? 'découverte'));
    return NextResponse.json({ added });
  }
  if (action === 'amb-links') return NextResponse.json(await ajouterListe(String(body.texte ?? '').slice(0, 400_000)));
  // Paiements bloqués (08/12, Pierre) : ferme chez Stripe les pages de paiement de ce site encore ouvertes.
  if (action === 'paiements-fermer') {
    if (!PAIEMENTS_BLOQUES) return NextResponse.json({ error: 'paiements ouverts' }, { status: 409 });
    const r = await expireOpenCheckouts();
    await log('info', `Paiements bloqués : ${r.fermees} page(s) de paiement Stripe encore ouverte(s) fermée(s)`);
    return NextResponse.json(r);
  }
  if (action === 'amb-ville') {
    const r = await villeDuCompte(String(body.account ?? ''), String(body.ville ?? ''));
    return NextResponse.json(r, { status: r.ok ? 200 : 400 });
  }
  if (action === 'account') {
    const r = await setAccountStatus(body);
    if (!r.ok) await log('compte', `Mise à jour refusée pour ${String(body.id ?? '?')} : ${r.error}`);
    return NextResponse.json(r, { status: r.ok ? 200 : 400 });
  }
  return null;
}
