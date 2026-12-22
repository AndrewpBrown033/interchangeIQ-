import React, { useState } from 'react';
import { APP_VERSION } from '../constants';
import { 
  TrendingUp, 
  ShieldAlert, 
  LogIn, 
  ArrowRight, 
  Terminal,
  Lock,
  Clock
} from 'lucide-react';
import { FirebaseDebugModal } from './FirebaseDebug';

interface TimeoutScreenProps {
  onSignInAgain: () => void;
  isDebugEnabled?: boolean;
  userName?: string;
}

export default function TimeoutScreen({
  onSignInAgain,
  isDebugEnabled = false,
  userName,
}: TimeoutScreenProps) {
  const [isDebugOpen, setIsDebugOpen] = useState(false);

  return (
    <div className="min-h-screen bg-[var(--bg)] flex items-center justify-center p-4 font-sans select-none">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-md p-6 sm:p-8 space-y-6">
        
        {/* Brand logo & header */}
        <div className="text-center space-y-2 pt-2 flex flex-col items-center">
          <div className="relative">
            <div className="w-14 h-14 rounded-2xl bg-slate-900 flex items-center justify-center text-white">
              <TrendingUp className="w-7 h-7" strokeWidth={2.3} />
            </div>
            <div className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-amber-500 border-2 border-white flex items-center justify-center text-slate-950 shadow-xs">
              <Clock className="w-3.5 h-3.5" strokeWidth={2.5} />
            </div>
          </div>
          <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">InterchangeIQ</h2>
          <p className="text-xs text-slate-600 font-semibold">
            Session Security & Inactivity Protection
          </p>
        </div>

        {/* Security / Timeout Notice Card */}
        <div className="bg-amber-50/70 border border-amber-200/80 rounded-2xl p-4 flex gap-3.5 items-start text-xs leading-relaxed text-amber-950">
          <div className="w-9 h-9 rounded-xl bg-amber-100/90 border border-amber-200/80 flex items-center justify-center text-amber-700 shrink-0 mt-0.5">
            <ShieldAlert className="w-5 h-5" strokeWidth={2.2} />
          </div>
          <div className="space-y-1">
            <div className="flex items-center gap-1.5">
              <span className="font-extrabold text-amber-950 text-xs">Session Securely Terminated</span>
            </div>
            <p className="text-amber-900 text-xs leading-relaxed font-medium">
              Your connection was automatically locked following 10 minutes of complete inactivity to prevent unauthorized touchline access.
            </p>
            {userName && (
              <p className="text-xs text-amber-800 font-semibold pt-1">
                Active Coach Session: <span className="font-bold text-amber-950">{userName}</span>
              </p>
            )}
          </div>
        </div>

        {/* Informational reassurance */}
        <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs text-slate-700 font-medium space-y-1.5">
          <div className="flex items-center gap-2 text-slate-900 font-bold text-xs">
            <Lock className="w-3.5 h-3.5 text-blue-600" />
            <span>Match Data Protected</span>
          </div>
          <p className="leading-normal text-slate-600">
            All previously saved rotations, scores, and matchday plans remain securely backed up in your cloud database.
          </p>
        </div>

        {/* Primary Action Button */}
        <div className="space-y-2 pt-1">
          <button
            onClick={onSignInAgain}
            type="button"
            className="w-full py-3 bg-slate-900 hover:bg-blue-700 active:scale-[0.99] text-white rounded-xl text-xs font-extrabold transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            <span>Sign In Again</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {/* Footer matching LoginScreen */}
        <div className="border-t border-slate-100 pt-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-slate-600">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-semibold tracking-wider">{APP_VERSION}</span>
            {isDebugEnabled && (
              <>
                <span className="text-slate-300">•</span>
                <button
                  onClick={() => setIsDebugOpen(true)}
                  type="button"
                  className="text-[11px] font-bold text-blue-700 hover:text-blue-900 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Terminal className="w-3 h-3" />
                  <span>Debug System</span>
                </button>
              </>
            )}
          </div>
          <span className="text-[11px] font-semibold">InterchangeIQ Secure Access</span>
        </div>

        {/* Firebase Diagnostics Modal */}
        <FirebaseDebugModal isOpen={isDebugOpen} onClose={() => setIsDebugOpen(false)} />
      </div>
    </div>
  );
}
