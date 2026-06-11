const { createApp } = Vue

const CSRF = () => document.querySelector('meta[name="csrf-token"]').content

function toDateKey(date) {
  const p = n => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`
}

function clockStr(date) {
  return date.toTimeString().slice(0, 5)
}

// Hora local como string para la BD (evita el offset UTC de toISOString)
function localDateTimeStr(date) {
  const p = n => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${p(date.getMonth()+1)}-${p(date.getDate())} ` +
         `${p(date.getHours())}:${p(date.getMinutes())}:${p(date.getSeconds())}`
}

function formatTime(seconds) {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  return [h, m, s].map(v => String(v).padStart(2, '0')).join(':')
}

function startOfWeek() {
  const d   = new Date()
  const day = d.getDay()
  const diff = day === 0 ? -6 : 1 - day // lunes como inicio
  d.setDate(d.getDate() + diff)
  d.setHours(0, 0, 0, 0)
  return toDateKey(d)
}

function dayLabel(key) {
  const today     = toDateKey(new Date())
  const yesterday = toDateKey(new Date(Date.now() - 86400000))
  if (key === today)     return 'Today'
  if (key === yesterday) return 'Yesterday'
  return new Date(key + 'T12:00:00').toLocaleDateString('es', {
    weekday: 'long', day: 'numeric', month: 'long',
  })
}

