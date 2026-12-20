import type { ShotSize, ShotStatus, TakeStatus } from '@storyboard/shared'

export const SHOT_SIZE_LABELS: Record<ShotSize, string> = {
  wide: 'Загальний',
  medium: 'Середній',
  close: 'Великий',
  detail: 'Детальний',
}

export const SHOT_STATUS_LABELS: Record<ShotStatus, string> = {
  idle: 'Не запущено',
  queued: 'Чекає',
  generating: 'Генерується',
  ready: 'Готово',
  error: 'Помилка',
}

export const TAKE_STATUS_LABELS: Record<TakeStatus, string> = {
  queued: 'у черзі',
  generating: 'генерується',
  done: 'готовий',
  error: 'помилка',
}
