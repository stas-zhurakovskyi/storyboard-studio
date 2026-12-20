import { resolve } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

const repositoryRoot = resolve(import.meta.dirname, '..')

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // The API port lives in the shared root .env next to the server settings.
  const environment = loadEnv(mode, repositoryRoot, '')
  const apiPort = environment.PORT || '3001'

  return {
    plugins: [react(), tailwindcss()],
    envDir: repositoryRoot,
    resolve: {
      alias: {
        '@': resolve(import.meta.dirname, './src'),
      },
    },
    server: {
      proxy: {
        '/api': {
          target: `http://localhost:${apiPort}`,
          configure: (proxy) => {
            // When tsx watch restarts the server, the proxy keeps the browser's event stream open
            // with nothing behind it, and the page stops hearing about changes. Closing it lets
            // the browser reconnect and refetch the state.
            proxy.on('proxyRes', (proxyRes, _request, response) => {
              proxyRes.on('close', () => {
                if (!response.writableEnded) response.destroy()
              })
            })
          },
        },
      },
    },
  }
})
