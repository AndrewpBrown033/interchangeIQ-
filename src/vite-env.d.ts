/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_APP_FLAVOR?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

interface Window {
  __IIQ_APP_FLAVOR__?: string;
  __IIQ_BUNDLE_ID__?: string;
}
