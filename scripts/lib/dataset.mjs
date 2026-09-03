/**
 * 构建期数据层
 */

import crypto from 'node:crypto'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
export const repoRoot = path.resolve(__dirname, '../..')

const API_VERSION = 2

const REQUIRED_FILES = [
    'index/latest-builds.json',
    'index/category.json',
    'index/viveid.json',
    'index/download.json',
    'index/download-esd.json',
]

export const resolveDataRoot = (dataRoot) => {
    const fromEnv = process.env.WUTD_DATA_DIR?.trim()
    return path.resolve(dataRoot || fromEnv || path.join(repoRoot, 'server/data'))
}

const readJsonFile = (filePath, label) => {
    let raw
    try {
        raw = fs.readFileSync(filePath, 'utf-8')
    } catch (err) {
        throw new Error(`[dataset] 无法读取 ${label || filePath}：${err.message}`, { cause: err })
    }
    try {
        return JSON.parse(raw)
    } catch (err) {
        throw new Error(`[dataset] 解析 JSON 失败 ${label || filePath}：${err.message}`, { cause: err })
    }
}

const listJsonNames = (dir) => {
    if (!fs.existsSync(dir)) return []
    return fs
        .readdirSync(dir, { withFileTypes: true })
        .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
        .map((entry) => entry.name.slice(0, -'.json'.length))
        .sort()
}

