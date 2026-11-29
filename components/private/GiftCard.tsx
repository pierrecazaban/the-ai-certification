import { claimGiftAction } from '@/lib/privateActions';
import { GIFT_CENTS, GIFT_CURRENCY, GIFT_NEEDED, type GiftReason, type GiftStatus } from '@/lib/gift';
import { GiftInvite } from '@/components/private/GiftClient';

// Cadeau de bienvenue (29/11) : 100 € bloqués dans le solde, débloqués par 3 ambassadeurs venus de nouvelles écoles.

export const giftAmount = () =>
  new Intl.NumberFormat('en-GB', { style: 'currency', currency: GIFT_CURRENCY, minimumFractionDigits: 2 }).format(GIFT_CENTS / 100);

const REASON: Record<GiftReason, string> = {
  '': 'Counts',
  personal: 'Personal address, not a school one',
  same_school: 'Same school as yours',
  smartmail: 'School already reached by The AI Certification',
  taken: 'School already brought by another ambassador',
};

export default function GiftCard({ gift, inviteUrl, code, preview }: { gift: GiftStatus; inviteUrl: string; code: string; preview: boolean }) {
  const amount = giftAmount();
  if (gift.claimedAt) {
    return (
      <section id="gift" className="cx-card gift gift-done">
        <span className="gift-icon" aria-hidden="true" />
        <div><strong>Welcome gift unlocked: {amount}</strong><small>It is in your balance. You can withdraw it whenever you want.</small></div>
      </section>
    );
  }
  const count = Math.min(gift.count, GIFT_NEEDED);
  return (
    <section id="gift" className="cx-card gift">
      <div className="gift-head">
        <span className="gift-icon" aria-hidden="true" />
        <div>
          <span className="eyebrow">Welcome gift</span>
          <strong className="gift-amount">{amount}</strong>
        </div>
        <span className={`cx-badge ${gift.ready ? 'tone-ok' : 'gift-lock'}`}>{gift.ready ? 'Ready' : 'Locked'}</span>
      </div>
      <p className="help">
        {amount} is waiting for you. It goes into your balance once <b>{GIFT_NEEDED} people from other schools</b> become
        ambassadors with your invitation: they connect their school mailbox, program their e-mails and open their Dashboard.
        Only schools where The AI Certification has not sent any e-mail yet count.
      </p>
      <div className="gift-progress">
        <div className="gift-steps" aria-hidden="true">
          {Array.from({ length: GIFT_NEEDED }, (_, i) => <span key={i} className={i < count ? 'on' : ''} />)}
        </div>
        <span><b>{count}</b> of {GIFT_NEEDED}</span>
      </div>
      {(gift.people.length > 0 || gift.waiting > 0) && (
        <ul className="gift-people">
          {gift.people.map((p, i) => (
            <li key={i} className={p.eligible ? 'ok' : ''}>
              <span><strong>{p.name}</strong>{p.school && <small> · {p.school}</small>}</span>
              <small>{REASON[p.reason] ?? ''}</small>
            </li>
          ))}
          {gift.waiting > 0 && (
            <li className="wait"><span>{gift.waiting} invited</span><small>Not on their Dashboard yet</small></li>
          )}
        </ul>
      )}
      {gift.ready ? (
        <form action={claimGiftAction}>
          <button className="btn btn-green" type="submit" disabled={preview}>Add {amount} to my balance</button>
        </form>
      ) : (
        <GiftInvite inviteUrl={inviteUrl} code={code} />
      )}
    </section>
  );
}
