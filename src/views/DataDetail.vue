<script setup lang="ts">
import { computed, reactive, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useDataClient, DataNotFoundError } from '@/data'

import Box24RegularIcon from '@iconify-vue/fluent/box-24-regular'
import Branch24RegularIcon from '@iconify-vue/fluent/branch-24-regular'
import Clock24RegularIcon from '@iconify-vue/fluent/clock-24-regular'
import DesktopArrowDown24RegularIcon from '@iconify-vue/fluent/desktop-arrow-down-24-regular'
import DeveloperBoard24RegularIcon from '@iconify-vue/fluent/developer-board-24-regular'
import MegaphoneLoud24RegularIcon from '@iconify-vue/fluent/megaphone-loud-24-regular'
import Search24RegularIcon from '@iconify-vue/fluent/search-24-regular'
import SquareMultiple24RegularIcon from '@iconify-vue/fluent/square-multiple-24-regular'
import Tag24RegularIcon from '@iconify-vue/fluent/tag-24-regular'
import Warning24RegularIcon from '@iconify-vue/fluent/warning-24-regular'

import Open16RegularIcon from '@iconify-vue/fluent/open-16-regular'

import Button from '@/components/widgets/Button.vue'
import Card from '@/components/widgets/Card.vue'
import Code from '@/components/widgets/Code.vue'
import NProgress from '@/utils/progress'
import TopNav from '@/components/TopNav.vue'
import initDetailData from '@/utils/initDetailData'
import { useTitleManager } from '@/utils/title'
import type { DetailContent, NavData } from '@/types'

defineOptions({
    name: 'DataDetail',
})

const pageData = reactive({
    data: {
        build: {
            number: '',
            branch: '',
            compileTime: '',
            arch: [],
            counterpart: '',
        },
        release: {
            channel: '',
            time: '',
        },
        nav: {},
        belongsTo: { path: '', name: '' },
        updateId: [],
        download: [],
    } as DetailContent,
    isLoading: true,
    isError: false,
    nav: null as NavData | null,
})

const route = useRoute()
const router = useRouter()
const dataClient = useDataClient()
const titleManager = useTitleManager()

// 下载列表
const downloads = computed(() => pageData.data.download ?? [])

const fetchData = async (platform: string, build: string) => {
    const url = `/detail/${platform}/${build}`
    pageData.isError = false

    // 首屏预填数据 / 已加载的数据包
    const cached = dataClient.peek(url)
    if (cached) {
        initDetailData(cached, pageData, titleManager)
        return
    }

    pageData.isLoading = true
    NProgress.start()
    try {
        const entry = await dataClient.load(url)
        initDetailData(entry, pageData, titleManager)
    } catch (error) {
        pageData.isError = true
        if (error instanceof DataNotFoundError) {
            router.replace('/404')
        } else {
            console.error(error)
        }
    } finally {
        pageData.isLoading = false
        NProgress.done()
    }
}

watch(
    () => [route.params.platform, route.params.build] as string[],
    ([platform, build]) => {
        if (platform && build) fetchData(platform, build)
    },
    { immediate: true }
)
</script>

