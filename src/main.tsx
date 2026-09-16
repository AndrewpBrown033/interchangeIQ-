import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import AppChooser from './AppChooser.tsx';
import PortalApp from './PortalApp.tsx';
import './index.css';
import { initializeNativeDevice } from './utils/nativeBridge';

// Initialize native iOS/Android bridge on startup
initializeNativeDevice();

function RootApp() {
  const getInitialApp = (): 'chooser' | 'app' | 'portal' => {
    const rawPath = window.location.pathname.replace(/\/$/, '') || '/';
    const params = new URLSearchParams(window.location.search);
    const queryApp = params.get('app');
    if (queryApp === 'game' || queryApp === 'app' || rawPath === '/app') return 'app';
    if (queryApp === 'portal' || rawPath === '/portal') return 'portal';
    return 'chooser';
  };

  const [activeApp, setActiveApp] = useState<'chooser' | 'app' | 'portal'>(getInitialApp);

  useEffect(() => {
    const handlePopState = () => {
      setActiveApp(getInitialApp());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handleSelectApp = (target: 'chooser' | 'app' | 'portal') => {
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

  return <AppChooser onSelectApp={handleSelectApp} />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RootApp />
  </StrictMode>,
);
