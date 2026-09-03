import { defineConfig, type Plugin } from 'vite'
import { resolve } from 'path'
import { VitePWA } from 'vite-plugin-pwa'
import vue from '@vitejs/plugin-vue'

// 获取构建信息
import prebuild from './scripts/prebuild.mjs'
import { loadDataset } from './scripts/lib/dataset.mjs'
const buildInfo = prebuild()

// 注：数据产物文件名由构建编排脚本在调用 Vite 前写入环境变量，默认值仅用于本地 dev
const dataFile = process.env.WUTD_DATA_FILE || '/data/wutd.json'
const searchFile = process.env.WUTD_SEARCH_FILE || '/data/search.json'

// 开发模式搜索索引
const devSearchIndexPlugin = (): Plugin => {
    let payload: string | null = null
    return {
        name: 'wutd-dev-search-index',
        apply: 'serve',
        configureServer(server) {
            server.middlewares.use('/data/search.json', (_req, res) => {
                if (payload === null) {
                    try {
                        payload = loadDataset().searchJson
                    } catch (err) {
                        res.statusCode = 500
                        res.setHeader('Content-Type', 'text/plain; charset=utf-8')
                        res.end(String(err))
                        return
                    }
                }
                res.setHeader('Content-Type', 'application/json; charset=utf-8')
                res.setHeader('Cache-Control', 'no-store')
                res.end(payload)
            })
        },
    }
}

// https://vitejs.dev/config/
export default defineConfig(({ isSsrBuild }) => ({
    define: {
        __BUILD_INFO__: JSON.stringify(buildInfo),
        __WUTD_DATA_FILE__: JSON.stringify(dataFile),
        __WUTD_SEARCH_FILE__: JSON.stringify(searchFile),
        __VUE_PROD_HYDRATION_MISMATCH_DETAILS__:
            process.env.WUTD_HYDRATION_DEBUG === 'true' ? 'true' : 'false',
    },
    plugins: [
        vue(),
        devSearchIndexPlugin(),
        // SSR 构建只产出服务端入口，不生成 Service Worker / manifest
        ...(isSsrBuild
            ? []
            : [
                  VitePWA({
                      includeAssets: ['favicon.ico', 'apple-touch-icon.png', 'mask-icon.svg'],
                      injectRegister: 'script-defer',
                      registerType: 'autoUpdate',
                      workbox: {
                          // 全站 SSG
                          globPatterns: ['**/*.{js,css,ico,png,svg,webmanifest,woff,woff2}'],
                          // 避免离线访问任意路径都返回首页 HTML
                          navigateFallback: null as unknown as string,
                          runtimeCaching: [
                              {
                                  // 搜索索引
                                  urlPattern: /\/data\/search\.[^/]+\.json$/,
                                  handler: 'StaleWhileRevalidate',
                                  options: { cacheName: 'wutd-search-index' },
                              },
                          ],
                      },
                      manifest: {
                          name: 'Windows Up-to-Date',
                          short_name: 'wutd',
                          lang: 'zh-CN',
                          description:
                              "一个 Windows 系统版本实时统计站点 / A site showing latest status of Windows' development",
                          theme_color: '#f6f8fe',
                          icons: [
                              {
                                  src: 'pwa-192.png',
                                  sizes: '192x192',
                                  type: 'image/png',
                              },
                              {
                                  src: 'pwa-512.png',
                                  sizes: '512x512',
                                  type: 'image/png',
                              },
                              {
                                  src: 'pwa-512-maskable.png',
                                  sizes: '512x512',
                                  type: 'image/png',
                                  purpose: 'maskable',
                              },
                          ],
                      },
                  }),
              ]),
    ],
    server: {
        port: 9883,
        host: true,
        proxy: {
            '/v2': {
                target: 'http://localhost:9884',
                changeOrigin: true,
                rewrite: (path) => path.replace(/^\/v2/, ''),
            },
        },
    },
    build: {
        assetsInlineLimit: 6144,
        // SSR 构建只需要服务端入口与 chunks
        copyPublicDir: !isSsrBuild,
        rolldownOptions: isSsrBuild
            ? {
                  output: {
                      entryFileNames: '[name].js',
                      chunkFileNames: 'chunks/[name]-[hash].js',
                      assetFileNames: 'assets/[name]-[hash][extname]',
                  },
              }
            : {
                  output: {
                      minify: true,
                      assetFileNames: ({ names }) => {
                          if (names[0].startsWith('vendor-')) {
                              return '_wu/vendor/[hash].[ext]'
                          }
                          return '_wu/[name]-[hash].[ext]'
                      },
                      chunkFileNames: ({ name }) => {
                          if (name.startsWith('vendor-')) {
                              return '_wu/vendor/[hash].js'
                          }
                          return '_wu/[name]-[hash].js'
                      },
                      entryFileNames: '_wu/[name]-[hash].js',
                      codeSplitting: {
                          groups: [
                              {
                                  name: 'vendor-router',
                                  test: /router/,
                                  priority: 10,
                              },
                              {
                                  name: 'vendor-vue',
                                  test: /@vue\/reactivity|runtime-core/,
                                  priority: 11,
                              },
                              {
                                  name: 'vendor-iconify',
                                  test: /node_modules/,
                                  priority: 9,
                              },
                              {
                                  name: 'components',
                                  test: /[\\/]src[\\/]components[\\/]|utils[\\/]/,
                                  priority: 5,
                              },
                              {
                                  name: 'MainViews',
                                  test: /[\\/]src[\\/]views[\\/]/,
                                  priority: 5,
                              },
                          ],
                      },
                  },
              },
    },
    css: {
        preprocessorOptions: {
            less: {
                javascriptEnabled: true,
                additionalData: `@import "${resolve(import.meta.dirname, 'src/styles/global.less')}";`,
            },
        },
    },
    // 引入@作为./src的alias
    resolve: {
        alias: {
            '@': resolve(import.meta.dirname, './src'),
        },
    },
}))
