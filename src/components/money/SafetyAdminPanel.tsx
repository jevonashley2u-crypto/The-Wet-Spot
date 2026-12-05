import React, { useCallback, useEffect, useState } from 'react';
import { Building2, Check, ExternalLink, Eye, Loader2, ShieldAlert, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { fetchSiteInfo, SiteInfo } from '../../lib/site';
import { fetchProfiles, PublicProfile, timeAgo } from '../../lib/social';
import { ErrorNote } from '../social/ui';

const card = 'rounded-2xl border border-white/10 bg-zinc-950/80 p-5';
const btn = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold disabled:opacity-50';
const field = 'w-full bg-white/5 border border-white/15 focus:border-teal-400 rounded-xl px-3 py-2 text-sm text-white outline-none';

interface PendingPost { id: string; creator_id: string; caption: string | null; media_path: string | null; media_type: string; visibility: string; created_at: string }
interface Removal { id: string; name: string; email: string; content_url: string; reason: string; details: string | null; created_at: string }

const REASON: Record<string, string> = {
  me_without_consent: 'In it without consent', underage: 'May be under 18', illegal: 'Illegal / non-consensual',
  copyright: 'Copyright', other: 'Other',
};

/** Owner tools: business details for the legal pages, post review and removal requests. */
export const SafetyAdminPanel: React.FC = () => {
  const [site, setSite] = useState<SiteInfo | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [posts, setPosts] = useState<PendingPost[]>([]);
  const [removals, setRemovals] = useState<Removal[]>([]);
  const [people, setPeople] = useState<Map<string, PublicProfile>>(new Map());
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [s, p, r] = await Promise.all([
      fetchSiteInfo(),
      supabase.from('posts').select('id, creator_id, caption, media_path, media_type, visibility, created_at').eq('status', 'pending_review').order('created_at').limit(50),
      supabase.from('removal_requests').select('id, name, email, content_url, reason, details, created_at').eq('status', 'open').order('created_at').limit(50),
    ]);
    setSite(s);
    setPosts((p.data as PendingPost[]) || []);
    setRemovals((r.data as Removal[]) || []);
    try { setPeople(await fetchProfiles(((p.data as PendingPost[]) || []).map((x) => x.creator_id))); } catch { /* optional */ }
  }, []);
  useEffect(() => { load(); }, [load]);

  if (!site) return <div className="flex items-center gap-2 text-zinc-400 py-6"><Loader2 className="w-4 h-4 animate-spin" /> Loading…</div>;

  const set = (k: keyof SiteInfo, v: any) => { setSite({ ...site, [k]: v }); setSaved(false); };
  const save = async () => {
    setSaving(true); setError(null);
    const { error } = await supabase.from('site_settings').update({
      business_name: site.business_name?.trim() || null, business_state: site.business_state?.trim() || null,
      support_email: site.support_email?.trim() || null, records_address: site.records_address?.trim() || null,
      require_post_review: site.require_post_review, updated_at: new Date().toISOString(),
    }).eq('id', 1);
    setSaving(false);
    if (error) return setError(error.message.includes('support_email') ? 'That support email doesn\'t look right.' : error.message);
    setSaved(true);
  };

  const run = async (key: string, fn: () => PromiseLike<{ error: any }>) => {
    setBusy(key); setError(null);
    const { error } = await fn();
    setBusy(null);
    if (error) setError(error.message); else load();
  };

  const viewMedia = async (path: string | null) => {
    if (!path) return;
    const { data, error } = await supabase.storage.from('post-media').createSignedUrl(path, 120);
    if (error || !data?.signedUrl) return setError(error?.message || 'Could not open media');
    window.open(data.signedUrl, '_blank', 'noopener');
  };

  const closeRemoval = (r: Removal, status: 'resolved' | 'dismissed') => run(`r-${r.id}`, async () => {
    const { data } = await supabase.auth.getUser();
    return supabase.from('removal_requests').update({ status, resolved_by: data.user?.id, resolved_at: new Date().toISOString() }).eq('id', r.id);
  });

  const missing = !site.business_name || !site.support_email || !site.records_address;

  return (
    <div className="grid gap-5">
      <ErrorNote message={error} />
      <section className={card}>
        <h3 className="flex items-center gap-2 font-bold text-white"><Building2 className="w-5 h-5 text-teal-300" /> Business details for your legal pages</h3>
        <p className="mt-1 text-xs text-zinc-400">These fill in your Terms, Privacy, Refunds, 2257 and Support pages automatically.
          {missing && <span className="text-amber-300"> Fill these in before applying to CCBill.</span>}</p>
        <div className="mt-4 grid sm:grid-cols-2 gap-3">
          <label className="text-xs text-zinc-400">Business name (your LLC)
            <input value={site.business_name || ''} onChange={(e) => set('business_name', e.target.value)} placeholder="e.g. Build Catalyst LLC" className={`${field} mt-1`} /></label>
          <label className="text-xs text-zinc-400">State it's registered in
            <input value={site.business_state || ''} onChange={(e) => set('business_state', e.target.value)} placeholder="e.g. Mississippi" className={`${field} mt-1`} /></label>
          <label className="text-xs text-zinc-400">Support email (shown publicly)
            <input value={site.support_email || ''} onChange={(e) => set('support_email', e.target.value)} placeholder="support@thewetspot.space" className={`${field} mt-1`} /></label>
          <label className="text-xs text-zinc-400 sm:col-span-2">Records address for the 2257 page (a real mailing address)
            <textarea value={site.records_address || ''} onChange={(e) => set('records_address', e.target.value)} rows={2} placeholder={'Custodian of Records\nStreet, City, State ZIP'} className={`${field} mt-1 resize-none`} /></label>
        </div>
        <label className="mt-4 flex items-start gap-3 p-3 rounded-xl bg-white/5 border border-white/10 cursor-pointer">
          <input type="checkbox" checked={site.require_post_review} onChange={(e) => set('require_post_review', e.target.checked)} className="mt-1 w-4 h-4 accent-teal-400" />
          <span className="text-sm text-zinc-200"><b>Approve posts before they go live.</b> New creator posts wait in the list below until you or your partner approve them. Turn on if CCBill asks for pre-publication review.</span>
        </label>
        <div className="mt-4 flex items-center gap-3">
          <button onClick={save} disabled={saving} className={`${btn} bg-teal-500 text-black px-4 py-2 text-sm`}>{saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Save</button>
          {saved && <span className="text-sm text-teal-300">Saved</span>}
          <a href="/terms" target="_blank" rel="noopener noreferrer" className="text-xs text-zinc-400 underline inline-flex items-center gap-1">View legal pages <ExternalLink className="w-3 h-3" /></a>
        </div>
      </section>

      <section className={card}>
        <h3 className="flex items-center gap-2 font-bold text-white"><Eye className="w-5 h-5 text-teal-300" /> Posts waiting for approval ({posts.length})</h3>
        {posts.length === 0 ? <p className="mt-2 text-sm text-zinc-500">{site.require_post_review ? 'Nothing waiting.' : 'Post review is off, so posts go live right away.'}</p> : (
          <ul className="mt-3 grid gap-3">
            {posts.map((p) => {
              const c = people.get(p.creator_id);
              return (
                <li key={p.id} className="rounded-xl bg-white/5 p-4 grid gap-2">
                  <div className="text-sm text-white"><b>{c ? `${c.name} (@${c.handle})` : p.creator_id.slice(0, 8)}</b> <span className="text-xs text-zinc-500">· {p.visibility} · {timeAgo(p.created_at)}</span></div>
                  {p.caption && <p className="text-sm text-zinc-300 whitespace-pre-line">{p.caption}</p>}
                  <div className="flex flex-wrap gap-2">
                    {p.media_path && <button onClick={() => viewMedia(p.media_path)} className={`${btn} bg-white/10 text-white`}><ExternalLink className="w-3.5 h-3.5" /> View {p.media_type}</button>}
                    <span className="flex-1" />
                    <button disabled={!!busy} onClick={() => run(`p-${p.id}`, () => supabase.rpc('review_post', { p_post: p.id, p_approve: true }))} className={`${btn} bg-teal-500 text-black`}><Check className="w-3.5 h-3.5" /> Approve</button>
                    <button disabled={!!busy} onClick={() => run(`p-${p.id}`, () => supabase.rpc('review_post', { p_post: p.id, p_approve: false }))} className={`${btn} bg-red-500/80 text-white`}><X className="w-3.5 h-3.5" /> Reject</button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className={card}>
        <h3 className="flex items-center gap-2 font-bold text-white"><ShieldAlert className="w-5 h-5 text-pink-300" /> Removal requests from the public ({removals.length})</h3>
        <p className="mt-1 text-xs text-zinc-500">From the Report Content page. Answer within 7 business days; act right away on anything involving minors.</p>
        {removals.length === 0 ? <p className="mt-2 text-sm text-zinc-500">No open requests.</p> : (
          <ul className="mt-3 grid gap-3">
            {removals.map((r) => (
              <li key={r.id} className="rounded-xl bg-white/5 p-4 grid gap-1.5">
                <div className="text-sm text-white"><b>{REASON[r.reason] || r.reason}</b> <span className="text-xs text-zinc-500">· {timeAgo(r.created_at)}</span></div>
                <div className="text-xs text-zinc-400">{r.name} · <a className="underline" href={`mailto:${r.email}`}>{r.email}</a></div>
                <div className="text-sm text-zinc-200 break-all">{r.content_url}</div>
                {r.details && <p className="text-sm text-zinc-300">{r.details}</p>}
                <div className="flex gap-2 mt-1">
                  <button disabled={!!busy} onClick={() => closeRemoval(r, 'resolved')} className={`${btn} bg-teal-500 text-black`}>Removed / resolved</button>
                  <button disabled={!!busy} onClick={() => closeRemoval(r, 'dismissed')} className={`${btn} bg-white/10 text-white`}>Dismiss</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
