import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import './index.css';
import { API_BASE_URL } from './lib/config.ts';
import { AuthProvider } from './contexts/AuthContext.tsx';
import AppRoutes from './routes/AppRoutes.tsx';

const root = createRoot(document.getElementById('root')!);

if (!API_BASE_URL) {
  root.render(
    <div className="auth-wrap"><div className="auth-card">
      <h1>Configuration missing</h1>
      <p>Set <code>VITE_API_BASE_URL</code> (see <code>.env.example</code>) and restart the dev server or rebuild.</p>
    </div></div>,
  );
} else {
  root.render(
    <StrictMode>
      <BrowserRouter>
        <AuthProvider><AppRoutes /></AuthProvider>
      </BrowserRouter>
    </StrictMode>,
  );
}
