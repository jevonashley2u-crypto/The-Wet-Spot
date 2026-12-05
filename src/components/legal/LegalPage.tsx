import React, { useState } from 'react';
import { ArrowLeft, CheckCircle2, Loader2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { LEGAL_PAGES, LegalSlug, SiteInfo, useSiteInfo } from '../../lib/site';
import { SiteFooter } from './SiteFooter';

const UPDATED = 'December 4, 2026';

const H: React.FC<{ children: React.ReactNode }> = ({ children }) => <h2 className="mt-8 text-lg font-bold text-white">{children}</h2>;
const P: React.FC<{ children: React.ReactNode }> = ({ children }) => <p className="mt-3 text-zinc-300 leading-relaxed">{children}</p>;
const L: React.FC<{ items: React.ReactNode[] }> = ({ items }) => (
  <ul className="mt-3 grid gap-2 list-disc pl-5 text-zinc-300 leading-relaxed">{items.map((x, i) => <li key={i}>{x}</li>)}</ul>
);

const who = (s: SiteInfo) => s.business_name ? `${s.business_name}${s.business_state ? ` (a ${s.business_state} business)` : ''}` : 'the operator of The Wet Spot';
const contact = (s: SiteInfo) => s.support_email
  ? <a className="text-teal-300 underline" href={`mailto:${s.support_email}`}>{s.support_email}</a>
  : <a className="text-teal-300 underline" href="/report">our contact form</a>;

const Terms: React.FC<{ s: SiteInfo }> = ({ s }) => (
  <>
    <P>These terms are an agreement between you and {who(s)} ("we", "us"). By using The Wet Spot you agree to them.</P>
    <H>1. You must be an adult</H>
    <P>You must be at least 18 years old (or the age of majority where you live) to view or use the site, and adult content must be legal where you are. We may ask you to verify your age.</P>
    <H>2. Accounts</H>
    <L items={[
      'Give accurate information and keep your password safe. You are responsible for activity on your account.',
      'One person per account. Do not share, sell or transfer accounts.',
      'We may suspend or close accounts that break these terms or the law.',
    ]} />
    <H>3. Creators</H>
    <L items={[
      'Creators must pass ID and age verification before selling anything.',
      'Everyone who appears in a creator\'s content must be 18 or older, must have given clear consent to being recorded and to the content being shared, and must be ID-verified. Creators must keep signed consent and ID records for every person in their content and give them to us on request.',
      'Creators own their content and give us a licence to host, display and deliver it to the fans who are allowed to see it.',
      'Creators are independent businesses, not our employees, and are responsible for their own taxes.',
      'Creators keep 80% of each sale; we keep 20% as our platform fee. Earnings can be paid out after a short hold that covers refunds and chargebacks.',
    ]} />
    <H>4. Never allowed</H>
    <L items={[
      'Anyone under 18, or anything that sexualises minors or suggests a person is under 18 (including role-play, costumes or language).',
      'Content made or shared without the consent of everyone in it, hidden-camera content, or "revenge" content.',
      'Violence, non-consent, incest, bestiality, drugs, weapons or anything illegal.',
      'Selling or arranging in-person meetings, escorting or sexual services. Only digital content and online interactions are sold here.',
      'Asking fans to pay outside the site, impersonating anyone, spam, harassment or hate.',
      'Content you don\'t have the rights to.',
    ]} />
    <P>We may review content before or after it is published and remove anything that breaks these rules. We report suspected child sexual abuse material to the National Center for Missing & Exploited Children (NCMEC) and law enforcement.</P>
    <H>5. Purchases</H>
    <P>Fans buy subscriptions, pay-to-unlock posts, private chat passes, live show tickets and tips. Payments are processed by our payment partner (CCBill), whose name may appear on your statement. See our <a className="text-teal-300 underline" href="/refunds">Refunds &amp; Cancellations</a> policy.</P>
    <H>6. Reporting</H>
    <P>Anyone can report content, including people who appear in it, using the Report button or our <a className="text-teal-300 underline" href="/report">Report Content</a> page. We review reports of illegal or non-consensual content within 7 business days and remove confirmed violations.</P>
    <H>7. Liability</H>
    <P>The site is provided "as is". To the extent the law allows, we are not liable for indirect losses, and our total liability is limited to the amount you paid us in the 6 months before a claim.</P>
    <H>8. Changes</H>
    <P>We may update these terms. If you keep using the site after an update, you accept the new terms. Questions: {contact(s)}.</P>
  </>
);

const Privacy: React.FC<{ s: SiteInfo }> = ({ s }) => (
  <>
    <P>This policy explains what {who(s)} collects and why.</P>
    <H>What we collect</H>
    <L items={[
      'Account details: email, username, date of birth, profile photos and what you post.',
      'Creators: legal name, ID photos and a selfie for age and identity checks, and payout and tax details.',
      'Activity: follows, likes, messages, purchases and basic device and log data needed to run and secure the site.',
      'Payments are handled by CCBill. We never see or store your full card number.',
    ]} />
    <H>How we use it</H>
    <L items={[
      'To run your account, deliver what you buy and pay creators.',
      'To verify ages and identities, prevent fraud, and meet legal and card-network requirements.',
      'To review reports and keep the site safe.',
    ]} />
    <H>Who we share it with</H>
    <P>Only service providers that help us run the site (hosting, payments, live video, email), and authorities when the law requires it. We do not sell your personal information.</P>
    <H>ID documents</H>
    <P>Creator ID photos are stored privately and can only be seen by the site owners for verification and record-keeping.</P>
    <H>Your choices</H>
    <P>You can edit your profile at any time and ask us to delete your account. Some records (for example creator verification and payment records) must be kept as long as the law requires. Contact: {contact(s)}.</P>
  </>
);

const Refunds: React.FC<{ s: SiteInfo }> = ({ s }) => (
  <>
    <H>Cancelling a subscription</H>
    <P>You can cancel a creator subscription or Growth Pro at any time through CCBill's support site (<a className="text-teal-300 underline" href="https://support.ccbill.com" target="_blank" rel="noopener noreferrer">support.ccbill.com</a>) or by contacting us. You keep access until the end of the period you already paid for, and you won't be charged again.</P>
    <H>Refunds</H>
    <L items={[
      'Unlocked posts, private chat passes, live show tickets and tips are digital and delivered right away, so they are generally not refundable.',
      'If you were charged by mistake, charged twice, or could not access something you paid for, contact us within 30 days and we will refund it.',
      'Unauthorised charges: contact us or CCBill right away and we will cancel and refund them.',
    ]} />
    <H>Your statement</H>
    <P>Charges appear under our payment processor, CCBill (for example "CCBill.com*TheWetSpot"). For billing help visit <a className="text-teal-300 underline" href="https://support.ccbill.com" target="_blank" rel="noopener noreferrer">support.ccbill.com</a> or contact {contact(s)}.</P>
  </>
);

const Statement2257: React.FC<{ s: SiteInfo }> = ({ s }) => (
  <>
    <P><b className="text-white">18 U.S.C. 2257 Record-Keeping Requirements Compliance Statement</b></P>
    <P>All persons who appear in any visual depiction of actual or simulated sexually explicit conduct on this website were 18 years of age or older at the time the depiction was created.</P>
    <P>The Wet Spot is a platform that hosts content created and uploaded by independent creators. Each creator is the producer of their own content and is required to verify the identity and age of every person in it and keep the records required by 18 U.S.C. 2257 and 28 C.F.R. 75. Before a creator can sell content, we verify their government-issued ID and age, and we keep those records.</P>
    <P>Records required for content on this site are kept by the Custodian of Records{s.business_name ? ` of ${s.business_name}` : ''}:</P>
    <div className="mt-3 p-4 rounded-xl bg-white/5 border border-white/10 text-zinc-200 whitespace-pre-line">
      {s.records_address || 'Custodian of Records — address being added.'}
    </div>
    <P>Contact: {contact(s)}.</P>
  </>
);

const REASONS: [string, string][] = [
  ['me_without_consent', "I'm in this content and didn't agree to it being shared"],
  ['underage', 'Someone in it may be under 18'],
  ['illegal', 'It shows something illegal or non-consensual'],
  ['copyright', 'It uses my copyrighted work'],
  ['other', 'Something else'],
];

const Report: React.FC<{ s: SiteInfo }> = ({ s }) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [url, setUrl] = useState('');
  const [reason, setReason] = useState('me_without_consent');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = 'w-full bg-white/5 border border-white/15 focus:border-teal-400 rounded-xl px-3 py-2.5 text-white outline-none placeholder:text-zinc-600';

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim() || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || url.trim().length < 3) {
      return setError('Please fill in your name, a valid email and where the content is.');
    }
    setBusy(true);
    const { error } = await supabase.from('removal_requests').insert({
      name: name.trim().slice(0, 120), email: email.trim().slice(0, 200), content_url: url.trim().slice(0, 500),
      reason, details: details.trim().slice(0, 2000) || null,
    });
    setBusy(false);
    if (error) return setError(error.message.includes('Too many') ? error.message : "Couldn't send. Please try again.");
    setSent(true);
  };

  if (sent) {
    return (
      <div className="mt-6 p-5 rounded-2xl bg-teal-500/10 border border-teal-400/30 text-teal-100 flex gap-3">
        <CheckCircle2 className="w-6 h-6 shrink-0" />
        <p>Thank you. We review every report within 7 business days and will email you about the outcome. If someone may be under 18 or in danger, we act right away.</p>
      </div>
    );
  }
  return (
    <>
      <P>Use this form to report content on The Wet Spot that is illegal, shows someone under 18, was shared without consent, or infringes your rights. You don't need an account. Signed-in members can also use the Report button on any post, profile, message or live show.</P>
      <P>If you believe a child is in danger, also contact the <a className="text-teal-300 underline" href="https://report.cybertip.org" target="_blank" rel="noopener noreferrer">NCMEC CyberTipline</a> or local police.</P>
      <form onSubmit={send} className="mt-6 grid gap-4">
        <div className="grid sm:grid-cols-2 gap-4">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" className={field} />
          <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Your email" type="email" className={field} />
        </div>
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Link to the content, or the creator's @username" className={field} />
        <select value={reason} onChange={(e) => setReason(e.target.value)} className={field}>
          {REASONS.map(([v, l]) => <option key={v} value={v} className="bg-zinc-900">{l}</option>)}
        </select>
        <textarea value={details} onChange={(e) => setDetails(e.target.value)} rows={4} placeholder="Anything else we should know (optional)" className={`${field} resize-none`} />
        {error && <p className="text-sm text-red-300">{error}</p>}
        <button disabled={busy} className="justify-self-start inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-pink-500 hover:bg-pink-400 disabled:opacity-50 text-black font-bold">
          {busy && <Loader2 className="w-4 h-4 animate-spin" />} Send report
        </button>
      </form>
      {s.support_email && <P>You can also email {contact(s)}.</P>}
    </>
  );
};

