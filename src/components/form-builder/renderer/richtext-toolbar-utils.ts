/** 本地文件插图上限（dataURL 直存表单值，超限会撑爆存储）；URL 手输的 data:image 同口径受限 */
export const IMAGE_MAX_BYTES = 2 * 1024 * 1024
export const DATAURL_MAX_CHARS = 2.8 * 1024 * 1024
/** 链接/图片 URL 合法性：与消毒器 href/src 白名单口径一致，非法输入不给确认 */
export const URL_RE = /^(https?:\/\/|mailto:|#)/i
/** 内容色板：用户写入文章正文的内容用色（等同 Word 字色板），非组件主题色，不走设计令牌 */
export const TEXT_COLORS = ['#111827', '#dc2626', '#ea580c', '#16a34a', '#2563eb', '#9333ea']
export const HIGHLIGHT_COLORS = ['#fef08a', '#bbf7d0', '#bfdbfe', '#fbcfe8']

/** 图片地址可用性：http(s) URL 直接放行，data:image 需在长度上限内（与文件上传 2MB 同口径） */
export function isImageUrlOk(url: string): boolean {
  if (URL_RE.test(url)) return true
  return /^data:image\//i.test(url) && url.length <= DATAURL_MAX_CHARS
}

export function normalizeUrl(raw: string): string {
  const trimmed = raw.trim()
  return /^www\./i.test(trimmed) ? 'https://' + trimmed : trimmed
}
