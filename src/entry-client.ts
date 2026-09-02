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

// 空闲时预加载完整数据包
const warmData = () => {
    void data.preload().catch(() => {})
}

// 初始导航完成后挂载，避免 hydration mismatch
router
    .isReady()
    .then(() => {
        app.mount(container)

        // 本地设置在 hydration 完成后再恢复
        useSettingsStore(pinia).restoreSettings()

        type IdleWindow = Window & {
            requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number
        }
        const idleWindow = window as IdleWindow
        if (typeof idleWindow.requestIdleCallback === 'function') {
            idleWindow.requestIdleCallback(warmData, { timeout: 3000 })
        } else {
            window.setTimeout(warmData, 1500)
        }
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
