'use strict'

import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'vite'
import { loadDataset, writeDatasetArtifacts, repoRoot } from './lib/dataset.mjs'
import { prerenderSite, verifyOutputFiles } from './lib/prerender.mjs'

const isCI = process.argv.slice(2).includes('--ci')
process.env.WU_ENV_CI = isCI ? 'true' : 'false'

const distDir = path.join(repoRoot, 'dist')
const ssrOutDir = path.join(repoRoot, '.ssr-dist')
const edgeoneConfigPath = path.join(repoRoot, 'edgeone.json')

const elapsed = (start) => `${((performance.now() - start) / 1000).toFixed(2)}s`

let ssrBuilt = false

try {
    // 1. 构建期数据
    const dataset = loadDataset()
    process.env.WUTD_DATA_FILE = `/data/${dataset.dataFile}`
    process.env.WUTD_SEARCH_FILE = `/data/${dataset.searchFile}`

    // 2. 客户端构建
    const tClient = performance.now()
    await build()
    console.log(`[build] 客户端构建完成（${elapsed(tClient)}）`)

    // 3. 写出数据包与搜索索引
    const written = writeDatasetArtifacts(dataset, distDir)
    console.log(
        `[build] 数据包 ${written.dataFile}（${(written.dataBytes / 1024).toFixed(1)} KB）、` +
            `搜索索引 ${written.searchFile}（${(written.searchBytes / 1024).toFixed(1)} KB）已写入 ${written.dataDir}`
    )

    // 4. SSR 构建
    const tSsr = performance.now()
    await build({
        logLevel: 'warn',
        build: {
            ssr: path.join(repoRoot, 'src/entry-server.ts'),
            outDir: ssrOutDir,
            emptyOutDir: true,
        },
    })
    ssrBuilt = true
    const ssrEntry = path.join(ssrOutDir, 'entry-server.js')
    if (!fs.existsSync(ssrEntry)) {
        throw new Error(`[build] SSR 产物缺少入口：${ssrEntry}`)
    }
    console.log(`[build] SSR 构建完成（${elapsed(tSsr)}）`)

    // 5. 逐路由预渲染写 HTML
    const { render, serializeInitialPayload } = await import(pathToFileURL(ssrEntry).href)
    if (typeof render !== 'function' || typeof serializeInitialPayload !== 'function') {
        throw new Error('[build] SSR 入口未导出 render / serializeInitialPayload')
    }
    const templatePath = path.join(distDir, 'index.html')
    const template = fs.readFileSync(templatePath, 'utf8')
    const stats = await prerenderSite({
        dataset,
        template,
        render,
        serializeInitialPayload,
        distDir,
    })
    for (const warning of [...dataset.warnings, ...stats.warnings]) {
        console.warn('[build][WARN] ' + warning)
    }
    console.log(
        `[build] 预渲染完成：${stats.routeCount} 条路由 -> ${stats.htmlCount} 个 HTML 文件，` +
            `耗时 ${(stats.durationMs / 1000).toFixed(2)}s，单页 ${(stats.minBytes / 1024).toFixed(1)}–${(stats.maxBytes / 1024).toFixed(1)} KB`
    )

    // 6. 自检
    const missing = verifyOutputFiles(dataset, distDir)
    if (missing.length > 0) {
        throw new Error(`[build] 以下路由缺少预渲染 HTML：\n  ${missing.join('\n  ')}`)
    }

    // 7. 复制 EdgeOne 配置
    if (!fs.existsSync(edgeoneConfigPath)) {
        throw new Error(`[build] 缺少 EdgeOne 配置文件：${edgeoneConfigPath}`)
    }
    fs.copyFileSync(edgeoneConfigPath, path.join(distDir, 'edgeone.json'))

    // 8. 清理 SSR 临时产物
    fs.rmSync(ssrOutDir, { recursive: true, force: true })

    // 9. 产物统计
    let fileCount = 0
    let totalBytes = 0
    const walk = (dir) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name)
            if (entry.isDirectory()) walk(full)
            else {
                fileCount++
                totalBytes += fs.statSync(full).size
            }
        }
    }
    walk(distDir)
    console.log(
        `[build] 产物就绪：dist/ 共 ${fileCount} 个文件，${(totalBytes / 1024 / 1024).toFixed(2)} MB`
    )
} catch (err) {
    console.error('[build] 构建失败，详情请参阅：\n' + (err?.stack || err))
    if (ssrBuilt) {
        console.error(`[build] 保留 SSR 临时产物以便排查：${ssrOutDir}`)
    }
    process.exit(1)
}
