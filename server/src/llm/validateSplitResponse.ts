import { type Character, type Issue, validateShotContent } from '@storyboard/shared'
import { checkDialogueFidelity, checkScriptSpeakers } from './dialogue.ts'
import { type LlmShot, llmSplitResponseSchema } from './llmResponse.ts'

export type SplitValidationResult = { ok: true; shots: LlmShot[] } | { ok: false; issues: Issue[] }

/**
 * Validates a raw LLM answer: JSON → shape → rules for every shot → numbering → dialogue
 * fidelity → speakers of the script missing from the character list (a problem of the scene
 * itself, which only the producer can fix). Collects every problem instead of stopping at the
 * first, so one repair request can fix them all.
 */
export function validateSplitResponse(
  rawResponse: string,
  characters: readonly Character[],
  sceneText: string,
): SplitValidationResult {
  let parsed: unknown
  try {
    parsed = JSON.parse(stripCodeFence(rawResponse))
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return {
      ok: false,
      issues: [{ shotNumber: null, field: '', code: 'invalid_json', details: { message } }],
    }
  }

  const shape = llmSplitResponseSchema.safeParse(parsed)
  if (!shape.success) {
    const issues = shape.error.issues.map((zodIssue): Issue => {
      const [root, index, ...rest] = zodIssue.path
      const isShotField = root === 'shots' && typeof index === 'number'
      return {
        shotNumber: isShotField ? index + 1 : null,
        field: (isShotField ? rest : zodIssue.path).map(String).join('.'),
        code: 'invalid_shape',
        details: { message: zodIssue.message },
      }
    })
    return { ok: false, issues }
  }

  const { shots } = shape.data
  if (shots.length === 0) {
    return { ok: false, issues: [{ shotNumber: null, field: 'shots', code: 'empty', details: {} }] }
  }

  const issues: Issue[] = shots.flatMap((shot, index) =>
    validateShotContent(shot, characters, index + 1),
  )

  const firstMisnumbered = shots.findIndex((shot, index) => shot.number !== index + 1)
  if (firstMisnumbered !== -1) {
    issues.push({
      shotNumber: firstMisnumbered + 1,
      field: 'number',
      code: 'numbering',
      details: { expected: firstMisnumbered + 1, received: shots[firstMisnumbered]!.number },
    })
  }

  issues.push(...checkDialogueFidelity(shots, characters, sceneText))
  issues.push(...checkScriptSpeakers(sceneText, characters))

  return issues.length === 0 ? { ok: true, shots } : { ok: false, issues }
}

/** Models sometimes wrap JSON in ```json fences even in JSON mode; tolerate that. */
function stripCodeFence(text: string): string {
  const fenced = /^\s*```(?:json)?\s*([\s\S]*?)\s*```\s*$/i.exec(text)
  return fenced ? fenced[1]! : text
}
