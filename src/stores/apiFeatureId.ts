import { ref } from 'vue'
import { defineStore } from 'pinia'
import { useDataClient } from '@/data'
import NProgress from '@/utils/progress'
import type { FeatureIdCategory, FeatureIdContent } from '@/types'

export const useFeatureIdStore = defineStore('featureId', () => {
    const dataClient = useDataClient()

    // 菜单（分类列表）
    const menu = ref<FeatureIdCategory[]>([])
    const isMenuLoading = ref(true)
    const selectedCategory = ref<string>()

    // 各分类的页面数据缓存
    const pages = ref<Record<string, FeatureIdContent>>({})
    const isPageLoading = ref(false)

    // 首屏同步命中预填菜单数据
    const cachedMenu = dataClient.peek<FeatureIdCategory[]>('/id')
    if (cachedMenu) {
        menu.value = cachedMenu.content
        isMenuLoading.value = false
    }

    const pickCategory = (routeId?: string): string | undefined => {
        if (routeId && menu.value.some((cat) => cat.id === routeId)) {
            return routeId
        }
        return selectedCategory.value ?? menu.value[0]?.id
    }

    async function fetchMenu(routeId?: string) {
        if (menu.value.length > 0) {
            isMenuLoading.value = false
            // 菜单已加载时仍需根据当前路由确定选中项
            const next = pickCategory(routeId)
            if (next) selectedCategory.value = next
            return
        }
        isMenuLoading.value = true
        NProgress.start()
        try {
            const entry = await dataClient.load<FeatureIdCategory[]>('/id')
            menu.value = entry.content
            // 优先选中路由对应的分类，否则默认第一个
            const next = pickCategory(routeId)
            if (next) selectedCategory.value = next
        } catch (error) {
            console.error(error)
        } finally {
            isMenuLoading.value = false
            NProgress.done()
        }
    }

    async function fetchData(category: string) {
        if (pages.value[category]) return
        const url = `/id/${category}`
        const cached = dataClient.peek<FeatureIdContent>(url)
        if (cached) {
            pages.value[category] = cached.content
            return
        }
        isPageLoading.value = true
        NProgress.start()
        try {
            const entry = await dataClient.load<FeatureIdContent>(url)
            pages.value[category] = entry.content
        } catch (error) {
            console.error(error)
        } finally {
            isPageLoading.value = false
            NProgress.done()
        }
    }

    return {
        menu,
        isMenuLoading,
        selectedCategory,
        pages,
        isPageLoading,
        fetchMenu,
        fetchData,
    }
})
