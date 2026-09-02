import type { RouteLocationNormalizedLoaded } from 'vue-router'
import type { DataEntry, DataEntryMap } from './types'

type EntryLookup = (key: string) => DataEntry | undefined

const param = (value: string | string[] | undefined): string => {
    if (Array.isArray(value)) return value[0] ?? ''
    return value ?? ''
}

const firstEsdValue = (entry: DataEntry): string | undefined => {
    const content = entry.content
    if (!Array.isArray(content)) return undefined
    const first = content[0] as { value?: unknown } | undefined
    return typeof first?.value === 'string' && first.value ? first.value : undefined
}

/**
 * 根据当前路由返回所需数据
 */
export const collectRouteData = (
    route: RouteLocationNormalizedLoaded,
    lookup: EntryLookup
): DataEntryMap => {
    const entries: DataEntryMap = {}

    const take = (key: string): DataEntry => {
        const entry = lookup(key)
        if (!entry) {
            throw new Error(`[data] 路由 ${route.fullPath} 缺少所需数据：${key}`)
        }
        entries[key] = entry
        return entry
    }

    const routeName = typeof route.name === 'string' ? route.name : ''

    switch (routeName) {
        case 'home':
            take('/latestBuilds')
            break
        case 'settings':
            take('/version')
            break
        case 'category':
            take('/category')
            break
        case 'categoryList':
            take(`/category/${param(route.params.platform)}`)
            break
        case 'detail':
            take(`/detail/${param(route.params.platform)}/${param(route.params.build)}`)
            break
        case 'download':
            take('/download')
            break
        case 'downloadEsd': {
            const menu = take('/download/esd')
            const firstValue = firstEsdValue(menu)
            if (firstValue) take(`/download/esd/${firstValue}`)
            break
        }
        case 'featureId': {
            const id = param(route.params.id)
            take('/id')
            take(`/id/${id}`)
            break
        }
        case '404':
            break
        default:
            // 未知/未匹配路由按 404 流程处理
            break
    }

    return entries
}
