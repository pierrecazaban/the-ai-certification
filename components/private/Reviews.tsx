import { sql } from '@/lib/db';
import { programBySlug } from '@/lib/catalog';
import { PRIVATE_SLUGS } from '@/lib/private';
import { nameCase } from '@/lib/names';
import ReviewsToggle from '@/components/private/ReviewsToggle';
import { SITE_DOMAIN } from '@/lib/site';

// Page publique des avis Trustpilot du site (29/11). Les élèves, eux, sont envoyés sur /evaluate/ pour en écrire un.
const TRUSTPILOT_PAGE = `https://www.trustpilot.com/review/${SITE_DOMAIN}`;

// Bloc « Avis » de l'admin (23/11) : la note sur 5 et le commentaire que chaque élève laisse après son certificat
// (certificates.rating, rating_comment, rated_at), du plus récent au plus ancien, avec la moyenne et la répartition.
// En haut de « Avis & tickets » depuis le 29/11 : la liste est repliée sous « Voir les avis », juste sous les barres,
// pour garder les tickets près (ReviewsToggle).
const dt = (v: string | Date) => new Date(v).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' });

function Stars({ n }: { n: number }) {
  return (
    <span className="rv-stars" role="img" aria-label={`${n} sur 5`}>
      {[1, 2, 3, 4, 5].map((i) => <span key={i} className={i <= n ? 'on' : ''} aria-hidden="true">★</span>)}
    </span>
  );
}

type Row = Record<string, any>; // une ligne de sql(), comme dans lib/db.ts

function Item({ r }: { r: Row }) {
  return (
    <li>
      <div className="rv-top">
        <Stars n={Number(r.rating)} />
        <small>{r.rated_at ? dt(r.rated_at) : ''}</small>
      </div>
      {r.rating_comment ? <p>{r.rating_comment}</p> : <p className="rv-none">Pas de commentaire.</p>}
      <small className="rv-who">{nameCase(r.holder_name)} · {r.email}{r.school ? ` · ${r.school}` : ''}{programBySlug(r.program)?.title ? ` · ${programBySlug(r.program)!.title}` : ''}{Number(r.rating) === 5 ? ` · Trustpilot : ${r.tp_clicked_at ? `a cliqué${Number(r.tp_clicks) > 1 ? ` (${r.tp_clicks} fois)` : ''}` : r.tp_shown_at ? 'écran vu, pas de clic' : 'écran pas encore vu'}` : ''}</small>
    </li>
  );
}

export default async function Reviews({ stars, status = '' }: { stars: string; status?: string }) {
  const only = /^[1-5]$/.test(stars) ? Number(stars) : 0;
  const rows = await sql(
    `select c.reference, c.holder_name, c.program, c.rating, c.rating_comment, c.rated_at, c.tp_shown_at, c.tp_clicked_at, c.tp_clicks, u.email,
       (select coalesce(nullif(un.short_name, ''), un.name) from registrations r join universities un on un.id = r.university_id where r.user_id = c.user_id order by r.created_at desc limit 1) as school
     from certificates c join users u on u.id = c.user_id
     where c.rating is not null order by c.rated_at desc nulls last limit 1000`,
  );
  const [counts] = await sql('select count(*)::int as certs, count(rating)::int as rated from certificates');
  const total = rows.length;
  const avg = total ? rows.reduce((s, r) => s + Number(r.rating), 0) / total : 0;
  const per = [5, 4, 3, 2, 1].map((n) => ({ n, count: rows.filter((r) => Number(r.rating) === n).length }));
  const shown = only ? rows.filter((r) => Number(r.rating) === only) : rows;
  // Écran Trustpilot (5 étoiles seulement), compté depuis le 23/11 : qui l'a vu, qui a cliqué sur le bouton.
  const five = rows.filter((r) => Number(r.rating) === 5);
  const tpSeen = five.filter((r) => r.tp_shown_at).length;
  const tpClicked = five.filter((r) => r.tp_clicked_at).length;
  // Le filtre de statut des tickets, dessous, est gardé quand on filtre les avis.
  const keep = /^(open|answered|closed)$/.test(status) ? `&status=${status}` : '';
  const href = (n: number) => `/${PRIVATE_SLUGS.admin}?tab=tickets${n ? `&stars=${n}` : ''}${keep}#avis`;

  return (
    <section className="cx-card">
      <div className="cx-toolbar">
        <h2>Avis <small>({total})</small></h2>
      </div>
      {/* key : recréé à chaque filtre d'étoiles, pour que la liste s'ouvre d'office avec un filtre. */}
      <ReviewsToggle
        key={only}
        open={only > 0}
        extra={
          <a className="rv-btn rv-tp-btn" href={TRUSTPILOT_PAGE} target="_blank" rel="noopener noreferrer" aria-label="Voir les avis Trustpilot (nouvel onglet)">
            Voir les avis
            {/* Logo Trustpilot (29/11) : l'étoile officielle (tracé Simple Icons, vert de la marque) et le nom. */}
            <span className="rv-tp-logo" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="17" height="17"><path fill="#00B67A" d="M17.227 16.67l2.19 6.742-7.413-5.388 5.223-1.354zM24 9.31h-9.165L12.005.589l-2.84 8.723L0 9.3l7.422 5.397-2.84 8.714 7.422-5.388 4.583-3.326L24 9.311z" /></svg>
              Trustpilot
            </span>
            <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true"><path d="M4.5 2H10v5.5M10 2 3 9" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </a>
        }
        avg={
          <div className="rv-avg">
            <strong>{total ? avg.toFixed(1).replace('.', ',') : '—'}</strong>
            <Stars n={Math.round(avg)} />
            <small>{total} avis · {counts.certs} certificat{counts.certs === 1 ? '' : 's'} délivré{counts.certs === 1 ? '' : 's'}</small>
          </div>
        }
        bars={
          <div className="rv-bars">
            {per.map((p) => (
              <a key={p.n} href={href(only === p.n ? 0 : p.n)} className={only === p.n ? 'on' : ''} aria-label={`${p.count} avis à ${p.n} étoiles`}>
                <span>{p.n} ★</span>
                <i><b style={{ width: `${total ? Math.round((p.count / total) * 100) : 0}%` }} /></i>
                <em>{p.count}</em>
              </a>
            ))}
          </div>
        }
        note={
          <p className="help" title="L’écran Trustpilot ne s’affiche qu’après une note de 5 étoiles. Compté depuis le 23/11. Un clic veut dire que l’élève a ouvert Trustpilot, pas qu’il y a déposé son avis.">
            Écran Trustpilot (5 étoiles seulement) : {five.length} note{five.length > 1 ? 's' : ''} à 5 étoiles · vu par {tpSeen} · {tpClicked} {tpClicked > 1 ? 'ont' : 'a'} cliqué sur le bouton{tpSeen ? ` (${Math.round((tpClicked / tpSeen) * 100)} %)` : ''}
          </p>
        }
        list={
          <>
            {only > 0 && <p className="help"><a href={href(0)}>← Tous les avis</a> · seulement les {only} étoiles</p>}
            <ul className="rv-list">
              {shown.map((r) => <Item key={r.reference} r={r} />)}
              {shown.length === 0 && <li className="rv-none">Aucun avis pour l’instant.</li>}
            </ul>
          </>
        }
      />
    </section>
  );
}
