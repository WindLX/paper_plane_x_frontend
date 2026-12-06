<script setup lang="ts">
import { computed } from 'vue'
import { Archive, CheckCircle2, Download, LoaderCircle, TriangleAlert, X } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'

import AppButton from '@/components/AppButton.vue'
import SettingsCard from '@/components/settings/SettingsCard.vue'
import { useBackupSettings } from '@/composables/useBackupSettings'
import { formatFileSize, formatLocalizedDateTime } from '@/utils/format'

const { t, locale } = useI18n()
const {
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
} = useBackupSettings()

const jobBadgeClass = computed(() => {
  if (!job.value || job.value.phase === 'canceled') return 'workspace-badge--neutral'
  if (job.value.phase === 'completed') return 'workspace-badge--success'
  if (job.value.phase === 'failed') return 'workspace-badge--danger'
  return 'workspace-badge--info'
})

const jobStep = computed<number | null>(() => {
  if (!job.value) return null
  if (job.value.phase === 'capturing') return 1
  if (job.value.phase === 'uploading_files') return 2
  if (job.value.phase === 'uploading_snapshot') return 3
  return null
})

const jobPercent = computed<number | undefined>(() => {
  const current = job.value
  if (!current) return undefined
  if (current.phase === 'completed') return 100
  if (current.phase === 'uploading_files') {
    if (current.bytes_total) {
      return Math.min(100, Math.round(((current.bytes_done ?? 0) / current.bytes_total) * 100))
    }
    if (current.total_files) {
      return Math.min(100, Math.round(((current.processed_files ?? 0) / current.total_files) * 100))
    }
    return current.total_files === 0 ? 100 : undefined
  }
  if (current.phase === 'uploading_snapshot' && current.bytes_total) {
    return Math.min(100, Math.round(((current.bytes_done ?? 0) / current.bytes_total) * 100))
  }
  return undefined
})

const jobProgressDetail = computed<string | null>(() => {
  const current = job.value
  if (!current) return null
  if (
    current.phase === 'uploading_files' &&
    current.total_files !== null &&
    current.total_files !== undefined
  ) {
    const filePart = t('settings.backup.filesProgress', {
      done: current.processed_files ?? 0,
      total: current.total_files,
      skipped: current.skipped_files ?? 0,
    })
    if (current.bytes_total) {
      const bytePart = t('settings.backup.uploadProgress', {
        done: formatFileSize(current.bytes_done ?? 0, locale.value) ?? '0 B',
        total: formatFileSize(current.bytes_total, locale.value) ?? '0 B',
      })
      return `${filePart} · ${bytePart}`
    }
    return filePart
  }
  if (current.phase === 'uploading_snapshot' && current.bytes_total) {
    return t('settings.backup.uploadProgress', {
      done: formatFileSize(current.bytes_done ?? 0, locale.value) ?? '0 B',
      total: formatFileSize(current.bytes_total, locale.value) ?? '0 B',
    })
  }
  if (current.phase === 'completed') {
    const parts: string[] = []
    if (current.bytes_total) {
      const size = formatFileSize(current.bytes_total, locale.value)
      parts.push(size ? `${current.filename} · ${size}` : current.filename)
    } else {
      parts.push(current.filename)
    }
    if (current.processed_files !== undefined || current.skipped_files !== undefined) {
      parts.push(
        t('settings.backup.completedSummary', {
          uploaded: current.processed_files ?? 0,
          skipped: current.skipped_files ?? 0,
        }),
      )
    }
    return parts.join(' · ')
  }
  return null
})

function metadata(size: number | null, modified: string | null): string {
  const parts: string[] = []
  const formattedDate = formatLocalizedDateTime(modified, locale.value)
  if (formattedDate) parts.push(formattedDate)
  const formattedSize = formatFileSize(size, locale.value)
  if (formattedSize) parts.push(formattedSize)
  return parts.join(' · ')
}
</script>

