<script setup lang="ts">
import RgbaPicker from '@/components/RgbaPicker.vue'
import NumberField from '@/components/fields/NumberField.vue'
import RangeField from '@/components/fields/RangeField.vue'
import SegmentedControl from '@/components/fields/SegmentedControl.vue'
import { useSplitterContext } from '@/composables/splitterContext'
import { useI18n } from '@/i18n'

const { t } = useI18n()
const { image, preview } = useSplitterContext()
const { options, commitDimension } = image
const { updatePreview, autoFitWidth } = preview

const formatOptions = [
  { value: 'image/png', label: 'PNG' },
  { value: 'image/jpeg', label: 'JPG' },
  { value: 'image/webp', label: 'WEBP' }
]
</script>

<template>
  <div class="option-group">
    <h4 class="group-title">{{ t('splitter.basic') }}</h4>
    <div class="form-grid">
      <NumberField
        v-model="options.width"
        :label="t('splitter.width')"
        :min="16"
        :max="8192"
        :wheel-step="8"
        integer
        @update:model-value="updatePreview"
        @commit="commitDimension('width')"
      >
        <template #action>
          <button class="btn small" @click="autoFitWidth">{{ t('splitter.autoFit') }}</button>
        </template>
      </NumberField>

      <NumberField
        v-model="options.height"
        :label="t('splitter.height')"
        :min="16"
        :max="8192"
        :wheel-step="8"
        integer
        @update:model-value="updatePreview"
        @commit="commitDimension('height')"
      />

      <div class="field color-field">
        <span>{{ t('splitter.textColor') }}</span>
        <RgbaPicker v-model="options.textColor" @update:model-value="updatePreview" />
      </div>

      <div class="field color-field">
        <span>{{ t('splitter.bgColor') }}</span>
        <RgbaPicker v-model="options.bgColor" @update:model-value="updatePreview" />
      </div>

      <RangeField
        v-model="options.scale"
        :label="t('splitter.fontScale')"
        :min="0.05"
        :max="2"
        :step="0.05"
        :wheel-step="0.05"
        @update:model-value="updatePreview"
      />

      <div class="field">
        <span>{{ t('splitter.outputFormat') }}</span>
        <SegmentedControl
          v-model="options.format"
          :options="formatOptions"
          @update:model-value="updatePreview"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.color-field {
  grid-column: 1 / -1;
}
</style>
