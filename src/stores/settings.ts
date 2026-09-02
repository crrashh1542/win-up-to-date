import { ref, watch } from 'vue'
import { defineStore } from 'pinia'
import type { Settings } from '@/types'

const STORAGE_KEY = 'settings'

const defaultSettings = (): Settings => ({
    // 全局设置
    isDarkMode: false, // 深色模式
    // 主页设置
    isShowFlight: true, // 显示开发周期及代号
    isShowBranch: true, // 显示分支
    isShowDate: true, // 显示发布日期
    // 下载设置
    isEsdHttps: false, // ESD 下载启用 HTTPS
})

/**
 * 设置状态
 *
 * - SSR 与客户端首屏统一使用默认值渲染
 * - 客户端 mount 完成后调用 restoreSettings() 恢复本地设置
 * - 之后任意变更自动写回 localStorage
 */
export const useSettingsStore = defineStore('settings', () => {
    const settings = ref<Settings>(defaultSettings())
    let restored = false

    function restoreSettings() {
        if (restored || typeof window === 'undefined') return
        restored = true
        try {
            const raw = window.localStorage.getItem(STORAGE_KEY)
            if (!raw) return
            const parsed = JSON.parse(raw) as unknown
            if (!parsed || typeof parsed !== 'object') return
            const container = parsed as { settings?: unknown }
            const saved = (
                container.settings && typeof container.settings === 'object'
                    ? container.settings
                    : parsed
            ) as Record<string, unknown>
            for (const key of Object.keys(settings.value) as (keyof Settings)[]) {
                const value = saved[key]
                if (typeof value === 'boolean') settings.value[key] = value
            }
        } catch {
            // localStorage 不可用或内容损坏时保持默认设置
        }
    }

    function persistSettings() {
        if (typeof window === 'undefined') return
        try {
            window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ settings: settings.value }))
        } catch {
            // 忽略隐私模式/配额导致的写入失败
        }
    }

    watch(settings, persistSettings, { deep: true })

    return { settings, restoreSettings }
})
