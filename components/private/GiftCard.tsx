import { claimGiftAction } from '@/lib/privateActions';
import { GIFT_CENTS, GIFT_CURRENCY, type GiftStatus } from '@/lib/gift';
import { GIFT_XP } from '@/lib/xp';
import { GiftInvite } from '@/components/private/GiftClient';

// Cadeau de bienvenue (29/11) : 100 € bloqués dans le solde, débloqués à GIFT_XP (400 XP) depuis le 03/12.
// Carte MASQUÉE depuis le 03/12 au soir (demande de Pierre) : le cadeau est sur la barre d'XP ; giftAmount sert toujours.

export const giftAmount = () =>
  new Intl.NumberFormat('en-GB', { style: 'currency', currency: GIFT_CURRENCY, minimumFractionDigits: 2 }).format(GIFT_CENTS / 100);

export default function GiftCard({ gift, inviteUrl, preview }: { gift: GiftStatus; inviteUrl: string; preview: boolean }) {
  const amount = giftAmount();
  const steps = GIFT_XP / 100;
  const count = Math.min(steps, Math.floor(gift.xp / 100));
  return (
    <section id="gift" className="cx-card gift">
      <div className="gift-head">
        <img className="gift-icon" src="/cadeau/cadeau.webp" alt="" width={56} height={54} />
        <div>
          <span className="eyebrow">Welcome gift</span>
          <strong className="gift-amount">{amount}</strong>
        </div>
        <span className={`cx-badge ${gift.claimedAt || gift.ready ? 'tone-ok' : 'gift-lock'}`}>{gift.claimedAt ? 'Unlocked' : gift.ready ? 'Ready' : 'Locked'}</span>
      </div>
      {/* Toujours là (29/11) : la progression, les filleuls et le lien d'invitation, avant comme après le cadeau. */}
      <p className="help">
        {gift.claimedAt ? <>{amount} added to your balance.</> : <>Reach <b>{GIFT_XP} XP</b> to get {amount}: +100 XP for each person you bring, +100 XP for connecting your LinkedIn.</>}
      </p>
      <div className="gift-progress">
        <div className="gift-steps" aria-hidden="true">
          {Array.from({ length: steps }, (_, i) => <span key={i} className={i < count ? 'on' : ''} />)}
        </div>
        <span><b>{Math.min(gift.xp, GIFT_XP)}</b> / {GIFT_XP} XP</span>
      </div>
      {gift.ready && !gift.claimedAt && (
        <form action={claimGiftAction}>
          <button className="btn btn-green" type="submit" disabled={preview}>Add {amount} to my balance</button>
        </form>
      )}
      <GiftInvite inviteUrl={inviteUrl} />
    </section>
  );
}
