import { createApp, createSSRApp } from 'vue'
import { createPinia } from 'pinia'
import type { Router } from 'vue-router'

import App from './App.vue'
import type { DataClient } from './data/client'
import { bindDataClient, DATA_CLIENT_KEY } from './data/context'
import { createWutdRouter } from './router'
import { createTitleManager, TITLE_MANAGER_KEY, type TitleManager } from './utils/title'

export interface CreateWutdAppOptions {
    /** 当前应用的数据客户端 */
    data: DataClient
    ssr?: boolean
    /** 服务端可传入已先行路由定位的 router，客户端默认新建 */
    router?: Router
    /** 服务端可传入与 router 共享的标题管理器，客户端默认新建 */
    titleManager?: TitleManager
}

/**
 * App factory
 * 每次调用创建独立的 app / pinia / router / titleManager
 */
export const createWutdApp = (options: CreateWutdAppOptions) => {
    const titleManager = options.titleManager ?? createTitleManager()
    const router = options.router ?? createWutdRouter({ titleManager })
    const pinia = createPinia()
    const app = options.ssr ? createSSRApp(App) : createApp(App)

    bindDataClient(pinia, options.data)
    app.provide(DATA_CLIENT_KEY, options.data)
    app.provide(TITLE_MANAGER_KEY, titleManager)
    app.use(pinia)
    app.use(router)

    return { app, pinia, router, titleManager }
}
