import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Crown, Gift, Grid3x3, List, Loader2, Lock, MessageSquare, Play, Shield, UserCheck, UserPlus } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { money, startPurchase, toCents } from '../../lib/pay';
import { useAuth } from '../../contexts/AuthContext';
import { FeedPost, fetchFeed, fetchProfile, getFollowState, PublicProfile, setFollow } from '../../lib/social';
import { PostCard } from './PostCard';
import { ReportButton } from './ReportButton';
import { Avatar, ErrorNote, Panel, VerifiedCheck } from './ui';

interface CreatorPageViewProps {
  creatorId: string;
  onBack: () => void;
  onMessage: (userId: string) => void;
  onEditOwn: () => void;
}

const ROLE_LABEL: Record<string, string> = { owner: 'Founder', partner: 'Founding Partner', creator: 'Creator', fan: 'Member' };

export const CreatorPageView: React.FC<CreatorPageViewProps> = ({ creatorId, onBack, onMessage, onEditOwn }) => {
  const { user } = useAuth();
  const [profile, setProfile] = useState<PublicProfile | null | undefined>(undefined);
  const [posts, setPosts] = useState<FeedPost[] | null>(null);
  const [followers, setFollowers] = useState(0);
  const [following, setFollowing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [prices, setPrices] = useState<{ sub: number | null; chat: number | null }>({ sub: null, chat: null });
  const [subscribed, setSubscribed] = useState(false);
  const [chatPassUntil, setChatPassUntil] = useState<string | null>(null);
  const [paying, setPaying] = useState<string | null>(null);
  const [view, setView] = useState<'posts' | 'media'>('posts');

  const loadMoney = useCallback(async () => {
    if (!user || creatorId === user.id) return;
    const now = new Date().toISOString();
    const [cs, sub, pass] = await Promise.all([
      supabase.from('creator_settings').select('subscription_price_cents, chat_price_cents').eq('creator_id', creatorId).maybeSingle(),
      supabase.from('subscriptions').select('id').eq('fan_id', user.id).eq('creator_id', creatorId)
        .in('status', ['active', 'past_due']).gt('current_period_end', now).limit(1),
      supabase.from('chat_passes').select('expires_at').eq('fan_id', user.id).eq('creator_id', creatorId).gt('expires_at', now).maybeSingle(),
    ]);
    setPrices({ sub: cs.data?.subscription_price_cents || null, chat: cs.data?.chat_price_cents || null });
    setSubscribed(!!sub.data?.length);
    setChatPassUntil(pass.data?.expires_at || null);
  }, [creatorId, user]);

  useEffect(() => { loadMoney(); }, [loadMoney]);

  const pay = async (kind: 'subscription' | 'chat_pass' | 'tip') => {
    let tip: number | undefined;
    if (kind === 'tip') {
      const typed = window.prompt('Tip amount in dollars ($1 to $500):', '5');
      if (typed === null) return;
      const cents = toCents(typed);
      if (!cents || cents < 100 || cents > 50000) { setError('Tips can be $1 to $500.'); return; }
      tip = cents;
    }
    setPaying(kind);
    setError(null);
    const msg = await startPurchase(kind, creatorId, tip);
    if (msg) { setError(msg); setPaying(null); }
  };

  const message = () => {
    if (prices.chat && !chatPassUntil) { pay('chat_pass'); return; }
    onMessage(creatorId);
  };

  const load = useCallback(async () => {
    if (!user) return;
    setError(null);
    try {
      const [p, f] = await Promise.all([fetchProfile(creatorId), getFollowState(creatorId, user.id)]);
      setProfile(p);
      setFollowers(f.followers);
      setFollowing(f.following);
      setPosts(await fetchFeed({ userId: user.id, creatorId }));
    } catch (e: any) {
      setError(e.message);
      setProfile((p) => (p === undefined ? null : p));
      setPosts((p) => p ?? []);
    }
  }, [creatorId, user]);

  useEffect(() => { load(); }, [load]);

  if (!user) return null;
  const isMe = creatorId === user.id;

  const toggleFollow = async () => {
    setBusy(true);
    setError(null);
    try {
      await setFollow(creatorId, user.id, !following);
      setFollowing(!following);
      setFollowers((n) => n + (following ? -1 : 1));
      // Followers-only posts appear/disappear.
      setPosts(await fetchFeed({ userId: user.id, creatorId }));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (profile === undefined) {
    return <div className="flex items-center justify-center gap-2 py-24 text-zinc-300"><Loader2 className="w-5 h-5 animate-spin" /> Loading…</div>;
  }
  if (profile === null) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-10">
        <Panel className="p-8 text-center">
          <p className="text-zinc-300">This profile couldn't be found.</p>
          <button onClick={onBack} className="mt-4 px-5 py-2.5 rounded-xl bg-white/10 border border-white/20 text-white font-bold text-sm">Go back</button>
        </Panel>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-6">
      <button onClick={onBack} className="mb-4 flex items-center gap-2 px-4 py-2 rounded-full bg-black/60 border border-white/15 text-white text-sm font-bold">
        <ArrowLeft className="w-4 h-4" /> Back
      </button>

      <Panel className="overflow-hidden">
        <div className="relative h-40 sm:h-56 bg-gradient-to-br from-teal-900 via-zinc-900 to-pink-900">
          {profile.banner_url && <img src={profile.banner_url} alt="" className="absolute inset-0 w-full h-full object-cover" />}
          <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/10 to-transparent" />
        </div>
        <div className="px-5 sm:px-7 pb-6 -mt-14 relative">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <Avatar profile={profile} size={112} className="border-4 border-black shadow-2xl" />
            <div className="flex gap-2">
              {isMe ? (
                <button onClick={onEditOwn} className="px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white font-bold text-sm">
                  Edit profile
                </button>
              ) : (
                <>
                  <button
                    onClick={toggleFollow}
                    disabled={busy}
                    className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-sm disabled:opacity-60 ${
                      following ? 'bg-white/10 border border-white/20 text-white' : 'bg-teal-500 hover:bg-teal-400 text-black'
                    }`}
                  >
                    {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : following ? <UserCheck className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
                    {following ? 'Following' : 'Follow'}
                  </button>
                  <button onClick={message} className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white font-bold text-sm">
                    <MessageSquare className="w-4 h-4" /> {prices.chat && !chatPassUntil ? `Private chat ${money(prices.chat)}` : 'Message'}
                  </button>
                  <ReportButton targetType="user" targetId={creatorId} className="px-2" />
                </>
              )}
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-black text-white">{profile.name}</h1>
            <VerifiedCheck show={profile.is_verified} className="w-6 h-6" />
            {(profile.role === 'owner' || profile.role === 'partner') && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-teal-500/15 border border-teal-400/30 text-teal-300 text-[11px] font-bold uppercase tracking-wider">
                <Shield className="w-3 h-3" /> {ROLE_LABEL[profile.role]}
              </span>
            )}
          </div>
          <p className="text-zinc-400">@{profile.handle}</p>
          {!isMe && profile.role !== 'fan' && (
            <div className="mt-4 flex flex-wrap gap-2">
              {prices.sub && (
                subscribed ? (
                  <span className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-violet-500/15 border border-violet-400/30 text-violet-200 text-sm font-bold">
                    <Crown className="w-4 h-4" /> Subscribed
                  </span>
                ) : (
                  <button onClick={() => pay('subscription')} disabled={!!paying} className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-violet-500 hover:bg-violet-400 disabled:opacity-50 text-black text-sm font-bold">
                    {paying === 'subscription' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Crown className="w-4 h-4" />} Subscribe {money(prices.sub)}/month
                  </button>
                )
              )}
              {prices.chat && chatPassUntil && (
                <span className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-pink-500/15 border border-pink-400/30 text-pink-200 text-sm font-bold">
                  <MessageSquare className="w-4 h-4" /> Private chat until {new Date(chatPassUntil).toLocaleDateString()}
                </span>
              )}
              <button onClick={() => pay('tip')} disabled={!!paying} className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 disabled:opacity-50 text-white text-sm font-bold">
                {paying === 'tip' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Gift className="w-4 h-4" />} Tip
              </button>
            </div>
          )}
          {profile.bio && <p className="mt-3 text-zinc-200 whitespace-pre-line leading-relaxed">{profile.bio}</p>}
          <div className="mt-4 flex gap-5 text-sm">
            <span className="text-white"><b>{followers}</b> <span className="text-zinc-400">followers</span></span>
            <span className="text-white"><b>{posts?.length ?? 0}</b> <span className="text-zinc-400">posts</span></span>
          </div>
        </div>
      </Panel>

      <div className="mt-4"><ErrorNote message={error} /></div>

      <div className="mt-5 flex gap-2">
        <button onClick={() => setView('posts')} className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-bold border ${view === 'posts' ? 'bg-teal-500 text-black border-teal-400' : 'bg-black/60 text-zinc-300 border-white/15'}`}>
          <List className="w-4 h-4" /> Posts
        </button>
        <button onClick={() => setView('media')} className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-bold border ${view === 'media' ? 'bg-teal-500 text-black border-teal-400' : 'bg-black/60 text-zinc-300 border-white/15'}`}>
          <Grid3x3 className="w-4 h-4" /> Media
        </button>
      </div>

      {view === 'media' && posts && (
        <div className="mt-4 grid grid-cols-3 gap-1.5">
          {posts.filter((p) => p.media_type !== 'text').length === 0 && (
            <Panel className="col-span-3 p-8 text-center text-zinc-400 text-sm">No photos or videos yet.</Panel>
          )}
          {posts.filter((p) => p.media_type !== 'text').map((p) => (
            <button key={p.id} onClick={() => { setView('posts'); setTimeout(() => document.getElementById(`post-${p.id}`)?.scrollIntoView({ behavior: 'smooth' }), 50); }}
              className="relative aspect-square rounded-xl overflow-hidden bg-zinc-900 border border-white/10">
              {p.mediaUrl ? (
                p.media_type === 'video' || p.media_type === 'video360'
                  ? <video src={p.mediaUrl} muted playsInline preload="metadata" className="w-full h-full object-cover" />
                  : <img src={p.mediaUrl} alt="" loading="lazy" className="w-full h-full object-cover" />
              ) : (
                <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-gradient-to-br from-zinc-900 to-pink-950/50 text-pink-200 text-xs font-bold">
                  <Lock className="w-5 h-5" /> {p.visibility === 'paid' ? money(p.price_cents) : p.visibility === 'subscribers' ? 'Subscribers' : 'Locked'}
                </span>
              )}
              {p.mediaUrl && (p.media_type === 'video' || p.media_type === 'video360') && <Play className="absolute top-2 right-2 w-4 h-4 text-white drop-shadow" />}
            </button>
          ))}
        </div>
      )}

      <div className={`mt-5 grid gap-5 ${view === 'media' ? 'hidden' : ''}`}>
        {posts === null ? (
          <div className="flex items-center justify-center gap-2 py-12 text-zinc-300"><Loader2 className="w-5 h-5 animate-spin" /> Loading posts…</div>
        ) : posts.length === 0 ? (
          <Panel className="p-8 text-center text-zinc-400 text-sm">
            {isMe ? "You haven't posted yet." : following ? 'No posts yet.' : 'No public posts yet. Follow to see followers-only posts.'}
          </Panel>
        ) : (
          posts.map((p) => (
            <div key={p.id} id={`post-${p.id}`}><PostCard post={p} onDeleted={(id) => setPosts((ps) => (ps || []).filter((x) => x.id !== id))} /></div>
          ))
        )}
      </div>
    </div>
  );
};
