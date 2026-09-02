/**
 * 构建期数据客户端共享类型
 */

/** 单条接口数据 */
export interface DataEntry<T = unknown> {
    dataType: string
    content: T
}

/** 以接口路径为 key 的数据集合 */
export type DataEntryMap = Record<string, DataEntry>

/** dist/data/wutd.<hash>.json 的结构 */
export interface DataPackage {
    v: number
    version?: { hash: string; date: string }
    entries: DataEntryMap
}

/** window.__WUTD_INITIAL__ 内联到预渲染 HTML 中的初始数据载荷 */
export interface InitialPayload {
    v: number
    path: string
    entries: DataEntryMap
}
