import React, { useCallback, useEffect, useState } from 'react';
import { BadgeCheck, Banknote, Camera, CheckCircle2, Clock, Crown, IdCard, Loader2, MessageSquare, Receipt, ShieldCheck, Wallet } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { money, toCents } from '../../lib/pay';
import { ErrorNote, Panel } from '../social/ui';

type Notify = (title: string, desc: string) => void;

interface Balance { pending_cents: number; available_cents: number; paid_out_cents: number; lifetime_cents: number }
interface Verification { status: 'pending' | 'approved' | 'rejected'; review_note: string | null; submitted_at: string; legal_name: string }
interface PayoutProfile {
  legal_name: string; country: string; method: 'ach' | 'wire' | 'paxum'; paxum_email: string | null;
  bank_last4: string | null; tax_form: 'w9' | 'w8ben';
}
interface PaymentRow { id: string; kind: string; gross_cents: number; net_cents: number; status: string; created_at: string; available_at: string | null }
interface PayoutRow { id: string; amount_cents: number; method: string; status: string; created_at: string; reference: string | null; note: string | null }

const KIND_LABEL: Record<string, string> = {
  unlock: 'Post unlock', subscription: 'Subscription', chat_pass: 'Private chat', live_ticket: 'Live show ticket', tip: 'Tip',
};
const METHOD_LABEL: Record<string, string> = { ach: 'US bank (ACH)', wire: 'Bank wire', paxum: 'Paxum' };
const field = 'w-full bg-white/5 border border-white/15 focus:border-teal-400 rounded-xl px-3 py-2.5 text-white outline-none placeholder:text-zinc-600';
const label = 'block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5';
const date = (iso: string) => new Date(iso).toLocaleDateString();

const Stat: React.FC<{ title: string; value: string; hint?: string; tone?: string }> = ({ title, value, hint, tone = 'text-white' }) => (
  <div className="rounded-2xl bg-white/5 border border-white/10 p-4">
    <div className="text-xs font-bold uppercase tracking-wider text-zinc-400">{title}</div>
    <div className={`mt-1 text-2xl font-black ${tone}`}>{value}</div>
    {hint && <div className="mt-1 text-xs text-zinc-500">{hint}</div>}
  </div>
);

const Step: React.FC<{ n: number; title: string; done: boolean; icon: React.ReactNode; children: React.ReactNode }> = ({ n, title, done, icon, children }) => (
  <Panel className="p-5 sm:p-6">
    <div className="flex items-center gap-3">
      <span className={`w-9 h-9 rounded-full flex items-center justify-center font-black ${done ? 'bg-teal-500 text-black' : 'bg-white/10 text-white'}`}>
        {done ? <CheckCircle2 className="w-5 h-5" /> : n}
      </span>
      <h2 className="flex items-center gap-2 text-lg font-bold text-white">{icon} {title}</h2>
    </div>
    <div className="mt-4">{children}</div>
  </Panel>
);

