import { effectScope, nextTick, reactive } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/api/core'
import type { BackupJob } from '@/types/api'

const { apiMock, notifyPushMock, wsStoreMock } = vi.hoisted(() => ({
  apiMock: {
    getBackupSettings: vi.fn(),
    saveBackupSettings: vi.fn(),
    listBackupFiles: vi.fn(),
    getBackupStatus: vi.fn(),
    startBackup: vi.fn(),
    cancelBackup: vi.fn(),
    getBackupDownloadUrl: vi.fn((name: string) => `/api/v1/settings/backup/files/${name}`),
  },
  notifyPushMock: vi.fn(),
  wsStoreMock: {
    connect: vi.fn(),
    lastUpdatedBackup: null as BackupJob | null,
  },
}))

const reactiveWsStore = reactive(wsStoreMock)

vi.mock('@/api', () => ({ api: apiMock }))
vi.mock('@/composables/useNotify', () => ({
  useNotify: () => ({ push: notifyPushMock }),
}))
vi.mock('@/stores/tasksWs', () => ({
  useTasksWsStore: () => reactiveWsStore,
}))
vi.mock('vue-i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-i18n')>()
  return {
    ...actual,
    useI18n: () => ({ t: (key: string) => key }),
  }
})

import { useBackupSettings } from './useBackupSettings'

describe('useBackupSettings', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    reactiveWsStore.lastUpdatedBackup = null
  })

  it('loads settings, unwraps file list items, and ignores malformed status payloads', async () => {
    apiMock.getBackupSettings.mockResolvedValue({
      url: 'https://dav.example/backups/',
      username: 'operator',
      has_password: true,
    })
    apiMock.getBackupStatus.mockResolvedValue({ unexpected: true })
    apiMock.listBackupFiles.mockResolvedValue({
      items: [{ name: 'ppx-1.tar.gz', modified_at: '2026-12-06T08:30:00Z', size: 1024 }],
    })

    const scope = effectScope()
    const state = scope.run(() => useBackupSettings({ autoLoad: false }))!
    await state.load()

    expect(reactiveWsStore.connect).toHaveBeenCalled()
    expect(state.loading.value).toBe(false)
    expect(state.configured.value).toBe(true)
    expect(state.job.value).toBeNull()
    expect(state.active.value).toBe(false)
    expect(state.files.value).toHaveLength(1)
    expect(state.getDownloadUrl('ppx-1.tar.gz')).toBe('/api/v1/settings/backup/files/ppx-1.tar.gz')

    scope.stop()
  })

  it('receives live WebSocket progress updates and refreshes files on completion', async () => {
    apiMock.saveBackupSettings.mockRejectedValueOnce(new ApiError(422, 'invalid'))
    apiMock.saveBackupSettings.mockResolvedValueOnce({
      url: 'https://dav.example/backups/',
      username: 'operator',
      has_password: true,
    })
    apiMock.listBackupFiles.mockResolvedValue({ items: [] })
    apiMock.startBackup.mockResolvedValue({
      phase: 'capturing',
      filename: 'ppx-2.tar.gz',
      error: null,
      error_code: null,
    })

    const scope = effectScope()
    const state = scope.run(() => useBackupSettings({ autoLoad: false }))!
    state.form.url = ' https://dav.example/backups/ '
    state.form.username = ' operator '
    state.form.password = 'secret'

    await state.save()
    expect(state.configError.value).toBe('invalidConfig')

    await state.save()
    expect(state.configError.value).toBeNull()
    expect(notifyPushMock).toHaveBeenCalledWith('settings.backup.savedSuccess', 'success', 2600)

    await state.start()
    expect(state.active.value).toBe(true)

    reactiveWsStore.lastUpdatedBackup = {
      phase: 'uploading_files',
      filename: 'ppx-2.tar.gz',
      processed_files: 1,
      total_files: 2,
      skipped_files: 10,
      bytes_done: 512,
      bytes_total: 1024,
      error: null,
      error_code: null,
    }
    await nextTick()
    expect(state.job.value?.phase).toBe('uploading_files')
    expect(state.job.value?.bytes_done).toBe(512)
    expect(state.job.value?.skipped_files).toBe(10)

    apiMock.listBackupFiles.mockResolvedValueOnce({
      items: [{ name: 'ppx-2.tar.gz', modified_at: '2026-12-06T08:30:00Z', size: 1024 }],
    })
    reactiveWsStore.lastUpdatedBackup = {
      phase: 'completed',
      filename: 'ppx-2.tar.gz',
      bytes_done: 1024,
      bytes_total: 1024,
      error: null,
      error_code: null,
    }
    await nextTick()
    await Promise.resolve()
    expect(state.job.value?.phase).toBe('completed')
    expect(apiMock.listBackupFiles).toHaveBeenCalledTimes(2)

    scope.stop()
  })

  it('cancels an active backup and marks canceled phase as inactive', async () => {
    apiMock.startBackup.mockResolvedValue({
      phase: 'uploading_files',
      filename: 'ppx-3.tar.gz',
      error: null,
      error_code: null,
    })
    apiMock.cancelBackup.mockResolvedValue({
      phase: 'uploading_files',
      filename: 'ppx-3.tar.gz',
      error: null,
      error_code: null,
    })

    const scope = effectScope()
    const state = scope.run(() => useBackupSettings({ autoLoad: false }))!
    await state.start()
    expect(state.active.value).toBe(true)

    await state.cancel()
    expect(apiMock.cancelBackup).toHaveBeenCalledTimes(1)
    expect(state.canceling.value).toBe(false)

    reactiveWsStore.lastUpdatedBackup = {
      phase: 'canceled',
      filename: 'ppx-3.tar.gz',
      error: null,
      error_code: null,
    }
    await nextTick()
    expect(state.job.value?.phase).toBe('canceled')
    expect(state.active.value).toBe(false)

    scope.stop()
  })
})
