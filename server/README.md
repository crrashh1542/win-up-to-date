# Windows Up-to-Date API Server

> **归档说明**：站点已改造为全站 SSG，生产环境不再需要常驻服务端。本目录现仅作为本地开发辅助构建。

`main.js` 是 Windows Up-to-Date 项目的数据服务端文件，默认端口为 9884。当前服务端版本详见 [package.json](./package.json)，API 设计版本为 v2

## 运行方式

`server/` 是一个独立的 npm 子包，用于运行本项目的服务端。

首先安装依赖，并让数据目录就位（二选一）：

```bash
# 在 server/ 目录下安装依赖
pnpm install

# 方式一：把数据仓库放到 server/data（克隆或指向它的目录联接均可）
git clone https://github.com/crrashh1542/win-up-to-date-data data

# 方式二：数据仓库在任意位置时，用 WUTD_DATA_DIR 指向它（见下文数据目录配置）
```

然后就可以启动服务端了：

```bash
# 单独启动 API 服务
pnpm dev:api
# 同时启动 API 与前端
pnpm dev
# 直接在 server/ 目录启动
pnpm start
```

### 端口配置

默认端口为 `9884`，可通过 `WUTD_PORT` 环境变量覆盖（仅接受合法端口号，非法值回退到默认端口并告警）：

```bash
WUTD_PORT=9000 pnpm start
```

注意：前端开发服务器的代理目标默认指向 `9884`（见 [vite.config.ts](../vite.config.ts)），自定义端口后需同步修改代理配置。

### 数据目录配置

数据目录默认为 `server/data`，可通过 `WUTD_DATA_DIR` 环境变量指向任意位置的数据仓库：

```bash
WUTD_DATA_DIR=../wutd-data pnpm start
```

注意：

- `WUTD_DATA_DIR` 应指向**数据仓库根目录**（含 `.git` 的 checkout），版本读取依赖其中的 Git 记录，部署上传的数据也解压到该目录；
- 指向无效路径时服务仍可启动，但启动日志出现告警且接口 404。

### 部署

```bash
cd server && pnpm install --prod
node main.mjs
```

> 注：运行产生的 `server/node_modules`、`server/.tmp` 均在 `.gitignore` 中。

## 接口列表

| 方法 | 路径 | 参数 | 说明 |
|------|------|------|------|
| `GET` | `/` | 无 | 服务可用性检测 |
| `GET` | `/latestBuilds` | 无 | 获取首页最新 Build 列表 |
| `GET` | `/version` | 无 | 获取数据仓库版本信息 |
| `GET` | `/category` | 无 | 获取平台分类总览 |
| `GET` | `/category/:platform` | 路径参数 `platform` | 获取指定平台下的 Build 列表 |
| `GET` | `/detail/:platform/:build` | 路径参数 `platform`、`build` | 获取某个 Build 的详情 |
| `GET` | `/id` | 无 | 获取 Vive ID 分类总览 |
| `GET` | `/id/:category` | 路径参数 `category` | 获取指定分类的 Vive ID 列表 |
| `GET` | `/search` | `build` | 按 Build 号前缀搜索 |

所有接口均只接受 `GET` 请求，响应格式统一为：

```json
{
  "code": 200,
  "version": 2,
  "message": "Successfully requested data!",
  "dataType": "...",
  "content": { ... }
}
```

## 路由与参数

### `GET /latestBuilds`

返回 [latest-builds.json](https://github.com/crrashh1542/win-up-to-date-data/blob/data/index/latest-builds.json) 的完整内容，用于首页展示。

### `GET /version`

返回数据仓库的版本信息，优先从 Git 提交记录读取；Git 不可用时回退到 `version.json`。

```json
{
  "hash": "f07eec5",
  "date": "2026-07-22"
}
```

### `GET /category`

返回 [category.json](https://github.com/crrashh1542/win-up-to-date-data/blob/data/index/category.json) 的完整内容，用于平台分类页面。

### `GET /category/:platform`

返回 `category/{platform}.json` 的内容，例如 `/category/24H2-germanium`。

### `GET /detail/:platform/:build`

返回 `detail/{platform}/{build}.json` 的内容，例如 `/detail/24H2-germanium/26063.1`。

### `GET /id`

返回 [viveid.json](https://github.com/crrashh1542/win-up-to-date-data/blob/data/index/viveid.json) 的完整内容，用于 Vive ID 分类总览。

### `GET /id/:category`

返回 `viveid/{category}.json` 的内容，例如 `/id/germanium`。

### `GET /version`

 通过以下顺序获取数据仓库版本：

1. 尝试执行 `git -C <dataRoot> log -1 --format=%h%n%cs`。
2. 如果 Git 不可用或不在仓库环境，读取 `<dataRoot>/version.json`。
3. 如果两者都失败，返回 `{ hash: 'unknown', date: 'unknown' }`。

### `GET /search?build={build}`

按 Build 号前缀搜索 `detail/` 目录下的所有 JSON 文件。

```bash
curl "http://127.0.0.1:9884/search?build=26063.1"
```

返回：

```json
{
  "code": 200,
  "version": 2,
  "message": "Successfully requested data!",
  "dataType": "searchBuild",
  "content": [
    { "platform": "24H2-germanium", "build": "26063.1" }
  ]
}
```

最多返回 20 条匹配结果。

## 数据缓存

服务端使用 LRU 策略缓存已读取的 JSON 文件，以减少 IO 开销：

- 缓存键为文件的绝对路径。
- 缓存项同时记录文件 `mtime`，文件变更时自动失效并重新读取。
- 缓存容量达到 `cacheSize` 时自动清理。

## 开发提示

- 修改服务端代码需要重启 `dev:api` 才能生效。
- 若数据仓库有更新但接口返回旧数据，可能是缓存命中，可检查文件 `mtime` 或重启服务。
- 新增接口时，请保持 `dataType` 命名风格，并在本 README 中同步更新。
