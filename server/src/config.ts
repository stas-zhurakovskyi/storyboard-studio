import { z } from 'zod'

const environmentSchema = z.object({
  GEMINI_API_KEY: z.string().trim().default(''),
  GEMINI_MODEL: z.string().trim().min(1).default('gemini-helium'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
})

export interface ServerConfig {
  geminiApiKey: string
  geminiModel: string
  port: number
}

/** Reads and validates environment variables. Empty strings count as "not set" so `.env.example` copied as-is works. */
export function loadConfig(environment: NodeJS.ProcessEnv = process.env): ServerConfig {
  const definedValues = Object.fromEntries(
    Object.entries(environment).filter(([, value]) => value !== undefined && value !== ''),
  )
  const result = environmentSchema.safeParse(definedValues)
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  ${issue.path.join('.') || '(env)'}: ${issue.message}`)
      .join('\n')
    throw new Error(`Invalid environment configuration:\n${problems}`)
  }
  const values = result.data
  return {
    geminiApiKey: values.GEMINI_API_KEY,
    geminiModel: values.GEMINI_MODEL,
    port: values.PORT,
  }
}
