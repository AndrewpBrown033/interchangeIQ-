import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import AppChooser from './AppChooser.tsx';
import PortalApp from './PortalApp.tsx';
import './index.css';
import { initializeNativeDevice } from './utils/nativeBridge';

// Initialize native iOS/Android bridge on startup
initializeNativeDevice();

const path = window.location.pathname.replace(/\/$/, '') || '/';
const RootApp = path === '/portal' ? PortalApp : path === '/app' ? App : AppChooser;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RootApp />
  </StrictMode>,
);
