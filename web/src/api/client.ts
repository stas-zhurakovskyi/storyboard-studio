import type {
  ApiErrorBody,
  BoardState,
  Character,
  CreateCharacterRequest,
  EditCharacterRequest,
  EditShotRequest,
  GenerateTakesRequest,
  Issue,
  PickTakeRequest,
  RetrySplitRequest,
  Scene,
  Shot,
  Take,
} from '@storyboard/shared'

/** A refused request, with the server's Ukrainian message ready to show. */
export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly issues: Issue[]

  constructor(status: number, body: ApiErrorBody['error']) {
    super(body.message)
    this.name = 'ApiError'
    this.status = status
    this.code = body.code
    this.issues = body.issues ?? []
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, {
      code: 'network',
      message: "Немає зв'язку із сервером. Перевірте, що npm run dev запущено.",
    })
  }
  const payload = response.headers.get('content-type')?.includes('application/json')
    ? await response.json()
    : null
  if (!response.ok) {
    const error = (payload as ApiErrorBody | null)?.error
    throw new ApiError(
      response.status,
      error ?? { code: 'http', message: `Сервер відповів помилкою ${response.status}.` },
    )
  }
  return payload as T
}

export const api = {
  getState: () => request<BoardState>('GET', '/state'),
  createScene: (text: string) => request<Scene>('POST', '/scenes', { text }),
  retrySplit: (sceneId: string, text?: string) =>
    request<Scene>('POST', `/scenes/${sceneId}/split`, { text } satisfies RetrySplitRequest),
  generateTakes: (sceneId: string, shotStatus: GenerateTakesRequest['shotStatus']) =>
    request<{ queuedTakeCount: number }>('POST', `/scenes/${sceneId}/generate`, {
      shotStatus,
    } satisfies GenerateTakesRequest),
  editShot: (shotId: string, changes: EditShotRequest) =>
    request<Shot>('PATCH', `/shots/${shotId}`, changes),
  addTake: (shotId: string) => request<Take>('POST', `/shots/${shotId}/takes`),
  pickTake: (shotId: string, takeId: PickTakeRequest['takeId']) =>
    request<Shot>('PUT', `/shots/${shotId}/pick`, { takeId } satisfies PickTakeRequest),
  createCharacter: (fields: CreateCharacterRequest) =>
    request<Character>('POST', '/characters', fields),
  editCharacter: (characterId: string, changes: EditCharacterRequest) =>
    request<Character>('PATCH', `/characters/${characterId}`, changes),
  deleteCharacter: (characterId: string) => request<null>('DELETE', `/characters/${characterId}`),
  deleteScene: (sceneId: string) => request<null>('DELETE', `/scenes/${sceneId}`),
}
