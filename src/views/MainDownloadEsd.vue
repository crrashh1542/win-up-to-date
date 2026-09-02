<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'

import DownloadEsd from '@/components/DownloadEsd.vue'
import Tab from '@/components/widgets/Tab.vue'
import Tablist from '@/components/widgets/Tablist.vue'

import { useDataClient } from '@/data'
import NProgress from '@/utils/progress'
import type { DownloadEsdCategory, DownloadEsdItem } from '@/types/data'

const menuData = reactive({
    data: [] as DownloadEsdCategory[],
    isLoading: true,
})
const pageData = reactive({
    data: [] as DownloadEsdItem[],
    isLoading: true,
})
const selectedValue = ref<string>()
const currentValueName = computed(() => {
    return menuData.data.find((cat) => cat.value === selectedValue.value)?.name
})

const dataClient = useDataClient()
let lastRequestedValue: string | undefined

// data
const fetchData = async (value: string) => {
    lastRequestedValue = value
    const url = `/download/esd/${value}`
    // 首屏预填数据 / 已加载的数据包
    const cached = dataClient.peek<DownloadEsdItem[]>(url)
    if (cached) {
        pageData.data = cached.content
        pageData.isLoading = false
        return
    }
    pageData.isLoading = true
    try {
        const entry = await dataClient.load<DownloadEsdItem[]>(url)
        pageData.data = entry.content
    } catch (error) {
        console.error(error)
    } finally {
        pageData.isLoading = false
    }
}

// 应用 Tab 菜单
const applyMenu = (content: DownloadEsdCategory[]) => {
    menuData.data = content
    menuData.isLoading = false
    if (content.length > 0) {
        const first = content[0].value
        selectedValue.value = first
        void fetchData(first)
    }
}

// 获取 Tab 的目录
const fetchMenu = async () => {
    const cached = dataClient.peek<DownloadEsdCategory[]>('/download/esd')
    if (cached) {
        applyMenu(cached.content)
        return
    }
    menuData.isLoading = true
    NProgress.start()
    try {
        const entry = await dataClient.load<DownloadEsdCategory[]>('/download/esd')
        applyMenu(entry.content)
    } catch (error) {
        console.error(error)
    } finally {
        menuData.isLoading = false
        NProgress.done()
    }
}

fetchMenu()

// 监听 selectedValue 的变化，更新页面数据
watch(selectedValue, (value) => {
    if (value && value !== lastRequestedValue) fetchData(value)
})
</script>

<template>
    <div class="u-banner">下载官方 ESD</div>
    <div class="u-subbanner">{{ currentValueName }}</div>

    <div class="esd" v-if="!menuData.isLoading">
        <Tablist v-model="selectedValue">
            <Tab v-for="cat in menuData.data" :value="cat.value" :key="cat.value">
                {{ cat.name }}
            </Tab>
        </Tablist>

        <DownloadEsd v-if="!pageData.isLoading" :esd="pageData.data" />
    </div>
</template>

<style lang="less" scoped>
.esd {
    :deep(.tablist) {
        margin-bottom: 6px;
    }
}
</style>
