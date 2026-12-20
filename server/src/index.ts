import { createApp } from './app.ts'
import { createBoard } from './composition.ts'
import { loadConfig } from './config.ts'

const config = loadConfig()
const { board, store } = await createBoard(config)
const app = createApp({ board })

const server = app.listen(config.port, () => {
  console.log(`API: http://localhost:${config.port}/api · Gemini model: ${config.geminiModel}`)
  if (!config.geminiApiKey) {
    console.warn('GEMINI_API_KEY is empty: splitting will fail until you add it to .env.')
  }
})

// Make sure the last change is on disk before tsx watch restarts us.
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    server.close()
    store.flush().finally(() => process.exit(0))
  })
}
