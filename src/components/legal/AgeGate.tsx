import React, { useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { SiteFooter } from './SiteFooter';

const KEY = 'wetspot_age_ok_v1';

const remembered = () => {
  try { return localStorage.getItem(KEY) === 'yes'; } catch { return false; }
};

/** Adult-content warning every visitor must accept before seeing the site. */
export const AgeGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [ok, setOk] = useState(remembered);
  if (ok) return <>{children}</>;

  const enter = () => {
    try { localStorage.setItem(KEY, 'yes'); } catch { /* still let them in for this visit */ }
    setOk(true);
  };

  return (
    <div className="min-h-screen bg-black text-white flex flex-col items-center justify-center px-6 py-10">
      <div className="max-w-md w-full rounded-3xl border border-white/10 bg-zinc-950 p-8 text-center shadow-2xl">
        <ShieldAlert className="w-12 h-12 mx-auto text-pink-400" />
        <h1 className="mt-4 text-2xl font-black">Adults only (18+)</h1>
        <p className="mt-3 text-sm text-zinc-300 leading-relaxed">
          The Wet Spot contains content made for adults, including nudity and sexual themes.
          By entering you confirm you are at least 18 years old (or the age of majority where you live),
          that adult content is legal where you are, and that you agree to our{' '}
          <a href="/terms" className="text-teal-300 underline">Terms of Service</a>.
        </p>
        <div className="mt-6 grid gap-3">
          <button onClick={enter} className="w-full py-3 rounded-xl bg-teal-500 hover:bg-teal-400 text-black font-bold">
            I am 18 or older — Enter
          </button>
          <a href="https://www.google.com" className="w-full py-3 rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold text-sm">
            I am under 18 — Leave
          </a>
        </div>
        <p className="mt-4 text-[11px] text-zinc-500">
          Parents: you can block adult sites with tools like <a className="underline" href="https://www.rtalabel.org" target="_blank" rel="noopener noreferrer">RTA label</a> filters.
        </p>
      </div>
      <SiteFooter className="mt-8" />
    </div>
  );
};