// ---------------------------------------------------------------------------
// Step 1: ID verification
// ---------------------------------------------------------------------------
const VerifyId: React.FC<{ current: Verification | null; onDone: () => void; onNotify: Notify }> = ({ current, onDone, onNotify }) => {
  const { user } = useAuth();
  const [name, setName] = useState('');
  const [dob, setDob] = useState('');
  const [front, setFront] = useState<File | null>(null);
  const [back, setBack] = useState<File | null>(null);
  const [selfie, setSelfie] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (current?.status === 'approved') {
    return <p className="flex items-center gap-2 text-teal-300 text-sm"><BadgeCheck className="w-5 h-5" /> Verified as {current.legal_name}. You can sell content and get paid.</p>;
  }
  if (current?.status === 'pending') {
    return <p className="flex items-center gap-2 text-amber-200 text-sm"><Clock className="w-5 h-5" /> Submitted {date(current.submitted_at)}. We're reviewing your ID, usually within 1–2 days.</p>;
  }

  const upload = async (f: File, tag: string) => {
    const ext = (f.name.split('.').pop() || 'jpg').toLowerCase();
    const path = `${user!.id}/${tag}-${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from('creator-ids').upload(path, f, { contentType: f.type, upsert: false });
    if (error) throw error;
    return path;
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 2) return setError('Enter your full legal name as it appears on your ID.');
    if (!dob) return setError('Enter your date of birth.');
    if (!front || !selfie) return setError('Add a photo of your ID and a selfie holding your ID.');
    for (const f of [front, back, selfie]) {
      if (f && (!f.type.startsWith('image/') || f.size > 10 * 1024 * 1024)) return setError('Photos must be images under 10 MB.');
    }
    setBusy(true);
    try {
      const [fp, bp, sp] = await Promise.all([upload(front, 'id-front'), back ? upload(back, 'id-back') : Promise.resolve(null), upload(selfie, 'selfie')]);
      const { error } = await supabase.rpc('submit_creator_verification', {
        p_legal_name: name.trim(), p_date_of_birth: dob, p_id_front: fp, p_id_back: bp, p_selfie: sp,
      });
      if (error) throw error;
      onNotify('ID submitted', "We'll review it and let you know.");
      onDone();
    } catch (err: any) {
      setError(err.message || 'Upload failed.');
    } finally {
      setBusy(false);
    }
  };

  const fileInput = (lbl: string, set: (f: File | null) => void, f: File | null, required = true) => (
    <label className="block">
      <span className={label}>{lbl}{!required && ' (optional)'}</span>
      <span className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-white/5 border border-dashed border-white/20 text-sm text-zinc-300 cursor-pointer hover:border-teal-400">
        <Camera className="w-4 h-4 text-teal-300" /> {f ? f.name : 'Choose photo'}
        <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => set(e.target.files?.[0] || null)} />
      </span>
    </label>
  );

  return (
    <form onSubmit={submit} className="grid gap-4">
      {current?.status === 'rejected' && (
        <ErrorNote message={`Your last submission wasn't approved${current.review_note ? `: ${current.review_note}` : '.'} Please try again.`} />
      )}
      <p className="text-sm text-zinc-300">
        Card networks require every adult creator to prove they're 18+ before selling. Your ID is stored privately and only the site owners can see it.
      </p>
      <div className="grid sm:grid-cols-2 gap-4">
        <label className="block"><span className={label}>Legal name</span>
          <input value={name} onChange={(e) => setName(e.target.value.slice(0, 120))} className={field} placeholder="As shown on your ID" /></label>
        <label className="block"><span className={label}>Date of birth</span>
          <input type="date" value={dob} onChange={(e) => setDob(e.target.value)} className={field} /></label>
        {fileInput('Government ID (front)', setFront, front)}
        {fileInput('Government ID (back)', setBack, back, false)}
        {fileInput('Selfie holding your ID', setSelfie, selfie)}
      </div>
      <ErrorNote message={error} />
      <button disabled={busy} className="justify-self-start inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-teal-500 hover:bg-teal-400 disabled:opacity-50 text-black font-bold">
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />} Submit for review
      </button>
    </form>
  );
};

