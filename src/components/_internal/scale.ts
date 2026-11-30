/**
 * --vcl-scale 的**真实渲染值** —— JS 侧唯一探针。
 *
 * 为什么不能直接读令牌：自定义属性的计算值是未化简的记号流，
 * `getComputedStyle(document.documentElement).getPropertyValue('--vcl-scale')`
 * 拿到的是 `clamp(0.55, calc(0.9 * 100vw / 1920px), 0.9)` 这样的字符串，parseFloat = NaN；
 * tokens.css 也没给 `--vcl-scale` 写 `@property`（浏览器实测确认）。
 * 只有把它落到布局里再量出来才是真值 —— 与 useFloating.renderedScale、
 * useDesignerPanels.renderedScale 同一手法。曲线怎么改，这里自动跟着走。
 *
 * 量到 0（SSR / happy-dom 不解析 CSS 变量布局）时回落 1，即设计值原样使用，
 * 既有尺寸断言不受影响。
 *
 * 结果缓存：探针只在首次读取时插入 body 并常驻（display 无关，visibility:hidden），
 * 避免表头测宽 / 固定列偏移这类高频路径每次都写 DOM + 强制 reflow；
 * `--vcl-scale` 只跟视口走，window resize 时置脏，下一次读取重探。
 * 自带 resize 钩子的消费方可调 refreshVclScale() 显式重探，不依赖监听器注册顺序。
 */
import { getCurrentScope, onScopeDispose } from 'vue'

let _cachedScale: number | null = null
let _probe: HTMLElement | null = null

function invalidateVclScale(): void {
  _cachedScale = null
}

/** 摘掉 resize 监听并移除探针；作用域销毁时兜底调用，下次读取会重建 */
export function disposeVclScale(): void {
  window.removeEventListener('resize', invalidateVclScale)
  _probe?.remove()
  _probe = null
  _cachedScale = null
}

/** 读取 --vcl-scale 当前渲染值；不可用时回落 1 */
export function readVclScale(): number {
  if (_cachedScale != null) return _cachedScale
  if (typeof document === 'undefined' || typeof document.body === 'undefined') return 1

  if (!_probe) {
    _probe = document.createElement('div')
    // 1000px 基数：0.55~0.9 落在 550~900px，避免亚像素取整把比例抹平
    _probe.style.cssText =
      'position:absolute;left:-9999px;top:0;width:calc(1000px * var(--vcl-scale));' +
      'visibility:hidden;pointer-events:none'
    document.body.appendChild(_probe)
    // --vcl-scale 是视口宽度函数（tokens.css 单曲线），视口变了才需要重探
    window.addEventListener('resize', invalidateVclScale)
    // 探针的生命周期跟随首次读取时的作用域：作用域销毁后摘监听、移探针，
    // 下次读取按需重建（探针是共享的，重建成本只是插一个隐藏 div）
    if (getCurrentScope()) onScopeDispose(disposeVclScale)
  }

  const rendered = _probe.getBoundingClientRect().width
  if (rendered > 0 && Number.isFinite(rendered)) {
    const scale = rendered / 1000
    if (scale >= 0.1 && scale <= 4) {
      _cachedScale = scale
      return scale
    }
  }
  return 1
}

/** 强制重探 --vcl-scale（自带 resize 钩子的消费方在钩子里调用，避免迟到一拍） */
export function refreshVclScale(): number {
  invalidateVclScale()
  return readVclScale()
}