<template>
    <!-- 横幅 -->
    <div class="u-banner">版本详情</div>
    <div class="u-subbanner">{{ pageData.data.build.number }}</div>

    <div class="wrapper" v-if="!pageData.isLoading && !pageData.isError">
        <!-- 快速导航 -->
        <TopNav :data="pageData.nav" />

        <!-- 一览卡片 -->
        <Card class="overview">
            <div class="line-left">
                <p>
                    <Tag24RegularIcon width="22" height="22" />
                    构建版号 / {{ pageData.data.build.number }}
                </p>
                <p>
                    <Branch24RegularIcon width="22" height="22" />
                    构建分支 / {{ pageData.data.build.branch }}
                </p>
                <p>
                    <Clock24RegularIcon width="22" height="22" />
                    编译时间 / {{ pageData.data.build.compileTime }}
                </p>
            </div>
            <div>
                <p>
                    <DeveloperBoard24RegularIcon width="22" height="22" />
                    系统架构 / {{ pageData.data.build.arch.join(', ') }}
                </p>
                <p>
                    <Search24RegularIcon width="22" height="22" />
                    推送平台 / {{ pageData.data.build.counterpart }}
                </p>
                <p>
                    <SquareMultiple24RegularIcon width="22" height="22" />
                    构建归属 /
                    <router-link :to="'/category/' + pageData.data.belongsTo.path">
                        {{ pageData.data.belongsTo.name }}
                    </router-link>
                </p>
            </div>
        </Card>

        <!-- 发版信息卡片 -->
        <Card mode="block">
            <div class="u-catalog">
                <MegaphoneLoud24RegularIcon width="28" height="28" />
                发版信息
            </div>

            <div v-if="pageData.data.release !== undefined">
                <p v-if="pageData.data.release.channel !== undefined">
                    推送频道：{{ pageData.data.release.channel }}
                </p>
                <p v-if="pageData.data.release.time !== undefined">
                    推送时间：{{ pageData.data.release.time }} (UTC)
                </p>
                <p v-if="pageData.data.release.url !== undefined">
                    官方发版日志：
                    <a target="_blank" rel="noopener noreferrer" :href="pageData.data.release.url">
                        {{ pageData.data.release.announcePlace }}</a
                    >
                </p>
                <p v-if="pageData.data.featureIds !== undefined">
                    ViveID 列表：
                    <a
                        target="_blank"
                        rel="noopener noreferrer"
                        :href="pageData.data.featureIds.url"
                    >
                        {{ pageData.data.featureIds.fileName }}</a
                    >
                </p>
            </div>
            <div class="placeholder" v-else>
                <p>暂无可获取的发版信息</p>
            </div>
        </Card>

        <!-- 下载 UUP -->
        <Card mode="block">
            <div class="u-catalog">
                <DesktopArrowDown24RegularIcon width="28" height="28" />
                从 UUP 获取构建
            </div>

            <div v-if="pageData.data.updateId !== undefined && pageData.data.updateId.length > 0">
                <p class="u-para-code" v-for="id in pageData.data.updateId" :key="id.arch">
                    {{ id.arch }}：
                    <Code v-if="id.available === false" :value="id.id" is-copiable />
                    <template v-else>
                        <Code :value="id.id" />
                        <a
                            :href="`https://uupdump.net/selectlang.php?id=${id.id}`"
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            <Button>
                                <template #before>
                                    <Open16RegularIcon width="1.25em" height="1.25em" />
                                </template>
                                打开
                            </Button>
                        </a>
                    </template>
                </p>
            </div>
            <div class="placeholder" v-else>
                <p>暂无可获取的 UUP 信息</p>
            </div>
        </Card>

        <!-- 下载 ISO -->
        <Card mode="block">
            <div class="u-catalog">
                <Box24RegularIcon width="28" height="28" />
                下载 ISO / 更新包
            </div>

            <template v-if="downloads.length > 0">
                <div class="download-note">
                    <Warning24RegularIcon width="32" height="32" />
                    请您确认下载的文件的架构是否与需要的一致，下载后请校验文件以免文件损坏。本站提供的
                    MSU 均为微软官方直链，绝大多数 ISO 为自构建。本站和 Microsoft Corporation
                    无任何关联，我们提供的文件仅限您用于个人学习和使用交流，请在下载后 24
                    小时内删除。
                </div>
                <template v-for="(dl, dlIndex) in downloads" :key="dlIndex">
                    <div v-if="dlIndex > 0" class="download-separator"></div>
                    <p>文件名称：{{ dl.name }}</p>
                    <p>系统架构：{{ dl.arch }}</p>
                    <p v-if="dl.size">文件大小：{{ dl.size }}</p>
                    <p>
                        下载地址：
                        <span v-for="(l, index) in dl.link" :key="index">
                            <a target="_blank" rel="noopener noreferrer" :href="l.url">
                                <Button>{{ l.source }}</Button> </a
                            >&nbsp;
                        </span>
                    </p>
                    <p class="u-para-code" v-if="dl.md5">
                        MD5：<Code :value="dl.md5" is-break-word is-copiable />
                    </p>
                    <p class="u-para-code" v-if="dl.sha256">
                        SHA-256：<Code :value="dl.sha256" is-break-word is-copiable />
                    </p>
                </template>
            </template>
            <div class="placeholder" v-else>
                <p>暂无可供下载的内容</p>
            </div>
        </Card>
    </div>
</template>

<style lang="less" scoped>
.overview {
    display: var(--v-detail-overview);
    .line-left {
        width: var(--v-detail-overview-width);
    }
    p {
        display: flex;
        align-items: center;
        gap: 6px;
    }
}

.download-note {
    display: flex;
    align-items: center;
    gap: 16px;
    background-color: lighten(@wu-color-amber, 45%);
    color: darken(@wu-color-amber, 10%);
    padding: 8px 12px;
    border-radius: @wu-layout-radius;
    border: 1px solid lighten(@wu-color-amber, 20%);
    font-size: 14px;
    line-height: 1.5;
}

// 多个下载项之间的分隔符
.download-separator {
    height: 1px;
    background-color: @wu-color-border;
    margin: 16px 0;
}

.placeholder {
    width: 100%;
    height: 8rem;
    display: flex;
    justify-content: center;
    align-items: center;
}

// 响应式 ---- 移动端
@media screen and (max-width: @wu-mobile-breakpoint) {
    .wrapper {
        // v代表view
        --v-detail-overview: block;
        --v-detail-overview-width: 100%;
    }
}

// 响应式 ---- PC
@media screen and (min-width: @wu-mobile-breakpoint) {
    .wrapper {
        --v-detail-overview: flex;
        --v-detail-overview-width: 50%;
    }
}
</style>
