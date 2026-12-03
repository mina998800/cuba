import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': 'http://localhost:3456' } },
  preview: { proxy: { '/api': 'http://localhost:3456' } },
  build: {
    rollupOptions: {
      input: { main: 'index.html', owner: 'admin-x7k2m9qd.html' },
    },
  },
});
