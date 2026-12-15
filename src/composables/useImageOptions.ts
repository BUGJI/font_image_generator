import { reactive } from 'vue'
import {
  clampDimension,
  normalizeImageOptions,
  type ImageOptions
} from '@/lib/imageOptions'

export * from '@/lib/imageOptions'

export function useImageOptions(
  saved: Record<string, unknown> | null | undefined,
  onChange?: () => void
) {
  const options = reactive<ImageOptions>(normalizeImageOptions(saved))

  function getCanvasWidth() {
    return clampDimension(options.width)
  }

  function getCanvasHeight() {
    return clampDimension(options.height)
  }

  function commitDimension(key: 'width' | 'height') {
    options[key] = clampDimension(options[key])
    onChange?.()
  }

  return { options, getCanvasWidth, getCanvasHeight, commitDimension }
}

export type ImageOptionsApi = ReturnType<typeof useImageOptions>
