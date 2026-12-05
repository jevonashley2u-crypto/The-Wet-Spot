import React, { useCallback, useEffect, useState } from 'react';
import { Banknote, Check, ExternalLink, Flag, IdCard, Loader2, RefreshCw, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { fetchProfiles, PublicProfile, timeAgo } from '../../lib/social';
import { money } from '../../lib/pay';
import { ErrorNote } from '../social/ui';

interface Summary { gross_cents: number; platform_cents: number; creator_cents: number; open_payout_cents: number; paid_out_cents: number; growth_pro_cents: number; growth_pro_members: number }
interface VerificationRow {
  user_id: string; legal_name: string; date_of_birth: string; id_front_path: string; id_back_path: string | null;
  selfie_path: string; submitted_at: string;
}
interface PayoutRow { id: string; creator_id: string; amount_cents: number; method: string; status: string; created_at: string }
interface PayoutProfile { user_id: string; legal_name: string; country: string; method: string; paxum_email: string | null; bank_last4: string | null; tax_form: string }
interface ReportRow { id: string; reporter_id: string; target_type: string; target_id: string; reason: string; details: string | null; created_at: string }

const card = 'rounded-2xl border border-white/10 bg-zinc-950/80 p-5';
const btn = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold disabled:opacity-50';

/** Owner/partner tools: ID checks, payouts owed, and open reports. */
export const MoneyAdminPanel: React.FC = () => {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [verifs, setVerifs] = useState<VerificationRow[]>([]);
  const [payouts, setPayouts] = useState<PayoutRow[]>([]);
  const [profiles, setProfiles] = useState<Map<string, PayoutProfile>>(new Map());
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [people, setPeople] = useState<Map<string, PublicProfile>>(new Map());
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setError(null);
    const [s, v, p, r] = await Promise.all([
      supabase.rpc('admin_money_summary'),
      supabase.from('creator_verifications').select('user_id, legal_name, date_of_birth, id_front_path, id_back_path, selfie_path, submitted_at')
        .eq('status', 'pending').order('submitted_at'),
      supabase.from('payouts').select('id, creator_id, amount_cents, method, status, created_at').in('status', ['requested', 'processing']).order('created_at'),
      supabase.from('reports').select('id, reporter_id, target_type, target_id, reason, details, created_at').eq('status', 'open').order('created_at').limit(50),
    ]);
    const err = s.error || v.error || p.error || r.error;
    if (err) setError(err.message);
    setSummary((s.data as Summary[] | null)?.[0] || null);
    setVerifs((v.data as VerificationRow[]) || []);
    const po = (p.data as PayoutRow[]) || [];
    setPayouts(po);
    setReports((r.data as ReportRow[]) || []);
    if (po.length) {
      const { data } = await supabase.from('payout_profiles').select('user_id, legal_name, country, method, paxum_email, bank_last4, tax_form').in('user_id', po.map((x) => x.creator_id));
      setProfiles(new Map(((data as PayoutProfile[]) || []).map((x) => [x.user_id, x])));
    }
    const ids = [...(v.data || []).map((x: any) => x.user_id), ...po.map((x) => x.creator_id), ...(r.data || []).map((x: any) => x.reporter_id)];
    try { setPeople(await fetchProfiles(ids)); } catch { /* names are optional */ }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const who = (id: string) => { const p = people.get(id); return p ? `${p.name} (@${p.handle})` : id.slice(0, 8); };

  const viewPhoto = async (path: string | null) => {
    if (!path) return;
    const { data, error } = await supabase.storage.from('creator-ids').createSignedUrl(path, 120);
    if (error || !data?.signedUrl) return setError(error?.message || 'Could not open photo');
    window.open(data.signedUrl, '_blank', 'noopener');
  };

  const run = async (key: string, fn: () => PromiseLike<{ error: any }>) => {
    setBusy(key);
    setError(null);
    const { error } = await fn();
    setBusy(null);
    if (error) setError(error.message);
    else load();
  };

  const review = (v: VerificationRow, approve: boolean) => {
    const note = approve ? null : window.prompt('Reason for rejecting (the creator will see this):', 'Photo unclear. Please retake in good light.');
    if (!approve && note === null) return;
    run(`v-${v.user_id}`, () => supabase.rpc('review_creator_verification', { p_user: v.user_id, p_approve: approve, p_note: note }));
  };

  const setPayout = (p: PayoutRow, status: 'processing' | 'paid' | 'rejected') => {
    let reference: string | null = null;
    let note: string | null = null;
    if (status === 'paid') {
      reference = window.prompt('Payment reference (bank or Paxum transaction ID):', '');
      if (reference === null) return;
    }
    if (status === 'rejected') {
      note = window.prompt('Reason (the creator will see this):', '');
      if (note === null) return;
    }
    run(`p-${p.id}`, () => supabase.rpc('update_payout', { p_id: p.id, p_status: status, p_reference: reference, p_note: note }));
  };

  const closeReport = (r: ReportRow, status: 'resolved' | 'dismissed') =>
    run(`r-${r.id}`, async () => {
      const { data } = await supabase.auth.getUser();
      return supabase.from('reports').update({ status, resolved_by: data.user?.id, resolved_at: new Date().toISOString() }).eq('id', r.id);
    });

  if (loading) return <div className="flex items-center gap-2 text-zinc-400 py-6"><Loader2 className="w-4 h-4 animate-spin" /> Loading money &amp; safety…</div>;

  return (
    <div className="grid gap-5">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-white">Money &amp; safety</h2>
        <button onClick={load} className={`${btn} bg-white/10 text-white`}><RefreshCw className="w-3.5 h-3.5" /> Refresh</button>
      </div>
      <ErrorNote message={error} />

      {summary && (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            ['Fans paid', summary.gross_cents], ['Platform kept', summary.platform_cents], ['Creators earned', summary.creator_cents],
            ['Payouts waiting', summary.open_payout_cents], ['Paid to creators', summary.paid_out_cents],
            ['Growth Pro income', summary.growth_pro_cents],
          ].map(([t, v]) => (
            <div key={t as string} className="rounded-2xl bg-white/5 border border-white/10 p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">{t}</div>
              <div className="mt-1 text-xl font-black text-white">{money(v as number)}</div>
            </div>
          ))}
        </div>
      )}
      {summary && <p className="text-xs text-zinc-500 -mt-2">{summary.growth_pro_members} creator{summary.growth_pro_members === 1 ? '' : 's'} on Growth Pro.</p>}

      <section className={card}>
        <h3 className="flex items-center gap-2 font-bold text-white"><IdCard className="w-5 h-5 text-teal-300" /> ID checks waiting ({verifs.length})</h3>
        {verifs.length === 0 ? <p className="mt-2 text-sm text-zinc-500">Nothing to review.</p> : (
          <ul className="mt-3 grid gap-3">
            {verifs.map((v) => (
              <li key={v.user_id} className="rounded-xl bg-white/5 p-4 grid gap-2">
                <div className="text-sm text-white font-bold">{who(v.user_id)}</div>
                <div className="text-xs text-zinc-400">Legal name: {v.legal_name} · Born {v.date_of_birth} · Sent {timeAgo(v.submitted_at)}</div>
                <div className="flex flex-wrap gap-2">
                  <button onClick={() => viewPhoto(v.id_front_path)} className={`${btn} bg-white/10 text-white`}><ExternalLink className="w-3.5 h-3.5" /> ID front</button>
                  {v.id_back_path && <button onClick={() => viewPhoto(v.id_back_path)} className={`${btn} bg-white/10 text-white`}><ExternalLink className="w-3.5 h-3.5" /> ID back</button>}
                  <button onClick={() => viewPhoto(v.selfie_path)} className={`${btn} bg-white/10 text-white`}><ExternalLink className="w-3.5 h-3.5" /> Selfie</button>
                  <span className="flex-1" />
                  <button disabled={!!busy} onClick={() => review(v, true)} className={`${btn} bg-teal-500 text-black`}><Check className="w-3.5 h-3.5" /> Approve</button>
                  <button disabled={!!busy} onClick={() => review(v, false)} className={`${btn} bg-red-500/80 text-white`}><X className="w-3.5 h-3.5" /> Reject</button>
                </div>
                <p className="text-[11px] text-zinc-500">Check: photo matches selfie, name matches, ID not expired, 18+.</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={card}>
        <h3 className="flex items-center gap-2 font-bold text-white"><Banknote className="w-5 h-5 text-teal-300" /> Payouts to send ({payouts.length})</h3>
        {payouts.length === 0 ? <p className="mt-2 text-sm text-zinc-500">No payout requests.</p> : (
          <ul className="mt-3 grid gap-3">
            {payouts.map((p) => {
              const pr = profiles.get(p.creator_id);
              return (
                <li key={p.id} className="rounded-xl bg-white/5 p-4 grid gap-2">
                  <div className="flex justify-between text-sm"><b className="text-white">{who(p.creator_id)}</b><b className="text-teal-300">{money(p.amount_cents)}</b></div>
                  <div className="text-xs text-zinc-400">
                    {pr ? `${pr.legal_name} · ${pr.country} · ${pr.method.toUpperCase()}${pr.paxum_email ? ` · ${pr.paxum_email}` : ''}${pr.bank_last4 ? ` · acct …${pr.bank_last4}` : ''} · ${pr.tax_form === 'w9' ? 'W-9' : 'W-8BEN'}` : 'No payout details'}
                    {' · '}requested {timeAgo(p.created_at)} · <span className="capitalize">{p.status}</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {p.status === 'requested' && <button disabled={!!busy} onClick={() => setPayout(p, 'processing')} className={`${btn} bg-white/10 text-white`}>Mark sending</button>}
                    <button disabled={!!busy} onClick={() => setPayout(p, 'paid')} className={`${btn} bg-teal-500 text-black`}><Check className="w-3.5 h-3.5" /> Mark paid</button>
                    <button disabled={!!busy} onClick={() => setPayout(p, 'rejected')} className={`${btn} bg-red-500/80 text-white`}><X className="w-3.5 h-3.5" /> Reject</button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className={card}>
        <h3 className="flex items-center gap-2 font-bold text-white"><Flag className="w-5 h-5 text-pink-300" /> Open reports ({reports.length})</h3>
        <p className="mt-1 text-xs text-zinc-500">Card networks expect reports of illegal or non-consensual content to be handled within 7 business days.</p>
        {reports.length === 0 ? <p className="mt-2 text-sm text-zinc-500">No open reports.</p> : (
          <ul className="mt-3 grid gap-3">
            {reports.map((r) => (
              <li key={r.id} className="rounded-xl bg-white/5 p-4 grid gap-1.5">
                <div className="text-sm text-white"><b className="capitalize">{r.reason.replace('_', ' ')}</b> · {r.target_type.replace('_', ' ')} <span className="text-zinc-500 text-xs">{r.target_id.slice(0, 8)}</span></div>
                <div className="text-xs text-zinc-400">From {who(r.reporter_id)} · {timeAgo(r.created_at)}</div>
                {r.details && <p className="text-sm text-zinc-300">{r.details}</p>}
                <div className="flex gap-2 mt-1">
                  <button disabled={!!busy} onClick={() => closeReport(r, 'resolved')} className={`${btn} bg-teal-500 text-black`}>Resolved</button>
                  <button disabled={!!busy} onClick={() => closeReport(r, 'dismissed')} className={`${btn} bg-white/10 text-white`}>Dismiss</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
