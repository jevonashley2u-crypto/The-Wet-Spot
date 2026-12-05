import React, { useCallback, useEffect, useRef, useState } from "react";
import { LiveKitRoom, RoomAudioRenderer, VideoTrack, useParticipants, useTracks } from "@livekit/components-react";
import { Track } from "livekit-client";
import { Loader2, Lock, Radio, Send, Ticket, Users, Video, X } from "lucide-react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../contexts/AuthContext";
import { fetchProfiles, PublicProfile, timeAgo } from "../lib/social";
import { ReportButton } from "./social/ReportButton";
import { Avatar, ErrorNote, Panel } from "./social/ui";

type Access = "public" | "followers" | "paid";

interface LiveSession {
  id: string;
  creator_id: string;
  title: string;
  access: Access | "subscribers";
  status: "scheduled" | "live" | "ended";
  ticket_price_cents: number | null;
  started_at: string | null;
  creator?: PublicProfile | null;
}

interface LiveMessage {
  id: string;
  user_id: string;
  body: string;
  created_at: string;
}

const SESSION_COLUMNS = "id, creator_id, title, access, status, ticket_price_cents, started_at";
const money = (cents: number | null) => `$${((cents || 0) / 100).toFixed(2)}`;
const accessLabel = (s: LiveSession) =>
  s.access === "paid" ? `Ticket ${money(s.ticket_price_cents)}` : s.access === "followers" ? "Followers" : s.access === "subscribers" ? "Subscribers" : "Free";

interface LivestreamViewProps {
  onNotify: (title: string, desc: string) => void;
}

