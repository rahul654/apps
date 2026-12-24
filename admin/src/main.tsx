import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import { HashRouter } from 'react-router-dom';
import App from './App';
import { SCRIPT_URL } from './lib/env';
import { startAuthWatch } from './store/auth';
import './lib/motion/motion.css';
import './index.css';

if (SCRIPT_URL) startAuthWatch();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
  </StrictMode>,
);
