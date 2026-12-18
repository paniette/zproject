<template>
  <div v-if="show" class="overlay" @click.self="emit('close')">
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="tile-cells-title">
      <div class="modal-header">
        <h3 id="tile-cells-title">{{ $t('tileCells.title', { name: asset?.name }) }}</h3>
        <button type="button" class="close-btn" :aria-label="$t('common.close')" @click="emit('close')">×</button>
      </div>

      <div class="modal-body">
        <p class="hint">{{ $t('tileCells.hint') }}</p>
        <div class="tile-frame">
          <img :src="imageSrc" :alt="asset?.name" class="tile-image" draggable="false" />
          <div class="cell-grid">
            <button
              v-for="(value, index) in grid"
              :key="index"
              type="button"
              class="cell"
              :class="value ? `cell-${value}` : 'cell-empty'"
              :aria-label="cellLabel(value)"
              @click="toggle(index)"
            >
              {{ value ? value.toUpperCase() : '' }}
            </button>
          </div>
        </div>
        <p class="legend">
          <span class="legend-s">S</span> {{ $t('tileCells.street') }}
          <span class="legend-b">B</span> {{ $t('tileCells.building') }}
          <span class="legend-w">W</span> {{ $t('tileCells.wall') }}
        </p>
        <p v-if="error" class="error">{{ error }}</p>
      </div>

      <div class="modal-actions">
        <button type="button" class="btn danger" :disabled="saving || !asset?.cells" @click="clear">
          {{ $t('tileCells.clear') }}
        </button>
        <button type="button" class="btn secondary" @click="emit('close')">{{ $t('tileCells.cancel') }}</button>
        <button type="button" class="btn primary" :disabled="saving || !complete" @click="save">
          {{ $t('tileCells.save') }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import api from '@/services/api'

const { t } = useI18n()

const props = defineProps({
  show: { type: Boolean, default: false },
  packId: { type: String, default: '' },
  asset: { type: Object, default: null }
})

const emit = defineEmits(['close', 'saved'])

const grid = ref(Array(9).fill(''))
const saving = ref(false)
const error = ref('')

const imageSrc = computed(() => (props.asset ? api.getAsset(props.asset.path) : ''))
const complete = computed(() => grid.value.every(Boolean))

watch(
  () => [props.show, props.asset?.path],
  () => {
    if (!props.show) return
    error.value = ''
    grid.value = props.asset?.cells ? props.asset.cells.join('').split('') : Array(9).fill('')
  },
  { immediate: true }
)

const CELL_LABELS = { s: 'street', b: 'building', w: 'wall' }
const NEXT_CELL = { s: 'b', b: 'w', w: 's' }

const cellLabel = (value) => t(`tileCells.${CELL_LABELS[value] || 'empty'}`)

function toggle (index) {
  grid.value[index] = NEXT_CELL[grid.value[index]] || 's'
}

async function persist (cells) {
  saving.value = true
  error.value = ''
  try {
    await api.setTileCells(props.packId, props.asset.path, cells)
    emit('saved')
  } catch (e) {
    error.value = t('tileCells.saveFailed')
  } finally {
    saving.value = false
  }
}

const save = () => {
  const letters = grid.value.join('')
  persist([letters.slice(0, 3), letters.slice(3, 6), letters.slice(6, 9)])
}

const clear = () => persist(null)
</script>

<style scoped>
.overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.55);
  z-index: 2500;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}

.modal {
  width: 100%;
  max-width: 460px;
  border-radius: 10px;
  border: 2px solid var(--primary-color);
  background: linear-gradient(135deg, var(--gray-dark) 0%, var(--brown-dark) 100%);
  color: #fff;
  box-shadow: 0 12px 28px rgba(0, 0, 0, 0.55);
  overflow: hidden;
}

.modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 16px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.14);
}

.modal-header h3 {
  margin: 0;
  font-family: 'Creepster', cursive;
  color: var(--primary-color);
}

.close-btn {
  background: none;
  border: none;
  color: #fff;
  font-size: 24px;
  cursor: pointer;
  line-height: 1;
}

.modal-body {
  padding: 14px 16px 6px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  align-items: center;
}

.hint {
  margin: 0;
  align-self: stretch;
  opacity: 0.85;
  font-size: 0.9rem;
  line-height: 1.35;
}

.tile-frame {
  position: relative;
  width: 100%;
  max-width: 380px;
}

.tile-image {
  display: block;
  width: 100%;
  height: auto;
}

.cell-grid {
  position: absolute;
  inset: 0;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  grid-template-rows: repeat(3, 1fr);
}

.cell {
  border: 1px dashed rgba(255, 255, 255, 0.7);
  background: transparent;
  color: #fff;
  font-size: 1.6rem;
  font-weight: 700;
  text-shadow: 0 1px 3px #000;
  cursor: pointer;
}

.cell:hover {
  border-style: solid;
  border-color: var(--primary-color);
}

.cell-s {
  background: rgba(70, 130, 230, 0.45);
}

.cell-b {
  background: rgba(230, 140, 50, 0.5);
}

.cell-w {
  background: rgba(150, 150, 150, 0.55);
}

.legend {
  margin: 0;
  font-size: 0.85rem;
  display: flex;
  gap: 8px;
  align-items: center;
}

.legend-s,
.legend-b,
.legend-w {
  display: inline-block;
  width: 1.4em;
  text-align: center;
  font-weight: 700;
  border-radius: 3px;
}

.legend-s {
  background: rgba(70, 130, 230, 0.7);
}

.legend-b {
  background: rgba(230, 140, 50, 0.7);
  margin-left: 10px;
}

.legend-w {
  background: rgba(150, 150, 150, 0.8);
  margin-left: 10px;
}

.error {
  margin: 0;
  color: #ffb4b4;
  font-size: 0.85rem;
}

.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  padding: 12px 16px 16px;
}

.btn {
  padding: 8px 14px;
  border-radius: 6px;
  cursor: pointer;
  border: 1px solid var(--brown-light);
  background: var(--brown-medium);
  color: #fff;
  font-size: 14px;
}

.btn:hover:not(:disabled) {
  border-color: var(--primary-color);
}

.btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.btn.primary {
  border-color: var(--primary-color);
  background: color-mix(in srgb, var(--primary-color) 35%, var(--brown-medium));
}

.btn.secondary {
  background: rgba(255, 255, 255, 0.06);
}

.btn.danger {
  margin-right: auto;
}
</style>
