export type BackupPhase =
  | 'capturing'
  | 'uploading_files'
  | 'uploading_snapshot'
  | 'completed'
  | 'failed'
  | 'canceled'

export type BackupErrorCode =
  | 'snapshot_error'
  | 'webdav_error'
  | 'local_error'
  | 'interrupted'
  | 'internal_error'

export interface BackupSettings {
  url: string
  username: string
  has_password: boolean
  concurrency?: number
}

export interface BackupSettingsUpdateRequest {
  url: string
  username: string
  password?: string
  concurrency?: number
}

export interface BackupFile {
  name: string
  modified_at: string | null
  size: number | null
}

export interface BackupFileListResponse {
  items: BackupFile[]
}

export interface BackupJob {
  phase: BackupPhase
  filename: string
  processed_files?: number
  total_files?: number | null
  skipped_files?: number
  bytes_done?: number
  bytes_total?: number | null
  error_code: BackupErrorCode | (string & {}) | null
  error: string | null
}
