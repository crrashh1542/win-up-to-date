import { getCurrentInstance, inject, type InjectionKey } from 'vue'
import { getActivePinia, type Pinia } from 'pinia'
import type { DataClient } from './client'

export const DATA_CLIENT_KEY: InjectionKey<DataClient> = Symbol('wutd:data')

/**
 * 每个 Pinia 实例对应的数据客户端
 */
const dataClients = new WeakMap<Pinia, DataClient>()

export const bindDataClient = (pinia: Pinia, client: DataClient): void => {
    dataClients.set(pinia, client)
}

/** 在组件 setup / Pinia setup store 中获取当前应用的数据客户端 */
export const useDataClient = (): DataClient => {
    // 组件 setup
    if (getCurrentInstance()) {
        const injected = inject(DATA_CLIENT_KEY, null)
        if (injected) return injected
    }
    // 通过当前激活的 Pinia 实例取得绑定客户端
    const pinia = getActivePinia()
    const bound = pinia ? dataClients.get(pinia) : undefined
    if (bound) return bound

    throw new Error('[data] DataClient 尚未注入，请在 createWutdApp 创建的组件树内使用')
}
