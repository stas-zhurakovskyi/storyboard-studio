import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { type Character, type Scene, type Shot, type Take, SHOT_SIZES } from '@storyboard/shared'

export interface BoardData {
  version: 1
  /** Seeded from data/characters.json on first start, then edited by the producer. */
  characters: Character[]
  scenes: Scene[]
  shots: Shot[]
  takes: Take[]
}

export function emptyBoardData(): BoardData {
  return { version: 1, characters: [], scenes: [], shots: [], takes: [] }
}

/**
 * The whole board lives in memory and is mirrored to one JSON file. Writes are atomic
 * (temp file + rename, so a crash never leaves half a file) and serialized: changes made
 * while a write is in flight are coalesced into the next one.
 */
export class JsonStore {
  private data: BoardData
  private readonly filePath: string
  private writing: Promise<void> | null = null
  private dirty = false

  private constructor(filePath: string, data: BoardData) {
    this.filePath = filePath
    this.data = data
  }

  /** Missing file → empty board. Unreadable file → kept as a backup, empty board, warning. */
  static async open(
    filePath: string,
    log: (message: string) => void = console.warn,
  ): Promise<JsonStore> {
    await mkdir(path.dirname(filePath), { recursive: true })
    let text: string
    try {
      text = await readFile(filePath, 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT')
        return new JsonStore(filePath, emptyBoardData())
      throw error
    }
    // Only a broken file is moved aside: a bug in the code below must fail loudly, not hide the data.
    let parsed: Partial<BoardData>
    try {
      parsed = JSON.parse(text) as Partial<BoardData>
      if (
        parsed.version !== 1 ||
        !Array.isArray(parsed.scenes) ||
        !Array.isArray(parsed.shots) ||
        !Array.isArray(parsed.takes)
      ) {
        throw new Error('unexpected structure')
      }
    } catch (error) {
      const backupPath = filePath.replace(/\.json$/, `.broken-${Date.now()}.json`)
      await rename(filePath, backupPath)
      log(
        `Storage file ${filePath} is unreadable (${(error as Error).message}); moved to ${backupPath}, starting empty.`,
      )
      return new JsonStore(filePath, emptyBoardData())
    }
    return new JsonStore(filePath, upgradeBoardData(parsed as BoardData))
  }

  read(): Readonly<BoardData> {
    return this.data
  }

  /** Applies a synchronous change and schedules a write. Returns what `change` returns. */
  update<T>(change: (data: BoardData) => T): T {
    const result = change(this.data)
    this.scheduleWrite()
    return result
  }

  /** Resolves when everything changed so far is on disk. */
  async flush(): Promise<void> {
    while (this.writing) await this.writing
  }

  private scheduleWrite(): void {
    this.dirty = true
    if (this.writing) return
    this.writing = this.writeLoop().finally(() => {
      this.writing = null
    })
  }

  private async writeLoop(): Promise<void> {
    while (this.dirty) {
      this.dirty = false
      const temporaryPath = `${this.filePath}.tmp`
      try {
        await writeFile(temporaryPath, JSON.stringify(this.data, null, 2), 'utf8')
        await rename(temporaryPath, this.filePath)
      } catch (error) {
        console.error(`Could not save ${this.filePath}:`, error)
      }
    }
  }
}

/** Brings a file written by an older version up to the current shape. */
function upgradeBoardData(data: BoardData): BoardData {
  // Files from before characters were editable have no list: the board seeds it.
  if (!Array.isArray(data.characters)) data.characters = []
  // A framing that left the list (over_shoulder) reads as the medium shot it is.
  for (const shot of data.shots) {
    if (!(SHOT_SIZES as readonly string[]).includes(shot.shotSize)) shot.shotSize = 'medium'
  }
  return data
}