// ---------------------------------------------------------------------------
// Step 2: payout details
// ---------------------------------------------------------------------------
const PayoutDetails: React.FC<{ current: PayoutProfile | null; onDone: () => void; onNotify: Notify }> = ({ current, onDone, onNotify }) => {
  const { user } = useAuth();
  const [editing, setEditing] = useState(!current);
  const [name, setName] = useState(current?.legal_name || '');
  const [country, setCountry] = useState(current?.country || 'US');
  const [method, setMethod] = useState<PayoutProfile['method']>(current?.method || 'ach');
  const [paxum, setPaxum] = useState(current?.paxum_email || '');
  const [last4, setLast4] = useState(current?.bank_last4 || '');
  const [certify, setCertify] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (current && !editing) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-zinc-200">
          {METHOD_LABEL[current.method]}{current.method === 'paxum' ? ` · ${current.paxum_email}` : current.bank_last4 ? ` · account ending ${current.bank_last4}` : ''}
          {' · '}{current.legal_name} · {current.country} · Tax form {current.tax_form === 'w9' ? 'W-9' : 'W-8BEN'}
        </p>
        <button onClick={() => setEditing(true)} className="px-4 py-2 rounded-xl bg-white/10 border border-white/20 text-white text-sm font-bold">Change</button>
      </div>
    );
  }

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cc = country.trim().toUpperCase();
    if (name.trim().length < 2) return setError('Enter the legal name on your bank or Paxum account.');
    if (!/^[A-Z]{2}$/.test(cc)) return setError('Use a 2-letter country code, like US or CA.');
    if (method === 'ach' && cc !== 'US') return setError('ACH is for US bank accounts. Choose wire or Paxum.');
    if (method === 'paxum' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(paxum)) return setError('Enter the email on your Paxum account.');
    if (method !== 'paxum' && last4 && !/^\d{4}$/.test(last4)) return setError('Account ending should be 4 digits.');
    if (!certify) return setError('Confirm the tax statement to continue.');
    setBusy(true);
    const row = {
      user_id: user!.id, legal_name: name.trim(), country: cc, method,
      paxum_email: method === 'paxum' ? paxum.trim() : null,
      bank_last4: method !== 'paxum' && last4 ? last4 : null,
      tax_form: cc === 'US' ? 'w9' : 'w8ben', tax_certified_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    };
    const { error } = await supabase.from('payout_profiles').upsert(row);
    setBusy(false);
    if (error) return setError(error.message);
    onNotify('Payout details saved', 'You can request payouts once you have a balance.');
    setEditing(false);
    onDone();
  };

  const us = country.trim().toUpperCase() === 'US';
  return (
    <form onSubmit={save} className="grid gap-4">
      <div className="grid sm:grid-cols-3 gap-4">
        <label className="block sm:col-span-2"><span className={label}>Account holder's legal name</span>
          <input value={name} onChange={(e) => setName(e.target.value.slice(0, 120))} className={field} /></label>
        <label className="block"><span className={label}>Country</span>
          <input value={country} onChange={(e) => setCountry(e.target.value.slice(0, 2))} className={field} placeholder="US" /></label>
      </div>
      <div>
        <span className={label}>How you get paid</span>
        <div className="flex flex-wrap gap-2">
          {(['ach', 'wire', 'paxum'] as const).map((m) => (
            <button type="button" key={m} onClick={() => setMethod(m)}
              className={`px-4 py-2 rounded-xl text-sm font-bold border ${method === m ? 'bg-teal-500/15 border-teal-400/40 text-teal-200' : 'bg-white/5 border-white/15 text-zinc-300'}`}>
              {METHOD_LABEL[m]}
            </button>
          ))}
        </div>
      </div>
      {method === 'paxum' ? (
        <label className="block"><span className={label}>Paxum account email</span>
          <input type="email" value={paxum} onChange={(e) => setPaxum(e.target.value)} className={field} /></label>
      ) : (
        <label className="block"><span className={label}>Bank account ending (last 4 digits, optional)</span>
          <input value={last4} onChange={(e) => setLast4(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" className={`${field} max-w-[10rem]`} />
          <span className="block mt-1.5 text-xs text-zinc-500">For your safety we don't store full bank numbers here. We collect them through a secure form when your first payout is sent.</span>
        </label>
      )}
      <label className="flex items-start gap-3 p-3 rounded-xl bg-white/5 border border-white/10 cursor-pointer">
        <input type="checkbox" checked={certify} onChange={(e) => setCertify(e.target.checked)} className="mt-1 w-4 h-4 accent-teal-400" />
        <span className="text-sm text-zinc-300">
          I'm an independent creator, not an employee. I'll complete a {us ? 'W-9' : 'W-8BEN'} tax form when asked, and I understand
          {us ? ' I may get a 1099 for my earnings.' : ' it confirms I am not a US taxpayer.'}
        </span>
      </label>
      <ErrorNote message={error} />
      <div className="flex gap-2">
        <button disabled={busy} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-teal-500 hover:bg-teal-400 disabled:opacity-50 text-black font-bold">
          {busy && <Loader2 className="w-4 h-4 animate-spin" />} Save payout details
        </button>
        {current && <button type="button" onClick={() => setEditing(false)} className="px-4 py-2.5 rounded-xl bg-white/10 text-white text-sm font-bold">Cancel</button>}
      </div>
    </form>
  );
};

// ---------------------------------------------------------------------------
// Step 3: prices
// ---------------------------------------------------------------------------
const Prices: React.FC<{ verified: boolean; onNotify: Notify }> = ({ verified, onNotify }) => {
  const { user } = useAuth();
  const [sub, setSub] = useState('');
  const [chat, setChat] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    supabase.from('creator_settings').select('subscription_price_cents, chat_price_cents').eq('creator_id', user!.id).maybeSingle()
      .then(({ data }) => {
        if (data?.subscription_price_cents) setSub((data.subscription_price_cents / 100).toFixed(2));
        if (data?.chat_price_cents) setChat((data.chat_price_cents / 100).toFixed(2));
        setLoaded(true);
      });
  }, [user]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const subC = sub.trim() ? toCents(sub) : null;
    const chatC = chat.trim() ? toCents(chat) : null;
    if (sub.trim() && (!subC || subC < 100 || subC > 100000)) return setError('Subscription price must be $1 to $1,000 a month, or blank for none.');
    if (chat.trim() && (!chatC || chatC < 100 || chatC > 50000)) return setError('Private chat price must be $1 to $500, or blank for free messages.');
    setBusy(true);
    const { error } = await supabase.from('creator_settings')
      .upsert({ creator_id: user!.id, subscription_price_cents: subC, chat_price_cents: chatC, updated_at: new Date().toISOString() });
    setBusy(false);
    if (error) return setError(error.message);
    onNotify('Prices saved', 'Fans will see them on your page.');
  };

  if (!loaded) return <Loader2 className="w-5 h-5 animate-spin text-zinc-400" />;
  return (
    <form onSubmit={save} className="grid gap-4">
      {!verified && <p className="text-sm text-amber-200">You can set prices after your ID is approved.</p>}
      <div className="grid sm:grid-cols-2 gap-4">
        <label className="block"><span className={label}><Crown className="inline w-3.5 h-3.5 mr-1" />Monthly subscription ($)</span>
          <input value={sub} onChange={(e) => setSub(e.target.value)} inputMode="decimal" placeholder="Blank = no subscription" className={field} disabled={!verified} /></label>
        <label className="block"><span className={label}><MessageSquare className="inline w-3.5 h-3.5 mr-1" />Private chat, 30 days ($)</span>
          <input value={chat} onChange={(e) => setChat(e.target.value)} inputMode="decimal" placeholder="Blank = free messages" className={field} disabled={!verified} /></label>
      </div>
      <p className="text-xs text-zinc-500">Pay-to-unlock posts are priced when you post. Paid live shows are priced when you go live.</p>
      <ErrorNote message={error} />
      <button disabled={busy || !verified} className="justify-self-start inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-teal-500 hover:bg-teal-400 disabled:opacity-50 text-black font-bold">
        {busy && <Loader2 className="w-4 h-4 animate-spin" />} Save prices
      </button>
    </form>
  );
};

