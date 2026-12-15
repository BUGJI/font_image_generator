<script setup lang="ts">
import { computed } from 'vue'
import {
  isLetterEffectActive,
  resolveLetterLines,
  type LetterEffect,
  type LetterLine
} from '@/lib/letterEffects'

const props = defineProps<{
  text: string
  effect: LetterEffect
  /** 分割词标识；seedScope 为 tag 时用来派生独立随机种子 */
  seedKey?: string
  /** Render Resolver 已解析好的逐字结果；传入后不再在组件内重复解析 */
  resolution?: {
    active: boolean
    lines: LetterLine[]
  }
}>()

const resolved = computed(() => {
  if (props.resolution) return props.resolution
  const active = isLetterEffectActive(props.effect)
  return {
    active,
    lines: active ? resolveLetterLines(props.text, props.effect, props.seedKey) : []
  }
})
const active = computed(() => resolved.value.active)
const lines = computed(() => resolved.value.lines)
</script>

<template>
  <div v-if="active" class="letter-text" aria-hidden="true">
    <div v-for="(line, lineIndex) in lines" :key="lineIndex" class="letter-line">
      <template v-for="(token, tokenIndex) in line.tokens" :key="tokenIndex">
        <span v-if="token.kind === 'space'" class="letter-space">{{ token.ch }}</span>
        <span v-else class="letter-word"><span
          v-for="(char, charIndex) in token.chars"
          :key="charIndex"
          class="letter-char"
          :style="char.style"
        >{{ char.ch }}</span></span>
      </template>
      <span v-if="line.tokens.length === 0" class="letter-empty">&#8203;</span>
    </div>
  </div>
  <div v-else class="letter-plain">{{ text }}</div>
</template>

<style scoped>
.letter-line {
  display: block;
  white-space: pre-line;
}

.letter-word {
  display: inline-block;
  white-space: nowrap;
}

.letter-char {
  display: inline-block;
  /* 靠基线附近旋转，避免整字像绕中心打转 */
  transform-origin: 50% 85%;
}

.letter-space {
  white-space: pre-wrap;
}

.letter-empty {
  display: inline-block;
}

.letter-plain {
  white-space: inherit;
}
</style>
