<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted, nextTick } from 'vue'
import { useRouter } from 'vue-router'

import Search24RegularIcon from '@iconify-vue/fluent/search-24-regular'

import Input from './widgets/Input.vue'
import debounce from '@/utils/debounce'
import { useToastStore } from '@/stores/toast'
import { filterSearchIndex, loadSearchIndex } from '@/data/search'
import type { SearchBuildItem } from '@/types/data'

defineOptions({ name: 'PageSearchBox' })

const router = useRouter()
const toast = useToastStore()

const query = ref('')
const results = ref<SearchBuildItem[]>([])
const isOpen = ref(false)
const activeIndex = ref(-1)
const searchRef = ref<HTMLElement>()
const itemRefs = ref<HTMLElement[]>([])

const dropdownStyle = ref<Record<string, string>>({})

const updatePosition = () => {
    if (!searchRef.value) return
    const rect = searchRef.value.getBoundingClientRect()
    dropdownStyle.value = {
        position: 'fixed',
        top: `${rect.bottom + 6}px`,
        left: `${rect.left}px`,
        width: `${rect.width}px`,
    }
}
const isMounted = ref(false)
const preloadSearchIndex = () => {
    // 预加载失败不打扰用户，实际搜索时再提示
    void loadSearchIndex().catch(() => {})
}

let idleHandle: number | null = null
let preloadTimer: ReturnType<typeof setTimeout> | null = null

// 监听页面窗口大小变化和滚动事件，更新下拉框位置
onMounted(() => {
    isMounted.value = true
    updatePosition()
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)
    // 空闲时预加载静态搜索索引
    if (typeof window.requestIdleCallback === 'function') {
        idleHandle = window.requestIdleCallback(() => preloadSearchIndex(), { timeout: 3000 })
    } else {
        preloadTimer = setTimeout(preloadSearchIndex, 1500)
    }
})
onUnmounted(() => {
    window.removeEventListener('resize', updatePosition)
    window.removeEventListener('scroll', updatePosition, true)
    if (idleHandle !== null) window.cancelIdleCallback?.(idleHandle)
    if (preloadTimer) clearTimeout(preloadTimer)
})

// 搜索请求序号
let searchSeq = 0
let loadErrorNotified = false

const doSearch = debounce(async () => {
    const seq = ++searchSeq
    const trimmed = query.value.trim()
    // 如果搜索框为空，则清空结果并关闭下拉框
    if (!trimmed) {
        results.value = []
        activeIndex.value = -1
        isOpen.value = false
        return
    }
    try {
        const index = await loadSearchIndex()
        if (seq !== searchSeq) return
        loadErrorNotified = false
        results.value = filterSearchIndex(index.items, trimmed)
        activeIndex.value = -1
        isOpen.value = results.value.length > 0
    } catch (err) {
        if (seq !== searchSeq) return
        console.log(err)
        results.value = []
        activeIndex.value = -1
        isOpen.value = false
        if (!loadErrorNotified) {
            loadErrorNotified = true
            toast.show({
                title: '搜索失败',
                body: '搜索索引加载失败，请稍后重试',
                intent: 'error',
            })
        }
    }
}, 300)

// 触发搜索
watch(query, () => {
    if (!query.value.trim()) {
        // 立即清理并作废进行中的查询
        searchSeq++
        results.value = []
        activeIndex.value = -1
        isOpen.value = false
        return
    }
    doSearch()
})

const go = (platform: string, build: string) => {
    router.push(`/detail/${platform}/${build}`)
    query.value = ''
    results.value = []
    activeIndex.value = -1
    isOpen.value = false
}

// ---- 键盘事件处理 BEGIN ----
const onEnter = () => {
    if (activeIndex.value >= 0) {
        const item = results.value[activeIndex.value]
        go(item.platform, item.build)
    } else if (results.value.length === 1) {
        go(results.value[0].platform, results.value[0].build)
    } else if (results.value.length > 1) {
        isOpen.value = true
        activeIndex.value = 0
    } else if (query.value.trim()) {
        toast.show({
            title: '未找到',
            body: `没有与 "${query.value}" 匹配的 Build`,
            intent: 'warning',
        })
    }
}
const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
        e.preventDefault()
        if (results.value.length === 0) return
        if (!isOpen.value) isOpen.value = true
        activeIndex.value = Math.min(activeIndex.value + 1, results.value.length - 1)
        scrollToActive()
    } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        if (results.value.length === 0) return
        activeIndex.value = Math.max(activeIndex.value - 1, 0)
        scrollToActive()
    } else if (e.key === 'Escape') {
        isOpen.value = false
        activeIndex.value = -1
    }
}
const scrollToActive = () => {
    nextTick(() => {
        const el = itemRefs.value[activeIndex.value]
        if (!el) return
        el.scrollIntoView({ block: 'nearest' })
    })
}
// ---- 键盘事件处理 END ----

const onFocusOut = (e: FocusEvent) => {
    const related = e.relatedTarget as HTMLElement | null
    if (!related || !related.closest('.build-search-dropdown')) {
        isOpen.value = false
    }
}
const onFocus = () => {
    preloadSearchIndex()
    if (query.value.trim() && results.value.length > 0) {
        isOpen.value = true
    }
}
</script>

<template>
    <div ref="searchRef" class="build-search" @pointerenter="preloadSearchIndex">
        <Input
            v-model="query"
            placeholder="搜索 build ......"
            @keydown.enter.prevent="onEnter"
            @keydown="onKeyDown"
            @focusout="onFocusOut"
            @focus="onFocus"
            :style="{ width: '100%' }"
        >
            <template #contentBefore>
                <Search24RegularIcon width="18" height="18" />
            </template>
        </Input>
        <!-- 避免 hydration 误判 body 子节点 -->
        <Teleport v-if="isMounted" to="body">
            <div v-if="isOpen" class="build-search-dropdown" :style="dropdownStyle">
                <div
                    v-for="(item, index) in results"
                    :key="`${item.platform}/${item.build}`"
                    :ref="
                        (el) => {
                            if (el) itemRefs[index] = el as HTMLElement
                        }
                    "
                    :class="['item', { active: index === activeIndex }]"
                    @mousedown.prevent="go(item.platform, item.build)"
                >
                    <span class="build">{{ item.build }}</span>
                    <span class="platform">{{ item.platform }}</span>
                </div>
            </div>
        </Teleport>
    </div>
</template>

<style lang="less" scoped>
.build-search {
    width: 100%;
}

@media screen and (min-width: @wu-mobile-breakpoint) {
    .build-search {
        width: 25em;
    }
}
</style>

<style lang="less">
// 因为 container 启用了 overflow-y: scroll，z-index 不生效下拉框被遮挡
// 所以 dropdown 需要通过 Teleport 渲染到 body，需使用非 scoped 样式
.build-search-dropdown {
    position: fixed;
    max-height: 320px;
    overflow-y: auto;
    background: #fff;
    border: 1px solid @wu-color-border;
    border-radius: 6px;
    box-shadow: 0 4px 12px #00000014;
    z-index: 9999;

    .item {
        display: flex;
        justify-content: space-between;
        align-items: center;
        padding: 10px 12px;
        cursor: pointer;

        &:hover,
        &.active {
            background: @wu-color-base;
        }

        .build {
            font-weight: 600;
            color: #222;
        }

        .platform {
            font-size: 12px;
            color: #888;
        }
    }
}
</style>