export const LivestreamView: React.FC<LivestreamViewProps> = ({ onNotify }) => {
  const { user, isCreator } = useAuth();
  const [sessions, setSessions] = useState<LiveSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState<string | null>(() => new URLSearchParams(window.location.search).get("live"));

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from("live_sessions")
      .select(SESSION_COLUMNS)
      .eq("status", "live")
      .order("started_at", { ascending: false })
      .limit(50);
    if (error) {
      setLoading(false);
      return;
    }
    const rows = (data || []) as LiveSession[];
    const profiles = await fetchProfiles(rows.map((r) => r.creator_id)).catch(() => new Map());
    setSessions(rows.map((r) => ({ ...r, creator: profiles.get(r.creator_id) || null })));
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
    const channel = supabase
      .channel("live-sessions-list")
      .on("postgres_changes", { event: "*", schema: "public", table: "live_sessions" }, () => load())
      .subscribe();
    const poll = setInterval(load, 30000);
    return () => {
      supabase.removeChannel(channel);
      clearInterval(poll);
    };
  }, [load]);

  // Coming back from Stripe: tidy the address bar.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ticket = params.get("ticket");
    if (ticket === "success") onNotify("Ticket confirmed", "You're in. Enjoy the show.");
    if (ticket === "canceled") onNotify("Checkout canceled", "No charge was made.");
    if (params.has("live") || ticket) window.history.replaceState(null, "", window.location.pathname);
  }, [onNotify]);

  if (!user) return null;

  if (openId) {
    return <ShowRoom sessionId={openId} onLeave={() => { setOpenId(null); load(); }} onNotify={onNotify} />;
  }

  const mine = sessions.find((s) => s.creator_id === user.id);

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-6">
      <div className="flex items-center gap-3">
        <Radio className="w-6 h-6 text-pink-400" />
        <h1 className="text-2xl font-black text-white">Live</h1>
      </div>

      {isCreator && (mine ? (
        <Panel className="p-5 flex items-center justify-between gap-4">
          <div>
            <div className="text-xs font-bold text-pink-300 uppercase tracking-wider">You're live</div>
            <div className="text-white font-bold">{mine.title}</div>
          </div>
          <button onClick={() => setOpenId(mine.id)} className="px-5 py-2.5 rounded-xl bg-pink-500 hover:bg-pink-400 text-white font-bold text-sm">
            Back to your show
          </button>
        </Panel>
      ) : (
        <GoLivePanel onStarted={(id) => setOpenId(id)} />
      ))}

      <div>
        <h2 className="text-sm font-bold text-zinc-300 uppercase tracking-wider mb-3">Live now</h2>
        {loading ? (
          <div className="flex items-center gap-2 text-zinc-400 text-sm"><Loader2 className="w-4 h-4 animate-spin" /> Loading shows…</div>
        ) : sessions.length === 0 ? (
          <Panel className="p-8 text-center">
            <p className="text-zinc-300">Nobody is live right now.</p>
            <p className="text-zinc-500 text-sm mt-1">Shows appear here the moment a creator goes live.</p>
          </Panel>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {sessions.map((s) => (
              <button key={s.id} onClick={() => setOpenId(s.id)} className="text-left">
                <Panel className="p-4 hover:border-pink-400/50 transition-colors h-full">
                  <div className="flex items-center gap-2 mb-3">
                    <span className="px-2 py-0.5 rounded-md bg-red-600 text-white text-[10px] font-black tracking-wider">LIVE</span>
                    <span className="text-[11px] text-zinc-400">{s.started_at ? timeAgo(s.started_at) : ""}</span>
                    <span className={`ml-auto px-2 py-0.5 rounded-md text-[10px] font-bold ${s.access === "paid" ? "bg-amber-400/15 text-amber-300" : "bg-white/10 text-zinc-300"}`}>
                      {s.access === "paid" && <Lock className="w-3 h-3 inline mr-1 -mt-0.5" />}
                      {accessLabel(s)}
                    </span>
                  </div>
                  <div className="text-white font-bold leading-snug mb-3">{s.title}</div>
                  <div className="flex items-center gap-2">
                    <Avatar profile={s.creator || null} size={28} />
                    <span className="text-sm text-zinc-300 truncate">@{s.creator?.handle || "creator"}</span>
                  </div>
                </Panel>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

/** Creators start a show: title, who can watch, ticket price. */
const GoLivePanel: React.FC<{ onStarted: (id: string) => void }> = ({ onStarted }) => {
  const { user } = useAuth();
  const [title, setTitle] = useState("");
  const [access, setAccess] = useState<Access>("public");
  const [price, setPrice] = useState("9.99");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = async () => {
    setError(null);
    const t = title.trim();
    if (t.length < 3) return setError("Give your show a title (at least 3 characters).");
    let cents: number | null = null;
    if (access === "paid") {
      cents = Math.round(parseFloat(price) * 100);
      if (!Number.isFinite(cents) || cents < 100 || cents > 100000) return setError("Ticket price must be between $1 and $1,000.");
    }
    setBusy(true);
    const { data, error: insErr } = await supabase
      .from("live_sessions")
      .insert({ creator_id: user!.id, title: t, access, ticket_price_cents: cents, status: "live", started_at: new Date().toISOString() })
      .select("id")
      .single();
    setBusy(false);
    if (insErr || !data) return setError(insErr?.message || "Couldn't start the show.");
    onStarted(data.id);
  };

  const choice = (a: Access, label: string) => (
    <button
      type="button"
      onClick={() => setAccess(a)}
      className={`flex-1 px-3 py-2.5 rounded-xl border text-sm font-bold ${access === a ? "bg-pink-500/15 border-pink-400 text-pink-100" : "bg-white/5 border-white/15 text-zinc-300 hover:bg-white/10"}`}
    >
      {label}
    </button>
  );

  return (
    <Panel className="p-5 space-y-4">
      <div className="flex items-center gap-2">
        <Video className="w-5 h-5 text-pink-400" />
        <h2 className="text-lg font-black text-white">Go live</h2>
      </div>
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        maxLength={100}
        placeholder="Show title"
        aria-label="Show title"
        className="w-full bg-white/5 border border-white/15 focus:border-pink-400 rounded-xl px-4 py-3 text-white placeholder-zinc-500 outline-none"
      />
      <div>
        <div className="text-xs text-zinc-400 mb-2">Who can watch</div>
        <div className="flex gap-2">
          {choice("public", "Everyone")}
          {choice("followers", "Followers")}
          {choice("paid", "Paid ticket")}
        </div>
      </div>
      {access === "paid" && (
        <label className="flex items-center gap-3">
          <span className="text-sm text-zinc-300">Ticket price</span>
          <span className="flex items-center bg-white/5 border border-white/15 rounded-xl px-3">
            <span className="text-zinc-400">$</span>
            <input
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              inputMode="decimal"
              aria-label="Ticket price in dollars"
              className="w-24 bg-transparent px-2 py-2.5 text-white outline-none"
            />
          </span>
        </label>
      )}
      <ErrorNote message={error} />
      <button
        onClick={start}
        disabled={busy}
        className="w-full flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-pink-500 hover:bg-pink-400 disabled:opacity-60 text-white font-black"
      >
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Radio className="w-4 h-4" />} Start show
      </button>
      <p className="text-[11px] text-zinc-500">Your browser will ask to use your camera and microphone.</p>
    </Panel>
  );
};

type JoinState =
  | { kind: "loading" }
  | { kind: "ready"; token: string; url: string; role: "host" | "viewer" }
  | { kind: "denied"; status: string; message: string }
  | { kind: "error"; message: string };

/** One show: host broadcasts, viewers watch. Access is checked by the server every time. */
const ShowRoom: React.FC<{ sessionId: string; onLeave: () => void; onNotify: LivestreamViewProps["onNotify"] }> = ({ sessionId, onLeave, onNotify }) => {
  const { session } = useAuth();
  const [show, setShow] = useState<LiveSession | null>(null);
  const [join, setJoin] = useState<JoinState>({ kind: "loading" });
  const [buying, setBuying] = useState(false);

  const requestToken = useCallback(async () => {
    setJoin({ kind: "loading" });
    const { data } = await supabase.from("live_sessions").select(SESSION_COLUMNS).eq("id", sessionId).maybeSingle();
    if (data) {
      const profiles = await fetchProfiles([data.creator_id]).catch(() => new Map());
      setShow({ ...(data as LiveSession), creator: profiles.get(data.creator_id) || null });
    }
    try {
      const res = await fetch(`/api/v1/live/token?session_id=${encodeURIComponent(sessionId)}`, {
        headers: { Authorization: `Bearer ${session?.access_token}` },
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok) return setJoin({ kind: "ready", token: body.token, url: body.url, role: body.role });
      const detail = body?.detail;
      if (res.status === 403 && detail?.status) return setJoin({ kind: "denied", status: detail.status, message: detail.message });
      setJoin({ kind: "error", message: typeof detail === "string" ? detail : "Couldn't connect to the show." });
    } catch {
      setJoin({ kind: "error", message: "Couldn't connect to the show." });
    }
  }, [sessionId, session?.access_token]);

  useEffect(() => { requestToken(); }, [requestToken]);

  const buyTicket = async () => {
    setBuying(true);
    try {
      const res = await fetch("/api/v1/live/ticket-checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token}` },
        body: JSON.stringify({ session_id: sessionId }),
      });
      const body = await res.json().catch(() => ({}));
      if (body.checkout_url) return void (window.location.href = body.checkout_url);
      if (body.already_has_access) return requestToken();
      onNotify("Tickets not available", typeof body.detail === "string" ? body.detail : body.detail?.message || "Try again later.");
    } finally {
      setBuying(false);
    }
  };

  const endShow = async () => {
    await supabase.from("live_sessions").update({ status: "ended", ended_at: new Date().toISOString() }).eq("id", sessionId);
    onNotify("Show ended", "Thanks for going live.");
    onLeave();
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-6">
      <button onClick={onLeave} className="mb-4 flex items-center gap-2 px-4 py-2 rounded-full bg-black/60 border border-white/15 text-white text-sm font-bold">
        <X className="w-4 h-4" /> Leave
      </button>

      {join.kind === "loading" && (
        <Panel className="p-10 flex items-center justify-center gap-2 text-zinc-300"><Loader2 className="w-5 h-5 animate-spin" /> Connecting…</Panel>
      )}

      {join.kind === "error" && (
        <Panel className="p-8 text-center space-y-3">
          <p className="text-white font-bold">{join.message}</p>
          <button onClick={requestToken} className="px-5 py-2.5 rounded-xl bg-white/10 border border-white/20 text-white font-bold text-sm">Try again</button>
        </Panel>
      )}

      {join.kind === "denied" && (
        <Panel className="p-8 text-center space-y-4 max-w-lg mx-auto">
          {show && <div className="text-white text-lg font-black">{show.title}</div>}
          <p className="text-zinc-300">{join.message}</p>
          {join.status === "needs_ticket" && show && (
            <button
              onClick={buyTicket}
              disabled={buying}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-black font-black"
            >
              {buying ? <Loader2 className="w-4 h-4 animate-spin" /> : <Ticket className="w-4 h-4" />} Buy ticket · {money(show.ticket_price_cents)}
            </button>
          )}
        </Panel>
      )}

      {join.kind === "ready" && (
        <LiveKitRoom
          serverUrl={join.url}
          token={join.token}
          connect
          video={join.role === "host"}
          audio={join.role === "host"}
          onDisconnected={() => {}}
          className="grid lg:grid-cols-[1fr_320px] gap-4"
        >
          <div className="space-y-3">
            <Stage isHost={join.role === "host"} />
            <div className="flex items-center gap-3">
              <Avatar profile={show?.creator || null} size={36} />
              <div className="min-w-0">
                <div className="text-white font-bold truncate">{show?.title}</div>
                <div className="text-xs text-zinc-400">@{show?.creator?.handle} · {show ? accessLabel(show) : ""}</div>
              </div>
              <ViewerCount />
              {join.role !== "host" && <ReportButton targetType="live_session" targetId={sessionId} className="ml-2" />}
              {join.role === "host" && (
                <button onClick={endShow} className="ml-2 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-sm">End show</button>
              )}
            </div>
          </div>
          <LiveChat sessionId={sessionId} />
          <RoomAudioRenderer />
        </LiveKitRoom>
      )}
    </div>
  );
};

const Stage: React.FC<{ isHost: boolean }> = ({ isHost }) => {
  const tracks = useTracks([Track.Source.Camera], { onlySubscribed: !isHost });
  const cam = tracks.find((t) => t.publication?.track);
  return (
    <div className="relative aspect-video rounded-2xl overflow-hidden bg-black border border-white/10">
      {cam ? (
        <VideoTrack trackRef={cam} className="w-full h-full object-contain" data-testid="live-video" />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center text-zinc-400 text-sm">
          {isHost ? "Starting your camera…" : "Waiting for the creator's video…"}
        </div>
      )}
      <span className="absolute top-3 left-3 px-2 py-0.5 rounded-md bg-red-600 text-white text-[10px] font-black tracking-wider">LIVE</span>
    </div>
  );
};

const ViewerCount: React.FC = () => {
  const participants = useParticipants();
  return (
    <span className="ml-auto flex items-center gap-1 text-sm text-zinc-300" title="Watching now">
      <Users className="w-4 h-4" /> {Math.max(0, participants.length - 1)}
    </span>
  );
};

/** Chat saved in live_messages; the database decides who may post. */
const LiveChat: React.FC<{ sessionId: string }> = ({ sessionId }) => {
  const { user } = useAuth();
  const [messages, setMessages] = useState<LiveMessage[]>([]);
  const [names, setNames] = useState<Map<string, PublicProfile>>(new Map());
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  const addNames = useCallback(async (ids: string[]) => {
    const missing = ids.filter((id) => !names.has(id));
    if (!missing.length) return;
    const found = await fetchProfiles(missing).catch(() => new Map());
    setNames((prev) => new Map([...prev, ...found]));
  }, [names]);

  useEffect(() => {
    let active = true;
    supabase
      .from("live_messages")
      .select("id, user_id, body, created_at")
      .eq("session_id", sessionId)
      .is("deleted_at", null)
      .order("created_at", { ascending: true })
      .limit(200)
      .then(({ data }) => {
        if (!active) return;
        setMessages((data || []) as LiveMessage[]);
        addNames((data || []).map((m) => m.user_id));
      });
    const channel = supabase
      .channel(`live-chat-${sessionId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "live_messages", filter: `session_id=eq.${sessionId}` }, (payload) => {
        const m = payload.new as LiveMessage;
        setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
        addNames([m.user_id]);
      })
      .subscribe();
    return () => { active = false; supabase.removeChannel(channel); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  useEffect(() => { bottom.current?.scrollIntoView({ block: "end" }); }, [messages.length]);

  const send = async () => {
    const body = text.trim();
    if (!body || !user) return;
    setError(null);
    setText("");
    const { data, error: insErr } = await supabase
      .from("live_messages")
      .insert({ session_id: sessionId, user_id: user.id, body: body.slice(0, 300) })
      .select("id, user_id, body, created_at")
      .single();
    if (insErr) return setError("Couldn't send that message.");
    if (data) setMessages((prev) => (prev.some((x) => x.id === data.id) ? prev : [...prev, data as LiveMessage]));
  };

  return (
    <Panel className="flex flex-col h-[420px] lg:h-auto lg:min-h-[420px]">
      <div className="px-4 py-3 border-b border-white/10 text-sm font-bold text-white">Live chat</div>
      <div className="flex-1 overflow-y-auto p-3 space-y-2 text-sm">
        {messages.map((m) => (
          <div key={m.id} className="leading-snug">
            <span className="font-bold text-pink-300">@{names.get(m.user_id)?.handle || "…"}</span>{" "}
            <span className="text-zinc-200 break-words">{m.body}</span>
          </div>
        ))}
        {messages.length === 0 && <p className="text-zinc-500 text-center mt-6">Say hi 👋</p>}
        <div ref={bottom} />
      </div>
      <ErrorNote message={error} />
      <form onSubmit={(e) => { e.preventDefault(); send(); }} className="p-3 border-t border-white/10 flex gap-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={300}
          placeholder="Send a message"
          aria-label="Chat message"
          className="flex-1 bg-white/5 border border-white/15 rounded-xl px-3 py-2 text-white placeholder-zinc-500 outline-none focus:border-pink-400"
        />
        <button type="submit" aria-label="Send" className="px-3 rounded-xl bg-pink-500 hover:bg-pink-400 text-white"><Send className="w-4 h-4" /></button>
      </form>
    </Panel>
  );
};
