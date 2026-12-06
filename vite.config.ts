import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

import { chromalabApi } from './server/dev-plugin.js';

export default defineConfig({
  plugins: [react(), chromalabApi()],
  worker: { format: 'es' },
  server: { port: 5173 },
});
