import { describe, expect, it } from 'vitest'
import {
  timelineShowsNumbers,
  buildTimeline,
  formatTimecode,
  progressInSegment,
  segmentIndexAt,
  timelineDuration,
} from '@/lib/timeline.ts'

describe('timelineShowsNumbers', () => {
  it('numbers a short scene on a wide header', () => {
    // 9 shots, 36 s on 780 px: (780 - 24) × 2 / 36 = 42 px for the shortest segment.
    expect(timelineShowsNumbers(780, [4, 4, 2, 5, 6, 3, 4, 4, 4])).toBe(true)
  })

  it('drops the numbers when the shortest segment gets narrower than a number', () => {
    // 40 shots, 140 s on 800 px: (800 - 117) × 2 / 140 = 9.8 px.
    const durations = [
      ...Array.from({ length: 30 }, () => 4),
      ...Array.from({ length: 10 }, () => 2),
    ]
    expect(timelineShowsNumbers(800, durations)).toBe(false)
  })

  it('lets the shortest shot decide, not the average one', () => {
    // The 6 s segments are wide enough on both, the 2 s one is not: (330 - 15) × 2 / 32 = 19.7 px.
    expect(timelineShowsNumbers(340, [6, 6, 6, 6, 6, 2])).toBe(true)
    expect(timelineShowsNumbers(330, [6, 6, 6, 6, 6, 2])).toBe(false)
  })

  it('shows no numbers before the width is measured or without shots', () => {
    expect(timelineShowsNumbers(0, [4, 4])).toBe(false)
    expect(timelineShowsNumbers(500, [])).toBe(false)
  })
})

const timeline = buildTimeline([{ duration: 4 }, { duration: 2 }, { duration: 6 }])

describe('scene playback timeline', () => {
  it('lays shots end to end with exact durations', () => {
    expect(timeline.map((segment) => [segment.start, segment.end])).toEqual([
      [0, 4],
      [4, 6],
      [6, 12],
    ])
    expect(timelineDuration(timeline)).toBe(12)
  })

  it('finds the shot playing at a given time', () => {
    expect(segmentIndexAt(timeline, 0)).toBe(0)
    expect(segmentIndexAt(timeline, 3.99)).toBe(0)
    expect(segmentIndexAt(timeline, 4)).toBe(1)
    expect(segmentIndexAt(timeline, 12)).toBe(2)
    expect(segmentIndexAt([], 1)).toBe(-1)
  })

  it('measures progress inside a shot', () => {
    expect(progressInSegment(timeline[2]!, 9)).toBe(0.5)
    expect(progressInSegment(timeline[2]!, 100)).toBe(1)
  })
})

describe('formatTimecode', () => {
  it.each([
    [0, '0:00'],
    [7, '0:07'],
    [53, '0:53'],
    [61.9, '1:01'],
  ])('%s → %s', (seconds, expected) => {
    expect(formatTimecode(seconds)).toBe(expected)
  })
})
