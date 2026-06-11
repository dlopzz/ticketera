const { createApp } = Vue

function formatTime(seconds) {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  return [h, m, s].map(v => String(v).padStart(2, '0')).join(':')
}

function todayStr() {
  const d = new Date()
  const p = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

createApp({
  data() {
    return {
      selectedDate: todayStr(),
      tasks:        [],
      totalSeconds: 0,
      loading:      false,
      loaded:       false,
    }
  },

  mounted() {
    this.fetchReport()
  },

  methods: {
    async fetchReport() {
      this.loading = true
      this.loaded  = false
      try {
        const res  = await fetch(`/api/report?date=${this.selectedDate}`)
        const data = await res.json()
        this.tasks        = data.tasks
        this.totalSeconds = data.total_seconds
      } finally {
        this.loading = false
        this.loaded  = true
      }
    },

    formatTime,

    estimatedSeconds(task) {
      if (!task.estimated) return 0
      const [h, m] = task.estimated.split(':').map(Number)
      return h * 3600 + m * 60
    },

    progressPct(task) {
      const est = this.estimatedSeconds(task)
      if (!est) return 0
      return Math.min(100, Math.round(task.duration_seconds / est * 100))
    },

    isNearEstimate(task) {
      const est = this.estimatedSeconds(task)
      if (!est) return false
      return task.duration_seconds >= est - 300 && task.duration_seconds < est
    },

    isOverEstimate(task) {
      const est = this.estimatedSeconds(task)
      if (!est) return false
      return task.duration_seconds >= est
    },

    formatDateLabel(dateStr) {
      return new Date(dateStr + 'T12:00:00').toLocaleDateString('es', {
        weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
      })
    },
  },

  template: `
    <div class="report-wrap">

      <div class="report-topbar">
        <h1 class="report-title">Reporte del día</h1>
        <input type="date" class="report-date-input" v-model="selectedDate" @change="fetchReport">
      </div>

      <div v-if="loading" class="report-loading">Cargando...</div>

      <template v-else-if="loaded">

        <div v-if="tasks.length === 0" class="report-empty">
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#d1d5db" stroke-width="1.5">
            <line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>
          </svg>
          <p>Sin registros para el {{ formatDateLabel(selectedDate) }}.</p>
        </div>

        <template v-else>

          <div class="report-summary">
            <span class="report-day-label">{{ formatDateLabel(selectedDate) }}</span>
            <span class="report-day-total">Total del día: <strong>{{ formatTime(totalSeconds) }}</strong></span>
          </div>

          <div
            v-for="task in tasks"
            :key="task.id"
            class="task-card"
            :class="{ 'task-card--warn': isNearEstimate(task), 'task-card--over': isOverEstimate(task) }"
          >
            <div class="task-card-header">
              <span class="task-card-name">{{ task.description }}</span>
              <div class="task-card-right">
                <span v-if="isNearEstimate(task)" class="task-badge task-badge--warn">Alerta de estimación</span>
                <span v-if="isOverEstimate(task)" class="task-badge task-badge--over">Tiempo excedido</span>
                <span class="task-card-dur">{{ formatTime(task.duration_seconds) }}</span>
                <span v-if="task.estimated" class="task-card-est">/ {{ task.estimated }}</span>
              </div>
            </div>

            <div v-if="task.estimated" class="task-progress">
              <div class="task-progress-track">
                <div
                  class="task-progress-fill"
                  :class="{ 'task-progress-fill--warn': isNearEstimate(task), 'task-progress-fill--over': isOverEstimate(task) }"
                  :style="{ width: progressPct(task) + '%' }"
                ></div>
              </div>
              <span class="task-progress-pct">{{ progressPct(task) }}%</span>
            </div>

            <div class="task-intervals">
              <div class="task-interval" v-for="(iv, i) in task.intervals" :key="i">
                <span class="task-interval-num">#{{ i + 1 }}</span>
                <span class="task-interval-range">{{ iv.started_at }} → {{ iv.ended_at }}</span>
                <span class="task-interval-dur">{{ formatTime(iv.duration_seconds) }}</span>
              </div>
            </div>
          </div>

        </template>
      </template>

    </div>
  `,
}).mount('#reportes-app')
