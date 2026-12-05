import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, PlusCircle, RefreshCw } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { FeedPost, fetchCreators, fetchFeed, fetchFollowingIds, PublicProfile } from '../../lib/social';
import { PostCard } from './PostCard';
import { Avatar, ErrorNote, Panel, VerifiedCheck } from './ui';

interface FeedViewProps {
  onOpenCreator: (creatorId: string) => void;
  onCreatePost: () => void;
}

export const FeedView: React.FC<FeedViewProps> = ({ onOpenCreator, onCreatePost }) => {
  const { user, isCreator } = useAuth();
  const [posts, setPosts] = useState<FeedPost[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState<'everyone' | 'following'>('everyone');
  const [creators, setCreators] = useState<PublicProfile[]>([]);

  useEffect(() => { fetchCreators().then(setCreators).catch(() => setCreators([])); }, []);

  const load = useCallback(async () => {
    if (!user) return;
    setRefreshing(true);
    setError(null);
    try {
      const creatorIds = tab === 'following' ? await fetchFollowingIds(user.id) : undefined;
      setPosts(await fetchFeed({ userId: user.id, creatorIds }));
    } catch (e: any) {
      setError(e.message || "Couldn't load the feed.");
      setPosts((p) => p ?? []);
    } finally {
      setRefreshing(false);
    }
  }, [user, tab]);

  useEffect(() => { setPosts(null); load(); }, [load]);

  return (
    <div className="max-w-2xl mx-auto px-4 py-6">
      <div className="flex items-center justify-between gap-3 mb-4">
        <h1 className="text-2xl font-black text-white drop-shadow">Feed</h1>
        <div className="flex gap-2">
          <button onClick={load} disabled={refreshing} aria-label="Refresh" className="w-10 h-10 rounded-full bg-black/60 border border-white/15 text-zinc-200 flex items-center justify-center">
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
          {isCreator && (
            <button onClick={onCreatePost} className="flex items-center gap-2 px-4 py-2 rounded-full bg-teal-500 hover:bg-teal-400 text-black font-bold text-sm">
              <PlusCircle className="w-4 h-4" /> New post
            </button>
          )}
        </div>
      </div>

      {creators.length > 0 && (
        <div className="mb-4 flex gap-4 overflow-x-auto pb-2 -mx-1 px-1">
          {creators.map((c) => (
            <button key={c.id} onClick={() => onOpenCreator(c.id)} className="shrink-0 w-20 flex flex-col items-center gap-1.5 text-center">
              <span className="p-0.5 rounded-full bg-gradient-to-tr from-teal-400 to-pink-500">
                <Avatar profile={c} size={64} className="border-2 border-black" />
              </span>
              <span className="w-full flex items-center justify-center gap-0.5 text-xs font-bold text-white truncate">
                <span className="truncate">{c.name || c.handle}</span><VerifiedCheck show={c.is_verified} className="w-3 h-3" />
              </span>
            </button>
          ))}
        </div>
      )}

      <div className="mb-4 flex gap-2">
        {(['everyone', 'following'] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)}
            className={`px-4 py-2 rounded-full text-sm font-bold border ${tab === t ? 'bg-teal-500 text-black border-teal-400' : 'bg-black/60 text-zinc-300 border-white/15'}`}>
            {t === 'everyone' ? 'Everyone' : 'Following'}
          </button>
        ))}
      </div>

      <ErrorNote message={error} />

      {posts === null ? (
        <div className="flex items-center justify-center gap-2 py-20 text-zinc-300"><Loader2 className="w-5 h-5 animate-spin" /> Loading…</div>
      ) : posts.length === 0 ? (
        <Panel className="p-8 text-center">
          <h2 className="text-lg font-bold text-white">{tab === 'following' ? 'Nothing from creators you follow yet' : 'No posts yet'}</h2>
          <p className="text-zinc-400 mt-1 text-sm">
            {tab === 'following' ? 'Follow creators from the row above to fill this feed.' : isCreator ? 'Be the first. Your posts show up here for everyone.' : 'When creators post, it shows up here.'}
          </p>
          {isCreator && (
            <button onClick={onCreatePost} className="mt-4 px-5 py-2.5 rounded-xl bg-teal-500 hover:bg-teal-400 text-black font-bold text-sm">
              Create your first post
            </button>
          )}
        </Panel>
      ) : (
        <div className="grid gap-5">
          {posts.map((p) => (
            <PostCard key={p.id} post={p} onOpenCreator={onOpenCreator} onDeleted={(id) => setPosts((ps) => (ps || []).filter((x) => x.id !== id))} />
          ))}
        </div>
      )}
    </div>
  );
};
