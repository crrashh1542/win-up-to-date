/**
 * 预渲染工具
 */

import fs from 'node:fs'
import path from 'node:path'

const TITLE_TAG = /<title>[\s\S]*?<\/title>/
const APP_MARKER = '<div id="app"></div>'

const escapeHtml = (value) =>
    String(value)
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;')

/**
 * 校验模板并生成单页 HTML
 * @param {string} template 客户端构建产出的 dist/index.html 模板
 * @param {{ html: string, title: string, initial: unknown }} page
 * @param {(payload: unknown) => string} serializeInitialPayload
 */
export const buildPageHtml = (template, page, serializeInitialPayload) => {
    if (!TITLE_TAG.test(template)) {
        throw new Error('[prerender] 模板缺少 <title> 标签')
    }
    if (!template.includes(APP_MARKER)) {
        throw new Error(`[prerender] 模板缺少 ${APP_MARKER}`)
    }

    const payload = serializeInitialPayload(page.initial)
    const injected = `<div id="app">${page.html}</div>
<script>window.__WUTD_INITIAL__=${payload}</script>`

    return template
        .replace(TITLE_TAG, () => `<title>${escapeHtml(page.title)}</title>`)
        .replace(APP_MARKER, () => injected)
}

/** 路由路径 -> 需要写出的相对文件列表 */
export const resolveOutputFiles = (routePath) => {
    if (routePath === '/') return ['index.html']
    if (routePath === '/404') return ['404.html', '404/index.html']
    if (!routePath.startsWith('/')) {
        throw new Error(`[prerender] 非法路由路径：${routePath}`)
    }
    const segments = routePath.slice(1).split('/')
    if (segments.some((seg) => !seg || seg === '.' || seg === '..' || seg.includes('\\'))) {
        throw new Error(`[prerender] 非法路由路径：${routePath}`)
    }
    return [path.join(...segments, 'index.html')]
}

/**
 * 遍历路由清单并写出全部静态 HTML
 * @param {{
 *   dataset: { routes: Array<{ path: string, kind: string }>, entries: Record<string, unknown> },
 *   template: string,
 *   render: (url: string, options: { entries: Record<string, unknown> }) => Promise<{ html: string, title: string, initial: unknown, path: string }>,
 *   serializeInitialPayload: (payload: unknown) => string,
 *   distDir: string,
 * }} options
 */
export const prerenderSite = async ({ dataset, template, render, serializeInitialPayload, distDir }) => {
    const started = performance.now()
    const writtenFiles = []
    const warnings = []

    for (const route of dataset.routes) {
        const result = await render(route.path, { entries: dataset.entries })
        if (result.path !== route.path) {
            warnings.push(`路由 ${route.path} 渲染后路径变为 ${result.path}`)
        }
        const html = buildPageHtml(template, result, serializeInitialPayload)
        for (const relative of resolveOutputFiles(route.path)) {
            const target = path.join(distDir, relative)
            fs.mkdirSync(path.dirname(target), { recursive: true })
            fs.writeFileSync(target, html)
            writtenFiles.push({ route: route.path, kind: route.kind, relative, bytes: Buffer.byteLength(html) })
        }
    }

    return {
        routeCount: dataset.routes.length,
        htmlCount: writtenFiles.length,
        durationMs: performance.now() - started,
        minBytes: Math.min(...writtenFiles.map((f) => f.bytes)),
        maxBytes: Math.max(...writtenFiles.map((f) => f.bytes)),
        pages: writtenFiles,
        warnings,
    }
}

/** 构建后自检 */
export const verifyOutputFiles = (dataset, distDir) => {
    const missing = []
    for (const route of dataset.routes) {
        for (const relative of resolveOutputFiles(route.path)) {
            if (!fs.existsSync(path.join(distDir, relative))) {
                missing.push(`${route.path} -> ${relative}`)
            }
        }
    }
    return missing
}
