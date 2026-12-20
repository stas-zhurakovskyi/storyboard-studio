import type { Request, Response } from 'express'
import { SSE_HEARTBEAT_MILLISECONDS } from '@storyboard/shared'
import type { BoardEvents } from '../board/boardEvents.ts'

/**
 * GET /api/events: Server-Sent Events, one JSON message per board change. The named `heartbeat`
 * event lets the client notice a stream that stays open but no longer carries anything.
 */
export function createEventsHandler(events: BoardEvents) {
  return (request: Request, response: Response) => {
    response.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    })
    // Reconnect quickly after a server restart.
    response.write('retry: 2000\n\n')

    const unsubscribe = events.subscribe((_event, json) => {
      response.write(`data: ${json}\n\n`)
    })
    const heartbeat = setInterval(
      () => response.write('event: heartbeat\ndata: {}\n\n'),
      SSE_HEARTBEAT_MILLISECONDS,
    )

    request.on('close', () => {
      clearInterval(heartbeat)
      unsubscribe()
    })
  }
}
