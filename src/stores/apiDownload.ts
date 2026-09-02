import { ref } from 'vue'
import { defineStore } from 'pinia'
import { useDataClient } from '@/data'
import NProgress from '@/utils/progress'
import type { DownloadContent } from '@/types'

export const useDownloadStore = defineStore('download', () => {
    const dataClient = useDataClient()
    const download = ref<DownloadContent | null>(null)
    const isError = ref(false)

    // 首屏同步命中预填数据
    const cached = dataClient.peek<DownloadContent>('/download')
    if (cached) {
        download.value = cached.content
    }

    async function fetchDownload() {
        if (download.value) return
        NProgress.start()
        try {
            const entry = await dataClient.load<DownloadContent>('/download')
            download.value = entry.content
        } catch {
            isError.value = true
        } finally {
            NProgress.done()
        }
    }

    return { download, isError, fetchDownload }
})
