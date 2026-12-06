import type {
  BackupFileListResponse,
  BackupJob,
  BackupSettings,
  BackupSettingsUpdateRequest,
} from '@/types/api'
import { API_BASE_URL, request } from './core'

const BACKUP_ROOT = '/settings/backup'

export const backupApi = {
  getBackupSettings(): Promise<BackupSettings> {
    return request<BackupSettings>(BACKUP_ROOT)
  },
  saveBackupSettings(payload: BackupSettingsUpdateRequest): Promise<BackupSettings> {
    return request<BackupSettings>(BACKUP_ROOT, {
      method: 'PUT',
      body: JSON.stringify(payload),
    })
  },
  listBackupFiles(): Promise<BackupFileListResponse> {
    return request<BackupFileListResponse>(`${BACKUP_ROOT}/files`)
  },
  getBackupStatus(): Promise<BackupJob | null> {
    return request<BackupJob | null>(`${BACKUP_ROOT}/status`)
  },
  startBackup(): Promise<BackupJob> {
    return request<BackupJob>(`${BACKUP_ROOT}/run`, {
      method: 'POST',
      body: '{}',
    })
  },
  cancelBackup(): Promise<BackupJob> {
    return request<BackupJob>(`${BACKUP_ROOT}/cancel`, {
      method: 'POST',
      body: '{}',
    })
  },
  getBackupDownloadUrl(name: string): string {
    return `${API_BASE_URL}${BACKUP_ROOT}/files/${encodeURIComponent(name)}`
  },
}
