/** Gap between timeline segments while they carry shot numbers. */
export const TIMELINE_GAP_WITH_NUMBERS_PIXELS = 3
/** Without numbers the segments sit closer, so a long scene keeps more width for itself. */
export const TIMELINE_GAP_WITHOUT_NUMBERS_PIXELS = 1
/** Narrowest segment that still fits a two-digit shot number. */
export const TIMELINE_NUMBER_MIN_WIDTH_PIXELS = 20

/**
 * Numbers go on every segment or on none: a timeline where only the long shots are numbered
 * reads as broken. The shortest shot decides, since every segment is as wide as its duration.
 */
export function timelineShowsNumbers(
  timelineWidthPixels: number,
  durationsSeconds: readonly number[],
): boolean {
  if (durationsSeconds.length === 0 || timelineWidthPixels <= 0) return false
  const totalSeconds = durationsSeconds.reduce((sum, duration) => sum + duration, 0)
  const shortestSeconds = Math.min(...durationsSeconds)
  const segmentsWidth =
    timelineWidthPixels - TIMELINE_GAP_WITH_NUMBERS_PIXELS * (durationsSeconds.length - 1)
  return (segmentsWidth * shortestSeconds) / totalSeconds >= TIMELINE_NUMBER_MIN_WIDTH_PIXELS
}

/** Where one shot sits in the cut; segments line up with the shots by index. */
export interface TimelineSegment {
  start: number
  end: number
}

/** Lays shots end to end: each lasts exactly its duration. Used by the animatic and the cut list. */
export function buildTimeline(items: readonly { duration: number }[]): TimelineSegment[] {
  let start = 0
  return items.map((item) => {
    const segment = { start, end: start + item.duration }
    start = segment.end
    return segment
  })
}

export function timelineDuration(segments: readonly TimelineSegment[]): number {
  return segments.at(-1)?.end ?? 0
}

/** Index of the segment playing at `time`; the last one at (or past) the end. */
export function segmentIndexAt(segments: readonly TimelineSegment[], time: number): number {
  if (segments.length === 0) return -1
  const index = segments.findIndex((segment) => time < segment.end)
  return index === -1 ? segments.length - 1 : index
}

/** 0..1 progress inside a segment, for the slow push-in. */
export function progressInSegment(segment: TimelineSegment, time: number): number {
  const length = segment.end - segment.start
  return length <= 0 ? 0 : Math.min(1, Math.max(0, (time - segment.start) / length))
}

/** "0:53" */
export function formatTimecode(totalSeconds: number): string {
  const whole = Math.max(0, Math.floor(totalSeconds))
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}