// ---------------------------------------------------------------------------
// Main view
// ---------------------------------------------------------------------------
export const EarningsPayoutsView: React.FC<{ onNotify: Notify }> = ({ onNotify }) => {
  const { user, isCreator, isStaff } = useAuth();
  const [balance, setBalance] = useState<Balance | null>(null);
  const [verification, setVerification] = useState<Verification | null>(null);
  const [profile, setProfile] = useState<PayoutProfile | null>(null);
  const [sales, setSales] = useState<PaymentRow[]>([]);
  const [purchases, setPurchases] = useState<PaymentRow[]>([]);
  const [payouts, setPayouts] = useState<PayoutRow[]>([]);
  const [payStatus, setPayStatus] = useState<{ ready: boolean; fee_percent: number; hold_days: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [amount, setAmount] = useState('');
  const [requesting, setRequesting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    const [bal, ver, prof, sal, pur, pay] = await Promise.all([
      supabase.rpc('creator_balance'),
      supabase.from('creator_verifications').select('status, review_note, submitted_at, legal_name').eq('user_id', user.id).maybeSingle(),
      supabase.from('payout_profiles').select('legal_name, country, method, paxum_email, bank_last4, tax_form').eq('user_id', user.id).maybeSingle(),
      supabase.from('payments').select('id, kind, gross_cents, net_cents, status, created_at, available_at').eq('creator_id', user.id).neq('status', 'pending').order('created_at', { ascending: false }).limit(25),
      supabase.from('payments').select('id, kind, gross_cents, net_cents, status, created_at, available_at').eq('payer_id', user.id).neq('status', 'pending').order('created_at', { ascending: false }).limit(25),
      supabase.from('payouts').select('id, amount_cents, method, status, created_at, reference, note').eq('creator_id', user.id).order('created_at', { ascending: false }).limit(25),
    ]);
    setBalance((bal.data as Balance[] | null)?.[0] || { pending_cents: 0, available_cents: 0, paid_out_cents: 0, lifetime_cents: 0 });
    setVerification((ver.data as Verification) || null);
    setProfile((prof.data as PayoutProfile) || null);
    setSales((sal.data as PaymentRow[]) || []);
    setPurchases((pur.data as PaymentRow[]) || []);
    setPayouts((pay.data as PayoutRow[]) || []);
    setLoading(false);
  }, [user]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    fetch('/api/v1/pay/status').then((r) => (r.ok ? r.json() : null)).then(setPayStatus).catch(() => setPayStatus(null));
  }, []);

  if (!user) return null;
  if (loading) return <div className="flex items-center gap-2 py-16 justify-center text-zinc-300"><Loader2 className="w-5 h-5 animate-spin" /> Loading…</div>;

  const verified = isStaff || verification?.status === 'approved';
  const openPayout = payouts.find((p) => p.status === 'requested' || p.status === 'processing');

  const requestPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cents = toCents(amount);
    if (!cents) return setError('Enter an amount.');
    setRequesting(true);
    const { error } = await supabase.rpc('request_payout', { p_amount_cents: cents });
    setRequesting(false);
    if (error) return setError(error.message);
    setAmount('');
    onNotify('Payout requested', `${money(cents)} is on its way to review.`);
    load();
  };

  const purchaseList = (
    <Panel className="p-5 sm:p-6">
      <h2 className="flex items-center gap-2 text-lg font-bold text-white"><Receipt className="w-5 h-5 text-teal-300" /> Your purchases</h2>
      {purchases.length === 0 ? <p className="mt-3 text-sm text-zinc-400">No purchases yet.</p> : (
        <ul className="mt-3 divide-y divide-white/5">
          {purchases.map((p) => (
            <li key={p.id} className="py-2.5 flex justify-between text-sm">
              <span className="text-zinc-200">{KIND_LABEL[p.kind] || p.kind} <span className="text-zinc-500">· {date(p.created_at)}</span></span>
              <span className={p.status === 'refunded' ? 'text-zinc-500 line-through' : 'text-white font-bold'}>{money(p.gross_cents)}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );

  if (!isCreator) {
    return <div className="grid gap-5">{purchaseList}</div>;
  }

  return (
    <div className="grid gap-5">
      {payStatus && !payStatus.ready && (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-400/30 text-amber-100 text-sm">
          Fan payments open soon. Set up your ID and payout details now so you're ready to earn on day one.
        </div>
      )}

      <Panel className="p-5 sm:p-6">
        <h2 className="flex items-center gap-2 text-lg font-bold text-white"><Wallet className="w-5 h-5 text-teal-300" /> Earnings</h2>
        <div className="mt-4 grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Stat title="Available" value={money(balance?.available_cents)} tone="text-teal-300" hint="Ready to pay out" />
          <Stat title="Pending" value={money(balance?.pending_cents)} hint={`Held ${payStatus?.hold_days ?? 7} days for refunds`} />
          <Stat title="Paid out" value={money(balance?.paid_out_cents)} />
          <Stat title="Lifetime" value={money(balance?.lifetime_cents)} hint={`You keep ${100 - (payStatus?.fee_percent ?? 20)}% of every sale`} />
        </div>
        {openPayout ? (
          <p className="mt-4 text-sm text-zinc-300 flex items-center gap-2"><Clock className="w-4 h-4 text-amber-300" />
            Payout of {money(openPayout.amount_cents)} is {openPayout.status === 'processing' ? 'being sent' : 'waiting for review'}.</p>
        ) : (
          <form onSubmit={requestPayout} className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-sm text-zinc-300">Request payout $</span>
            <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="20.00" className={`${field} w-32`} />
            <button disabled={requesting || !verified || !profile} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-teal-500 hover:bg-teal-400 disabled:opacity-40 text-black font-bold text-sm">
              {requesting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Banknote className="w-4 h-4" />} Request
            </button>
            <span className="text-xs text-zinc-500">Minimum $20.{(!verified || !profile) && ' Finish steps 1 and 2 first.'}</span>
          </form>
        )}
        <div className="mt-3"><ErrorNote message={error} /></div>
      </Panel>

      <Step n={1} title="Verify your ID" done={verified} icon={<IdCard className="w-5 h-5 text-teal-300" />}>
        {isStaff && !verification ? <p className="text-sm text-teal-300">Owners and partners are already cleared to sell.</p>
          : <VerifyId current={verification} onDone={load} onNotify={onNotify} />}
      </Step>
      <Step n={2} title="Payout details" done={!!profile} icon={<Banknote className="w-5 h-5 text-teal-300" />}>
        <PayoutDetails current={profile} onDone={load} onNotify={onNotify} />
      </Step>
      <Step n={3} title="Your prices" done={false} icon={<Crown className="w-5 h-5 text-teal-300" />}>
        <Prices verified={verified} onNotify={onNotify} />
      </Step>

      <Panel className="p-5 sm:p-6">
        <h2 className="flex items-center gap-2 text-lg font-bold text-white"><Receipt className="w-5 h-5 text-teal-300" /> Recent sales</h2>
        {sales.length === 0 ? <p className="mt-3 text-sm text-zinc-400">No sales yet.</p> : (
          <ul className="mt-3 divide-y divide-white/5">
            {sales.map((p) => (
              <li key={p.id} className="py-2.5 flex justify-between gap-3 text-sm">
                <span className="text-zinc-200">{KIND_LABEL[p.kind] || p.kind} <span className="text-zinc-500">· {date(p.created_at)}</span></span>
                <span className={p.status === 'succeeded' ? 'text-teal-300 font-bold' : 'text-zinc-500 line-through'}>
                  +{money(p.net_cents)} <span className="text-zinc-500 font-normal">of {money(p.gross_cents)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel className="p-5 sm:p-6">
        <h2 className="flex items-center gap-2 text-lg font-bold text-white"><Banknote className="w-5 h-5 text-teal-300" /> Payouts</h2>
        {payouts.length === 0 ? <p className="mt-3 text-sm text-zinc-400">No payouts yet.</p> : (
          <ul className="mt-3 divide-y divide-white/5">
            {payouts.map((p) => (
              <li key={p.id} className="py-2.5 flex justify-between gap-3 text-sm">
                <span className="text-zinc-200">{METHOD_LABEL[p.method] || p.method} <span className="text-zinc-500">· {date(p.created_at)}</span>
                  {p.note && <span className="block text-xs text-zinc-500">{p.note}</span>}</span>
                <span className="text-right"><b className="text-white">{money(p.amount_cents)}</b>
                  <span className="block text-xs capitalize text-zinc-400">{p.status}</span></span>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {purchaseList}
    </div>
  );
};