const listPlatformDirs = (dir) => {
    if (!fs.existsSync(dir)) return []
    return fs
        .readdirSync(dir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort()
}

/** 读取数据仓库版本 */
export const readDataVersion = (dataRoot) => {
    try {
        const out = execFileSync(
            'git',
            ['-C', dataRoot, 'log', '-1', '--format=%h%n%cs'],
            { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000 }
        ).trim()
        const [hash, date] = out.split(/\r?\n/)
        if (hash && date) return { hash, date, source: 'git' }
    } catch {
        // ignore，回退 version.json
    }
    const fallbackPath = path.join(dataRoot, 'version.json')
    if (!fs.existsSync(fallbackPath)) {
        throw new Error(
            `[dataset] 无法通过 git 读取数据版本，且缺少 version.json（数据目录：${dataRoot}）`
        )
    }
    const v = readJsonFile(fallbackPath, 'version.json')
    return {
        hash: v.hash ?? 'unknown',
        date: v.date ?? 'unknown',
        source: 'version.json',
    }
}

const parseBuild = (build) => {
    const match = /^(\d+(?:\.\d+)*)(.*)$/.exec(build)
    if (!match) return null
    return { nums: match[1].split('.').map(Number), suffix: match[2] }
}

/** 版本号降序 */
const compareBuildDesc = (a, b) => {
    const pa = parseBuild(a)
    const pb = parseBuild(b)
    if (pa && pb) {
        const len = Math.max(pa.nums.length, pb.nums.length)
        for (let i = 0; i < len; i++) {
            const na = pa.nums[i] ?? 0
            const nb = pb.nums[i] ?? 0
            if (na !== nb) return nb - na
        }
        if (pa.suffix !== pb.suffix) return pa.suffix < pb.suffix ? -1 : 1
        return 0
    }
    if (pa) return -1
    if (pb) return 1
    return 0
}

/** 搜索索引 */
const buildSearchItems = (detailDir) => {
    const items = []
    for (const platform of listPlatformDirs(detailDir)) {
        const platformDir = path.join(detailDir, platform)
        for (const build of listJsonNames(platformDir)) {
            items.push([build, platform])
        }
    }
    items.sort((a, b) => {
        const byVersion = compareBuildDesc(a[0], b[0])
        if (byVersion !== 0) return byVersion
        if (a[0] !== b[0]) return a[0] < b[0] ? -1 : 1
        if (a[1] !== b[1]) return a[1] < b[1] ? -1 : 1
        return 0
    })
    return items
}

/** 主下载页 */
const buildDownloadEntry = (dataRoot) => {
    const base = readJsonFile(path.join(dataRoot, 'index/download.json'), 'index/download.json')
    const downloadDir = path.join(dataRoot, 'download')
    const names = fs
        .readdirSync(downloadDir)
        .filter((name) => name.endsWith('.json'))
        .sort()
        .reverse()
    // 取最新的 Win11 前 3 个 / Win10 第 1 个文件，合并前 2 项 esd
    const targets = [
        ...names.filter((name) => name.startsWith('Win11-')).slice(0, 3),
        ...names.filter((name) => name.startsWith('Win10-')).slice(0, 1),
    ]
    const esd = []
    for (const name of targets) {
        const arr = readJsonFile(path.join(downloadDir, name), `download/${name}`)
        if (Array.isArray(arr)) esd.push(...arr.slice(0, 2))
    }
    return { ...base, esd }
}

/**
 * 加载数据仓库快照，生成路由清单、数据包与搜索索引
 * @param {{ dataRoot?: string }} [options]
 */
export const loadDataset = (options = {}) => {
    const dataRoot = resolveDataRoot(options.dataRoot)
    const warnings = []

    // 1. 必需文件校验
    for (const rel of REQUIRED_FILES) {
        const full = path.join(dataRoot, rel)
        if (!fs.existsSync(full)) {
            throw new Error(`[dataset] 缺少必需数据文件：${rel}（数据目录：${dataRoot}）`)
        }
    }
    for (const rel of REQUIRED_FILES) {
        readJsonFile(path.join(dataRoot, rel), rel)
    }

    const version = readDataVersion(dataRoot)
    const entries = Object.create(null)
    const routes = []
    const pushRoute = (route) => routes.push(route)

    const putEntry = (url, dataType, content) => {
        entries[url] = { dataType, content }
    }

    // 2. 基础数据接口
    putEntry('/latestBuilds', 'latest', readJsonFile(path.join(dataRoot, 'index/latest-builds.json')))
    putEntry('/version', 'dataVersion', { hash: version.hash, date: version.date })
    putEntry('/category', 'categoryList', readJsonFile(path.join(dataRoot, 'index/category.json')))
    putEntry('/id', 'idList', readJsonFile(path.join(dataRoot, 'index/viveid.json')))
    putEntry('/download', 'download', buildDownloadEntry(dataRoot))
    putEntry(
        '/download/esd',
        'downloadEsdList',
        readJsonFile(path.join(dataRoot, 'index/download-esd.json'))
    )

    // 3. 下载 ESD 子项
    const esdValues = listJsonNames(path.join(dataRoot, 'download'))
    for (const value of esdValues) {
        const content = readJsonFile(path.join(dataRoot, 'download', `${value}.json`), `download/${value}.json`)
        putEntry(`/download/esd/${value}`, 'downloadEsd', content)
    }

    // 4. 分类页面与接口
    const categoryDir = path.join(dataRoot, 'category')
    const categoryNames = []
    for (const name of listJsonNames(categoryDir)) {
        const file = path.join(categoryDir, `${name}.json`)
        const raw = fs.readFileSync(file, 'utf-8')
        if (!raw.trim()) {
            // 空文件跳过
            warnings.push(`跳过空分类文件 category/${name}.json`)
            continue
        }
        let content
        try {
            content = JSON.parse(raw)
        } catch (err) {
            warnings.push(`跳过无法解析的分类文件 category/${name}.json：${err.message}`)
            continue
        }
        categoryNames.push(name)
        putEntry(`/category/${name}`, 'category', content)
        pushRoute({ path: `/category/${name}`, kind: 'category', params: { platform: name } })
    }

    // 5. 详情页面与接口
    const detailDir = path.join(dataRoot, 'detail')
    const platforms = listPlatformDirs(detailDir)
    let detailCount = 0
    for (const platform of platforms) {
        for (const build of listJsonNames(path.join(detailDir, platform))) {
            const rel = `detail/${platform}/${build}.json`
            const content = readJsonFile(path.join(detailDir, platform, `${build}.json`), rel)
            putEntry(`/detail/${platform}/${build}`, 'detail', content)
            pushRoute({
                path: `/detail/${platform}/${build}`,
                kind: 'detail',
                params: { platform, build },
            })
            detailCount++
        }
    }

    // 6. feature-id 页面与接口
    const viveidDir = path.join(dataRoot, 'viveid')
    const featureIds = listJsonNames(viveidDir)
    for (const id of featureIds) {
        const content = readJsonFile(path.join(viveidDir, `${id}.json`), `viveid/${id}.json`)
        putEntry(`/id/${id}`, 'id', content)
        pushRoute({ path: `/feature-id/${id}`, kind: 'featureId', params: { id } })
    }

    // 7. 静态页面路由
    pushRoute({ path: '/', kind: 'home' })
    pushRoute({ path: '/category', kind: 'categoryIndex' })
    pushRoute({ path: '/download', kind: 'download' })
    pushRoute({ path: '/download/esd', kind: 'downloadEsd' })
    pushRoute({ path: '/settings', kind: 'settings' })
    pushRoute({ path: '/404', kind: 'notFound' })

    // 8. 搜索索引
    const searchItems = buildSearchItems(detailDir)

    const dataPackage = {
        v: API_VERSION,
        version: { hash: version.hash, date: version.date },
        entries,
    }
    const searchPackage = {
        v: version.hash,
        items: searchItems,
    }

    const dataJson = JSON.stringify(dataPackage)
    const searchJson = JSON.stringify(searchPackage)
    const contentHash = (text) => crypto.createHash('sha256').update(text).digest('hex').slice(0, 8)
    const dataFile = `wutd.${version.hash}-${contentHash(dataJson)}.json`
    const searchFile = `search.${version.hash}-${contentHash(searchJson)}.json`

    return {
        dataRoot,
        version,
        apiVersion: API_VERSION,
        entries,
        routes,
        searchItems,
        dataPackage,
        searchPackage,
        dataJson,
        searchJson,
        dataFile,
        searchFile,
        warnings,
        counts: {
            routes: routes.length,
            staticRoutes: 6,
            categories: categoryNames.length,
            details: detailCount,
            featureIds: featureIds.length,
            esdValues: esdValues.length,
            entries: Object.keys(entries).length,
            searchItems: searchItems.length,
        },
    }
}

/** 写出数据包与搜索索引，并清理同名旧产物 */
export const writeDatasetArtifacts = (dataset, outDir = path.join(repoRoot, 'dist')) => {
    const dataDir = path.join(outDir, 'data')
    fs.mkdirSync(dataDir, { recursive: true })
    for (const name of fs.readdirSync(dataDir)) {
        if (/^(wutd|search)\..*\.json$/.test(name)) {
            fs.rmSync(path.join(dataDir, name))
        }
    }
    const dataPath = path.join(dataDir, dataset.dataFile)
    const searchPath = path.join(dataDir, dataset.searchFile)
    fs.writeFileSync(dataPath, dataset.dataJson)
    fs.writeFileSync(searchPath, dataset.searchJson)
    return {
        dataDir,
        dataPath,
        searchPath,
        dataFile: dataset.dataFile,
        searchFile: dataset.searchFile,
        dataBytes: Buffer.byteLength(dataset.dataJson),
        searchBytes: Buffer.byteLength(dataset.searchJson),
    }
}

// ---------- CLI ----------
const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url
if (isMain) {
    try {
        const dataset = loadDataset()
        const outArg = process.argv.find((arg) => arg.startsWith('--out='))
        const outDir = outArg ? path.resolve(outArg.slice('--out='.length)) : path.join(repoRoot, 'dist')
        const written = writeDatasetArtifacts(dataset, outDir)
        console.log('[dataset] 数据目录：' + dataset.dataRoot)
        console.log(
            '[dataset] 版本：' +
                `${dataset.version.hash} (${dataset.version.date}, 来源 ${dataset.version.source})`
        )
        console.log(
            '[dataset] 路由：' +
                `${dataset.counts.routes}（静态 ${dataset.counts.staticRoutes} + 分类 ${dataset.counts.categories} + 详情 ${dataset.counts.details} + feature-id ${dataset.counts.featureIds}）`
        )
        console.log(
            '[dataset] 数据包：' +
                `${dataset.counts.entries} 个接口条目，${(written.dataBytes / 1024).toFixed(1)} KB -> ${written.dataPath}`
        )
        console.log(
            '[dataset] 搜索索引：' +
                `${dataset.counts.searchItems} 条，${(written.searchBytes / 1024).toFixed(1)} KB -> ${written.searchPath}`
        )
        for (const w of dataset.warnings) console.warn('[dataset][WARN] ' + w)
    } catch (err) {
        console.error(err.message || err)
        process.exit(1)
    }
}
