import { Component, StrictMode, useEffect, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { ShieldCheck } from 'lucide-react';
import App from './App.tsx';
import AppChooser from './AppChooser.tsx';
import TrainingPlannerApp from './TrainingPlannerApp.tsx';
import AdminPortalApp from './AdminPortalApp.tsx';
import LoginScreen from './components/LoginScreen.tsx';
import './index.css';
import { initializeNativeDevice } from './utils/nativeBridge';
import {
  coerceTargetForFlavor,
  getAppDisplayName,
  getAppFlavor,
  isStandaloneFlavor,
  resolveRootTarget,
  type RootAppTarget,
} from './utils/appFlavor';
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
              Reload {getAppDisplayName()}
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
  const appFlavor = getAppFlavor();
  const standalone = isStandaloneFlavor(appFlavor);
  const appDisplayName = getAppDisplayName(appFlavor);

  useEffect(() => {
    document.title = appDisplayName;
  }, [appDisplayName]);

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

  const getInitialApp = (): RootAppTarget => resolveRootTarget();

  const [activeApp, setActiveApp] = useState<RootAppTarget>(getInitialApp);

  useEffect(() => {
    const handlePopState = () => {
      setActiveApp(getInitialApp());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handleSelectApp = (target: RootAppTarget, options?: { replace?: boolean }) => {
    const coerced = coerceTargetForFlavor(target, getAppFlavor());
    if ((coerced === 'app' || coerced === 'training' || coerced === 'admin') && !isAuthenticated) {
      setActiveApp(coerced);
      return;
    }
    setActiveApp(coerced);
    if (standalone) return;
    const newPath = coerced === 'chooser' ? '/' : `/${coerced}`;
    try {
      if (window.location.pathname !== newPath) {
        if (options?.replace) {
          window.history.replaceState(null, '', newPath);
        } else {
          window.history.pushState(null, '', newPath);
        }
      }
    } catch {
      // ignore
    }
  };

  if (activeApp === 'app' || activeApp === 'training' || activeApp === 'admin') {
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
          portal={activeApp === 'app' ? 'gameday' : activeApp === 'training' ? 'training' : undefined}
          onBackToChooser={standalone ? undefined : () => handleSelectApp('chooser')}
          onLoginSuccess={(name, email) => {
            completeLogin(name, email);
          }}
        />
      );
    }

    if (activeApp === 'app') {
      return <App onSwitchApp={standalone ? undefined : handleSelectApp} />;
    }

    if (activeApp === 'admin') {
      return <AdminPortalApp onSwitchApp={standalone ? undefined : handleSelectApp} />;
    }

    return (
      <TrainingPlannerApp
        onSwitchApp={standalone ? undefined : handleSelectApp}
      />
    );
  }

  return (
    <AppChooser
      onSelectApp={handleSelectApp}
    />
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <RootApp />
    </AppErrorBoundary>
  </StrictMode>,
);
