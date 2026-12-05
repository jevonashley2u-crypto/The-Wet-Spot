import React, { useCallback, useEffect, useState } from "react";
import { Brain, CalendarDays, Check, Copy, DollarSign, ExternalLink, KeyRound, Loader2, MessageCircleHeart, Rocket, Send, Sparkles, Zap } from "lucide-react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../contexts/AuthContext";
import { money, startPurchase } from "../lib/pay";
import { ErrorNote, Panel } from "./social/ui";

type Notify = (title: string, desc: string) => void;
type Tab = "captions" | "replies" | "pricing" | "plan" | "coach";

async function callAI<T>(path: string, body?: unknown): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Please sign in first.");
  const res = await fetch(`/api/v1/ai/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof out?.detail === "string" ? out.detail : "Something went wrong. Try again.");
  return out as T;
}

const field = "w-full bg-white/5 border border-white/15 focus:border-teal-400 rounded-xl px-3 py-2.5 text-white outline-none placeholder:text-zinc-600";
const label = "block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5";
const goBtn = "inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-teal-500 hover:bg-teal-400 disabled:opacity-50 text-black font-bold";

const CopyCard: React.FC<{ text: string }> = ({ text }) => {
  const [done, setDone] = useState(false);
  return (
    <div className="flex gap-3 items-start rounded-xl bg-white/5 border border-white/10 p-3">
      <p className="flex-1 text-sm text-zinc-100 whitespace-pre-line">{text}</p>
      <button
        onClick={() => { navigator.clipboard?.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); }}
        aria-label="Copy"
        className="shrink-0 p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white"
      >
        {done ? <Check className="w-4 h-4 text-teal-300" /> : <Copy className="w-4 h-4" />}
      </button>
    </div>
  );
};

const Choice: React.FC<{ value: string; current: string; onPick: (v: string) => void; children: React.ReactNode }> = ({ value, current, onPick, children }) => (
  <button type="button" onClick={() => onPick(value)}
    className={`px-3.5 py-2 rounded-xl text-sm font-bold border ${current === value ? "bg-teal-500/15 border-teal-400/40 text-teal-200" : "bg-white/5 border-white/15 text-zinc-300"}`}>
    {children}
  </button>
);

// ---------------------------------------------------------------------------
const Captions: React.FC = () => {
  const [topic, setTopic] = useState("");
  const [tone, setTone] = useState("flirty");
  const [where, setWhere] = useState("wetspot");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [out, setOut] = useState<{ captions: string[]; hashtags: string[] } | null>(null);
  const go = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topic.trim()) return setError("Say what the post is about.");
    setBusy(true); setError(null);
    try { setOut(await callAI("captions", { topic, tone, where })); } catch (err: any) { setError(err.message); }
    setBusy(false);
  };
  return (
    <form onSubmit={go} className="grid gap-4">
      <label className="block"><span className={label}>What's the post about?</span>
        <textarea value={topic} onChange={(e) => setTopic(e.target.value.slice(0, 500))} rows={3} className={`${field} resize-none`}
          placeholder="e.g. New red lingerie set, shot at golden hour, unlock for the full set" /></label>
      <div><span className={label}>Tone</span><div className="flex flex-wrap gap-2">
        {["flirty", "playful", "luxury", "mysterious", "bold"].map((t) => <Choice key={t} value={t} current={tone} onPick={setTone}><span className="capitalize">{t}</span></Choice>)}
      </div></div>
      <div><span className={label}>Where it goes</span><div className="flex flex-wrap gap-2">
        <Choice value="wetspot" current={where} onPick={setWhere}>On The Wet Spot</Choice>
        <Choice value="teaser" current={where} onPick={setWhere}>Teaser for X / Reddit / IG</Choice>
      </div></div>
      <ErrorNote message={error} />
      <button disabled={busy} className={`${goBtn} justify-self-start`}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />} Write captions</button>
      {out && (
        <div className="grid gap-2">
          {out.captions.map((c, i) => <CopyCard key={i} text={c} />)}
          {out.hashtags.length > 0 && <CopyCard text={out.hashtags.join(" ")} />}
        </div>
      )}
    </form>
  );
};

const Replies: React.FC = () => {
  const [msg, setMsg] = useState("");
  const [goal, setGoal] = useState("upsell");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [out, setOut] = useState<string[] | null>(null);
  const go = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msg.trim()) return setError("Paste the fan's message.");
    setBusy(true); setError(null);
    try { setOut((await callAI<{ replies: string[] }>("fan-reply", { fan_message: msg, goal })).replies); } catch (err: any) { setError(err.message); }
    setBusy(false);
  };
  return (
    <form onSubmit={go} className="grid gap-4">
      <label className="block"><span className={label}>Fan's message</span>
        <textarea value={msg} onChange={(e) => setMsg(e.target.value.slice(0, 1500))} rows={3} className={`${field} resize-none`} placeholder="Paste what the fan said" /></label>
      <div><span className={label}>What do you want?</span><div className="flex flex-wrap gap-2">
        <Choice value="upsell" current={goal} onPick={setGoal}>Sell something</Choice>
        <Choice value="thank" current={goal} onPick={setGoal}>Say thanks</Choice>
        <Choice value="retain" current={goal} onPick={setGoal}>Keep them subscribed</Choice>
        <Choice value="boundary" current={goal} onPick={setGoal}>Say no nicely</Choice>
      </div></div>
      <ErrorNote message={error} />
      <button disabled={busy} className={`${goBtn} justify-self-start`}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <MessageCircleHeart className="w-4 h-4" />} Write replies</button>
      {out && <div className="grid gap-2">{out.map((r, i) => <CopyCard key={i} text={r} />)}</div>}
    </form>
  );
};

interface PricingOut { subscription?: number; private_chat?: number; unlock_low?: number; unlock_high?: number; live_ticket?: number; reasons?: string[]; next_step?: string; stats?: Record<string, any> }
const Pricing: React.FC = () => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [out, setOut] = useState<PricingOut | null>(null);
  const go = async () => {
    setBusy(true); setError(null);
    try { setOut(await callAI<PricingOut>("pricing")); } catch (err: any) { setError(err.message); }
    setBusy(false);
  };
  const d = (n?: number) => (typeof n === "number" ? `$${n.toFixed(2)}` : "—");
  return (
    <div className="grid gap-4">
      <p className="text-sm text-zinc-300">Looks at your real followers, subscribers and last 30 days of sales, then suggests what to charge.</p>
      <ErrorNote message={error} />
      <button onClick={go} disabled={busy} className={`${goBtn} justify-self-start`}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <DollarSign className="w-4 h-4" />} Check my prices</button>
      {out && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {[["Subscription / mo", d(out.subscription)], ["Private chat / 30 days", d(out.private_chat)],
              ["Unlocks", `${d(out.unlock_low)}–${d(out.unlock_high)}`], ["Live ticket", d(out.live_ticket)]].map(([t, v]) => (
              <div key={t} className="rounded-2xl bg-white/5 border border-white/10 p-4">
                <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">{t}</div>
                <div className="mt-1 text-xl font-black text-teal-300">{v}</div>
              </div>
            ))}
          </div>
          {out.reasons && <ul className="grid gap-1.5 text-sm text-zinc-200 list-disc pl-5">{out.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>}
          {out.next_step && <p className="text-sm text-white"><b>Next step:</b> {out.next_step}</p>}
          <p className="text-xs text-zinc-500">Change your prices in Credentials &amp; Ledger → Earnings &amp; Payouts.</p>
        </>
      )}
    </div>
  );
};

interface PlanDay { day: string; type: string; idea: string; price?: number; time?: string }
const TYPE_STYLE: Record<string, string> = {
  free: "bg-teal-500/15 text-teal-200", subscribers: "bg-violet-500/15 text-violet-200",
  unlock: "bg-amber-500/15 text-amber-200", live: "bg-pink-500/15 text-pink-200",
};
const Plan: React.FC = () => {
  const [niche, setNiche] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [days, setDays] = useState<PlanDay[] | null>(null);
  const go = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try { setDays((await callAI<{ days: PlanDay[] }>("content-plan", { niche })).days); } catch (err: any) { setError(err.message); }
    setBusy(false);
  };
  return (
    <form onSubmit={go} className="grid gap-4">
      <label className="block"><span className={label}>Your style (optional)</span>
        <input value={niche} onChange={(e) => setNiche(e.target.value.slice(0, 300))} className={field} placeholder="e.g. fitness, cosplay, lingerie, couples" /></label>
      <ErrorNote message={error} />
      <button disabled={busy} className={`${goBtn} justify-self-start`}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CalendarDays className="w-4 h-4" />} Plan my week</button>
      {days && (
        <ul className="grid gap-2">
          {days.map((d, i) => (
            <li key={i} className="flex gap-3 items-start rounded-xl bg-white/5 border border-white/10 p-3">
              <span className="w-12 shrink-0 font-black text-white">{d.day}</span>
              <div className="flex-1 min-w-0">
                <span className={`inline-block text-[11px] font-bold px-2 py-0.5 rounded-full capitalize ${TYPE_STYLE[d.type] || "bg-white/10 text-zinc-200"}`}>{d.type}</span>
                {d.time && <span className="ml-2 text-xs text-zinc-400">{d.time}</span>}
                {!!d.price && <span className="ml-2 text-xs text-zinc-400">${Number(d.price).toFixed(2)}</span>}
                <p className="mt-1 text-sm text-zinc-100">{d.idea}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
};

const Coach: React.FC = () => {
  const [msgs, setMsgs] = useState<{ role: "user" | "assistant"; content: string }[]>([
    { role: "assistant", content: "I'm your growth coach. I can see your followers, subscribers and sales. Ask me how to grow, what to post, or how to earn more." },
  ]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (!text) return;
    const next = [...msgs, { role: "user" as const, content: text }];
    setMsgs(next); setInput(""); setBusy(true); setError(null);
    try {
      const { reply } = await callAI<{ reply: string }>("coach", { messages: next.slice(-12) });
      setMsgs([...next, { role: "assistant", content: reply }]);
    } catch (err: any) { setError(err.message); }
    setBusy(false);
  };
  return (
    <div className="grid gap-3">
      <div className="grid gap-2 max-h-[420px] overflow-y-auto pr-1">
        {msgs.map((m, i) => (
          <div key={i} className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm whitespace-pre-line ${m.role === "user" ? "justify-self-end bg-teal-500 text-black" : "bg-white/5 border border-white/10 text-zinc-100"}`}>{m.content}</div>
        ))}
        {busy && <div className="flex items-center gap-2 text-zinc-400 text-sm"><Loader2 className="w-4 h-4 animate-spin" /> Thinking…</div>}
      </div>
      <ErrorNote message={error} />
      <form onSubmit={send} className="flex gap-2">
        <input value={input} onChange={(e) => setInput(e.target.value.slice(0, 2000))} className={field} placeholder="How do I get my first 100 subscribers?" />
        <button disabled={busy || !input.trim()} aria-label="Send" className="w-11 h-11 shrink-0 rounded-xl bg-teal-500 disabled:opacity-40 text-black flex items-center justify-center"><Send className="w-4 h-4" /></button>
      </form>
    </div>
  );
};

