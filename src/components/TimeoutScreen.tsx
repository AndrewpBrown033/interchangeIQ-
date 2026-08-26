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
    <div className="min-h-screen bg-[#f5f6f8] flex items-center justify-center p-4 relative overflow-hidden font-sans select-none">
      {/* Decorative ambient blurred backing rings */}
      <div className="absolute -top-40 -left-40 w-96 h-96 bg-blue-500/5 rounded-full blur-3xl" />
      <div className="absolute -bottom-40 -right-40 w-96 h-96 bg-amber-500/5 rounded-full blur-3xl" />

      <div className="w-full max-w-md bg-white border border-gray-200 rounded-3xl shadow-xl shadow-gray-200/40 p-6 sm:p-8 relative z-10 space-y-6">
        
        {/* Brand logo & header */}
        <div className="text-center space-y-2 pt-2 flex flex-col items-center">
          <div className="relative">
            <div className="w-14 h-14 rounded-2xl bg-white border border-gray-150 flex items-center justify-center text-blue-600 shadow-sm">
              <TrendingUp className="w-7 h-7" strokeWidth={2.5} />
            </div>
            <div className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-amber-500 border-2 border-white flex items-center justify-center text-white shadow-xs">
              <Clock className="w-3.5 h-3.5" strokeWidth={2.5} />
            </div>
          </div>
          <h2 className="text-xl font-extrabold text-gray-900 tracking-tight">InterchangeIQ</h2>
          <p className="text-xs text-gray-500 font-semibold">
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
            <p className="text-amber-800/90 text-[11px] leading-relaxed font-medium">
              Your connection was automatically locked following 10 minutes of complete inactivity to prevent unauthorized touchline access.
            </p>
            {userName && (
              <p className="text-[10px] text-amber-700 font-semibold pt-1">
                Active Coach Session: <span className="font-bold text-amber-900">{userName}</span>
              </p>
            )}
          </div>
        </div>

        {/* Informational reassurance */}
        <div className="rounded-xl bg-gray-50 border border-gray-200/60 p-3 text-[11px] text-gray-600 font-medium space-y-1.5">
          <div className="flex items-center gap-2 text-gray-700 font-bold text-xs">
            <Lock className="w-3.5 h-3.5 text-blue-600" />
            <span>Match Data Protected</span>
          </div>
          <p className="leading-normal text-gray-500">
            All previously saved rotations, scores, and matchday plans remain securely backed up in your cloud database.
          </p>
        </div>

        {/* Primary Action Button */}
        <div className="space-y-2 pt-1">
          <button
            onClick={onSignInAgain}
            type="button"
            className="w-full py-3 bg-blue-600 hover:bg-blue-700 active:scale-[0.99] text-white rounded-xl text-xs font-black shadow-md shadow-blue-500/10 transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            <span>Sign In Again</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {/* Footer matching LoginScreen */}
        <div className="border-t border-gray-100 pt-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-gray-400">
          <div className="flex items-center gap-2">
            <span className="text-[9px] font-bold tracking-wider">{APP_VERSION}</span>
            {isDebugEnabled && (
              <>
                <span className="text-gray-300">•</span>
                <button
                  onClick={() => setIsDebugOpen(true)}
                  type="button"
                  className="text-[9px] font-black text-blue-600 hover:text-blue-800 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Terminal className="w-3 h-3" />
                  <span>Debug System</span>
                </button>
              </>
            )}
          </div>
          <span className="text-[9px] font-semibold">InterchangeIQ Secure Access</span>
        </div>

        {/* Firebase Diagnostics Modal */}
        <FirebaseDebugModal isOpen={isDebugOpen} onClose={() => setIsDebugOpen(false)} />
      </div>
    </div>
  );
}
