<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { FileText } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'

import AppSelect from '@/components/AppSelect.vue'
import SettingsCard from '@/components/settings/SettingsCard.vue'
import type { SettingsController } from '@/composables/useSettingsController'
import type { MinerUOcrMode, PdfParserType } from '@/types/api'

const { t } = useI18n()
const props = defineProps<{
  ctrl: SettingsController
}>()

const parserType = computed({
  get: () => props.ctrl.appSettings!.pdf_parser.type,
  set: (value: PdfParserType) => {
    props.ctrl.appSettings!.pdf_parser.type = value
  },
})

const cloudApiKey = ref('')

watch(
  () => props.ctrl.appSettings?.pdf_parser.type,
  () => {
    cloudApiKey.value = ''
  },
)

const typeOptions = computed(() => [
  {
    label: t('settings.appSettings.pdfParser.typeLocalMinerU'),
    value: 'local_mineru' as PdfParserType,
  },
  {
    label: t('settings.appSettings.pdfParser.typeCloudMinerU'),
    value: 'cloud_mineru' as PdfParserType,
  },
])

const localConfig = computed(() => props.ctrl.appSettings!.pdf_parser.local)
const cloudConfig = computed(() => props.ctrl.appSettings!.pdf_parser.cloud)

function saveLocalConfig() {
  const { base_url, output_dir } = localConfig.value
  props.ctrl.updatePdfParserLocalConfig({ base_url, output_dir })
}

async function saveCloudConfig() {
  const { base_url, ocr_mode } = cloudConfig.value
  await props.ctrl.updatePdfParserCloudConfig({
    // 云端密钥只写不读；留空时不发送该字段，保留后端已保存的密钥。
    api_key: cloudApiKey.value || undefined,
    base_url,
    ocr_mode,
  })
  if (!props.ctrl.error) {
    cloudApiKey.value = ''
  }
}

function onSave() {
  if (parserType.value === 'local_mineru') {
    saveLocalConfig()
  } else {
    void saveCloudConfig()
  }
}

// 选项标签本地化，提交给后端的值保持 MinerU Tasks 的协议枚举。
const ocrOptions = computed<{ label: string; value: MinerUOcrMode }[]>(() => [
  { label: t('settings.appSettings.pdfParser.ocrAuto'), value: 'auto' },
  { label: t('settings.appSettings.pdfParser.ocrText'), value: 'txt' },
  { label: t('settings.appSettings.pdfParser.ocrAlways'), value: 'ocr' },
])
</script>

<template>
  <SettingsCard
    :title="t('settings.appSettings.pdfParser.title')"
    :body="t('settings.appSettings.pdfParser.body')"
    :icon="FileText"
    :action-label="t('settings.appSettings.save')"
    :loading="props.ctrl.saving"
    @action="onSave"
  >
    <div>
      <label class="workspace-label">{{ t('settings.appSettings.pdfParser.type') }}</label>
      <AppSelect v-model="parserType" :options="typeOptions" />
    </div>

    <!-- Local MinerU -->
    <template v-if="parserType === 'local_mineru'">
      <div>
        <label class="workspace-label">{{ t('settings.providers.baseUrl') }}</label>
        <input v-model="localConfig.base_url" class="workspace-input" />
      </div>
      <div>
        <label class="workspace-label">{{ t('settings.appSettings.pdfParser.outputDir') }}</label>
        <input v-model="localConfig.output_dir" class="workspace-input" />
      </div>
    </template>

    <!-- Cloud MinerU -->
    <template v-else>
      <div>
        <label class="workspace-label">{{ t('settings.appSettings.pdfParser.apiKey') }}</label>
        <input
          v-model="cloudApiKey"
          type="password"
          class="workspace-input"
          :placeholder="
            cloudConfig.has_api_key ? t('settings.appSettings.pdfParser.apiKeySaved') : undefined
          "
        />
      </div>
      <div>
        <label class="workspace-label">{{ t('settings.providers.baseUrl') }}</label>
        <input v-model="cloudConfig.base_url" class="workspace-input" />
      </div>
      <div>
        <label id="mineru-cloud-ocr-label" class="workspace-label">
          {{ t('settings.appSettings.pdfParser.ocrMode') }}
        </label>
        <AppSelect
          v-model="cloudConfig.ocr_mode"
          :options="ocrOptions"
          aria-labelledby="mineru-cloud-ocr-label"
        />
      </div>
    </template>
  </SettingsCard>
</template>
