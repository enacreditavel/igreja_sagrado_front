import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  const localFirstLogin = mode === 'first-login-local'

  return {
    plugins: [react()],
    server: {
      ...(localFirstLogin && { host: '127.0.0.1', port: 5173, strictPort: true }),
      proxy: {
        '/api': localFirstLogin ? 'http://127.0.0.1:8081' : 'http://localhost:8080',
      },
    },
  }
})