<template>
  <SettingsCard
    :title="t('settings.backup.title')"
    :body="t('settings.backup.body')"
    :icon="Archive"
  >
    <div v-if="loading && !saved" role="status" class="workspace-body flex items-center gap-2">
      <LoaderCircle class="h-4 w-4 animate-spin" aria-hidden="true" />
      <span>{{ t('settings.status.loading') }}</span>
    </div>

    <div
      v-if="configError"
      role="alert"
      class="workspace-badge--danger rounded-ppx-interactive flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm"
    >
      <span>{{ t(`settings.backup.${configError}`) }}</span>
      <AppButton v-if="!saved" size="xs" variant="outline" @click="load">
        {{ t('settings.backup.retry') }}
      </AppButton>
    </div>

    <template v-if="saved">
      <form class="grid gap-3 md:grid-cols-2" @submit.prevent="save">
        <label class="block md:col-span-2">
          <span class="workspace-label">{{ t('settings.backup.url') }}</span>
          <input
            v-model="form.url"
            required
            type="url"
            autocomplete="url"
            class="workspace-input"
          />
        </label>
        <label class="block">
          <span class="workspace-label">{{ t('settings.backup.username') }}</span>
          <input v-model="form.username" required autocomplete="username" class="workspace-input" />
        </label>
        <label class="block">
          <span class="workspace-label">{{ t('settings.backup.password') }}</span>
          <input
            v-model="form.password"
            type="password"
            autocomplete="new-password"
            :required="!configured || changedConnection"
            :placeholder="
              configured && !changedConnection ? t('settings.backup.passwordSaved') : undefined
            "
            class="workspace-input"
          />
        </label>
        <label class="block">
          <span class="workspace-label">{{ t('settings.backup.concurrency') }}</span>
          <input
            v-model.number="form.concurrency"
            type="number"
            min="1"
            max="8"
            step="1"
            class="workspace-input"
          />
        </label>
        <div class="flex items-end justify-end">
          <AppButton
            type="submit"
            size="sm"
            tone="sky"
            variant="solid"
            :loading="saving"
            :disabled="active || starting || loadingFiles"
          >
            {{ t('settings.backup.save') }}
          </AppButton>
        </div>
      </form>

      <section v-if="configured" class="border-ppx-border mt-1 space-y-3 border-t pt-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h4 class="workspace-section-title">{{ t('settings.backup.files') }}</h4>
          <div class="flex flex-wrap items-center gap-2">
            <AppButton
              size="sm"
              variant="outline"
              :loading="loadingFiles"
              :disabled="saving"
              @click="refreshFiles"
            >
              {{ t('settings.backup.refresh') }}
            </AppButton>
            <AppButton
              size="sm"
              tone="sky"
              variant="solid"
              :loading="starting"
              :disabled="active || saving || changedConnection"
              @click="start"
            >
              {{ t('settings.backup.start') }}
            </AppButton>
          </div>
        </div>

        <div
          v-if="actionError"
          role="alert"
          class="workspace-badge--danger rounded-ppx-interactive px-3 py-2 text-sm"
        >
          {{ t(`settings.backup.${actionError}`) }}
        </div>

        <div
          v-if="pollError"
          role="alert"
          class="workspace-badge--danger rounded-ppx-interactive flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm"
        >
          <span>{{ t('settings.backup.pollFailed') }}</span>
          <AppButton size="xs" variant="outline" @click="refreshStatus">
            {{ t('settings.backup.retry') }}
          </AppButton>
        </div>

        <div
          v-if="job"
          :role="job.phase === 'failed' ? 'alert' : 'status'"
          class="workspace-panel-inset space-y-2 px-3 py-2.5 text-sm"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span
              class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium"
              :class="jobBadgeClass"
            >
              <LoaderCircle v-if="active" class="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              <CheckCircle2
                v-else-if="job.phase === 'completed'"
                class="h-3.5 w-3.5"
                aria-hidden="true"
              />
              <X v-else-if="job.phase === 'canceled'" class="h-3.5 w-3.5" aria-hidden="true" />
              <TriangleAlert v-else class="h-3.5 w-3.5" aria-hidden="true" />
              {{ t(`settings.backup.phase.${job.phase}`) }}
            </span>
            <div class="text-ppx-text-muted flex items-center gap-2 text-xs tabular-nums">
              <span v-if="jobStep !== null">
                {{ t('settings.backup.step', { current: jobStep, total: 3 }) }}
              </span>
              <span v-if="jobPercent !== undefined" class="text-ppx-text font-medium">
                {{ jobPercent }}%
              </span>
              <AppButton
                v-if="active"
                size="xs"
                variant="outline"
                :loading="canceling"
                @click="cancel"
              >
                {{ canceling ? t('settings.backup.canceling') : t('settings.backup.cancel') }}
              </AppButton>
            </div>
          </div>

          <progress
            v-if="active || job.phase === 'completed'"
            class="workspace-progress"
            :value="jobPercent"
            max="100"
            :aria-label="t(`settings.backup.phase.${job.phase}`)"
          />

          <p v-if="jobProgressDetail" class="text-ppx-text-muted text-xs tabular-nums">
            {{ jobProgressDetail }}
          </p>

          <p v-if="job.phase === 'failed' && job.error" class="text-ppx-danger text-sm">
            {{ job.error_code === 'webdav_error' ? t('settings.backup.uploadFailed') : job.error }}
          </p>
        </div>

        <div
          v-if="listError"
          role="alert"
          class="workspace-badge--danger rounded-ppx-interactive px-3 py-2 text-sm"
        >
          {{ t('settings.backup.listFailed') }}
        </div>

        <p v-else-if="!files.length && !loadingFiles" class="workspace-body">
          {{ t('settings.backup.empty') }}
        </p>

        <ul v-else-if="files.length" class="workspace-panel-inset divide-ppx-border divide-y px-3">
          <li
            v-for="file in files"
            :key="file.name"
            class="flex items-center justify-between gap-3 py-2.5"
          >
            <div class="min-w-0">
              <p class="text-ppx-text text-sm break-all sm:truncate" :title="file.name">
                {{ file.name }}
              </p>
              <p class="text-ppx-text-muted text-xs">{{ metadata(file.size, file.modified_at) }}</p>
            </div>
            <a
              :href="getDownloadUrl(file.name)"
              :download="file.name"
              :aria-label="t('settings.backup.downloadName', { name: file.name })"
              class="text-ppx-accent rounded-ppx-interactive focus-visible:ring-ppx-accent/40 inline-flex shrink-0 items-center gap-1.5 px-1.5 py-1 text-sm hover:underline focus-visible:ring-2 focus-visible:outline-none"
            >
              <Download class="h-4 w-4" aria-hidden="true" />
              {{ t('settings.backup.download') }}
            </a>
          </li>
        </ul>
      </section>
    </template>
  </SettingsCard>
</template>
