/**
 * Gemini sometimes answers with JSON on one line. It is shown indented, one field per line; an
 * answer that is not JSON (the code rejected it for that) is shown exactly as it came.
 */
export function formatResponse(text: string): string {
  try {
    return JSON.stringify(JSON.parse(text), null, 2)
  } catch {
    return text
  }
}
