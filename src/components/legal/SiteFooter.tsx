import React from 'react';
import { LEGAL_PAGES } from '../../lib/site';

/** Links to the legal and safety pages. Shown on every screen. */
export const SiteFooter: React.FC<{ className?: string }> = ({ className = '' }) => (
  <footer className={`text-center text-[11px] text-zinc-400 ${className}`}>
    <nav className="flex flex-wrap justify-center gap-x-4 gap-y-1">
      {LEGAL_PAGES.map((p) => (
        <a key={p.slug} href={`/${p.slug}`} className="hover:text-white underline-offset-2 hover:underline">{p.label}</a>
      ))}
      <a href="https://support.ccbill.com" target="_blank" rel="noopener noreferrer" className="hover:text-white hover:underline">Billing help</a>
    </nav>
    <p className="mt-1.5 text-zinc-500">18+ only. All creators are age- and ID-verified adults. © {new Date().getFullYear()} The Wet Spot</p>
  </footer>
);
