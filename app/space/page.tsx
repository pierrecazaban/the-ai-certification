import { shownId } from '@/lib/auth';
import type { Metadata } from 'next';
import Link from 'next/link';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { LearnerHeader } from '@/components/private/ConsoleHeaders';
import AccountMenu from '@/components/private/AccountMenu';
import { currentUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { programBySlug, STUDENT_PROGRAM } from '@/lib/catalog';
import { member } from '@/lib/i18n/member';
import { learn } from '@/lib/i18n/learn';
import { hasCourse } from '@/lib/learning';
import { examPassMark, examSize, getProgress, type Progress } from '@/lib/learning/progress';
import { dailyGoal } from '@/lib/learning/pace';
import { PaceGoal } from '@/components/learning/PaceBlocks';
import ArtGate from '@/components/learning/ArtGate';
import { resetMyProgressAction, simulatePassedExamAction } from '@/lib/learnActions';
import { formatDate, isLocale, LOCALES, type Locale } from '@/lib/locales';
import { localeFromSearch } from '@/lib/requestLocale';
import { PRIVATE_SLUGS } from '@/lib/private';
import { noteLoginArrival } from '@/lib/loginArrivals';
import { memberLog } from '@/lib/saleLog';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'The AI Certification', robots: { index: false, follow: false } };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
type Owned = { program: string; reference: string; paid_at: string; progress: Progress };

// Nouvelles cartes de module (1/12, maquette à illustrations 3D animées) : montrées d'abord à l'équipe, dans la vue élève de
// l'admin ; les élèves gardent l'ancienne liste tant que ce n'est pas validé. Passer à true pour l'ouvrir à tout le monde.
const NEW_CARDS_FOR_ALL = false;

