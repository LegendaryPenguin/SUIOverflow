import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Proxy localnet RPC + faucet through the dev server so the browser makes
// same-origin requests (no CORS headaches against the local Sui node).
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/rpc': {
        target: 'http://127.0.0.1:9000',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/rpc/, ''),
      },
      '/faucet': {
        target: 'http://127.0.0.1:9123',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/faucet/, ''),
      },
    },
  },
})
