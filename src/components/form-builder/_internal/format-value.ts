/**
 * 表单域的值格式化（两个口径，**刻意不合并**）
 *
 * 背景：FormCollect 与 FormRenderer 原本各有一个顶层 `formatValue`，同名但语义不同：
 *   · 记录列表口径（FormCollect）：空值显示 `-`，对象直接 JSON.stringify（不兜异常）
 *   · 字段只读口径（FormRenderer）：空串也算空、显示 i18n 空文案，对象序列化失败回落 String()
 * 长得像「同一件事写了两遍」，将来有人顺手合并就会静默改掉一边的显示。
 * 2026-12-03 按 ADR-008 拆成两个**具名**函数，让差异写在名字上（见 ADR-008 第四道护栏）。
 */

/** 翻译函数签名（与 useT() 的返回值兼容） */
export type Translate = (key: string) => string

/**
 * 记录列表的值格式化（导入预览 / 记录表用）：空值显示 `-`。
 * 与 formatFieldValue 的差异：空串**不**算空、对象序列化不兜异常。
 */
export function formatRecordValue(t: Translate, v: unknown): string {
  if (v === null || v === undefined) return '-'
  if (Array.isArray(v)) return v.join(', ')
  if (typeof v === 'boolean') return v ? t('common.yes') : t('common.no')
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}

/**
 * 字段只读展示的值格式化：空值（含空串）显示 i18n 空文案，对象序列化失败回落 String()。
 * 与 formatRecordValue 的差异：空串算空、对象序列化兜异常。
 */
export function formatFieldValue(t: Translate, v: unknown): string {
  if (v === null || v === undefined || v === '') return t('common.empty')
  if (Array.isArray(v)) return v.join(', ')
  if (typeof v === 'boolean') return v ? t('common.yes') : t('common.no')
  if (typeof v === 'object') {
    try {
      return JSON.stringify(v)
    } catch {
      return String(v)
    }
  }
  return String(v)
}