const Support: React.FC<{ s: SiteInfo }> = ({ s }) => (
  <>
    <H>Help with your account</H>
    <P>Email {contact(s)}. We usually answer within 1–2 business days.</P>
    <H>Billing, cancellations and refunds</H>
    <P>Visit <a className="text-teal-300 underline" href="https://support.ccbill.com" target="_blank" rel="noopener noreferrer">support.ccbill.com</a> to look up a charge or cancel a subscription, or read our <a className="text-teal-300 underline" href="/refunds">Refunds &amp; Cancellations</a> policy.</P>
    <H>Report content</H>
    <P>Use the <a className="text-teal-300 underline" href="/report">Report Content</a> page or the Report button on any post, profile, message or live show.</P>
  </>
);

const BODIES: Record<LegalSlug, React.FC<{ s: SiteInfo }>> = {
  terms: Terms, privacy: Privacy, refunds: Refunds, '2257': Statement2257, report: Report, support: Support,
};

/** Public legal and safety pages (no sign-in needed). */
export const LegalPage: React.FC<{ slug: LegalSlug }> = ({ slug }) => {
  const s = useSiteInfo();
  const Body = BODIES[slug];
  const title = LEGAL_PAGES.find((p) => p.slug === slug)?.label || '';
  return (
    <div className="min-h-screen bg-black text-white">
      <div className="max-w-3xl mx-auto px-5 py-10">
        <a href="/" className="inline-flex items-center gap-2 text-sm text-zinc-300 hover:text-white"><ArrowLeft className="w-4 h-4" /> The Wet Spot</a>
        <h1 className="mt-6 text-3xl font-black">{title}</h1>
        {slug !== 'report' && slug !== 'support' && <p className="mt-1 text-xs text-zinc-500">Last updated {UPDATED}</p>}
        <Body s={s} />
        <SiteFooter className="mt-14 pt-6 border-t border-white/10" />
      </div>
    </div>
  );
};
