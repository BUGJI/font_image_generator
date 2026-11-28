import { useSettings } from '@/composables/useSettings'
import {
  DEFAULT_FILENAME_FORMAT,
  buildFilename as composeFilename,
  formatTimestamp
} from '@/lib/filename'

function extensionFor(format: string) {
  if (format === 'image/jpeg') return 'jpg'
  if (format === 'image/webp') return 'webp'
  return 'png'
}

export function useFilename(getFormat: () => string) {
  const { filenameFormat, filenameTextMax, filenameNumberPad } = useSettings()

  function buildFilename(
    tag: string,
    index: number,
    timestamp = formatTimestamp(),
    format = getFormat()
  ) {
    return composeFilename(tag, index, {
      format: filenameFormat.value || DEFAULT_FILENAME_FORMAT,
      ext: extensionFor(format),
      timestamp,
      maxTextLength: filenameTextMax.value,
      numberPad: filenameNumberPad.value
    })
  }

  return { buildFilename }
}
