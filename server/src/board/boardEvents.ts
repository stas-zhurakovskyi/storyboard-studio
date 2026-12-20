import type { BoardEvent } from '@storyboard/shared'

/** `json` is the event serialized once per publish, for listeners that send it on. */
export type BoardEventListener = (event: BoardEvent, json: string) => void

/** In-process pub/sub between the board service and SSE connections. */
export class BoardEvents {
  private readonly listeners = new Set<BoardEventListener>()

  subscribe(listener: BoardEventListener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  publish(event: BoardEvent): void {
    if (this.listeners.size === 0) return
    const json = JSON.stringify(event)
    for (const listener of this.listeners) {
      try {
        listener(event, json)
      } catch (error) {
        console.error('Board event listener failed', error)
      }
    }
  }
}
