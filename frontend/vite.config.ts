import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        // Long-lived vendor chunks: they only change when dependencies change
        manualChunks: {
          vendor: ['react', 'react-dom', 'react-router', 'react-router-dom'],
          ui: ['framer-motion', '@headlessui/react'],
        },
      },
    },
  },
  server: {
    port: 5173,
    host: true,
  },
  preview: {
    port: 4173,
    host: true,
  },
});