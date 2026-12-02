<script setup lang="ts">
/**
 * 存储后端配置面板（共享组件）——合同收集 / 目标收集等页共用
 *
 * 三后端互斥：local（零配置）/ supabase（url+anonKey+bucket）/ s3（S3 兼容对象存储，
 * 缤纷云 Bitiful 等：endpoint+region+bucket+AK/SK）。
 * 编辑在本地副本上进行：保存时经 validateStorageConfig 校验后 emit('save', 配置)，
 * 取消/关闭不落任何状态——持久化（localStorage）与后端重建（resetBackend）由页面在
 * save 回调里自理。
 */
import { ref, watch } from 'vue'
import { useT } from '@/components/_internal/i18n'
import Input from '@/components/form/Input.vue'
import Button from '@/components/basic/Button.vue'
import { validateStorageConfig, emptyStorageConfig, normalizeForBackend, type StorageConfig } from './contract-storage'

const t = useT()

const props = defineProps<{
  /** 当前生效配置（打开面板/外部变更时同步进本地编辑副本） */
  config: StorageConfig
}>()

const emit = defineEmits<{
  /** 保存：已通过校验的完整配置 */
  save: [cfg: StorageConfig]
  /** 取消 / 关闭 */
  cancel: []
}>()

const visible = defineModel<boolean>('visible', { default: false })

/** 本地编辑副本（避免未保存的输入直接污染生效配置） */
const draft = ref<StorageConfig>(emptyStorageConfig())
/** 校验错误文案（保存是同步 emit，没有"loading"这种中间态） */
const error = ref('')

watch(
  () => [visible.value, props.config] as const,
  ([v]) => {
    if (v) {
      draft.value = { ...emptyStorageConfig(), ...props.config }
      error.value = ''
    }
  },
  { immediate: true },
)

// 切后端时立刻撤掉旧后端的报错：否则用户在 S3 面板上会被提示「URL 必填」——一个
// 当前根本没显示、也无法填写的字段。错误文案指错字段，比没有错误文案更费解。
watch(
  () => draft.value.backend,
  () => {
    error.value = ''
  },
)

function save(): void {
  // 先收敛成「只带当前后端字段」的形态再校验：校验只看当前后端，两者结果一致，
  // 但发出去的必须是**满足契约**的配置（残留字段会随宿主落盘/复用，见 normalizeForBackend 注释）。
  const next = normalizeForBackend(draft.value)
  const err = validateStorageConfig(next)
  if (err) {
    error.value = err
    return
  }
  error.value = ''
  emit('save', next)
}
</script>

