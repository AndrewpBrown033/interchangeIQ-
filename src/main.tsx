import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import AppChooser from './AppChooser.tsx';
import PortalApp from './PortalApp.tsx';
import TrainingPlannerApp from './TrainingPlannerApp.tsx';
import './index.css';
import { initializeNativeDevice } from './utils/nativeBridge';
import { isIPhoneDevice } from './utils/deviceDetection';

// Initialize native iOS/Android bridge on startup
initializeNativeDevice();

function RootApp() {
  const getInitialApp = (): 'chooser' | 'app' | 'portal' | 'training' => {
    const rawPath = window.location.pathname.replace(/\/$/, '') || '/';
    const params = new URLSearchParams(window.location.search);
    const queryApp = params.get('app');
    if (queryApp === 'chooser') return 'chooser';
    if (queryApp === 'game' || queryApp === 'app' || rawPath === '/app') return 'app';
    if (queryApp === 'portal' || rawPath === '/portal') return 'portal';
    if (queryApp === 'training' || queryApp === 'drills' || rawPath === '/training' || rawPath === '/drills') return 'training';
    if (params.get('invite') || params.get('mode') === 'resetPassword') return 'app';
    if (isIPhoneDevice()) return 'training';
    return 'chooser';
  };

  const [activeApp, setActiveApp] = useState<'chooser' | 'app' | 'portal' | 'training'>(getInitialApp);

  useEffect(() => {
    const handlePopState = () => {
      setActiveApp(getInitialApp());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handleSelectApp = (target: 'chooser' | 'app' | 'portal' | 'training') => {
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

  if (activeApp === 'app') {
    return <App onSwitchApp={handleSelectApp} />;
  }

  if (activeApp === 'portal') {
    return <PortalApp onSwitchApp={handleSelectApp} />;
  }

  if (activeApp === 'training') {
    return <TrainingPlannerApp onSwitchApp={handleSelectApp} />;
  }

  return <AppChooser onSelectApp={handleSelectApp} />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RootApp />
  </StrictMode>,
);
