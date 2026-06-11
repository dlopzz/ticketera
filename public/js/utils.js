// Shared utilities — loaded before timer.js and reportes.js

function formatTime(seconds) {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  return [h, m, s].map(v => String(v).padStart(2, '0')).join(':')
}

function toDateKey(date) {
  const p = n => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`
}

function localDateTimeStr(date) {
  const p = n => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${p(date.getMonth()+1)}-${p(date.getDate())} ` +
         `${p(date.getHours())}:${p(date.getMinutes())}:${p(date.getSeconds())}`
}

const EstimatedPicker = {
  name: 'EstimatedPicker',
  props: {
    hours:       { type: Number, default: 0 },
    minutes:     { type: Number, default: 0 },
    placeholder: { type: String, default: 'Estimado' },
  },
  emits: ['update:hours', 'update:minutes'],
  data() { return { open: false } },
  computed: {
    label() {
      if (!this.hours && !this.minutes) return null
      return `${this.hours}:${String(this.minutes).padStart(2, '0')}`
    },
  },
  methods: {
    clear() {
      this.$emit('update:hours', 0)
      this.$emit('update:minutes', 0)
    },
  },
  template: `
    <div class="estimated-wrap">
      <button class="estimated-btn" type="button" @click="open = !open">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="12" r="10"/>
          <polyline points="12 6 12 12 16 14"/>
        </svg>
        <span :class="label ? 'estimated-value' : 'estimated-placeholder'">
          {{ label || placeholder }}
        </span>
      </button>
      <div v-if="open" class="picker-backdrop" @click="open = false"></div>
      <div v-if="open" class="estimated-picker">
        <div class="picker-header">Tiempo estimado</div>
        <div class="picker-cols">
          <div class="picker-col">
            <div class="picker-col-title">Horas</div>
            <div v-for="h in [0,1,2,3,4,5,6,7,8,9,10,11,12]" :key="h"
              class="picker-option" :class="{ 'picker-option-selected': hours === h }"
              @click="$emit('update:hours', h)">{{ h }}h</div>
          </div>
          <div class="picker-col">
            <div class="picker-col-title">Minutos</div>
            <div v-for="m in [0,15,30,45]" :key="m"
              class="picker-option" :class="{ 'picker-option-selected': minutes === m }"
              @click="$emit('update:minutes', m)">{{ String(m).padStart(2, '0') }}</div>
          </div>
        </div>
        <div class="picker-footer">
          <button class="picker-clear" type="button" @click="clear">Limpiar</button>
          <button class="picker-confirm" type="button" @click="open = false">Listo</button>
        </div>
      </div>
    </div>
  `,
}
