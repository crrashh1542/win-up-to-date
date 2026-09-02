/**
 * 此 util 用于初始化详情页面数据
 */

import type { TitleManager } from './title'
import type { CategoryContent, DetailContent, NavItem, NavData, PageData } from '@/types'

type NavMapper<T> = (ref: T) => NavItem

// 构建导航数据
const buildNav = <T>(
    nav: { previous?: T; next?: T },
    type: NavData['type'], // detail | categoryList
    mapFn: NavMapper<T> // 映射函数
): NavData => {
    const result: NavData = { type }
    // 映射上一页和下一页数据
    if (nav.previous) result.prev = mapFn(nav.previous)
    if (nav.next) result.next = mapFn(nav.next)
    return result
}

export default (
    respOrigin: { dataType: string; content: unknown },
    data: PageData,
    titleManager: TitleManager
) => {
    const { dataType, content } = respOrigin

    if (dataType === 'detail') {
        const detail = content as DetailContent
        // 1. 重置数据
        data.data = detail
        // 2. 关闭加载动画
        data.isLoading = false
        // 3. 设置导航栏和标题
        data.nav = buildNav(detail.nav, 'detail', (ref) => ({
            platform: ref.category,
            build: ref.build,
            route: `/detail/${ref.category}/${ref.build}`,
        }))
        titleManager.set(detail.build.number)
    } else {
        const category = content as CategoryContent
        data.data = category
        data.isLoading = false
        data.nav = buildNav(category.nav, 'categoryList', (ref) => ({
            platform: ref.name,
            path: ref.path,
            route: `/category/${ref.path}`,
        }))
        titleManager.set(category.name)
    }
}
