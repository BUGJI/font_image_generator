<script setup lang="ts">
import NumberField from '@/components/fields/NumberField.vue'
import RangeField from '@/components/fields/RangeField.vue'
import RgbaPicker from '@/components/RgbaPicker.vue'
import {
  BLEND_MODES,
  GRADIENT_LABEL_KEYS,
  GRADIENT_TYPES,
  PATTERN_LABEL_KEYS,
  PATTERN_TYPES,
  type TextEffect
} from '@/lib/effects'
import { useI18n } from '@/i18n'

defineProps<{ effect: TextEffect }>()
const { t } = useI18n()
</script>

<template>
  <div class="effect-params">
    <template v-if="effect.kind === 'shadow'">
      <NumberField
        v-model="effect.params.x"
        :label="t('effect.offsetX')"
        :min="-500"
        :max="500"
        suffix="px"
      />
      <NumberField
        v-model="effect.params.y"
        :label="t('effect.offsetY')"
        :min="-500"
        :max="500"
        suffix="px"
      />
      <NumberField
        v-model="effect.params.blur"
        :label="t('effect.blurRadius')"
        :min="0"
        :max="500"
        suffix="px"
      />
      <NumberField
        v-model="effect.params.repeat"
        :label="t('effect.repeat')"
        :min="1"
        :max="20"
        :integer="true"
      />
      <div class="color-field">
        <span class="param-label">{{ t('effect.color') }}</span>
        <RgbaPicker v-model="effect.params.color" />
      </div>
    </template>

    <template v-else-if="effect.kind === 'outline'">
      <NumberField
        v-model="effect.params.width"
        :label="t('effect.width')"
        :min="0"
        :max="100"
        suffix="px"
      />
      <div class="color-field">
        <span class="param-label">{{ t('effect.color') }}</span>
        <RgbaPicker v-model="effect.params.color" />
      </div>
    </template>

    <template v-else-if="effect.kind === 'glow'">
      <RangeField
        v-model="effect.params.radius"
        :label="t('effect.radius')"
        :min="0"
        :max="200"
        unit="px"
      />
      <NumberField
        v-model="effect.params.layers"
        :label="t('effect.layers')"
        :min="1"
        :max="6"
        :integer="true"
      />
      <div class="color-field">
        <span class="param-label">{{ t('effect.color') }}</span>
        <RgbaPicker v-model="effect.params.color" />
      </div>
    </template>

    <template v-else-if="effect.kind === 'stroke'">
      <NumberField
        v-model="effect.params.width"
        :label="t('effect.width')"
        :min="0"
        :max="100"
        suffix="px"
      />
      <div class="color-field">
        <span class="param-label">{{ t('effect.color') }}</span>
        <RgbaPicker v-model="effect.params.color" />
      </div>
      <label class="effect-check">
        <input v-model="effect.params.hollow" type="checkbox">
        <span>{{ t('effect.hollow') }}</span>
      </label>
      <p class="effect-note">{{ t('effect.strokeHollowNote') }}</p>
    </template>

    <template v-else-if="effect.kind === 'blur'">
      <RangeField
        v-model="effect.params.radius"
        :label="t('effect.radius')"
        :min="0"
        :max="200"
        unit="px"
      />
      <p class="effect-note">{{ t('effect.blurNote') }}</p>
    </template>

    <template v-else-if="effect.kind === 'perspective'">
      <NumberField
        v-model="effect.params.perspective"
        :label="t('effect.perspectiveDistance')"
        :min="0"
        :max="2000"
        suffix="px"
      />
      <NumberField
        v-model="effect.params.rotateX"
        :label="t('effect.rotateX')"
        :min="-180"
        :max="180"
        suffix="°"
      />
      <NumberField
        v-model="effect.params.rotateY"
        :label="t('effect.rotateY')"
        :min="-180"
        :max="180"
        suffix="°"
      />
      <NumberField
        v-model="effect.params.rotateZ"
        :label="t('effect.rotateZ')"
        :min="-180"
        :max="180"
        suffix="°"
      />
      <NumberField
        v-model="effect.params.skewX"
        :label="t('effect.skewX')"
        :min="-180"
        :max="180"
        suffix="°"
      />
      <NumberField
        v-model="effect.params.scale"
        :label="t('effect.scale')"
        :min="0.1"
        :max="5"
        :step="0.01"
        :wheel-step="0.01"
      />
      <label class="effect-check">
        <input v-model="effect.params.flipX" type="checkbox">
        <span>{{ t('effect.flipX') }}</span>
      </label>
      <label class="effect-check">
        <input v-model="effect.params.flipY" type="checkbox">
        <span>{{ t('effect.flipY') }}</span>
      </label>
      <p class="effect-note">{{ t('effect.transformNote') }}</p>
    </template>

    <template v-else-if="effect.kind === 'gradient'">
      <label class="effect-select-field">
        <span class="param-label">{{ t('effect.gradientType') }}</span>
        <select v-model="effect.params.gradientType">
          <option v-for="type in GRADIENT_TYPES" :key="type" :value="type">
            {{ t(GRADIENT_LABEL_KEYS[type]) }}
          </option>
        </select>
      </label>
      <label class="effect-select-field">
        <span class="param-label">{{ t('effect.stopCount') }}</span>
        <select v-model.number="effect.params.stopCount">
          <option :value="2">2</option>
          <option :value="3">3</option>
          <option :value="4">4</option>
          <option :value="5">5</option>
        </select>
      </label>
      <NumberField
        v-if="effect.params.gradientType !== 'radial'"
        v-model="effect.params.angle"
        :label="t('effect.angle')"
        :min="0"
        :max="360"
        suffix="°"
      />
      <div class="color-field">
        <span class="param-label">{{ t('effect.color') }}</span>
        <RgbaPicker v-model="effect.params.color" />
      </div>
      <div v-if="effect.params.stopCount >= 3" class="color-field">
        <span class="param-label">{{ t('effect.colorMid') }}</span>
        <RgbaPicker v-model="effect.params.colorMid" />
      </div>
      <div v-if="effect.params.stopCount >= 4" class="color-field">
        <span class="param-label">{{ t('effect.colorMid2') }}</span>
        <RgbaPicker v-model="effect.params.colorMid2" />
      </div>
      <div v-if="effect.params.stopCount >= 5" class="color-field">
        <span class="param-label">{{ t('effect.colorMid3') }}</span>
        <RgbaPicker v-model="effect.params.colorMid3" />
      </div>
      <div class="color-field">
        <span class="param-label">{{ t('effect.colorEnd') }}</span>
        <RgbaPicker v-model="effect.params.colorEnd" />
      </div>
      <p class="effect-note">{{ t('effect.gradientNote') }}</p>
    </template>

    <template v-else-if="effect.kind === 'pattern'">
      <label class="effect-select-field">
        <span class="param-label">{{ t('effect.patternType') }}</span>
        <select v-model="effect.params.patternType">
          <option v-for="type in PATTERN_TYPES" :key="type" :value="type">
            {{ t(PATTERN_LABEL_KEYS[type]) }}
          </option>
        </select>
      </label>
      <NumberField
        v-model="effect.params.patternSize"
        :label="t('effect.patternSize')"
        :min="2"
        :max="200"
        suffix="px"
      />
      <NumberField
        v-if="effect.params.patternType === 'stripes' || effect.params.patternType === 'grid'"
        v-model="effect.params.patternAngle"
        :label="t('effect.angle')"
        :min="0"
        :max="360"
        suffix="°"
      />
      <div class="color-field">
        <span class="param-label">{{ t('effect.color') }}</span>
        <RgbaPicker v-model="effect.params.color" />
      </div>
      <div class="color-field">
        <span class="param-label">{{ t('effect.colorEnd') }}</span>
        <RgbaPicker v-model="effect.params.colorEnd" />
      </div>
      <p class="effect-note">{{ t('effect.patternNote') }}</p>
    </template>

    <template v-else-if="effect.kind === 'extrude'">
      <NumberField
        v-model="effect.params.depth"
        :label="t('effect.depth')"
        :min="1"
        :max="120"
        :integer="true"
        suffix="px"
      />
      <NumberField
        v-model="effect.params.angle"
        :label="t('effect.angle')"
        :min="0"
        :max="360"
        suffix="°"
      />
      <div class="color-field">
        <span class="param-label">{{ t('effect.color') }}</span>
        <RgbaPicker v-model="effect.params.color" />
      </div>
      <div class="color-field">
        <span class="param-label">{{ t('effect.colorEnd') }}</span>
        <RgbaPicker v-model="effect.params.colorEnd" />
      </div>
      <p class="effect-note">{{ t('effect.extrudeNote') }}</p>
    </template>

    <template v-else-if="effect.kind === 'dropShadow'">
      <NumberField
        v-model="effect.params.x"
        :label="t('effect.offsetX')"
        :min="-500"
        :max="500"
        suffix="px"
      />
      <NumberField
        v-model="effect.params.y"
        :label="t('effect.offsetY')"
        :min="-500"
        :max="500"
        suffix="px"
      />
      <NumberField
        v-model="effect.params.blur"
        :label="t('effect.blurRadius')"
        :min="0"
        :max="500"
        suffix="px"
      />
      <NumberField
        v-model="effect.params.layers"
        :label="t('effect.layers')"
        :min="1"
        :max="6"
        :integer="true"
      />
      <div class="color-field">
        <span class="param-label">{{ t('effect.color') }}</span>
        <RgbaPicker v-model="effect.params.color" />
      </div>
      <p class="effect-note">{{ t('effect.dropShadowNote') }}</p>
    </template>

    <template v-else-if="effect.kind === 'emboss'">
      <NumberField
        v-model="effect.params.angle"
        :label="t('effect.angle')"
        :min="0"
        :max="360"
        suffix="°"
      />
      <NumberField
        v-model="effect.params.depth"
        :label="t('effect.distance')"
        :min="1"
        :max="120"
        :integer="true"
        suffix="px"
      />
      <NumberField
        v-model="effect.params.blur"
        :label="t('effect.blurRadius')"
        :min="0"
        :max="100"
        suffix="px"
      />
      <div class="color-field">
        <span class="param-label">{{ t('effect.highlightColor') }}</span>
        <RgbaPicker v-model="effect.params.color" />
      </div>
      <div class="color-field">
        <span class="param-label">{{ t('effect.shadowColor') }}</span>
        <RgbaPicker v-model="effect.params.colorEnd" />
      </div>
      <p class="effect-note">{{ t('effect.embossNote') }}</p>
    </template>

    <template v-else-if="effect.kind === 'multiStroke'">
      <NumberField
        v-model="effect.params.layers"
        :label="t('effect.layers')"
        :min="1"
        :max="4"
        :integer="true"
      />
      <NumberField
        v-model="effect.params.width"
        :label="t('effect.width')"
        :min="1"
        :max="30"
        suffix="px"
      />
      <div class="color-field">
        <span class="param-label">{{ t('effect.color') }}</span>
        <RgbaPicker v-model="effect.params.color" />
      </div>
      <div class="color-field">
        <span class="param-label">{{ t('effect.colorEnd') }}</span>
        <RgbaPicker v-model="effect.params.colorEnd" />
      </div>
      <label class="effect-check">
        <input v-model="effect.params.hollow" type="checkbox">
        <span>{{ t('effect.hollow') }}</span>
      </label>
      <p class="effect-note">{{ t('effect.multiStrokeNote') }}</p>
    </template>

    <template v-else-if="effect.kind === 'chromatic'">
      <NumberField
        v-model="effect.params.x"
        :label="t('effect.offsetX')"
        :min="-100"
        :max="100"
        suffix="px"
      />
      <NumberField
        v-model="effect.params.y"
        :label="t('effect.offsetY')"
        :min="-100"
        :max="100"
        suffix="px"
      />
      <NumberField
        v-model="effect.params.blur"
        :label="t('effect.blurRadius')"
        :min="0"
        :max="100"
        suffix="px"
      />
      <div class="color-field">
        <span class="param-label">{{ t('effect.color') }}</span>
        <RgbaPicker v-model="effect.params.color" />
      </div>
      <div class="color-field">
        <span class="param-label">{{ t('effect.colorEnd') }}</span>
        <RgbaPicker v-model="effect.params.colorEnd" />
      </div>
      <p class="effect-note">{{ t('effect.chromaticNote') }}</p>
    </template>

    <template v-else-if="effect.kind === 'blend'">
      <label class="effect-select-field">
        <span class="param-label">{{ t('effect.blendMode') }}</span>
        <select v-model="effect.params.blendMode">
          <option v-for="mode in BLEND_MODES" :key="mode" :value="mode">{{ mode }}</option>
        </select>
      </label>
      <p class="effect-note">{{ t('effect.blendNote') }}</p>
    </template>

    <template v-else-if="effect.kind === 'grade'">
      <RangeField
        v-model="effect.params.brightness"
        :label="t('effect.brightness')"
        :min="0"
        :max="3"
        :step="0.05"
        :wheel-step="0.05"
      />
      <RangeField
        v-model="effect.params.contrast"
        :label="t('effect.contrast')"
        :min="0"
        :max="3"
        :step="0.05"
        :wheel-step="0.05"
      />
      <RangeField
        v-model="effect.params.saturate"
        :label="t('effect.saturate')"
        :min="0"
        :max="3"
        :step="0.05"
        :wheel-step="0.05"
      />
      <RangeField
        v-model="effect.params.hue"
        :label="t('effect.hue')"
        :min="-180"
        :max="180"
        :step="1"
        unit="°"
      />
      <RangeField
        v-model="effect.params.sepia"
        :label="t('effect.sepia')"
        :min="0"
        :max="1"
        :step="0.01"
        :wheel-step="0.01"
      />
      <RangeField
        v-model="effect.params.grayscale"
        :label="t('effect.grayscale')"
        :min="0"
        :max="1"
        :step="0.01"
        :wheel-step="0.01"
      />
      <p class="effect-note">{{ t('effect.gradeNote') }}</p>
    </template>
  </div>
</template>

<style scoped>
.effect-params {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px 10px;
  margin-top: 6px;
}

.color-field,
.effect-select-field {
  grid-column: 1 / -1;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.effect-select-field select {
  padding: 4px 6px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text);
  font-size: 0.78rem;
  cursor: pointer;
}

.param-label {
  color: var(--text-secondary);
  font-size: 0.8rem;
}

.effect-check {
  grid-column: 1 / -1;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--text-secondary);
  font-size: 0.78rem;
  cursor: pointer;
}

.effect-note {
  grid-column: 1 / -1;
  color: var(--muted);
  font-size: 0.75rem;
  line-height: 1.5;
}
</style>