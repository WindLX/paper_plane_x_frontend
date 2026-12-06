import { onScopeDispose, reactive, ref, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { api } from '@/api'
import { ApiError, type BlobTransferProgress } from '@/api/core'
import { useTasksWsStore } from '@/stores/tasksWs'
import type { ProjectExportJob, ProjectExportRequest } from '@/types/api'
import { useNotify } from './useNotify'

export function useProjectExports(projectId: Ref<string>) {
  const { t } = useI18n()
  const notify = useNotify()
  const tasksWs = useTasksWsStore()

  const jobs = ref<ProjectExportJob[]>([])
  const submitting = ref(false)
  const error = ref<string | null>(null)
  const downloadingExportId = ref<string | null>(null)
  const downloadProgress = ref<BlobTransferProgress | null>(null)
  let transfer: AbortController | null = null
  let generation = 0
  let loadSequence = 0
  let pendingDownload: string | null = null

  function handlePendingDownload(job: ProjectExportJob | undefined): void {
    if (!pendingDownload || !job || job.export_id !== pendingDownload) return
    if (job.status === 'completed') {
      pendingDownload = null
      void download(job.export_id)
    } else if (!['queued', 'running'].includes(job.status)) {
      pendingDownload = null
    }
  }

  function upsertJob(incoming: ProjectExportJob): void {
    const index = jobs.value.findIndex((item) => item.export_id === incoming.export_id)
    if (index === -1) {
      jobs.value = [incoming, ...jobs.value]
    } else {
      const next = [...jobs.value]
      next[index] = incoming
      jobs.value = next
    }
    handlePendingDownload(incoming)
  }

  async function load(): Promise<void> {
    const owner = generation
    const sequence = ++loadSequence
    tasksWs.connect()
    try {
      const response = await api.listProjectExports(projectId.value)
      if (owner !== generation || sequence !== loadSequence) return
      jobs.value = response.items
      error.value = null
      if (pendingDownload) {
        handlePendingDownload(response.items.find((item) => item.export_id === pendingDownload))
      }
    } catch (cause) {
      if (owner === generation && sequence === loadSequence)
        error.value = cause instanceof Error ? cause.message : t('projectExports.requestFailed')
    }
  }

  async function start(payload: ProjectExportRequest): Promise<void> {
    if (submitting.value) return
    const owner = generation
    submitting.value = true
    error.value = null
    tasksWs.connect()
    try {
      const job = await api.createProjectExport(projectId.value, payload)
      if (owner !== generation) return
      pendingDownload = job.export_id
      upsertJob(job)
    } catch (cause) {
      if (owner !== generation) return
      if (cause instanceof ApiError && cause.status === 409) {
        await load()
        error.value = t('projectExports.alreadyActive')
      } else
        error.value = cause instanceof Error ? cause.message : t('projectExports.requestFailed')
    } finally {
      if (owner === generation) submitting.value = false
    }
  }

  async function cancel(exportId: string): Promise<void> {
    const owner = generation
    error.value = null
    try {
      const updated = await api.cancelProjectExport(projectId.value, exportId)
      if (owner === generation) {
        if (pendingDownload === exportId) pendingDownload = null
        upsertJob(updated)
      }
    } catch (cause) {
      if (owner === generation)
        error.value = cause instanceof Error ? cause.message : t('projectExports.requestFailed')
    }
  }

  async function download(exportId: string): Promise<void> {
    const job = jobs.value.find((item) => item.export_id === exportId)
    if (!job || downloadingExportId.value) return
    const owner = generation
    const controller = new AbortController()
    transfer = controller
    downloadingExportId.value = exportId
    downloadProgress.value = { received: 0, total: job.file_size }
    error.value = null
    try {
      const blob = await api.downloadProjectExport(projectId.value, exportId, {
        signal: controller.signal,
        onProgress: (progress) => {
          if (owner === generation) downloadProgress.value = progress
        },
      })
      if (owner !== generation || controller.signal.aborted) return
      const url = URL.createObjectURL(blob)
      try {
        const anchor = document.createElement('a')
        anchor.href = url
        anchor.download = job.download_name ?? `${job.export_id}.zip`
        document.body.appendChild(anchor)
        anchor.click()
        anchor.remove()
      } finally {
        URL.revokeObjectURL(url)
      }
      notify.push(t('projectExports.downloadHandedOff'), 'success', 2400)
    } catch (cause) {
      if (owner === generation && !controller.signal.aborted)
        error.value = cause instanceof Error ? cause.message : t('projectExports.requestFailed')
    } finally {
      if (owner === generation) {
        downloadingExportId.value = null
        downloadProgress.value = null
        transfer = null
      }
    }
  }

  function stopDownload(): void {
    transfer?.abort()
  }

  watch(
    () => tasksWs.lastUpdatedExport,
    (incoming) => {
      if (incoming && incoming.project_id === projectId.value) {
        upsertJob(incoming)
      }
    },
  )

  watch(
    projectId,
    () => {
      generation++
      transfer?.abort()
      transfer = null
      jobs.value = []
      submitting.value = false
      downloadingExportId.value = null
      downloadProgress.value = null
      error.value = null
      pendingDownload = null
      void load()
    },
    { immediate: true },
  )

  onScopeDispose(() => {
    generation++
    transfer?.abort()
  })

  return reactive({
    jobs,
    submitting,
    error,
    downloadingExportId,
    downloadProgress,
    load,
    start,
    cancel,
    download,
    stopDownload,
  })
}
