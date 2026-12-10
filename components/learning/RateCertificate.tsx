import { rateCertificateAction } from '@/lib/learnActions';
import type { LearnDict } from '@/lib/i18n/learn';
import { RATING_COMMENT_MIN } from '@/lib/rating';

// Asked under the certificate, and optional (10/12: the certificate no longer waits for it). When the learner does
// rate: 1-5 stars and a review of at least 25 characters, both required (23/11: the comment could stay empty).
// The stars are radio buttons: listed 5 → 1 and shown reversed, so CSS can light up a star and those before it.
export default function RateCertificate({ program, l, missing, short }: { program: string; l: LearnDict; missing: boolean; short: boolean }) {
  return (
    <form action={rateCertificateAction} className="form rate-form">
      <input type="hidden" name="program" value={program} />
      <fieldset className="rate-fieldset">
        <legend>{l.rateQuestion}</legend>
        <div className="rate-stars">
          {[5, 4, 3, 2, 1].map((n) => (
            <label key={n} title={l.rateStar(n)}>
              <input type="radio" name="rating" value={n} required />
              <span className="rate-star" aria-hidden="true">★</span>
              <span className="rate-label">{l.rateStar(n)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {missing && <p className="error" role="alert">{l.rateMissing}</p>}
      <div className="field">
        <label htmlFor="rate-comment">{l.rateComment}</label>
        <textarea id="rate-comment" name="comment" rows={3} required minLength={RATING_COMMENT_MIN} maxLength={2000} placeholder={l.rateCommentPlaceholder} aria-describedby="rate-comment-help" />
        <p className="help" id="rate-comment-help">{l.rateCommentHelp(RATING_COMMENT_MIN)}</p>
        {short && <p className="error" role="alert">{l.rateShort(RATING_COMMENT_MIN)}</p>}
      </div>
      <div><button className="btn btn-green" type="submit">{l.rateSubmit}</button></div>
    </form>
  );
}
