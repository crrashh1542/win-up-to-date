# AGENTS.md

本文件面向在本仓库工作的 AI 编码代理（Claude Code、Codex、Cursor 等），说明项目结构、约定、构建管线与硬性要求。人类贡献者也可将其作为速查手册；面向站点用户的介绍见 [README.md](README.md)。

## 项目概览

Windows Up-to-Date（`wutd`）展示 Windows Insider 各版本线的最新构建、详情、下载与 ViVe 功能 ID。

站点已改造为**全站 SSG**：构建期从独立数据仓库读取全部数据，一次性预渲染约 700+ 个路由的 HTML（含 `404.html`），再把 `dist/` 以「直接上传」方式发布到 Tencent EdgeOne Pages。运行期**没有任何后端接口 / 云函数**，站内跳转与搜索都基于静态 JSON。

- 前端：Vue 3（`<script setup>` + TypeScript strict）、Vite 8（Rolldown）、Pinia（setup store）、vue-router 5、vite-plugin-pwa、Less
- 构建脚本：Node ESM（`scripts/*.mjs`），不使用 TypeScript
- 数据仓库：[crrashh1542/win-up-to-date-data](https://github.com/crrashh1542/win-up-to-date-data) `data` 分支（本地默认挂载在 `server/data`，是符号链接）
- 已移除：axios、`src/utils/request.ts`、`pinia-plugin-persistedstate`、`src/main.ts`

## 环境要求

- Node.js ≥ 24，pnpm（CI 使用 Node 24 / pnpm 11）。只用 pnpm，不要用 npm / yarn。
- 本地构建需要一份数据仓库 checkout：默认找 `server/data`，也可用环境变量 `WUTD_DATA_DIR` 指向任意位置（CI 即用此方式）。

## 常用命令

| 命令 | 说明 |
| --- | --- |
| `pnpm dev` | 同时启动 Vite（9883）与旧后端 `server/main.mjs`（9884），`/v2` 由 Vite 代理到后端 |
| `pnpm dev:web` | 只启动 Vite 开发服务器 |
| `pnpm dev:api` | 只启动 `server/main.mjs`（开发模式页面数据来源） |
| `pnpm build` | 完整 SSG 构建（数据集 → 客户端构建 → 数据产物 → SSR 构建 → 逐路由预渲染 → 自检） |
| `pnpm build --ci` | 同上，并将 `WU_ENV_CI=true` 写入 `__BUILD_INFO__`（CI 使用） |
| `pnpm preview` | `vite preview` 静态预览 `dist/`；**不模拟**部署平台的重定向、响应头与目录索引 / 404 规则 |
| `pnpm type-check` | `vue-tsc --noEmit` |
| `pnpm lint` | `oxlint && eslint` |
| `pnpm lint:fix` | 自动修复 lint 问题 |
| `pnpm format` / `pnpm format:write` | oxfmt 检查 / 写入格式（`.oxfmtrc.json` 忽略 `scripts/*`、`.github/*`、`.vscode/*`、`.claude/*`、`*.md`） |

## 目录结构

```
index.html                  构建模板：只有 <div id="app"></div> 与 /src/entry-client.ts
edgeone.json                EdgeOne Pages 的 redirects / headers 配置（不参与构建，部署时由部署流程带入 dist/）
src/
  entry-client.ts           浏览器入口：读内联初始数据、水合、首屏零数据请求、链接触发意图预取
  entry-server.ts           SSR 入口：render(url, { entries }) + serializeInitialPayload
  app.ts                    createWutdApp：唯一装配入口（pinia / router / titleManager / DataClient）
  App.vue                   根组件：Wrapper + router-view + Toaster
  router/index.ts           路由表与 createWutdRouter 工厂（独立实例，供 SSR 与客户端使用）
  data/                     运行期数据层
    types.ts                DataEntry / DataPackage / InitialPayload 等类型
    client.ts               DataClient（peek / load / preload）、DataNotFoundError、DataLoadError
    client-env.ts           createClientData：按 DEV / 生产选择 /v2 fetcher 或静态数据包 loader
    context.ts              DATA_CLIENT_KEY 与 WeakMap<Pinia, DataClient>，useDataClient()
    route.ts                collectRouteData：按路由名收集预渲染所需接口条目
    search.ts               搜索索引解析、本地过滤排序、模块级缓存加载
  stores/                   Pinia：apiLatestBuilds（builds）、apiCategory、apiFeatureId、apiDownload、settings、toast
  views/                    MainHome / MainCategory / MainSettings / MainDownload / MainDownloadEsd / MainFeatureId /
                            DataCategoryList / DataDetail / NotFound
  components/               Wrapper、TopNav、SearchBox、CategoryItem、DownloadEsd、Footer、widgets/*
  utils/                    title（TitleManager）、progress（SSR no-op）、initDetailData、debounce、parseRepoInfo
  types/                    data / store / about / env.d.ts
  styles/                   global.less（变量与 mixin，经 Less additionalData 自动注入）、reset.less
scripts/
  build.mjs                 构建编排入口（pnpm build）
  lib/dataset.mjs           构建期数据层：扫描数据仓库 → 数据包 / 搜索索引 / 路由清单
  lib/prerender.mjs         预渲染与产物自检工具
  prebuild.mjs              构建信息（时间 / hash / 次数 / 分支），注入 __BUILD_INFO__
server/                     旧 Node 数据服务（已归档）：仅本地开发 pnpm dev:api 与历史参考
server/data                 默认数据仓库位置（本地符号链接，不进 Git）
.github/workflows/build.yml 主仓库 CI：类型检查 + lint + 检出数据仓库 + pnpm build --ci + 上传 artifact
public/                     favicon、PWA 图标等原样拷贝到 dist/
```

> 数据仓库侧另有 `.github/workflows/deploy-site.yml`（数据 push 触发构建并部署到 EdgeOne）与部署说明，见其 `README.md`。

## 架构要点

### 入口与生命周期

- `src/app.ts` 的 `createWutdApp({ data, ssr?, router?, titleManager? })` 是唯一装配入口：每次调用创建独立的 pinia / router / titleManager，并绑定 DataClient。新增全局插件、指令、全局组件统一改这里，保证服务端与客户端一致。
- `src/entry-server.ts`：`render(url, { entries })` 每次创建 `createTitleManager()` 与 `createWutdRouter({ history: createMemoryHistory(), titleManager })`，`router.push(url)` → `isReady()` → `collectRouteData` → `new DataClient({ entries })` → `createWutdApp({ ssr: true, router, titleManager })` → `renderToString`。`serializeInitialPayload` 会转义 `<`、U+2028、U+2029，避免内联脚本被截断。
- `src/entry-client.ts`：读 `window.__WUTD_INITIAL__`，用其 `entries` 预填数据客户端；存在初始载荷时以 `createSSRApp` 水合，否则普通 SPA 启动（开发模式 / 未被预渲染的兜底情况）。
- **`app.mount` 必须在 `router.isReady()` 之后**，否则 `RouterLink` 激活类与 tab 状态会和 SSR 不一致，产生 hydration mismatch。挂载后再 `useSettingsStore(pinia).restoreSettings()`。
- **SSR 环境没有 `window` / `document` / `localStorage`**：不要在模块顶层访问它们；需要时判 `typeof window === 'undefined'`（见 `utils/progress.ts`）或放到 `onMounted`。
- `Toaster.vue` 与 `SearchBox.vue` 的 `<Teleport to="body">` 必须保留 `v-if="isMounted"` 守卫（`onMounted` 后才置真）。SSR 不输出 teleport 内容，若直接渲染，客户端水合会把 body 下的 `#app` 误当多余 teleport 子节点删除。
- 排查 hydration 不一致：`WUTD_HYDRATION_DEBUG=true node scripts/build.mjs` 会打开 `__VUE_PROD_HYDRATION_MISMATCH_DETAILS__`，客户端控制台会打印具体节点与类名差异。

### 数据层（`src/data`）

- 页面数据一律经 `DataClient`（`client.ts`）：`peek(url)` 同步查缓存、`load(url)` 异步（同 URL 并发合并、失败不缓存）、`preload()` 预加载完整数据包（仅生产模式有效）。错误用 `DataNotFoundError`（页面跳 `/404`）与 `DataLoadError`。
- 三种数据来源由 `createClientData` 选择：
  1. **预渲染 / 首屏**：HTML 内联 `window.__WUTD_INITIAL__ = { v, path, entries }`，`hydrate` 进缓存，首屏 `peek` 同步命中，不发请求；
  2. **生产模式 SPA 跳转 / 意图预取**：`createStaticPackageLoader` 用 `fetch` 拉一次 `dist/data/wutd.<数据hash>-<内容hash>.json`（地址由 `__WUTD_DATA_FILE__` 注入），模块级 Promise 缓存；
  3. **开发模式**：`createDevRemoteFetcher` 请求 `VITE_API_URL`（`/v2`，由 Vite 代理到 `localhost:9884` 去掉前缀），对应 `server/main.mjs` 的接口。
- `import.meta.env.DEV` 在构建时被替换，所以 `/v2`、axios 等内容不会进入生产 bundle。**不要重新引入 axios 或绕过 `DataClient` 直接 `fetch` 业务接口**；如确需新的网络请求，先补到 `DataClient` / `client-env.ts`。
- 数据条目结构为 `{ dataType, content }`，key 是接口路径（如 `/detail/<platform>/<build>`、`/category/<name>`、`/id/<id>`、`/download/esd/<value>`、`/latestBuilds`、`/version` 等）。
- 组件与 Pinia store 统一用 `useDataClient()` 获取客户端：组件实例走 `inject(DATA_CLIENT_KEY)`；Pinia setup store 运行在 effect scope 中且 SSR 下 `inject` 不可用，改为按 `getActivePinia()` 查 `WeakMap<Pinia, DataClient>`。**不要**把 DataClient 存到模块级变量，SSR 多次渲染 / 并发会串数据。
- `src/data/route.ts` 的 `collectRouteData` 按路由名收集当前页所需条目； SSR 阶段缺数据直接抛 `[data] 路由 ... 缺少所需数据` 让构建失败（fail fast）。新增路由必须在这里补 case，并在 `scripts/lib/dataset.mjs` 产出对应条目。
- 视图加载模式：先 `peek` 命中就同步渲染（**不要**先置 loading 再渲染，否则首屏会闪 loading，SSR HTML 与预期不符）；未命中再 `load` 并开 NProgress；`DataNotFoundError` 时 `router.replace('/404')`。参数变化用 `watch(..., { immediate: true })` 触发首屏取数。

### 路由与标题

- 路由表导出 `routes` 与工厂 `createWutdRouter({ history?, titleManager? })`，**不要改回单例 router**。
- 标题统一走 `TitleManager`（`utils/title.ts`）：`beforeEach` 清页面级覆盖、`afterEach` 应用 `meta.title`；页面数据加载后用 `titleManager.set(...)` 覆盖（`utils/initDetailData.ts` 已接入）。格式为 `<title> / Windows Up-to-Date`，空标题为 `Windows Up-to-Date`。SSR 下只计算 `current`，不碰 `document`。
- `/feature-id` 是重定向路由（`redirect: '/feature-id/germanium-25h2'`），**不在预渲染路由清单中**，由部署侧配置（`edgeone.json` 的 302 规则）承担；新增重定向路由时同步补部署配置。
- 兜底路由 `/:pathMatch(.*)` 重定向到 `/404`。部署平台对未知路径返回 404 状态码与 `404.html`（内容即 `/404` 的预渲染页）。

### 搜索

- 完全本地化：构建期把 `detail/<platform>/*.json` 的 `[build, platform]` 列表写入 `dist/data/search.<数据hash>-<内容hash>.json`（`{ v, items }`，索引本身按版本降序 + 平台升序）；`__WUTD_SEARCH_FILE__` 在构建时注入。
- `src/data/search.ts`：`loadSearchIndex`（模块级 Promise 缓存，失败清空以便重试）、`parseSearchIndex`、`filterSearchIndex`（`build.includes(q)`，不匹配 platform）与 `compareBuildDesc`。排序规则：**前缀命中优先 → 版本号数字段逐段降序 → build / platform 字典序**，截取前 20 条。这是相对旧服务端（文件系统遍历顺序）的有意变更，不要当作回归改回去。
- `SearchBox.vue` 在 `requestIdleCallback`（超时 3s；不支持时 1500ms 定时器）、`pointerenter`、`focus` 预加载索引；输入经 300ms 防抖，`searchSeq` 作废过期结果；加载失败 toast 一次。搜索不请求任何接口，PWA 对搜索索引做 `StaleWhileRevalidate` 运行时缓存，断网也可用。
- 开发模式由 `vite.config.ts` 的 `devSearchIndexPlugin` 提供 `GET /data/search.json`（首次请求时生成并缓存，改动数据仓库后需重启 dev server）。

### 设置与本地存储

- `stores/settings.ts` 不再使用持久化插件：SSR 与首屏统一用默认值渲染，`entry-client.ts` 在水合后调用 `restoreSettings()`，再由 `watch(settings, persistSettings, { deep: true })` 写回 `localStorage`（key 仍为 `settings`，结构 `{ settings: { ... } }`，兼容旧的扁平结构；只接受 boolean 字段）。
- 新增设置项：同步补 `defaultSettings()`（以及 `src/types/store.ts` 的类型）。**不要**在 store setup 或模块顶层读取 `localStorage`，否则会破坏 SSR 与 hydration 一致性。

### PWA 与离线

- `isSsrBuild` 时不启用 `VitePWA`，SSR 产物不应包含 `sw.js` / manifest / 公共静态图（`copyPublicDir: !isSsrBuild`）。
- PWA 预缓存只含 JS、CSS、图标、manifest（`globPatterns` 排除 HTML），`navigateFallback: null`；因此离线时**已访问页面依赖浏览器 HTTP 缓存**，SW 不接管导航，搜索索引可离线使用。
- `/sw.js`、`/registerSW.js`、`/manifest.webmanifest` 必须 `no-cache`；`/_wu/*` 与 `/data/*` 为 `public, max-age=31536000, immutable`（文件名自带内容 hash / 数据 hash），见 `edgeone.json`。修改输出路径或文件名规则时同步检查这两处。

### 样式与组件

- 样式用 Less。`src/styles/global.less` 定义 `@wu-*` 变量与 mixin，并由 `vite.config.ts` 的 `css.preprocessorOptions.less.additionalData` 自动注入每个 SFC；`reset.less` 只放基础初始化。变量统一从 `global.less` 取，不在组件里写死主题色。
- 页面常见结构：`<div class="u-banner">` 页头 + `wrapper` 内容区（参考 `DataDetail.vue`）；通用小组件在 `components/widgets/`。
- 组件用 `defineOptions({ name: '...' })` 显式命名。
- `index.html` 通过外链 `<link>` 引入 Google Fonts（`Code.vue` 不再使用 Less 远程 `@import`，否则构建期无网络会失败）；字体不可用时回退到 `@wu-font-family`。

## 构建与预渲染管线

`node scripts/build.mjs`（= `pnpm build`）的顺序：

1. `loadDataset()` 读取数据仓库：校验必需文件 → 组装 `entries`（接口路径 → `{ dataType, content }`）→ 生成路由清单 → 生成数据包与搜索索引 → 计算 `wutd.<数据hash>-<内容hash>.json` / `search.<数据hash>-<内容hash>.json`。
2. 设置 `WUTD_DATA_FILE` / `WUTD_SEARCH_FILE` 环境变量后调用 Vite 客户端构建（`vite.config.ts` 通过 `define` 注入 `__WUTD_DATA_FILE__` / `__WUTD_SEARCH_FILE__`）。
3. `writeDatasetArtifacts()` 写 `dist/data/*.json` 并清理旧的同名数据产物；同时复制 `dist/index.html` 作为所有页面的 HTML 模板。
4. 以 `build({ build: { ssr: 'src/entry-server.ts', outDir: '.ssr-dist' } })` 做 SSR 构建，产物入口固定为 `.ssr-dist/entry-server.js`（`rolldownOptions.output.entryFileNames: '[name].js'`）。
5. `prerenderSite()` 遍历数据集的全部路由：调用 `render(route.path, { entries: dataset.entries })`，`buildPageHtml()` 把模板中的 `<title>` 替换为页面标题、把 `<div id="app"></div>` 替换为 `<div id="app">${html}</div>` 加内联 `<script>window.__WUTD_INITIAL__=...</script>`，写出对应文件。
6. `verifyOutputFiles()` 校验每条路由的 HTML 均存在。
7. 清理 `.ssr-dist/`（构建失败时会保留以便排查）；最后打印 `dist/` 文件数与体积。

> 构建脚本不处理任何部署平台相关内容：不复制 `edgeone.json` 或其它平台配置，`dist/` 只包含前端产物与数据文件。

**路由 → 文件**：`/` → `index.html`；`/404` → `404.html` 与 `404/index.html`；其它 `/a/b` → `a/b/index.html`。`/feature-id` 不预渲染（见上文重定向）。

**数据仓库约定（`scripts/lib/dataset.mjs`）**：

- 必需文件：`index/latest-builds.json`、`index/category.json`、`index/viveid.json`、`index/download.json`、`index/download-esd.json`（缺任一即失败）。
- 路由来源：静态 6 条（`/`、`/category`、`/download`、`/download/esd`、`/settings`、`/404`）+ `category/*.json`（空文件或非法 JSON 跳过并告警）+ `detail/<platform>/*.json` + `viveid/*.json`。当前数据集为 707 路由 / 716 接口条目 / 665 条搜索索引。
- `/download` 条目由 `index/download.json` 与 `download/` 下最新 3 个 `Win11-*`、第 1 个 `Win10-*` 文件的前 2 项合并出 `esd` 字段。
- 数据版本优先取 `git -C <dataRoot> log -1 --format=%h%n%cs`；仅在 git 不可用时回退读 `version.json`，两者都没有才报错。**`version.json` 在数据仓库被 gitignore、不在 CI checkout 中**，不要把它加回必需文件列表。
- `WUTD_DATA_DIR` 可指向任意数据仓库 checkout（CI 与本地端到端验证都靠它）；不设置时默认 `server/data`。
- 预渲染直接 import `.ssr-dist/entry-server.js`，不要给该 URL 附加查询串（`?t=` 会让 Node 视为另一个模块实例，导致 chunk 间入口实例不一致、注入丢失）。

## 环境变量与全局常量

| 名称 | 位置 | 说明 |
| --- | --- | --- |
| `VITE_API_URL` | `.env` → `import.meta.env` | 开发模式接口 base，默认 `/v2`；生产 bundle 不包含 |
| `WUTD_DATA_DIR` | 构建脚本 | 数据仓库目录，默认 `server/data` |
| `WUTD_DATA_FILE` / `WUTD_SEARCH_FILE` | `scripts/build.mjs` → `vite.config.ts` | 产物 URL（`/data/...`），注入为 `__WUTD_DATA_FILE__` / `__WUTD_SEARCH_FILE__` |
| `WUTD_HYDRATION_DEBUG` | 构建 | `true` 时打开 Vue 生产 hydration mismatch 详情 |
| `WU_ENV_CI` | `scripts/build.mjs` | `--ci` 时为 `true`，反映到 `__BUILD_INFO__.ci` |
| `__BUILD_INFO__` | `define` 注入 | `{ time, hash, build, branch, ci, beta }`，来自 `scripts/prebuild.mjs` 与 `git` / GitHub Actions 环境变量 |

新增 Vite `define` 常量时同步补 `src/types/env.d.ts` 声明。

## 部署（EdgeOne Pages）

- 目标形态：EdgeOne Pages「直接上传」类型项目，上传 `dist/`（约 732 个文件 / 12.6 MB，最大文件为 890 KB 的数据包，均在限制内）。
- 部署由**数据仓库**的 `.github/workflows/deploy-site.yml` 触发：`data` 分支 push（忽略 `**.md`、`_drafts/**`、`_instructions/**`）或手动 `workflow_dispatch`；并发组 `wutd-pages-deploy` 自动取消旧构建。流程为：检出数据仓库 → 检出本仓库（`vars.SITE_REF || 'wu/main'`）→ pnpm 11 / Node 24 → `pnpm install --frozen-lockfile` → `pnpm type-check && pnpm lint` → `WUTD_DATA_DIR=<workspace>/data pnpm build --ci` → 部署前将 `edgeone.json` 复制到 `dist/` → `edgeone@1.7.8 makers deploy ./dist -n <项目> -t <Token> -e <环境> -a global --skip-ai-gateway-sync --json`。
- 数据仓库需要配置：Secret `EDGEONE_API_TOKEN`；Variable `EDGEONE_PROJECT_NAME`；可选 Variable `EDGEONE_ENV`（默认 `preview`，验证通过后设 `production`）、`SITE_REF`。
- 本仓库 `.github/workflows/build.yml`（`wu/main` push）只做校验与构建：`pnpm type-check`、`pnpm lint`、检出数据仓库到 `data-repo`、以 `WUTD_DATA_DIR` 执行 `pnpm build --ci`，然后上传 `dist` artifact。数据仓库检出步骤要放在 lint / type-check 之后，避免数据仓库文件被本仓库 lint 扫描。
- `edgeone.json`：`/feature-id` → 302；`/_wu/*`、`/data/*` immutable；`/sw.js`、`/registerSW.js`、`/manifest.webmanifest` no-cache。该文件仅由部署流程带入 `dist/`，构建脚本不读取也不复制它。HTML 未显式配置缓存头（EdgeOne 默认 `must-revalidate`），避免误伤 `_wu/*` 的规则。
- 发布 / 回滚均在 EdgeOne 控制台完成（部署历史中选旧版本重新发布）。旧的 `node wu deploy`（数据仓库工具）/ `server/` 的 `/admin/deploy` 属于旧架构，不再用于发布。

## 编码规范

- 格式以 `.oxfmtrc.json` 为准：4 空格缩进、单引号、无分号、`trailingComma: es5`、UTF-8 / LF、结尾留空行（`.editorconfig` 同）。提交前可跑 `pnpm format:write`，pre-commit 由 husky + lint-staged 对暂存文件执行 eslint + oxfmt。
- TypeScript `strict` 已开启；不要用 `any` 绕过类型问题。
- 注释、Toast、页面文案用中文；注释解释「为什么」，不复述代码。
- 导入顺序：`vue` / `vue-router` / `pinia` → 第三方（iconify 等）→ `@/` 模块与本地组件 → 类型，组间空一行。
- 组件单文件结构：`<script setup lang="ts">` → `<template>` → `<style lang="less" scoped>`（参考现有视图）。
- 依赖只增必要项；`@iconify-vue/fluent` 图标按需逐个导入，避免整包引入。
- `.workbuddy/` 等 agent 目录与 `.edgeone/` 被 `.gitignore` 忽略；`scripts/` 与 `server/` 不参与 `pnpm format` / lint 扫描（`eslint.config.js` 忽略 `scripts/**`、`server/**` 等）。

## 验证清单

改动完成前至少执行：

```bash
pnpm lint
pnpm type-check
pnpm build
```

涉及构建管线、SSR / 水合、路由、数据层、搜索或 PWA 时，还应检查最终 `dist/` 产物：

- 抽查若干路由的 `index.html`：`<title>`、`#app` 内的 SSR 内容、内联 `window.__WUTD_INITIAL__` 可被 JSON 解析；
- 用本地静态 HTTP 服务模拟目录索引与 `404.html`，以无头浏览器或手工浏览器确认水合复用、控制台无 mismatch、SPA 跳转无整页刷新、首屏无多余数据请求；
- 涉及搜索时确认只请求 `data/search.*.json`，不请求 `/search` 或 `/v2`。

涉及水合行为时，优先在浏览器里实际确认，而不是只看 SSR 字符串；水合问题（DOM 复用与否、控制台 mismatch）只有浏览器能暴露。

## 已知行为与取舍

以下是有意为之的行为，不要当成 bug 顺手改掉：

- **首屏零数据请求**：`entry-client.ts` 移除了空闲预加载完整数据包，改为监听 `pointerover` / `focusin`，仅在指针悬停或聚焦站内链接（`a[href^="/"]`）时调用一次 `data.preload()`（失败会重置标志以便重试）。代价是未悬停直接点击链接时，首次 SPA 跳转需等待数据包加载（约 890 KB，gzip 约 156 KB），由页面的 loading / NProgress 承接。
- 预渲染 HTML 里内联的是**当前路由所需条目**，不是完整数据包；`render()` 虽然接收完整 `entries`，但 `collectRouteData` 只挑当前页 key，`InitialPayload.entries` 也只有这些 key。这样单页 HTML 控制在 12–56 KB。
- `settings` 首屏用默认值渲染是有意的：SSR 无法读取 localStorage， hydration 后再恢复，避免 mismatch。
- 搜索排序（前缀优先 + 版本降序）与旧服务端遍历顺序不同，属有意变更；匹配语义（`build.includes(q)`）与 20 条上限保持一致。
- 搜索索引只在空闲 / 悬停 / 聚焦时加载，不是首屏阻塞请求；PWA 仅对搜索索引做运行时缓存（`StaleWhileRevalidate`）。
- 未访问过的页面在离线时不可用：`navigateFallback` 被设为 `null`，SW 不接管导航，也不预缓存 HTML。
- 数据仓库 `detail/27H1-rubidium/29728.1002.json` 的 `build.number` 为 `29718.1002`，页面标题按数据内容渲染为 `29718.1002 / Windows Up-to-Date`；属于数据仓库内容问题，不是构建缺陷。
- `server/` 已归档为本地开发辅助；生产构建不依赖 `server/` 代码，只读数据仓库文件。开发模式下 `pnpm dev:api` 仍是页面 `/v2` 数据来源，搜索索引则由 Vite 插件直接从数据仓库生成（不经后端）。
- 构建信息 `__BUILD_INFO__` 中的 `beta` 由 `package.json` 版本是否为 `x.y.z` 判定，`version` 为 `1.0.0`。

## 硬性约束

1. **提交与推送必须经用户确认**：不要自行 `git commit`、`git push`、变基或改写历史，除非用户明确要求。数据仓库（`../wutd-data`）同理。
2. **新增依赖前先征询**：说明用途与体积影响，得到同意后再 `pnpm add`；优先用现有工具与浏览器原生能力。
3. **完成任务前必须通过 `pnpm lint`、`pnpm type-check` 与 `pnpm build`**：任一失败都不得声称完成；改动涉及运行期行为时还要在最终产物上跑对应验证脚本。
4. **不要破坏水合守卫**：`Teleport` 的 `isMounted`、`router.isReady()` 后再 `mount`、服务端不触碰 DOM 等约定不得为了「简化代码」移除。
5. **数据层与搜索保持纯静态**：不要重新引入运行期后端接口、axios 或对 `/v2` 的生产依赖；任何新接口都必须同时落到 `scripts/lib/dataset.mjs`、`src/data/route.ts` 与对应视图的 `peek` / `load` 逻辑。