<template>
  <div v-if="visible" class="scp-panel">
    <div class="scp-row">
      <span class="scp-label">{{ t('storage.panelBackend') }}</span>
      <label class="scp-option">
        <input v-model="draft.backend" type="radio" value="local" /> {{ t('storage.panelLocalDesc') }}
      </label>
      <label class="scp-option">
        <input v-model="draft.backend" type="radio" value="supabase" /> {{ t('storage.panelSupabaseDesc') }}
      </label>
      <label class="scp-option">
        <input v-model="draft.backend" type="radio" value="s3" /> {{ t('storage.panelS3Desc') }}
      </label>
    </div>

    <template v-if="draft.backend === 'supabase'">
      <div class="scp-row">
        <span class="scp-label">URL</span>
        <Input v-model="draft.url" placeholder="https://xxxx.supabase.co" class="scp-input" />
      </div>
      <div class="scp-row">
        <span class="scp-label">anon key</span>
        <Input v-model="draft.anonKey" placeholder="eyJhbGciOi..." class="scp-input" />
      </div>
      <div class="scp-row">
        <span class="scp-label">bucket</span>
        <Input v-model="draft.bucket" placeholder="contracts" class="scp-input" />
      </div>
      <p class="scp-tip">{{ t('storage.panelSupabaseTip') }}</p>
    </template>

    <template v-else-if="draft.backend === 's3'">
      <div class="scp-row">
        <span class="scp-label">endpoint</span>
        <Input
          v-model="draft.endpoint"
          placeholder="https://my-main-oss-2026.s3.bitiful.net（桶级访问域名）"
          class="scp-input"
        />
      </div>
      <div class="scp-row">
        <span class="scp-label">region</span>
        <Input v-model="draft.region" placeholder="us-east-1（缤纷云不校验）" class="scp-input" />
      </div>
      <div class="scp-row">
        <span class="scp-label">bucket</span>
        <Input v-model="draft.bucket" placeholder="my-main-oss-2026" class="scp-input" />
      </div>
      <div class="scp-row">
        <span class="scp-label">Access Key</span>
        <Input v-model="draft.accessKeyId" placeholder="Access Key ID" class="scp-input" />
      </div>
      <div class="scp-row">
        <span class="scp-label">Secret Key</span>
        <!-- 密钥用密码输入：防旁观者窥屏 / 浏览器密码管理器误存 -->
        <Input v-model="draft.secretAccessKey" placeholder="Secret Access Key" type="password" class="scp-input" />
      </div>
      <p class="scp-tip">{{ t('storage.panelS3Tip') }}</p>
    </template>

    <div v-if="error" class="scp-error">{{ error }}</div>
    <div class="scp-actions">
      <Button size="sm" variant="primary" @click="save">{{ t('storage.panelSave') }}</Button>
      <Button size="sm" variant="ghost" @click="emit('cancel')">{{ t('common.cancel') }}</Button>
    </div>
  </div>
</template>

<style scoped>
.scp-panel {
  /* 可配置旋钮（L4，契约 §6）：
     --vcl-storage-gap        面板内纵向间距（默认 8px）
     --vcl-storage-pad        面板内距（默认 16px）
     --vcl-storage-radius     面板圆角（默认 8px）
     --vcl-storage-label-w    标签宽（默认 88px）
     --vcl-storage-input-min-w 输入框最小宽（默认 200px） */
  --vcl-storage-gap: var(--vcl-space-8px);
  --vcl-storage-pad: var(--vcl-space-16px);
  --vcl-storage-radius: var(--vcl-radius-md);
  --vcl-storage-label-w: calc(88px * var(--vcl-scale));
  --vcl-storage-input-min-w: calc(200px * var(--vcl-scale));

  display: flex;
  flex-direction: column;
  gap: var(--vcl-storage-gap);
  padding: var(--vcl-storage-pad);
  border: var(--vcl-border-w) solid var(--vcl-color-border);
  border-radius: var(--vcl-storage-radius);
  background: var(--vcl-color-surface);
  margin: var(--vcl-space-8px) 0;
}
.scp-row {
  display: flex;
  align-items: center;
  gap: var(--vcl-space-12px);
  flex-wrap: wrap;
}
.scp-label {
  flex-shrink: 0;
  width: var(--vcl-storage-label-w);
  font-size: var(--vcl-font-14);
  line-height: var(--vcl-text-control-line);
  color: var(--vcl-color-text-secondary);
  text-align: right;
}
.scp-option {
  display: inline-flex;
  align-items: center;
  gap: var(--vcl-space-4px);
  font-size: var(--vcl-font-14);
  line-height: var(--vcl-text-control-line);
  cursor: pointer;
}
.scp-input {
  flex: 1;
  min-width: var(--vcl-storage-input-min-w);
}
.scp-tip {
  margin: 0;
  font-size: var(--vcl-font-13);
  color: var(--vcl-color-text-muted);
  line-height: var(--vcl-leading-normal);
}
.scp-error {
  color: var(--vcl-color-danger-on-surface);
  font-size: var(--vcl-font-14);
  line-height: var(--vcl-text-control-line);
}
.scp-actions {
  display: flex;
  gap: var(--vcl-space-8px);
}
</style>
