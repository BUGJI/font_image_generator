<script setup lang="ts">
import AdvancedCss from './AdvancedCss.vue'
import EffectRack from './EffectRack.vue'
import InspectorSection from './InspectorSection.vue'
import LetterEffectsOptions from './LetterEffectsOptions.vue'
import RgbaPicker from '@/components/RgbaPicker.vue'
import { useSplitterContext } from '@/composables/splitterContext'
import { useI18n } from '@/i18n'

const { t } = useI18n()
const { image, preview } = useSplitterContext()
const { options } = image
const { updatePreview } = preview
</script>

<template>
  <div class="appearance-options">
    <InspectorSection
      :title="t('splitter.textColor')"
      collapsible
      storage-key="inspector.textColor"
    >
      <RgbaPicker
        v-model="options.textColor"
        compact
        @update:model-value="updatePreview"
      />
    </InspectorSection>

    <LetterEffectsOptions />
    <EffectRack />
    <AdvancedCss />
  </div>
</template>

<style scoped>
.appearance-options {
  min-width: 0;
}
</style>
