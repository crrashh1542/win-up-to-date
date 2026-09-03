/**
 * 搜索索引
 *
 * 索引结构：{ v: '<数据仓库提交 hash>', items: [[build, platform], ...] }
 * 排序前缀命中优先，其次按版本号降序，再按 build / platform 字典序稳定排列
 */

import type { SearchBuildItem } from '@/types/data'

export const SEARCH_LIMIT = 20

export interface SearchIndex {
    v: string
    items: Array<[build: string, platform: string]>
}

interface ParsedBuild {
    nums: number[]
    suffix: string
}

const parseBuild = (build: string): ParsedBuild | null => {
    const match = /^(\d+(?:\.\d+)*)(.*)$/.exec(build)
    if (!match) return null
    return {
        nums: match[1].split('.').map(Number),
        suffix: match[2],
    }
}

/** 版本号降序 */
export const compareBuildDesc = (a: string, b: string): number => {
    const pa = parseBuild(a)
    const pb = parseBuild(b)
    if (pa && pb) {
        const len = Math.max(pa.nums.length, pb.nums.length)
        for (let i = 0; i < len; i++) {
            const na = pa.nums[i] ?? 0
            const nb = pb.nums[i] ?? 0
            if (na !== nb) return nb - na
        }
        if (pa.suffix !== pb.suffix) return pa.suffix < pb.suffix ? -1 : 1
        return 0
    }
    if (pa) return -1
    if (pb) return 1
    return 0
}

/** 解析并校验索引 JSON */
export const parseSearchIndex = (raw: unknown): SearchIndex => {
    if (!raw || typeof raw !== 'object') {
        throw new Error('搜索索引格式无效')
    }
    const record = raw as { v?: unknown; items?: unknown }
    if (!Array.isArray(record.items)) {
        throw new Error('搜索索引缺少 items')
    }
    const items: SearchIndex['items'] = []
    for (const entry of record.items) {
        if (
            Array.isArray(entry) &&
            entry.length >= 2 &&
            typeof entry[0] === 'string' &&
            typeof entry[1] === 'string'
        ) {
            items.push([entry[0], entry[1]])
        }
    }
    return {
        v: typeof record.v === 'string' ? record.v : '',
        items,
    }
}

/** 本地过滤 + 排序 */
export const filterSearchIndex = (
    items: SearchIndex['items'],
    query: string,
    limit: number = SEARCH_LIMIT
): SearchBuildItem[] => {
    const trimmed = query.trim()
    if (!trimmed) return []

    const matched: Array<{ build: string; platform: string; prefix: boolean }> = []
    for (const [build, platform] of items) {
        if (build.includes(trimmed)) {
            matched.push({ build, platform, prefix: build.startsWith(trimmed) })
        }
    }
    if (matched.length === 0) return []

    matched.sort((a, b) => {
        if (a.prefix !== b.prefix) return a.prefix ? -1 : 1
        const byVersion = compareBuildDesc(a.build, b.build)
        if (byVersion !== 0) return byVersion
        if (a.build !== b.build) return a.build < b.build ? -1 : 1
        if (a.platform !== b.platform) return a.platform < b.platform ? -1 : 1
        return 0
    })

    return matched.slice(0, limit).map(({ build, platform }) => ({ build, platform }))
}

let searchIndexPromise: Promise<SearchIndex> | null = null

/** 加载搜索索引 */
export const loadSearchIndex = (url: string = __WUTD_SEARCH_FILE__): Promise<SearchIndex> => {
    if (!searchIndexPromise) {
        searchIndexPromise = fetch(url)
            .then(async (res) => {
                if (!res.ok) throw new Error(`搜索索引加载失败：HTTP ${res.status}`)
                return parseSearchIndex(await res.json())
            })
            .catch((error) => {
                searchIndexPromise = null
                throw error
            })
    }
    return searchIndexPromise
}
