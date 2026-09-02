import { ref } from 'vue'
import { defineStore } from 'pinia'
import { useDataClient } from '@/data'
import NProgress from '@/utils/progress'
import type { Category, DataVersion } from '@/types'

export const useBuildsStore = defineStore('builds', () => {
    const dataClient = useDataClient()
    const list = ref<Category[]>([])
    const isLoading = ref(true)
    const dataVersion = ref<DataVersion | null>(null)

    // 首屏或已加载静态数据包时同步命中缓存，避免先渲染 loading
    const cachedBuilds = dataClient.peek<Category[]>('/latestBuilds')
    if (cachedBuilds) {
        list.value = cachedBuilds.content
        isLoading.value = false
    }
    const cachedVersion = dataClient.peek<DataVersion>('/version')
    if (cachedVersion) {
        dataVersion.value = cachedVersion.content
    }

    async function fetchBuilds() {
        if (list.value.length > 0) {
            isLoading.value = false
            return
        }
        NProgress.start()
        try {
            const entry = await dataClient.load<Category[]>('/latestBuilds')
            list.value = entry.content
        } catch (error) {
            console.error(error)
        } finally {
            isLoading.value = false
            NProgress.done()
        }
    }

    async function fetchDataVersion() {
        if (dataVersion.value) return
        NProgress.start()
        try {
            const entry = await dataClient.load<DataVersion>('/version')
            dataVersion.value = entry.content
        } catch (error) {
            console.error(error)
        } finally {
            NProgress.done()
        }
    }

    return { list, isLoading, dataVersion, fetchBuilds, fetchDataVersion }
})
