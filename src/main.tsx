import { Component, StrictMode, useEffect, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { ShieldCheck } from 'lucide-react';
import App from './App.tsx';
import AppChooser from './AppChooser.tsx';
import TrainingPlannerApp from './TrainingPlannerApp.tsx';
import LoginScreen from './components/LoginScreen.tsx';
import './index.css';
import { initializeNativeDevice } from './utils/nativeBridge';
import { isIPhoneDevice } from './utils/deviceDetection';
import { useAuthSession } from './hooks/useAuthSession';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error?.message || 'Unexpected application error.' };
  }

  componentDidCatch(error: Error) {
    console.error('InterchangeIQ runtime error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#f8fafc] text-slate-900 flex items-center justify-center p-6">
          <div className="max-w-sm w-full bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-4 shadow-sm">
            <h1 className="text-lg font-extrabold text-slate-900">Unable to load view</h1>
            <p className="text-xs text-slate-600 font-medium leading-relaxed">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full py-2.5 px-4 bg-slate-900 text-white rounded-xl text-xs font-extrabold cursor-pointer"
            >
              Reload InterchangeIQ
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function RootApp() {
  const { authReady, isAuthenticated, userName, completeLogin } = useAuthSession();

  // Initialize native iOS/Android bridge & dismiss splash once React has mounted
  useEffect(() => {
    void initializeNativeDevice();
  }, []);

  // Preserve invite code across auth/login redirects
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const code = params.get('invite');
      if (code) {
        sessionStorage.setItem('iiq_pending_invite_code', code);
      }
    } catch {
      // ignore
    }
  }, []);

  const getInitialApp = (): 'chooser' | 'app' | 'training' => {
    const rawPath = window.location.pathname.replace(/\/$/, '') || '/';
    const params = new URLSearchParams(window.location.search);
    const queryApp = params.get('app');
    if (queryApp === 'chooser') return 'chooser';
    if (queryApp === 'game' || queryApp === 'app' || rawPath === '/app') return 'app';
    if (queryApp === 'training' || queryApp === 'drills' || rawPath === '/training' || rawPath === '/drills') return 'training';
    if (params.get('invite') || params.get('mode') === 'resetPassword') return 'app';
    if (isIPhoneDevice()) return 'training';
    return 'chooser';
  };

  const [activeApp, setActiveApp] = useState<'chooser' | 'app' | 'training'>(getInitialApp);

  useEffect(() => {
    const handlePopState = () => {
      setActiveApp(getInitialApp());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handleSelectApp = (target: 'chooser' | 'app' | 'training') => {
    if ((target === 'app' || target === 'training') && !isAuthenticated) {
      setActiveApp(target);
      return;
    }
    setActiveApp(target);
    const newPath = target === 'chooser' ? '/' : `/${target}`;
    try {
      if (window.location.pathname !== newPath) {
        window.history.pushState(null, '', newPath);
      }
    } catch {
      // ignore
    }
  };

  if (activeApp === 'app' || activeApp === 'training') {
    if (!authReady) {
      return (
        <div className="min-h-screen bg-[var(--bg)] flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-sm px-6 py-5 flex items-center gap-3 text-slate-700">
            <ShieldCheck className="w-5 h-5 text-blue-600 animate-pulse" />
            <span className="text-xs font-extrabold tracking-wide">Verifying session...</span>
          </div>
        </div>
      );
    }

    if (!isAuthenticated) {
      const isDebugEnabled = (() => {
        try {
          return localStorage.getItem('iiq_debug_enabled') === 'true';
        } catch {
          return false;
        }
      })();
      return (
        <LoginScreen
          defaultUserName={userName}
          isDebugEnabled={isDebugEnabled}
          onBackToChooser={() => handleSelectApp('chooser')}
          onLoginSuccess={(name, email) => {
            completeLogin(name, email);
          }}
        />
      );
    }

    if (activeApp === 'app') {
      return <App onSwitchApp={handleSelectApp} />;
    }

    return <TrainingPlannerApp onSwitchApp={handleSelectApp} />;
  }

  return <AppChooser onSelectApp={handleSelectApp} />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <RootApp />
    </AppErrorBoundary>
  </StrictMode>,
);
