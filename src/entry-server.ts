/**
 * 服务端预渲染入口
 */

import { renderToString } from 'vue/server-renderer'
import { createMemoryHistory } from 'vue-router'

import { createWutdApp } from './app'
import { createWutdRouter } from './router'
import { DataClient } from './data/client'
import { collectRouteData } from './data/route'
import { createTitleManager } from './utils/title'
import type { DataEntryMap, InitialPayload } from './data/types'

export interface RenderOptions {
    /** 数据仓库快照组装出的完整接口数据 */
    entries: DataEntryMap
}

export interface RenderResult {
    html: string
    title: string
    /** 实际匹配到的路由路径 */
    path: string
    routeName: string | null
    initial: InitialPayload
    /** 当前路由用到的数据条目 */
    entries: DataEntryMap
}

/**
 * 渲染单个 URL
 */
export async function render(url: string, options: RenderOptions): Promise<RenderResult> {
    const allEntries = options.entries
    if (!allEntries || typeof allEntries !== 'object') {
        throw new Error('[ssr] render 需要传入 dataset.entries')
    }

    const titleManager = createTitleManager()
    const router = createWutdRouter({
        history: createMemoryHistory(),
        titleManager,
    })
    await router.push(url)
    await router.isReady()

    const route = router.currentRoute.value
    const entries = collectRouteData(route, (key) => allEntries[key])
    const data = new DataClient({ entries })

    const { app } = createWutdApp({
        data,
        ssr: true,
        router,
        titleManager,
    })

    const html = await renderToString(app)

    return {
        html,
        title: titleManager.current,
        path: route.fullPath,
        routeName: typeof route.name === 'string' ? route.name : null,
        initial: {
            v: 2,
            path: route.fullPath,
            entries,
        },
        entries,
    }
}

/** 将初始载荷序列化进内联 script */
export const serializeInitialPayload = (payload: InitialPayload): string =>
    JSON.stringify(payload)
        .replace(/</g, '\\u003c')
        .replace(/\u2028/g, '\\u2028')
        .replace(/\u2029/g, '\\u2029')
