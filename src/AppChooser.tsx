import React from 'react';
import { CalendarDays, ChevronRight, ShieldCheck, Trophy } from 'lucide-react';

export default function AppChooser() {
  const open = (path: string) => { window.location.href = path; };
  return (
    <div className="min-h-screen bg-[var(--bg)] flex items-center justify-center p-4">
      <div className="w-full max-w-3xl space-y-6">
        <div className="text-center"><div className="w-16 h-16 rounded-2xl bg-white border border-[var(--line)] shadow-sm mx-auto flex items-center justify-center"><ShieldCheck className="w-8 h-8 text-[var(--blue)]" /></div><h1 className="text-3xl font-black text-[var(--navy)] mt-4">InterchangeIQ</h1><p className="text-sm text-[var(--muted)] font-semibold mt-1">Choose where you want to sign in</p></div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <button onClick={() => open('/app')} className="text-left bg-gradient-to-br from-[var(--navy)] via-[#102A43] to-indigo-900 text-white p-6 rounded-2xl border border-indigo-800 shadow-md hover:shadow-lg transition"><Trophy className="w-7 h-7 text-[var(--amber)]" /><h2 className="text-xl font-black mt-5">Game Management</h2><p className="text-sm text-indigo-100 mt-2 leading-relaxed">Lineups, rotations, player development, training, scoring, and match records.</p><span className="mt-6 inline-flex items-center gap-1 text-xs font-black text-[var(--amber)]">Open game management <ChevronRight className="w-4 h-4" /></span></button>
          <button onClick={() => open('/portal')} className="text-left bg-white p-6 rounded-2xl border border-[var(--line)] shadow-sm hover:border-blue-300 hover:shadow-md transition"><CalendarDays className="w-7 h-7 text-[var(--blue)]" /><h2 className="text-xl font-black text-[var(--navy)] mt-5">Team Portal</h2><p className="text-sm text-slate-600 mt-2 leading-relaxed">Team announcements, events, attendance, and shared communication.</p><span className="mt-6 inline-flex items-center gap-1 text-xs font-black text-blue-700">Open team portal <ChevronRight className="w-4 h-4" /></span></button>
        </div>
        <p className="text-center text-[11px] text-[var(--muted)] font-semibold">Both apps use the same InterchangeIQ account. Team portal information is kept separate from coaching records.</p>
      </div>
    </div>
  );
}
