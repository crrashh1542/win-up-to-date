import { inject, type InjectionKey } from 'vue'

export interface TitleManager {
    /** 清除页面级标题覆盖，回退到路由 meta 标题 */
    clear(): void
    /** 设置页面级标题 */
    set(title?: string | null): void
    /** 应用路由 meta 标题，若当前存在页面级覆盖则保持不变 */
    applyRouteTitle(title?: string | null): void
    /** 当前应展示的完整标题 */
    readonly current: string
}

export const createTitleManager = (): TitleManager => {
    let routeTitle: string | null = null
    let overrideTitle: string | null = null

    const format = (title?: string | null) => {
        if (title) {
            return `${title} / Windows Up-to-Date`
        }
        return 'Windows Up-to-Date'
    }

    const sync = () => {
        if (typeof document !== 'undefined') {
            document.title = format(overrideTitle ?? routeTitle)
        }
    }

    return {
        clear() {
            overrideTitle = null
            sync()
        },
        set(title?: string | null) {
            overrideTitle = title || null
            sync()
        },
        applyRouteTitle(title?: string | null) {
            routeTitle = title || null
            if (overrideTitle) return
            sync()
        },
        get current() {
            return format(overrideTitle ?? routeTitle)
        },
    }
}

export const TITLE_MANAGER_KEY: InjectionKey<TitleManager> = Symbol('wutd:title')

/** 在组件 setup 中获取当前应用的标题管理器 */
export const useTitleManager = (): TitleManager => {
    const manager = inject(TITLE_MANAGER_KEY)
    if (!manager) {
        throw new Error('[title] TitleManager 尚未注入，请在 createWutdApp 创建的组件树内使用')
    }
    return manager
}
