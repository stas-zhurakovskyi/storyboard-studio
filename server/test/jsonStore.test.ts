import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { JsonStore } from '../src/storage/jsonStore.ts'

let directory: string
let filePath: string
beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'storyboard-store-'))
  filePath = path.join(directory, 'db.json')
})
afterEach(() => rm(directory, { recursive: true, force: true }))

const scene = (id: string) => ({ id }) as never

describe('JsonStore', () => {
  it('starts empty when there is no file yet', async () => {
    const store = await JsonStore.open(filePath)
    expect(store.read()).toEqual({ version: 1, characters: [], scenes: [], shots: [], takes: [] })
  })

  it('persists changes so a new instance sees the same state', async () => {
    const store = await JsonStore.open(filePath)
    store.update((data) => data.scenes.push(scene('s1')))
    await store.flush()

    const reopened = await JsonStore.open(filePath)
    expect(reopened.read().scenes).toEqual([{ id: 's1' }])
  })

  it('coalesces rapid changes and ends with the latest state on disk', async () => {
    const store = await JsonStore.open(filePath)
    for (let index = 0; index < 50; index += 1)
      store.update((data) => data.scenes.push(scene(`s${index}`)))
    await store.flush()

    const onDisk = JSON.parse(await readFile(filePath, 'utf8'))
    expect(onDisk.scenes).toHaveLength(50)
    expect(await readdir(directory)).toEqual(['db.json']) // no leftover temp file
  })

  it('keeps an unreadable file as a backup and starts empty', async () => {
    await writeFile(filePath, '{"version": 1, "scenes": [', 'utf8')
    const warnings: string[] = []

    const store = await JsonStore.open(filePath, (message) => warnings.push(message))

    expect(store.read().scenes).toEqual([])
    expect(warnings[0]).toContain('unreadable')
    const files = await readdir(directory)
    expect(files.some((file) => /^db\.broken-\d+\.json$/.test(file))).toBe(true)
  })

  it('reads a shot with a framing that left the list as a medium shot', async () => {
    const shots = [
      { id: 'a', shotSize: 'over_shoulder' },
      { id: 'b', shotSize: 'close' },
    ]
    await writeFile(filePath, JSON.stringify({ version: 1, scenes: [], shots, takes: [] }), 'utf8')

    const store = await JsonStore.open(filePath)

    expect(store.read().shots.map((shot) => shot.shotSize)).toEqual(['medium', 'close'])
  })

  it('does not write when the change throws', async () => {
    const store = await JsonStore.open(filePath)
    expect(() =>
      store.update(() => {
        throw new Error('refused')
      }),
    ).toThrow('refused')
    await store.flush()
    expect(await readdir(directory)).toEqual([])
  })
})
