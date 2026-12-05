import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Flag, Loader2, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';

type Target = 'user' | 'post' | 'comment' | 'direct_message' | 'live_session' | 'live_message';

const REASONS: [string, string][] = [
  ['non_consensual', 'Shared without consent'],
  ['underage', 'May involve someone under 18'],
  ['illegal', 'Illegal or dangerous'],
  ['harassment', 'Harassment or hate'],
  ['impersonation', 'Fake account / impersonation'],
  ['copyright', 'Stolen content'],
  ['spam', 'Spam or scam'],
  ['other', 'Something else'],
];

/** Small "Report" button that opens a form and files a report for the admins. */
export const ReportButton: React.FC<{ targetType: Target; targetId: string; label?: boolean; className?: string }> = ({
  targetType, targetId, label = false, className = '',
}) => {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('non_consensual');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!user) return null;

  const send = async () => {
    setBusy(true);
    setError(null);
    const { error } = await supabase.from('reports').insert({
      reporter_id: user.id, target_type: targetType, target_id: targetId, reason, details: details.trim().slice(0, 1000) || null,
    });
    setBusy(false);
    if (error) return setError("Couldn't send the report. Try again.");
    setDone(true);
  };

  return (
    <>
      <button onClick={() => { setOpen(true); setDone(false); }} aria-label="Report"
        className={`inline-flex items-center gap-1.5 text-zinc-500 hover:text-pink-300 ${className}`}>
        <Flag className="w-4 h-4" />{label && <span className="text-sm font-bold">Report</span>}
      </button>
      {open && createPortal(
        <div className="fixed inset-0 z-[300] bg-black/70 flex items-center justify-center p-4" onClick={() => setOpen(false)}>
          <div className="w-full max-w-sm rounded-2xl bg-zinc-950 border border-white/10 p-5 text-white" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="font-bold flex items-center gap-2"><Flag className="w-4 h-4 text-pink-300" /> Report</h3>
              <button onClick={() => setOpen(false)} aria-label="Close" className="p-1 text-zinc-400"><X className="w-4 h-4" /></button>
            </div>
            {done ? (
              <p className="mt-4 text-sm text-zinc-300">Thanks. Our team will review this within 7 business days, sooner for safety issues.</p>
            ) : (
              <>
                <div className="mt-4 grid gap-1.5">
                  {REASONS.map(([v, l]) => (
                    <label key={v} className="flex items-center gap-2 text-sm text-zinc-200 cursor-pointer">
                      <input type="radio" name="reason" checked={reason === v} onChange={() => setReason(v)} className="accent-pink-400" /> {l}
                    </label>
                  ))}
                </div>
                <textarea value={details} onChange={(e) => setDetails(e.target.value)} rows={3} placeholder="Details (optional)"
                  className="mt-3 w-full bg-white/5 border border-white/15 rounded-xl px-3 py-2 text-sm outline-none resize-none" />
                {error && <p className="mt-2 text-sm text-red-300">{error}</p>}
                <button onClick={send} disabled={busy} className="mt-3 w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-pink-500 hover:bg-pink-400 disabled:opacity-50 text-black font-bold text-sm">
                  {busy && <Loader2 className="w-4 h-4 animate-spin" />} Send report
                </button>
              </>
            )}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
};