// ---------------------------------------------------------------------------
interface AIAccount { provider: string; model: string; key_hint: string }
const KEY_LINKS: Record<string, { url: string; steps: string }> = {
  anthropic: { url: "https://console.anthropic.com/settings/keys", steps: "Sign up at console.anthropic.com, add billing, then create an API key." },
  openai: { url: "https://platform.openai.com/api-keys", steps: "Sign up at platform.openai.com, add billing, then create a secret key." },
  gemini: { url: "https://aistudio.google.com/app/apikey", steps: "Sign in at Google AI Studio and create an API key." },
};

const ConnectAI: React.FC<{ providers: Record<string, string>; current: AIAccount | null; onDone: () => void }> = ({ providers, current, onDone }) => {
  const [provider, setProvider] = useState(current?.provider || "anthropic");
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (key.trim().length < 20) return setError("Paste your whole API key.");
    setBusy(true); setError(null);
    try { await callAI("connect", { provider, api_key: key.trim() }); setKey(""); onDone(); }
    catch (err: any) { setError(err.message); }
    setBusy(false);
  };
  const link = KEY_LINKS[provider];
  return (
    <form onSubmit={save} className="grid gap-4">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-bold text-white"><KeyRound className="w-5 h-5 text-teal-300" /> Connect your AI account</h2>
        <p className="mt-1 text-sm text-zinc-300">
          Growth Pro runs on your own AI account, so you pay the AI company directly for what you use (usually a few cents a day).
          The Wet Spot never sees your AI bill. Your key is stored encrypted and is never shown again.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {Object.entries(providers).map(([id, name]) => <Choice key={id} value={id} current={provider} onPick={setProvider}>{name}</Choice>)}
      </div>
      {link && (
        <p className="text-sm text-zinc-400">
          {link.steps}{" "}
          <a href={link.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-teal-300 font-bold">Get a key <ExternalLink className="w-3.5 h-3.5" /></a>
        </p>
      )}
      <input type="password" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" spellCheck={false}
        placeholder="Paste your API key" className={field} />
      <ErrorNote message={error} />
      <button disabled={busy} className={`${goBtn} justify-self-start`}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />} Check and connect</button>
    </form>
  );
};