createApp({
  data() {
    return {
      description: '',
      isRunning:   false,
      startedAt:   null,
      elapsed:     0,
      intervalId:  null,
      nextId:      1,
      entries:     [],
      estimatedH:  0,
      estimatedM:  0,
      showPicker:  false,
      loading:     false,
      deleteModal: { show: false, entryId: null, description: '' },
      editModal:   { show: false, entryId: null, description: '', estimatedH: 0, estimatedM: 0, showPicker: false, intervals: [], loadingIntervals: false },
    }
  },

  mounted() {
    this.fetchEntries()
  },

  computed: {
    formattedElapsed() {
      return formatTime(this.elapsed)
    },
    estimatedLabel() {
      if (!this.estimatedH && !this.estimatedM) return null
      return `${this.estimatedH}:${String(this.estimatedM).padStart(2, '0')}`
    },
    editEstimatedLabel() {
      if (!this.editModal.estimatedH && !this.editModal.estimatedM) return null
      return `${this.editModal.estimatedH}:${String(this.editModal.estimatedM).padStart(2, '0')}`
    },
    groupedEntries() {
      const map = {}
      for (const entry of this.entries) {
        if (!map[entry.dateKey]) map[entry.dateKey] = []
        map[entry.dateKey].push(entry)
      }
      return Object.entries(map)
        .sort(([a], [b]) => b.localeCompare(a))
        .map(([key, entries]) => ({
          dateKey: key,
          label:   dayLabel(key),
          entries,
          total:   entries.reduce((sum, e) => sum + e.duration, 0),
        }))
    },
    weekTotal() {
      const weekStart = startOfWeek()
      return this.entries
        .filter(e => e.dateKey >= weekStart)
        .reduce((sum, e) => sum + e.duration, 0)
    },
  },

  methods: {
    // ── API ───────────────────────────────────────────────────────
    async fetchEntries() {
      this.loading = true
      try {
        const res  = await fetch('/api/tasks')
        const data = await res.json()
        this.entries = data.map(t => this.taskToEntry(t))
        this.nextId  = data.reduce((max, t) => Math.max(max, t.id), 0) + 1
      } finally {
        this.loading = false
      }
    },

    taskToEntry(task) {
      return {
        id:          task.id,
        description: task.description,
        startTime:   task.start_time ?? '--:--',
        endTime:     task.end_time   ?? '--:--',
        duration:    task.duration_seconds,
        dateKey:     task.date,
        sessions:    task.sessions,
        estimated:   task.estimated,
      }
    },

    // ── Timer ─────────────────────────────────────────────────────
    toggleTimer() {
      this.isRunning ? this.stopTimer() : this.startTimer()
    },

    startTimer() {
      this.isRunning  = true
      this.startedAt  = new Date()
      this.elapsed    = 0
      this.intervalId = setInterval(() => {
        this.elapsed = Math.floor((Date.now() - this.startedAt.getTime()) / 1000)
      }, 1000)
    },

    async stopTimer() {
      clearInterval(this.intervalId)
      this.isRunning = false

      // Captura estado antes de resetear (evita race condition con resumeEntry)
      const elapsed    = this.elapsed
      const startedAt  = this.startedAt
      const desc       = this.description.trim() || '(sin descripción)'
      const estimated  = this.estimatedLabel

      this.description = ''
      this.elapsed     = 0
      this.startedAt   = null
      this.estimatedH  = 0
      this.estimatedM  = 0

      if (elapsed < 1) return

      const endedAt        = new Date()
      const dateKey        = toDateKey(endedAt)
      const durationSeconds = Math.max(60, elapsed) // mínimo 1 minuto

      // Actualiza UI inmediatamente
      const existing = this.entries.find(e => e.description === desc && e.dateKey === dateKey)
      if (existing) {
        existing.duration += durationSeconds
        existing.endTime   = clockStr(endedAt)
        existing.sessions++
        if (estimated) existing.estimated = estimated
      } else {
        this.entries.unshift({
          id:          this.nextId++,
          description: desc,
          startTime:   clockStr(startedAt),
          endTime:     clockStr(endedAt),
          duration:    durationSeconds,
          dateKey,
          sessions:    1,
          estimated,
        })
      }

      // Persiste en la BD
      const res = await fetch('/api/tasks', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': CSRF() },
        body:    JSON.stringify({
          description:      desc,
          date:             dateKey,
          started_at:       localDateTimeStr(startedAt),
          ended_at:         localDateTimeStr(endedAt),
          duration_seconds: durationSeconds,
          estimated:        estimated ?? null,
        }),
      })

      if (!res.ok) {
        // Revertir el optimistic update
        const entry = this.entries.find(e => e.description === desc && e.dateKey === dateKey)
        if (entry) {
          if (entry.sessions <= 1) {
            this.entries = this.entries.filter(e => e !== entry)
          } else {
            entry.duration -= durationSeconds
            entry.sessions--
          }
        }
        return
      }

      const saved = await res.json()
      const entry = this.entries.find(e => e.description === desc && e.dateKey === dateKey)
      if (entry) entry.id = saved.id
    },

    async resumeEntry(entry) {
      if (this.isRunning) await this.stopTimer()
      this.description = entry.description
      this.startTimer()
    },

    // ── Delete ────────────────────────────────────────────────────
    deleteEntry(entry) {
      this.deleteModal = { show: true, entryId: entry.id, description: entry.description }
    },

    async confirmDelete() {
      const id = this.deleteModal.entryId
      this.entries         = this.entries.filter(e => e.id !== id)
      this.deleteModal.show = false
      await fetch(`/api/tasks/${id}`, {
        method:  'DELETE',
        headers: { 'X-CSRF-TOKEN': CSRF() },
      })
    },

    cancelDelete() {
      this.deleteModal.show = false
    },

    // ── Edit ──────────────────────────────────────────────────────
    async openEdit(entry) {
      let h = 0, m = 0
      if (entry.estimated) {
        const [hStr, mStr] = entry.estimated.split(':')
        h = parseInt(hStr) || 0
        m = parseInt(mStr) || 0
      }
      this.editModal = {
        show:             true,
        entryId:          entry.id,
        description:      entry.description,
        estimatedH:       h,
        estimatedM:       m,
        showPicker:       false,
        intervals:        [],
        loadingIntervals: true,
      }
      try {
        const res  = await fetch(`/api/tasks/${entry.id}`)
        if (!res.ok) throw new Error('Error al cargar intervalos')
        const data = await res.json()
        this.editModal.intervals = data.intervals
      } finally {
        this.editModal.loadingIntervals = false
      }
    },

    async saveEdit() {
      const { entryId, description, estimatedH, estimatedM, intervals } = this.editModal
      const desc      = description.trim() || '(sin descripción)'
      const estimated = (estimatedH || estimatedM)
        ? `${estimatedH}:${String(estimatedM).padStart(2, '0')}`
        : null

      this.editModal.show = false

      await fetch(`/api/tasks/${entryId}`, {
        method:  'PUT',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': CSRF() },
        body:    JSON.stringify({
          description,
          estimated,
          intervals: intervals.map(i => ({
            id:         i.id,
            started_at: i.started_at,
            ended_at:   i.ended_at,
          })),
        }),
      })

      await this.fetchEntries()
    },

    cancelEdit() {
      this.editModal.show = false
    },

    isNearEstimate(entry) {
      if (!entry.estimated) return false
      const [h, m] = entry.estimated.split(':').map(Number)
      const estimatedSecs = h * 3600 + m * 60
      if (estimatedSecs === 0) return false
      return entry.duration >= estimatedSecs - 300
    },

    recalcInterval(interval) {
      const [sh, sm] = interval.started_at.split(':').map(Number)
      const [eh, em] = interval.ended_at.split(':').map(Number)
      let start = sh * 3600 + sm * 60
      let end   = eh * 3600 + em * 60
      if (end <= start) end += 86400
      interval.duration_seconds = end - start
    },

    // ── Estimated picker (timer bar) ──────────────────────────────
    clearEstimated() {
      this.estimatedH = 0
      this.estimatedM = 0
    },

    formatTime,
  },

  beforeUnmount() {
    clearInterval(this.intervalId)
  },

  template: `
    <div>
      <!-- Timer bar -->
      <div class="timer-bar">
        <input type="text" v-model="description" placeholder="What are you working on?">
        <div class="divider"></div>

        <div class="estimated-wrap">
          <button class="estimated-btn" @click="showPicker = !showPicker">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="12" r="10"/>
              <polyline points="12 6 12 12 16 14"/>
            </svg>
            <span :class="estimatedLabel ? 'estimated-value' : 'estimated-placeholder'">
              {{ estimatedLabel || 'Estimado' }}
            </span>
          </button>
          <div v-if="showPicker" class="picker-backdrop" @click="showPicker = false"></div>
          <div v-if="showPicker" class="estimated-picker">
            <div class="picker-header">Tiempo estimado</div>
            <div class="picker-cols">
              <div class="picker-col">
                <div class="picker-col-title">Horas</div>
                <div v-for="h in [0,1,2,3,4,5,6,7,8,9,10,11,12]" :key="h"
                  class="picker-option" :class="{ 'picker-option-selected': estimatedH === h }"
                  @click="estimatedH = h">{{ h }}h</div>
              </div>
              <div class="picker-col">
                <div class="picker-col-title">Minutos</div>
                <div v-for="m in [0,15,30,45]" :key="m"
                  class="picker-option" :class="{ 'picker-option-selected': estimatedM === m }"
                  @click="estimatedM = m">{{ String(m).padStart(2, '0') }}</div>
              </div>
            </div>
            <div class="picker-footer">
              <button class="picker-clear" @click="clearEstimated">Limpiar</button>
              <button class="picker-confirm" @click="showPicker = false">Listo</button>
            </div>
          </div>
        </div>

        <div class="divider"></div>
        <span class="timer-display">{{ formattedElapsed }}</span>
        <button class="btn-start" :class="{ 'btn-stop': isRunning }" @click="toggleTimer">
          {{ isRunning ? 'STOP' : 'START' }}
        </button>
      </div>

      <!-- Week header -->
      <div class="week-header">
        <span>This week</span>
        <span>Week total: &nbsp;<span class="week-total">{{ formatTime(weekTotal) }}</span></span>
      </div>

      <!-- Day groups -->
      <div v-for="group in groupedEntries" :key="group.dateKey" class="day-group">
        <div class="day-header">
          <span>{{ group.label }}</span>
          <div class="total">Total: &nbsp;<span>{{ formatTime(group.total) }}</span></div>
        </div>

        <div v-for="entry in group.entries" :key="entry.id" class="entry" :class="{ 'entry-warning': isNearEstimate(entry) }">
          <span class="entry-desc">{{ entry.description }}</span>
          <span v-if="entry.sessions > 1" class="entry-sessions">×{{ entry.sessions }}</span>
          <span v-if="isNearEstimate(entry)" class="entry-alert">Alerta de estimación</span>
          <span class="entry-time-range">{{ entry.startTime }} – {{ entry.endTime }}</span>
          <span class="entry-duration">
            {{ formatTime(entry.duration) }}
            <span v-if="entry.estimated" class="entry-estimated">/ {{ entry.estimated }}</span>
          </span>
          <button class="play-btn" @click="resumeEntry(entry)">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polygon points="5 3 19 12 5 21 5 3"/>
            </svg>
          </button>
          <button class="edit-btn" @click="openEdit(entry)">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
            </svg>
          </button>
          <button class="delete-btn" @click="deleteEntry(entry)">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="3 6 5 6 21 6"/>
              <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>
              <path d="M10 11v6"/><path d="M14 11v6"/>
              <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>
            </svg>
          </button>
        </div>
      </div>

      <!-- Delete modal -->
      <div v-if="deleteModal.show" class="modal-backdrop" @click.self="cancelDelete">
        <div class="modal">
          <h3 class="modal-title">Eliminar registro</h3>
          <p class="modal-body">¿Deseas eliminar <strong>{{ deleteModal.description }}</strong>?</p>
          <div class="modal-actions">
            <button class="modal-btn modal-btn-cancel" @click="cancelDelete">Cancelar</button>
            <button class="modal-btn modal-btn-delete" @click="confirmDelete">Eliminar</button>
          </div>
        </div>
      </div>

      <!-- Edit modal -->
      <div v-if="editModal.show" class="modal-backdrop" @click.self="cancelEdit">
        <div class="modal modal-wide">
          <h3 class="modal-title">Editar registro</h3>

          <div class="edit-field">
            <label class="edit-label">Descripción</label>
            <input class="edit-input" type="text" v-model="editModal.description" placeholder="Descripción de la tarea">
          </div>

          <div class="edit-field">
            <label class="edit-label">Tiempo estimado</label>
            <div class="estimated-wrap">
              <button class="estimated-btn" @click="editModal.showPicker = !editModal.showPicker">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <circle cx="12" cy="12" r="10"/>
                  <polyline points="12 6 12 12 16 14"/>
                </svg>
                <span :class="editEstimatedLabel ? 'estimated-value' : 'estimated-placeholder'">
                  {{ editEstimatedLabel || 'Sin estimado' }}
                </span>
              </button>
              <div v-if="editModal.showPicker" class="picker-backdrop" @click="editModal.showPicker = false"></div>
              <div v-if="editModal.showPicker" class="estimated-picker">
                <div class="picker-header">Tiempo estimado</div>
                <div class="picker-cols">
                  <div class="picker-col">
                    <div class="picker-col-title">Horas</div>
                    <div v-for="h in [0,1,2,3,4,5,6,7,8,9,10,11,12]" :key="h"
                      class="picker-option" :class="{ 'picker-option-selected': editModal.estimatedH === h }"
                      @click="editModal.estimatedH = h">{{ h }}h</div>
                  </div>
                  <div class="picker-col">
                    <div class="picker-col-title">Minutos</div>
                    <div v-for="m in [0,15,30,45]" :key="m"
                      class="picker-option" :class="{ 'picker-option-selected': editModal.estimatedM === m }"
                      @click="editModal.estimatedM = m">{{ String(m).padStart(2, '00') }}</div>
                  </div>
                </div>
                <div class="picker-footer">
                  <button class="picker-clear" @click="editModal.estimatedH = 0; editModal.estimatedM = 0">Limpiar</button>
                  <button class="picker-confirm" @click="editModal.showPicker = false">Listo</button>
                </div>
              </div>
            </div>
          </div>

          <div class="edit-field">
            <label class="edit-label">Ejecuciones</label>
            <div v-if="editModal.loadingIntervals" class="intervals-loading">Cargando...</div>
            <div v-else class="intervals-list">
              <div v-for="(interval, i) in editModal.intervals" :key="interval.id" class="interval-row">
                <span class="interval-num">#{{ i + 1 }}</span>
                <input
                  class="interval-time-input"
                  type="time"
                  v-model="interval.started_at"
                  @change="recalcInterval(interval)"
                >
                <span class="interval-sep">→</span>
                <input
                  class="interval-time-input"
                  type="time"
                  v-model="interval.ended_at"
                  @change="recalcInterval(interval)"
                >
                <span class="interval-duration">{{ formatTime(interval.duration_seconds) }}</span>
              </div>
            </div>
          </div>

          <div class="modal-actions">
            <button class="modal-btn modal-btn-cancel" @click="cancelEdit">Cancelar</button>
            <button class="modal-btn modal-btn-confirm" @click="saveEdit">Guardar</button>
          </div>
        </div>
      </div>
    </div>
  `,
}).mount('#timer-app')
