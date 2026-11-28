import { onUnmounted, ref } from 'vue'

export function useMediaQuery(query: string) {
  const matches = ref(false)
  let mediaQuery: MediaQueryList | null = null

  function update() {
    matches.value = mediaQuery?.matches ?? false
  }

  if (typeof window !== 'undefined' && window.matchMedia) {
    mediaQuery = window.matchMedia(query)
    matches.value = mediaQuery.matches
    mediaQuery.addEventListener('change', update)
  }

  onUnmounted(() => {
    mediaQuery?.removeEventListener('change', update)
  })

  return matches
}
