import { computed, onMounted, onScopeDispose, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { api } from '@/api'
import { ApiError } from '@/api/core'
import { useNotify } from '@/composables/useNotify'
import { useTasksWsStore } from '@/stores/tasksWs'
import type { BackupFile, BackupJob, BackupPhase, BackupSettings } from '@/types/api'

export type BackupConfigErrorKey = 'loadFailed' | 'invalidConfig' | 'saveFailed'
export type BackupActionErrorKey = 'busy' | 'startFailed' | 'cancelFailed'

const VALID_PHASES: ReadonlySet<BackupPhase> = new Set([
  'capturing',
  'uploading_files',
  'uploading_snapshot',
  'completed',
  'failed',
  'canceled',
])

function isBackupJob(value: unknown): value is BackupJob {
  if (typeof value !== 'object' || value === null) return false
  const candidate = value as Partial<BackupJob>
  return (
    typeof candidate.phase === 'string' &&
    VALID_PHASES.has(candidate.phase as BackupPhase) &&
    typeof candidate.filename === 'string'
  )
}

export function useBackupSettings(options: { autoLoad?: boolean } = {}) {
  const { t } = useI18n()
  const notify = useNotify()
  const tasksWs = useTasksWsStore()

  const saved = ref<BackupSettings | null>(null)
  const form = reactive({ url: '', username: '', password: '', concurrency: 3 })
  const files = ref<BackupFile[]>([])
  const job = ref<BackupJob | null>(null)
  const loading = ref(false)
  const saving = ref(false)
  const starting = ref(false)
  const canceling = ref(false)
  const loadingFiles = ref(false)
  const configError = ref<BackupConfigErrorKey | null>(null)
  const actionError = ref<BackupActionErrorKey | null>(null)
  const listError = ref(false)
  const pollError = ref(false)

  const configured = computed(() => Boolean(saved.value?.has_password))
  const active = computed(
    () =>
      job.value !== null &&
      job.value.phase !== 'completed' &&
      job.value.phase !== 'failed' &&
      job.value.phase !== 'canceled',
  )
  const changedConnection = computed(
    () => form.url.trim() !== saved.value?.url || form.username.trim() !== saved.value?.username,
  )

  let disposed = false
  let statusSequence = 0
  let filesSequence = 0

  function setSaved(value: BackupSettings) {
    saved.value = value
    Object.assign(form, {
      url: value.url,
      username: value.username,
      password: '',
      concurrency: value.concurrency ?? 3,
    })
  }

  function applyJobUpdate(next: BackupJob | null) {
    const wasActive = active.value
    job.value = next
    pollError.value = false
    if (wasActive && next?.phase === 'completed') {
      void refreshFiles()
    }
  }

  async function refreshFiles() {
    if (!configured.value) return
    const sequence = ++filesSequence
    loadingFiles.value = true
    listError.value = false
    try {
      const response = await api.listBackupFiles()
      if (disposed || sequence !== filesSequence) return
      files.value = response.items
    } catch {
      if (disposed || sequence !== filesSequence) return
      files.value = []
      listError.value = true
    } finally {
      if (!disposed && sequence === filesSequence) {
        loadingFiles.value = false
      }
    }
  }

  async function refreshStatus() {
    const sequence = ++statusSequence
    try {
      const raw = await api.getBackupStatus()
      if (disposed || sequence !== statusSequence) return
      applyJobUpdate(isBackupJob(raw) ? raw : null)
    } catch {
      if (disposed || sequence !== statusSequence) return
      pollError.value = true
    }
  }

  async function save() {
    if (saving.value || loadingFiles.value || active.value || starting.value) return
    saving.value = true
    configError.value = null
    actionError.value = null
    try {
      const value = await api.saveBackupSettings({
        url: form.url.trim(),
        username: form.username.trim(),
        ...(form.password ? { password: form.password } : {}),
        concurrency: Math.min(8, Math.max(1, Math.round(Number(form.concurrency) || 3))),
      })
      if (disposed) return
      setSaved(value)
      notify.push(t('settings.backup.savedSuccess'), 'success', 2600)
      await refreshFiles()
    } catch (error) {
      if (disposed) return
      configError.value =
        error instanceof ApiError && error.status === 422 ? 'invalidConfig' : 'saveFailed'
    } finally {
      if (!disposed) {
        saving.value = false
      }
    }
  }

  async function start() {
    if (starting.value || saving.value || active.value) return
    starting.value = true
    actionError.value = null
    tasksWs.connect()
    try {
      const next = await api.startBackup()
      if (disposed) return
      applyJobUpdate(next)
    } catch (error) {
      if (disposed) return
      actionError.value = error instanceof ApiError && error.status === 409 ? 'busy' : 'startFailed'
      await refreshStatus()
    } finally {
      if (!disposed) {
        starting.value = false
      }
    }
  }

  async function cancel() {
    if (canceling.value || !active.value) return
    canceling.value = true
    actionError.value = null
    try {
      const next = await api.cancelBackup()
      if (disposed) return
      applyJobUpdate(next)
    } catch {
      if (disposed) return
      actionError.value = 'cancelFailed'
      await refreshStatus()
    } finally {
      if (!disposed) {
        canceling.value = false
      }
    }
  }

  async function load() {
    if (loading.value) return
    loading.value = true
    configError.value = null
    tasksWs.connect()
    try {
      const settings = await api.getBackupSettings()
      if (disposed) return
      setSaved(settings)
      await refreshStatus()
      if (disposed) return
      await refreshFiles()
    } catch {
      if (!disposed) {
        configError.value = 'loadFailed'
      }
    } finally {
      if (!disposed) {
        loading.value = false
      }
    }
  }

  function getDownloadUrl(name: string): string {
    return api.getBackupDownloadUrl(name)
  }

  watch(
    () => tasksWs.lastUpdatedBackup,
    (next) => {
      if (!disposed && isBackupJob(next)) {
        applyJobUpdate(next)
      }
    },
  )

  if (options.autoLoad !== false) {
    onMounted(() => void load())
  }
  onScopeDispose(() => {
    disposed = true
  })

  return {
    saved,
    form,
    files,
    job,
    loading,
    saving,
    starting,
    canceling,
    loadingFiles,
    configError,
    actionError,
    listError,
    pollError,
    configured,
    active,
    changedConnection,
    load,
    refreshFiles,
    refreshStatus,
    save,
    start,
    cancel,
    getDownloadUrl,
  }
}