// ---------------------------------------------------------------------------
export const AISuiteView: React.FC<{ onNotify: Notify }> = ({ onNotify }) => {
  const { user, isCreator } = useAuth();
  const [status, setStatus] = useState<{ price_cents: number; providers: Record<string, string>; has_growth_pro?: boolean; ai_account?: AIAccount | null } | null>(null);
  const [changing, setChanging] = useState(false);
  const [tab, setTab] = useState<Tab>("captions");
  const [buying, setBuying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    const res = await fetch("/api/v1/ai/status", { headers: token ? { Authorization: `Bearer ${token}` } : {} }).catch(() => null);
    setStatus(res && res.ok ? await res.json() : { price_cents: 999, providers: {}, has_growth_pro: false, ai_account: null });
  }, []);
  useEffect(() => { load(); }, [load]);

  if (!user) return null;
  if (!status) return <div className="flex items-center gap-2 py-16 justify-center text-zinc-300"><Loader2 className="w-5 h-5 animate-spin" /> Loading…</div>;

  const upgrade = async () => {
    setBuying(true); setError(null);
    const msg = await startPurchase("growth_pro", user.id);
    if (msg) { setError(msg); setBuying(false); }
  };

  const header = (
    <div className="flex items-center gap-3 mb-6">
      <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-teal-500 to-pink-500 flex items-center justify-center"><Brain className="w-6 h-6 text-black" /></div>
      <div>
        <h1 className="text-2xl font-black text-white">Growth Pro</h1>
        <p className="text-sm text-zinc-400">AI that helps you post better, reply faster and earn more.</p>
      </div>
    </div>
  );

  if (!status.has_growth_pro) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-6">
        {header}
        <Panel className="p-6 sm:p-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-teal-300">Creator add-on</div>
              <div className="mt-1 text-4xl font-black text-white">{money(status.price_cents)}<span className="text-lg text-zinc-400 font-bold">/month</span></div>
              <p className="mt-1 text-sm text-zinc-400">Cancel anytime. You connect your own AI account and pay it directly for what you use. Your 80% on every sale stays the same.</p>
            </div>
            {isCreator ? (
              <button onClick={upgrade} disabled={buying} className={goBtn}>{buying ? <Loader2 className="w-4 h-4 animate-spin" /> : <Rocket className="w-4 h-4" />} Get Growth Pro</button>
            ) : (
              <p className="text-sm text-amber-200">Growth Pro is for creators. Apply to be a creator from your profile.</p>
            )}
          </div>
          <ul className="mt-6 grid sm:grid-cols-2 gap-3">
            {[
              [Sparkles, "Caption writer", "3 captions + hashtags for posts and social-media teasers."],
              [MessageCircleHeart, "Fan reply helper", "Replies that sell, thank, keep fans, or say no nicely."],
              [DollarSign, "Price advisor", "Suggested prices from your real followers and sales."],
              [CalendarDays, "Weekly content plan", "A 7-day mix of free, subscriber, unlock and live posts."],
              [Zap, "Growth coach", "Ask anything. It sees your live numbers."],
            ].map(([Icon, t, d]: any) => (
              <li key={t} className="flex gap-3 rounded-xl bg-white/5 border border-white/10 p-3">
                <Icon className="w-5 h-5 text-teal-300 shrink-0 mt-0.5" />
                <div><div className="font-bold text-white text-sm">{t}</div><div className="text-xs text-zinc-400">{d}</div></div>
              </li>
            ))}
          </ul>
          <div className="mt-4"><ErrorNote message={error} /></div>
        </Panel>
      </div>
    );
  }

  const tabs: { id: Tab; label: string; icon: React.ReactNode }[] = [
    { id: "captions", label: "Captions", icon: <Sparkles className="w-4 h-4" /> },
    { id: "replies", label: "Fan replies", icon: <MessageCircleHeart className="w-4 h-4" /> },
    { id: "pricing", label: "Prices", icon: <DollarSign className="w-4 h-4" /> },
    { id: "plan", label: "Week plan", icon: <CalendarDays className="w-4 h-4" /> },
    { id: "coach", label: "Coach", icon: <Zap className="w-4 h-4" /> },
  ];

  return (
    <div className="max-w-3xl mx-auto px-4 py-6">
      {header}
      {(!status.ai_account || changing) ? (
        <Panel className="p-5 sm:p-6">
          <ConnectAI providers={status.providers} current={status.ai_account || null} onDone={() => { setChanging(false); load(); onNotify("AI connected", "Growth Pro is ready to use."); }} />
          {changing && <button onClick={() => setChanging(false)} className="mt-3 text-sm text-zinc-400 underline">Cancel</button>}
        </Panel>
      ) : (<>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 p-3 rounded-2xl bg-white/5 border border-white/10 text-sm">
        <span className="text-zinc-300">Using your {status.providers[status.ai_account.provider] || status.ai_account.provider} account (key ending {status.ai_account.key_hint})</span>
        <span className="flex gap-2">
          <button onClick={() => setChanging(true)} className="px-3 py-1.5 rounded-lg bg-white/10 text-white font-bold text-xs">Change</button>
          <button onClick={async () => { await supabase.rpc("remove_my_ai_key"); load(); }} className="px-3 py-1.5 rounded-lg bg-red-500/20 text-red-200 font-bold text-xs">Disconnect</button>
        </span>
      </div>
      <div className="flex flex-wrap gap-2 mb-5">
        {tabs.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold ${tab === t.id ? "bg-teal-500/15 text-teal-200 border border-teal-400/30" : "bg-white/5 text-zinc-300 border border-transparent"}`}>
            {t.icon} {t.label}
          </button>
        ))}
      </div>
      <Panel className="p-5 sm:p-6">
        {tab === "captions" && <Captions />}
        {tab === "replies" && <Replies />}
        {tab === "pricing" && <Pricing />}
        {tab === "plan" && <Plan />}
        {tab === "coach" && <Coach />}
      </Panel>
      </>)}
    </div>
  );
};
