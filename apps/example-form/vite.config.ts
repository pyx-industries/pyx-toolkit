import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: import.meta.dirname,
  plugins: [react()],
  // Handlebars' main file is for Node. This one is for browsers.
  resolve: { alias: { handlebars: 'handlebars/dist/handlebars.js' } },
});
