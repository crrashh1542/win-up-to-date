import { createWutdApp } from './app'
import { createClientData } from './data'
import { useSettingsStore } from './stores/settings'
import { repoVersion, hash, buildTag } from './utils/parseRepoInfo'

const container = document.getElementById('app')
if (!container) {
    throw new Error('[wutd] 未找到挂载节点 #app')
}

// 预渲染 HTML 会内联当前路由所需的数据
// 无该载荷时按 SPA 启动
const initial = window.__WUTD_INITIAL__ ?? null
const data = createClientData({ initialEntries: initial?.entries })

const { app, pinia, router } = createWutdApp({
    data,
    ssr: Boolean(initial),
})

let dataPrefetched = false
const prefetchDataOnIntent = (event: Event) => {
    if (dataPrefetched) return
    const target = event.target
    if (!(target instanceof Element)) return
    if (!target.closest('a[href^="/"]')) return
    dataPrefetched = true
    void data.preload().catch(() => {
        dataPrefetched = false
    })
}
window.addEventListener('pointerover', prefetchDataOnIntent, { passive: true, capture: true })
window.addEventListener('focusin', prefetchDataOnIntent, { passive: true })

// 初始导航完成后挂载，避免 hydration mismatch
router
    .isReady()
    .then(() => {
        app.mount(container)

        // 本地设置在 hydration 完成后再恢复
        useSettingsStore(pinia).restoreSettings()
    })
    .catch((error) => {
        console.error('[wutd] 应用挂载失败：', error)
    })

const styleVerName = `font-size: 14px;
                    color: #000;
                    background-color: #8ad5b3;
                    padding: 5px 9px;
                    border-radius: 3px 0 0 3px;
                    margin: 10px 0; `
const styleVerValue = `font-size: 14px;
                     color: #fff;
                     background-color: #607d8b;
                     padding: 5px 9px;
                     border-radius: 0 3px 3px 0;
                     margin: 6px 0; `
console.log('%c%s%c%s', styleVerName, 'wutd', styleVerValue, 'v' + repoVersion)
console.log(`Build Tag: ${buildTag} (g${hash})`)
