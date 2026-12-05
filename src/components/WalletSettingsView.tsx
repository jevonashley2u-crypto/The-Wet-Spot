import React, { useState } from "react";
import { Settings, Wallet, Bell, ShieldCheck, CreditCard, ArrowRight, ShieldAlert, Check, Sparkles, CheckCircle, RefreshCw, HelpCircle } from "lucide-react";
import { GlassCard } from "./GlassCard";
import { NeonButton } from "./NeonButton";
import { NotificationItem } from "../types";
import { mockNotifications } from "../data";
import { useAuth } from "../contexts/AuthContext";
import { EarningsPayoutsView } from "./money/EarningsPayoutsView";

interface WalletSettingsProps {
  onNotify: (title: string, desc: string) => void;
}

export const WalletSettingsView: React.FC<WalletSettingsProps> = ({ onNotify }) => {
  const { user, profile, isStaff } = useAuth();
  const [innerTab, setInnerTab] = useState<"wallet" | "settings" | "notifications" | "admin">("wallet");
  
  // Wallet states
  const [balance, setBalance] = useState(4820.50);
  const [coinCount, setCoinCount] = useState(250);
  const [stripeConnected, setStripeConnected] = useState(true);
  const [withdrawing, setWithdrawing] = useState(false);

  // Notifications states
  const [notificationsList, setNotificationsList] = useState<NotificationItem[]>(mockNotifications);

  // Admin state
  const [commissionPct, setCommissionPct] = useState(10);
  const [creatorApprovals, setCreatorApprovals] = useState([
    { name: "Sola_Visualist", bio: "Generative 3D modifiers designer", rating: 4.8, status: "pending" },
    { name: "AudioFreq", bio: "Stereo spatial wave synthesizer developer", rating: 4.75, status: "pending" }
  ]);

  const handleWithdrawal = () => {
    // Payouts are not connected to Stripe yet. Don't pretend money moved.
    onNotify("Payouts aren't live yet", "Stripe payouts are coming soon. No money has been moved.");
  };

  const handleBuyCoins = (_coinsAmt: number, _priceAmt: number) => {
    // Coin purchases need Stripe checkout; until then nothing is charged or credited.
    onNotify("Coin packs coming soon", "Payments aren't live yet, so nothing was charged or added.");
  };;

  const handleApproveCreator = (creatorName: string) => {
    setCreatorApprovals(prev => prev.map(c => c.name === creatorName ? { ...c, status: "approved" } : c));
    onNotify("Creator Approved!", `User @${creatorName} is now authorized as a verified Wet Spot creator!`);
  };

  const handleClearNotifications = () => {
    setNotificationsList(prev => prev.map(n => ({ ...n, read: true })));
    onNotify("Feeds Read Status updated", "All items marked as read.");
  };

  return (
    <div className="w-full text-white max-w-5xl mx-auto px-4 sm:px-6 py-4">
      
      {/* Sub-navigation pill menu */}
      <div className="flex flex-wrap gap-2.5 pb-6 border-b border-white/5 mb-8">
        {[
          { id: "wallet", label: "Earnings & Payouts", icon: <Wallet className="w-4 h-4" /> },
          { id: "settings", label: "Account Options", icon: <Settings className="w-4 h-4" /> },
          { id: "notifications", label: "System Events", icon: <Bell className="w-4 h-4" /> },
        ].map((btn) => (
          <button
            key={btn.id}
            onClick={() => setInnerTab(btn.id as any)}
            className={`
              px-4 py-2 rounded-xl text-xs font-sans font-semibold flex items-center gap-2 cursor-pointer transition-all
              ${innerTab === btn.id 
                ? "bg-teal-500/15 text-teal-400 border border-teal-400/20" 
                : "bg-zinc-900/40 text-zinc-400 hover:text-zinc-200 border border-transparent"
              }
            `}
          >
            {btn.icon}
            {btn.label}
          </button>
        ))}
      </div>

      {/* RENDER INNER ACTIVE COMPONENT */}
      {innerTab === "wallet" && <EarningsPayoutsView onNotify={onNotify} />}

      {innerTab === "settings" && (
        <div className="max-w-xl mx-auto">
          <GlassCard hoverEffect={false} className="p-5.5 space-y-6">
            <h3 className="text-sm font-bold tracking-wide text-zinc-200 uppercase font-mono">Account Preferences</h3>
            
            <div className="space-y-4 text-xs font-sans">
              <div>
                <label className="text-[10px] text-zinc-500 uppercase tracking-widest font-mono block mb-1.5">Registered Identity Handle</label>
                <input
                  type="text"
                  value={profile?.handle ? `@${profile.handle}` : ""}
                  className="w-full bg-zinc-900 border border-white/5 rounded-xl px-4 py-2.5 text-xs text-white"
                  readOnly
                />
              </div>

              <div>
                <label className="text-[10px] text-zinc-500 uppercase tracking-widest font-mono block mb-1.5">Registered Email</label>
                <input
                  type="email"
                  value={user?.email || ""}
                  className="w-full bg-zinc-900 border border-white/5 rounded-xl px-4 py-2.5 text-xs text-white"
                  readOnly
                />
              </div>

              <div>
                <label className="text-[10px] text-zinc-500 uppercase tracking-widest font-mono block mb-1.5">Account Role</label>
                <div className="w-full bg-zinc-900 border border-white/5 rounded-xl px-4 py-2.5 text-xs text-white capitalize">
                  {profile?.role || "fan"}
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-white/5 flex justify-end">
              <NeonButton variant="teal" size="sm" onClick={() => onNotify("Edit on My Profile", "Change your name, username and photos from the My Profile page.")}>
                How to edit
              </NeonButton>
            </div>
          </GlassCard>
        </div>
      )}

      {innerTab === "notifications" && (
        <div className="max-w-xl mx-auto space-y-4">
          <div className="flex justify-between items-center pb-2">
            <h3 className="text-xs sm:text-sm font-bold text-white font-sans">System Notification Logs</h3>
            <button onClick={handleClearNotifications} className="text-[10px] font-mono text-teal-400 hover:underline cursor-pointer">
              Mark all read
            </button>
          </div>

          <div className="space-y-3">
            {notificationsList.map((item) => (
              <div
                key={item.id}
                className={`p-4 rounded-2xl border transition-colors flex items-start gap-3.5
                  ${item.read ? "bg-zinc-950/20 border-white/5" : "bg-teal-500/5 border-teal-500/10"}
                `}
              >
                <span className="text-lg">
                  {item.type === "live" ? "📡" : item.type === "tip" ? "💰" : "🔔"}
                </span>

                <div className="flex-1 text-xs">
                  <div className="flex justify-between items-baseline">
                    <h4 className="font-bold text-white">{item.title}</h4>
                    <span className="text-[9px] text-zinc-550 font-mono">{item.timeAgo}</span>
                  </div>
                  <p className="text-zinc-400 mt-1 font-sans font-light leading-normal">{item.description}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}


    </div>
  );
};
