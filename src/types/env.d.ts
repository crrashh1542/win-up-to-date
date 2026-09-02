/// <reference types="vite/client" />

declare module '*.svg' {
    const src: string
    export default src
}

interface ImportMetaEnv {
    readonly VITE_API_URL: string
}

interface ImportMeta {
    readonly env: ImportMetaEnv
}

// vite 注入静态数据包与搜索索引的 URL
declare const __WUTD_DATA_FILE__: string
declare const __WUTD_SEARCH_FILE__: string

interface Window {
    /** 预渲染 HTML 内联的当前路由初始数据 */
    __WUTD_INITIAL__?: import('./data/types').InitialPayload
}