// The learner's space: every course they bought (modules, exam, certificate), open as soon as the payment is confirmed.
// Admins see every written course here, to follow it like a learner.
export default async function SpacePage({ searchParams }: Props) {
  const queryLocale = await localeFromSearch(searchParams);
  const user = await currentUser();
  const search = await searchParams;
  // D'où vient la visite (28/11, /admin › Réglages), sans adresse IP. Sans session : notée ici, puis renvoi vers la connexion.
  if (!user) {
    await noteLoginArrival('/space (sans session)', search);
    redirect(`/login?lang=${queryLocale}`);
  }
  const preview = user.role === 'admin';
  const newCards = NEW_CARDS_FOR_ALL || preview;
  const avif = newCards && animatedAvifOk((await headers()).get('user-agent') ?? '');
  const ambassador = user.role === 'ambassador';
  const locale: Locale = isLocale(user.locale) ? user.locale : queryLocale;
  const t = member(locale).space;
  const l = learn(locale);

  const regs = await sql(
    `select r.reference, r.program, r.paid_at from registrations r where r.user_id = $1 and r.status = 'paid' order by r.paid_at desc`,
    [user.id],
  );
  const paid = [...new Map(regs.map((r) => [r.program as string, r])).values()];
  // Connecté : l'arrivée est notée avec les numéros d'inscription payés du membre (registre + /admin › Réglages).
  const refs = regs.map((r) => String(r.reference));
  if (user.role !== 'admin') memberLog('espace', refs, user.role);
  await noteLoginArrival('/space', search, { staff: user.role === 'admin', who: refs.join(' ') });
  const entries = preview
    ? // The admin's student view shows the student course only (the €30 one).
      [paid.find((r) => r.program === STUDENT_PROGRAM) ?? { program: STUDENT_PROGRAM, reference: 'TEST', paid_at: new Date().toISOString() }]
    : [
        // Ambassadors try the student course they recommend, like any student, plus whatever they bought.
        ...(ambassador && !paid.some((r) => r.program === STUDENT_PROGRAM)
          ? [{ program: STUDENT_PROGRAM, reference: 'AMBASSADOR', paid_at: new Date().toISOString() }]
          : []),
        ...paid.filter((r) => hasCourse(r.program)),
      ];
  const owned: Owned[] = [];
  for (const r of entries) {
    const progress = await getProgress(user.id, locale, r.program);
    if (progress) owned.push({ program: r.program, reference: r.reference, paid_at: new Date(r.paid_at).toISOString(), progress });
  }
  // Bought before their course was written: shown as an outline.
  const pending = paid.filter((r) => !hasCourse(r.program) && programBySlug(r.program));
  const accessUntil = (paidAt: string) => formatDate(new Date(new Date(paidAt).setMonth(new Date(paidAt).getMonth() + 6)).toISOString(), locale);

  // The hero leads to the next step of the first course not finished yet.
  const current = owned.find((o) => !o.progress.certificate) ?? owned[0];
  const nextStep = current ? stepOf(current, l) : null;
  // Rythme conseillé (23/11) : l'objectif d'aujourd'hui, tant que le certificat n'est pas obtenu.
  const today = current && !current.progress.certificate ? await dailyGoal(user.id, current.progress) : null;

  return (
    <div lang={LOCALES[locale].lang}>
      <LearnerHeader
        user={user}
        locale={locale}
      />
      <main id="main" className="register hero-bands bands-clip sp-page">
        {/* Nouvelles cartes : la page n'apparaît qu'une fois toutes les illustrations chargées. */}
        {newCards && <ArtGate />}
        <div className="container" style={{ maxWidth: 900 }}>
          {current && nextStep ? (
            <section className={`sp-hero${preview || ambassador ? ' is-console' : ''}`}>
              <div className="sp-hero-text">
                <span className="sp-accent" aria-hidden="true" />
                <span className="eyebrow">{current.progress.course.title}</span>
                <h1>{t.hello(user.first_name || '').replace(/\s+$/, '')}</h1>
                <div className="sp-progress">
                  <div className="space-bar"><span style={{ width: `${current.progress.percent}%` }} /></div>
                  <span>{l.overall(current.progress.percent)}</span>
                </div>
                {today && <PaceGoal locale={locale} {...today} modules={current.progress.course.modules.length} />}
              </div>
              <img className="sp-hero-mascot" src={current.progress.certificate ? '/assets/course/certified.webp' : '/assets/course/welcome.webp'} alt="" width={190} height={190} />
              <p className="sp-hero-cta">
                <Link className="btn sp-cta" href={nextStep.href}>
                  <svg className="sp-cta-play" width="18" height="20" viewBox="0 0 18 20" aria-hidden="true"><path d="M2 1.5v17l15-8.5z" fill="currentColor" /></svg>
                  <span>{nextStep.label}</span>
                </Link>
              </p>
              {!preview && !ambassador && <div className="sp-account"><AccountMenu name={user.first_name} email={shownId(user)} role={t.title} signOut={t.logout} light /></div>}
            </section>
          ) : (
            <div className="space-head">
              <div>
                <span className="eyebrow">{t.title}</span>
                <h1>{t.hello(user.first_name || '')}</h1>
              </div>
              {!preview && !ambassador && <AccountMenu name={user.first_name} email={shownId(user)} role={t.title} signOut={t.logout} light />}
            </div>
          )}

          {owned.map((o) => (
            newCards
              ? <CourseRows key={o.program} owned={o} locale={locale} showTitle={owned.length > 1} avif={avif} />
              : <CourseRowsClassic key={o.program} owned={o} locale={locale} showTitle={owned.length > 1} />
          ))}


          {pending.map((r) => {
            const p = programBySlug(r.program)!;
            return (
              <section key={r.program} className="space-module">
                <h2><span className="eyebrow">Certification</span>{p.title}</h2>
                <p className="help">{t.reference}: {r.reference} · {t.accessUntil(accessUntil(new Date(r.paid_at).toISOString()))}</p>
                {p.modules.map((m, i) => (
                  <div key={m.title}>
                    <h3 style={{ fontSize: 17, margin: '16px 0 6px' }}>{l.module(i + 1)} · {m.title}</h3>
                    <ul style={{ display: 'block', paddingLeft: 18, listStyle: 'disc' }}>{m.lessons.map((x) => <li key={x}>{x}</li>)}</ul>
                  </div>
                ))}
                <p className="price-alert">{t.contentSoon}</p>
              </section>
            );
          })}

          {owned.length === 0 && pending.length === 0 && <p className="lead">{t.contentSoon}</p>}

          {/* Admin test: wipe one's own progress to follow the courses again from the start. */}
          {preview && (
            <form action={resetMyProgressAction} className="sp-reset">
              <span className="help">Test admin : efface ta progression pour refaire les parcours depuis le début.</span>
              <button className="btn btn-sm" type="submit">Repartir de zéro</button>
            </form>
          )}
          {/* Admin test: pass the final exam without taking it, to see the certificate. */}
          {preview && !current?.progress.certificate && (
            <form action={simulatePassedExamAction} className="sp-reset">
              <span className="help">Test admin : marque l&apos;examen final comme réussi et délivre le certificat à ce nom.</span>
              <input name="holder_first" defaultValue={user.first_name} placeholder="Prénom" required aria-label="Prénom" />
              <input name="holder_last" defaultValue={user.last_name} placeholder="Nom" required aria-label="Nom" />
              <button className="btn btn-sm" type="submit">Simuler examen réussi</button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}

function stepOf({ program, progress }: Owned, l: ReturnType<typeof learn>) {
  const base = `/space/${program}`;
  if (progress.certificate) return { href: `${base}/certificate`, label: l.viewCertificate.replace(/\s*→$/, '') };
  const next = progress.course.modules.find((_, i) => !progress.modules[i].complete);
  if (next) return { href: `${base}/module/${next.id}`, label: `${progress.modules.some((m) => m.lessonsDone) ? l.continue : l.start} · ${next.title}` };
  return { href: `${base}/exam`, label: l.examStart };
}

// Cartes de module (1/12, d'après la maquette fournie) : un rail numéroté à gauche, une carte par module avec ses pastilles,
// sa barre de progression dorée et son illustration 3D animée ; au bout, l'examen final en carte marine, avec l'arche.
function Arrow() {
  return <svg className="mx-arrow" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 12h15M13 6l6 6-6 6" /></svg>;
}

// Les illustrations 3D (public/assets/course/art) : une boucle animée transparente en deux tailles (ordinateur, téléphone)
// et une image fixe, servie à ceux qui ont demandé moins d'animations à leur appareil.
// Une illustration par module, dans l'ordre ; l'arche lumineuse est celle de l'examen final.
const ART = ['sphere', 'cubes', 'ruban', 'reseau'] as const;
// Taille réelle de chaque boucle (largeur, hauteur) : la place est réservée avant le chargement, rien ne saute.
const ART_SIZE: Record<string, [number, number]> = { sphere: [520, 384], cubes: [516, 430], ruban: [520, 325], arche: [520, 520], reseau: [520, 390] };

// La boucle existe en WebP animé (lu partout) et en AVIF animé, trois fois plus léger et plus net. L'AVIF n'est proposé
// qu'aux navigateurs de la famille Chrome : Safari le lit mal selon les versions (saccades, fond noir à la place de la
// transparence), sur Mac comme sur iPhone où tous les navigateurs sont des Safari. Dans le doute : WebP.
function animatedAvifOk(ua: string) {
  return /\bChrome\/\d/.test(ua) && !/iPhone|iPad|iPod|CriOS|FxiOS|EdgiOS/.test(ua);
}

function Art({ name, avif }: { name: string; avif: boolean }) {
  const base = `/assets/course/art/${name}`;
  const size = ART_SIZE[name];
  if (!size) return null;                // illustration pas encore livrée : la carte reste sans image
  const [w, h] = size;
  return (
    <picture className={`mx-art mx-art-${name}`}>
      <source media="(prefers-reduced-motion: reduce)" srcSet={`${base}.webp`} />
      {avif && <source media="(max-width: 640px)" type="image/avif" srcSet={`${base}-loop-s.avif`} />}
      <source media="(max-width: 640px)" srcSet={`${base}-loop-s.webp`} />
      {avif && <source type="image/avif" srcSet={`${base}-loop.avif`} />}
      <img src={`${base}-loop.webp`} alt="" width={w} height={h} loading="eager" decoding="async" />
    </picture>
  );
}

function CourseRows({ owned, locale, showTitle, avif }: { owned: Owned; locale: Locale; showTitle: boolean; avif: boolean }) {
  const l = learn(locale);
  const { program, progress } = owned;
  const base = `/space/${program}`;
  const exam = Math.min(progress.course.exam.length, examSize(progress.course));
  const modules = progress.course.modules;
  // Le module « en cours » : le premier pas encore terminé, tant que le certificat n'est pas obtenu.
  const now = progress.certificate ? -1 : modules.findIndex((_, i) => !progress.modules[i].complete);
  const examNow = !progress.certificate && now === -1;
  return (
    <section className="sp-course">
      {showTitle && (
        <div className="sp-course-head">
          <h2>{progress.course.title}</h2>
          <span>{l.overall(progress.percent)}</span>
        </div>
      )}
      <ol className="mx">
        {modules.map((m, i) => {
          const st = progress.modules[i];
          const steps = st.lessonsTotal + 2;
          const doneSteps = st.lessonsDone + (st.exerciseDone ? 1 : 0) + (st.quizPassed ? 1 : 0);
          const isNow = i === now;
          const label = st.complete ? l.review : st.lessonsDone ? l.continue : l.start;
          return (
            <li key={m.id} className={`mx-row${isNow ? ' is-now' : ''}${st.complete ? ' is-done' : ''}`}>
              <span className="mx-dot" aria-hidden="true">{st.complete ? '✓' : i + 1}</span>
              <Link className="mx-card" href={`${base}/module/${m.id}`}>
                <Art name={ART[i % ART.length]} avif={avif} />
                <span className="mx-pills">
                  <span className="mx-pill">{l.module(i + 1)}</span>
                  {isNow && <span className="mx-pill mx-live"><i aria-hidden="true" />{l.inProgress}</span>}
                  {st.complete && <span className="mx-pill mx-ok">{l.completed}</span>}
                </span>
                <strong className="mx-title">{m.title}</strong>
                <span className="mx-sum">{l.moduleBlurb[m.id] ?? m.summary}</span>
                {/* La ligne du bas : progression à gauche, bouton ou flèche à droite (sur téléphone, une vraie ligne : rien ne se recouvre). */}
                <span className="mx-foot">
                  <span className="mx-prog">
                    <span className="mx-bar"><span style={{ width: `${Math.round((doneSteps / steps) * 100)}%` }} /></span>
                    <span className="mx-count">{l.lessonCount(st.lessonsDone, st.lessonsTotal)}</span>
                  </span>
                  {isNow ? <span className="mx-cta">{label}<Arrow /></span> : <span className="mx-go" title={label}><Arrow /></span>}
                </span>
              </Link>
            </li>
          );
        })}
        <li className={`mx-row is-exam${examNow ? ' is-now' : ''}${progress.certificate ? ' is-done' : ''}`}>
          <span className="mx-dot" aria-hidden="true">{progress.certificate ? '✓' : '★'}</span>
          <Link className="mx-card is-dark is-exam" href={progress.certificate ? `${base}/certificate` : `${base}/exam`}>
            <Art name="arche" avif={avif} />
            <span className="mx-pills">
              <span className="mx-pill">{l.exam}</span>
              {progress.certificate && <span className="mx-pill mx-ok">{l.completed}</span>}
            </span>
            <strong className="mx-title">{progress.certificate ? l.certified : l.examStart}</strong>
            <span className="mx-sum">{l.examLead(exam, examPassMark(exam, progress.course.examPass))}</span>
            <span className="mx-foot">
              {examNow || progress.certificate
                ? <span className="mx-cta">{progress.certificate ? l.viewCertificate.replace(/\s*→$/, '') : l.start}<Arrow /></span>
                : <span className="mx-go"><Arrow /></span>}
            </span>
          </Link>
        </li>
      </ol>
    </section>
  );
}

// L'ancienne liste des modules (22/11) : celle que voient les élèves tant que la nouvelle n'est pas ouverte à tous.
// À supprimer, avec ses styles .sp-module, quand NEW_CARDS_FOR_ALL passe à true.
function Chevron() {
  return <svg className="sp-chev" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>;
}

function CourseRowsClassic({ owned, locale, showTitle }: { owned: Owned; locale: Locale; showTitle: boolean }) {
  const l = learn(locale);
  const { program, progress } = owned;
  const base = `/space/${program}`;
  const exam = Math.min(progress.course.exam.length, examSize(progress.course));
  return (
    <section className="sp-course">
      {showTitle && (
        <div className="sp-course-head">
          <h2>{progress.course.title}</h2>
          <span>{l.overall(progress.percent)}</span>
        </div>
      )}
      <div className="sp-modules">
        {progress.course.modules.map((m, i) => {
          const st = progress.modules[i];
          const steps = st.lessonsTotal + 2;
          const doneSteps = st.lessonsDone + (st.exerciseDone ? 1 : 0) + (st.quizPassed ? 1 : 0);
          return (
            <Link key={m.id} className={`sp-module${st.complete ? ' is-done' : ''}`} href={`${base}/module/${m.id}`}>
              <span className="sp-num" aria-hidden="true">{st.complete ? '✓' : i + 1}</span>
              <div className="sp-module-body">
                <span className="sp-kicker">{l.module(i + 1)}</span>
                <strong>{m.title}</strong>
                <span className="sp-summary">{m.summary}</span>
                <div className="sp-mini">
                  <div className="space-bar"><span style={{ width: `${Math.round((doneSteps / steps) * 100)}%` }} /></div>
                  <span>{l.lessonCount(st.lessonsDone, st.lessonsTotal)} · {l.exercise} {st.exerciseDone ? '✓' : '–'} · {l.quiz} {st.quizBest !== null ? l.score(st.quizBest, m.quiz.length) : '–'}</span>
                </div>
              </div>
              <span className="sp-go"><span className="sp-go-text">{st.complete ? l.review : st.lessonsDone ? l.continue : l.start}</span><Chevron /></span>
            </Link>
          );
        })}
        <Link className="sp-module is-exam" href={progress.certificate ? `${base}/certificate` : `${base}/exam`}>
          <span className="sp-num" aria-hidden="true">★</span>
          <div className="sp-module-body">
            <span className="sp-kicker">{l.exam}</span>
            <strong>{progress.certificate ? l.certified : l.examStart}</strong>
            <span className="sp-summary">{l.examLead(exam, examPassMark(exam, progress.course.examPass))}</span>
          </div>
          <span className="sp-go">{progress.certificate && <span className="sp-go-text">{l.viewCertificate}</span>}<Chevron /></span>
        </Link>
      </div>
    </section>
  );
}
