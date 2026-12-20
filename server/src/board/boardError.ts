import type { Issue } from '@storyboard/shared'

export type BoardErrorCode = 'not_found' | 'conflict' | 'validation'

const HTTP_STATUS: Record<BoardErrorCode, number> = {
  not_found: 404,
  conflict: 409,
  validation: 400,
}

/** A business-rule refusal with a message for the producer (Ukrainian). */
export class BoardError extends Error {
  readonly code: BoardErrorCode
  readonly httpStatus: number
  readonly issues: Issue[] | undefined

  constructor(code: BoardErrorCode, message: string, issues?: Issue[]) {
    super(message)
    this.name = 'BoardError'
    this.code = code
    this.httpStatus = HTTP_STATUS[code]
    this.issues = issues
  }
}
