import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// `base: './'` keeps asset URLs relative so the build works under /apps/admin/ or any other path.
// Routing uses HashRouter: GitHub Pages has no SPA fallback.
export default defineConfig({
  base: './',
  plugins: [react()],
  // 4325–4328 apiclient tests, 4331 drop, 4332 files dev, 4335/4336 mocks, 4337 music, 4339 admin mock.
  server: { port: 4338, strictPort: true },
  preview: { port: 4338, strictPort: true },
  // The react-icons sets (lazy chunks for the portfolio icon picker) are 0.5–5 MB each.
  build: { chunkSizeWarningLimit: 5500 },
  test: { environment: 'node' },
});
