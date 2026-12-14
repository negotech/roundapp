import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: false,
        configure: (proxy) => {
          proxy.on('proxyReq', (proxyRequest, request) => {
            proxyRequest.setHeader('x-forwarded-host', request.headers.host || '');
          });
        }
      },
      '/socket.io': {
        target: 'http://localhost:3000',
        ws: true,
        changeOrigin: false,
        configure: (proxy) => {
          proxy.on('proxyReq', (proxyRequest, request) => {
            proxyRequest.setHeader('x-forwarded-host', request.headers.host || '');
          });
          proxy.on('proxyReqWs', (proxyRequest, request) => {
            proxyRequest.setHeader('x-forwarded-host', request.headers.host || '');
          });
        }
      }
    }
  }
});
