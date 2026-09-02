/**
 * 数据客户端
 * 统一封装 SSR/预渲染、生产静态站、开发模式 3 种数据来源
 */

import type { DataEntry, DataEntryMap } from './types'

/** 请求的数据不存在 */
export class DataNotFoundError extends Error {
    readonly url: string
    constructor(url: string) {
        super(`[data] 数据不存在：${url}`)
        this.name = 'DataNotFoundError'
        this.url = url
    }
}

/** 数据加载失败 */
export class DataLoadError extends Error {
    readonly url: string
    constructor(url: string, cause?: unknown) {
        super(`[data] 数据加载失败：${url}${cause instanceof Error ? `（${cause.message}）` : ''}`)
        this.name = 'DataLoadError'
        this.url = url
        this.cause = cause
    }
}

export type RemoteFetcher = (url: string) => Promise<DataEntry>
export type PackageLoader = () => Promise<DataEntryMap>

export interface DataClientOptions {
    /** 初始数据 */
    entries?: DataEntryMap
    /** 开发模式按路径请求接口 */
    remote?: RemoteFetcher
    /** 生产模式拉取完整静态数据包 */
    loadPackage?: PackageLoader
}

export class DataClient {
    private readonly cache = new Map<string, DataEntry>()
    private readonly pending = new Map<string, Promise<DataEntry>>()
    private readonly remote?: RemoteFetcher
    private readonly loadPackage?: PackageLoader
    private packagePromise: Promise<DataEntryMap> | null = null

    constructor(options: DataClientOptions = {}) {
        this.remote = options.remote
        this.loadPackage = options.loadPackage
        if (options.entries) this.hydrate(options.entries)
    }

    /** 批量写入缓存 */
    hydrate(entries: DataEntryMap): void {
        for (const [url, entry] of Object.entries(entries)) {
            if (!this.cache.has(url)) this.cache.set(url, entry)
        }
    }

    /** 同步查询缓存 */
    peek<T = unknown>(url: string): DataEntry<T> | undefined {
        return this.cache.get(url) as DataEntry<T> | undefined
    }

    has(url: string): boolean {
        return this.cache.has(url)
    }

    /** 异步加载 */
    load<T = unknown>(url: string): Promise<DataEntry<T>> {
        const hit = this.peek<T>(url)
        if (hit) return Promise.resolve(hit)
        const inflight = this.pending.get(url)
        if (inflight) return inflight as Promise<DataEntry<T>>

        const promise = this.resolve(url)
            .then((entry) => {
                this.cache.set(url, entry)
                return entry
            })
            .finally(() => {
                this.pending.delete(url)
            })
        this.pending.set(url, promise)
        return promise as Promise<DataEntry<T>>
    }

    /** 预加载完整数据包【仅生产】 */
    preload(): Promise<void> {
        if (!this.loadPackage) return Promise.resolve()
        return this.ensurePackage().then(() => undefined)
    }

    private ensurePackage(): Promise<DataEntryMap> {
        if (!this.packagePromise) {
            this.packagePromise = this.loadPackage!()
                .then((entries) => {
                    this.hydrate(entries)
                    return entries
                })
                .catch((error) => {
                    this.packagePromise = null
                    throw error
                })
        }
        return this.packagePromise
    }

    private async resolve(url: string): Promise<DataEntry> {
        if (this.loadPackage) {
            await this.ensurePackage()
            const entry = this.cache.get(url)
            if (!entry) throw new DataNotFoundError(url)
            return entry
        }
        if (this.remote) {
            return this.remote(url)
        }
        throw new DataNotFoundError(url)
    }
}
