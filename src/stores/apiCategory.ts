import { ref } from 'vue'
import { defineStore } from 'pinia'
import { useDataClient } from '@/data'
import NProgress from '@/utils/progress'
import type { MainCategory } from '@/types'

export const useCategoryStore = defineStore('category', () => {
    const dataClient = useDataClient()
    const list = ref<MainCategory[]>([])
    const isLoading = ref(true)
    const selectedCategory = ref<string>()

    // 首屏同步命中预填数据
    const cached = dataClient.peek<MainCategory[]>('/category')
    if (cached) {
        list.value = cached.content
        isLoading.value = false
        if (list.value.length > 0) {
            selectedCategory.value = list.value[0].id
        }
    }

    async function fetchCategories() {
        if (list.value.length > 0) {
            isLoading.value = false
            // 默认选中第一个分类
            if (!selectedCategory.value) {
                selectedCategory.value = list.value[0].id
            }
            return
        }
        NProgress.start()
        try {
            const entry = await dataClient.load<MainCategory[]>('/category')
            list.value = entry.content
            // 默认选中第一个分类
            if (list.value.length > 0 && !selectedCategory.value) {
                selectedCategory.value = list.value[0].id
            }
        } catch (error) {
            console.error(error)
        } finally {
            isLoading.value = false
            NProgress.done()
        }
    }

    return { list, isLoading, selectedCategory, fetchCategories }
})
