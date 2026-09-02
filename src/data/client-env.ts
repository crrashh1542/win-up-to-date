/**
 * 浏览器端 data client factory
 * 根据运行环境选择数据来源
 */

import { DataClient, DataLoadError, DataNotFoundError } from './client'
import type { DataEntry, DataEntryMap, DataPackage } from './types'
import type { PackageLoader, RemoteFetcher } from './client'

/** 开发模式通过 Vite 代理请求服务端 */
export const createDevRemoteFetcher = (baseUrl: string): RemoteFetcher => {
    const base = baseUrl.replace(/\/+$/, '')
    return async (url: string): Promise<DataEntry> => {
        let res: Response
        try {
            res = await fetch(`${base}${url}`)
        } catch (error) {
            throw new DataLoadError(url, error)
        }
        if (res.status === 404) throw new DataNotFoundError(url)
        if (!res.ok) throw new DataLoadError(url)

        let payload: { dataType?: unknown; content?: unknown }
        try {
            payload = (await res.json()) as { dataType?: unknown; content?: unknown }
        } catch (error) {
            throw new DataLoadError(url, error)
        }
        if (!payload || typeof payload.dataType !== 'string') {
            throw new DataLoadError(url)
        }
        return { dataType: payload.dataType, content: payload.content }
    }
}

/** 生产模式拉取完整静态数据包 */
export const createStaticPackageLoader = (dataFile: string): PackageLoader => {
    let pending: Promise<DataEntryMap> | null = null
    return () => {
        if (!pending) {
            pending = (async () => {
                let res: Response
                try {
                    res = await fetch(dataFile)
                } catch (error) {
                    throw new DataLoadError(dataFile, error)
                }
                if (!res.ok) throw new DataLoadError(dataFile)

                let pkg: DataPackage
                try {
                    pkg = (await res.json()) as DataPackage
                } catch (error) {
                    throw new DataLoadError(dataFile, error)
                }
                if (
                    !pkg ||
                    typeof pkg !== 'object' ||
                    !pkg.entries ||
                    typeof pkg.entries !== 'object'
                ) {
                    throw new DataLoadError(dataFile)
                }
                return pkg.entries
            })().catch((error) => {
                pending = null
                throw error
            })
        }
        return pending
    }
}

export interface CreateClientDataOptions {
    /** 预渲染内联初始数据 */
    initialEntries?: DataEntryMap
    /** 覆盖开发模式接口 base，默认 VITE_API_URL */
    devApiBase?: string
    /** 覆盖生产模式数据包地址，默认 __WUTD_DATA_FILE__ */
    dataFile?: string
}

export const createClientData = (options: CreateClientDataOptions = {}): DataClient => {
    if (import.meta.env.DEV) {
        return new DataClient({
            entries: options.initialEntries,
            remote: createDevRemoteFetcher(
                options.devApiBase ?? import.meta.env.VITE_API_URL ?? '/v2'
            ),
        })
    }
    return new DataClient({
        entries: options.initialEntries,
        loadPackage: createStaticPackageLoader(options.dataFile ?? __WUTD_DATA_FILE__),
    })
}
