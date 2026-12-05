import React, { useEffect, useState } from "react";
import { motion } from "motion/react";
import { ArrowRight, BadgeCheck, Brain, Crown, Lock, Radio, ShieldCheck, Sparkles, Wallet } from "lucide-react";
import { NeonButton } from "./NeonButton";
import { fetchCreators, PublicProfile } from "../lib/social";
import { Avatar, VerifiedCheck } from "./social/ui";
import { SiteFooter } from "./legal/SiteFooter";

interface LandingViewProps {
  onExplore: () => void;
  onOpenCreator: (creatorId: string) => void;
}

const FACTS = [
  { icon: <Wallet className="w-5 h-5" />, title: "Creators keep 80%", text: "Free to join. We only earn when you do." },
  { icon: <Radio className="w-5 h-5" />, title: "Paid live shows", text: "Go live for everyone, followers, or a ticket price you set." },
  { icon: <Lock className="w-5 h-5" />, title: "Sell your way", text: "Subscriptions, pay-to-unlock posts, private chat and tips." },
];

const STEPS = [
  { icon: <BadgeCheck className="w-5 h-5" />, title: "Join free", text: "Sign up, apply as a creator and verify your ID once." },
  { icon: <Crown className="w-5 h-5" />, title: "Set your prices", text: "Monthly subscription, private chat and per-post prices." },
  { icon: <Sparkles className="w-5 h-5" />, title: "Post and go live", text: "Photos, videos, 360° content and live shows." },
  { icon: <Brain className="w-5 h-5" />, title: "Grow with AI (optional)", text: "Growth Pro writes captions, replies and weekly plans." },
];

export const LandingView: React.FC<LandingViewProps> = ({ onExplore, onOpenCreator }) => {
  const [creators, setCreators] = useState<PublicProfile[] | null>(null);
  useEffect(() => { fetchCreators(12).then(setCreators).catch(() => setCreators([])); }, []);

  return (
    <div className="w-full text-white">
      <div className="relative overflow-hidden pt-12 pb-20 md:py-28">
        <div className="max-w-5xl mx-auto px-6 text-center relative z-10">
          <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.6 }}
            className="inline-flex items-center gap-2 bg-black/50 border border-white/10 rounded-full py-1.5 px-4 mb-8 text-xs backdrop-blur-md">
            <ShieldCheck className="w-3.5 h-3.5 text-teal-400" />
            <span className="text-sky-100 font-medium tracking-wide uppercase">18+ · Verified adult creators</span>
          </motion.div>
          <motion.h1 initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.1 }}
            className="text-4xl sm:text-6xl md:text-7xl font-sans tracking-tight leading-[1.1] font-bold text-transparent bg-clip-text bg-gradient-to-b from-white via-sky-100 to-sky-400 drop-shadow">
            Where Creators <br className="hidden sm:inline" />
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-teal-400 to-sky-400">Own Their Audience.</span>
          </motion.h1>
          <motion.p initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.2 }}
            className="mt-6 text-base sm:text-lg text-white max-w-2xl mx-auto font-sans leading-relaxed drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">
            Post exclusive content, run private live shows and chat with your fans. Free to join, and you keep 80% of every sale.
          </motion.p>
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.3 }}
            className="mt-10 flex flex-col sm:flex-row items-center justify-center gap-4">
            <NeonButton variant="blue" size="lg" className="w-full sm:w-auto" onClick={onExplore}>
              Open the feed <ArrowRight className="w-4 h-4 ml-2" />
            </NeonButton>
          </motion.div>
          <div className="mt-14 grid sm:grid-cols-3 gap-3 text-left">
            {FACTS.map((f) => (
              <div key={f.title} className="rounded-2xl bg-black/60 border border-white/10 p-4 backdrop-blur">
                <div className="flex items-center gap-2 text-teal-300">{f.icon}<span className="font-bold text-white">{f.title}</span></div>
                <p className="mt-1.5 text-sm text-zinc-300">{f.text}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {creators && creators.length > 0 && (
        <div className="max-w-5xl mx-auto px-6 py-8">
          <h2 className="text-2xl font-black drop-shadow">Creators on The Wet Spot</h2>
          <div className="mt-5 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {creators.map((c) => (
              <button key={c.id} onClick={() => onOpenCreator(c.id)}
                className="rounded-2xl bg-black/60 border border-white/10 hover:border-teal-400/50 p-4 flex flex-col items-center text-center backdrop-blur transition-colors">
                <Avatar profile={c} size={72} />
                <span className="mt-2 flex items-center gap-1 font-bold text-white truncate max-w-full">{c.name || c.handle}<VerifiedCheck show={c.is_verified} className="w-4 h-4" /></span>
                <span className="text-xs text-zinc-400 truncate max-w-full">@{c.handle}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="max-w-5xl mx-auto px-6 py-10">
        <h2 className="text-2xl font-black drop-shadow">How it works for creators</h2>
        <div className="mt-5 grid sm:grid-cols-2 md:grid-cols-4 gap-3">
          {STEPS.map((s, i) => (
            <div key={s.title} className="rounded-2xl bg-black/60 border border-white/10 p-4 backdrop-blur">
              <div className="flex items-center gap-2 text-teal-300"><span className="w-6 h-6 rounded-full bg-teal-500 text-black text-xs font-black flex items-center justify-center">{i + 1}</span>{s.icon}</div>
              <div className="mt-2 font-bold text-white">{s.title}</div>
              <p className="mt-1 text-sm text-zinc-300">{s.text}</p>
            </div>
          ))}
        </div>
      </div>

      <SiteFooter className="max-w-5xl mx-auto px-6 pt-6 pb-32 border-t border-white/10 mt-6" />
    </div>
  );
};
