// main.tsx — OWNER: Lead.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import './shared/styles.css';
import { LangProvider } from './shared/i18n';
import { ConfigProvider } from './shared/config';
import { AuthProvider } from './shared/auth';
import { ToastHost } from './shared/ui';
import App from './App';

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <LangProvider>
        <ConfigProvider>
          <AuthProvider>
            <App />
            <ToastHost />
          </AuthProvider>
        </ConfigProvider>
      </LangProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
