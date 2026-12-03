'use client';
import { PageTitle, Shell } from '@/components/Shell';

export default function Rules() {
  return (
    <Shell requireAuth={false}>
      <PageTitle title="House Rules" sub="The fine print, in plain words." />
      <div className="panel p-5 sm:p-8 max-w-3xl space-y-6 leading-relaxed">
        <section><h2 className="caps text-gold mb-2">Playing for fun</h2>
          <p>Whiskey Bent Social Poker is a free-to-play social game. Gold Coins are play money. They can&apos;t be bought, sold, transferred or redeemed, and they have no cash value. No purchase is necessary to play.</p></section>
        <section><h2 className="caps text-gold mb-2">Sweeps Coins</h2>
          <p>Some players receive Sweeps Coins for free through the welcome bonus and daily rewards, where permitted. Sweeps Coins play is not offered in every state. Sweeps Coins redemptions are not available at this time. Official sweepstakes rules, including any alternate method of entry, will be posted here before redemptions are ever offered.</p>
          <p className="text-sm text-dim mt-2">Placeholder: the official sweepstakes rules must be written and reviewed by a licensed attorney before launch.</p></section>
        <section><h2 className="caps text-gold mb-2">Who can play</h2>
          <p>You must be at least 18, or the minimum age in your state if higher. One account per person. Accounts created with false information may be closed.</p></section>
        <section><h2 className="caps text-gold mb-2">Fair play</h2>
          <ul className="list-disc pl-5 space-y-1">
            <li>Every deck is shuffled with a cryptographically secure random number generator on our servers.</li>
            <li>Computer players are always marked with a BOT badge. They play at Gold Coin cash tables and fill empty tournament seats. They never sit at Sweeps Coins tables.</li>
            <li>Collusion, chip dumping, multiple accounts and outside assistance are not allowed.</li>
            <li>If you don&apos;t act in time you will check or fold automatically. Two timeouts in a row will sit you out.</li>
          </ul></section>
        <section><h2 className="caps text-gold mb-2">Games</h2>
          <p>No-Limit Hold&apos;em and Pot-Limit Omaha (you must use exactly two hole cards and three board cards). Side pots, split pots and odd chips follow standard rules. The odd chip goes to the first winner left of the button.</p></section>
        <section><h2 className="caps text-gold mb-2">Tournaments</h2>
          <p>Sit &amp; Gos start when full, or computer players fill the empty seats after a short wait. Scheduled tournaments start at the posted time. Late registration closes at the posted level. Unregistering before the start returns your buy-in. If you disconnect your chips stay in play and you&apos;ll be folded when it&apos;s your turn.</p></section>
        <section><h2 className="caps text-gold mb-2">Play responsibly</h2>
          <p>You can take a break from your account page at any time. For free, confidential help call or text the National Problem Gambling Helpline at <a className="underline" href="tel:18005224700">1-800-522-4700</a>.</p></section>
      </div>
    </Shell>
  );
}
