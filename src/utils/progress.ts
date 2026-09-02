import NProgress from 'nprogress'
import 'nprogress/nprogress.css'

const isServer = typeof window === 'undefined'

const progress = (
    isServer
        ? {
              start() {},
              done() {},
              configure() {},
          }
        : NProgress
) as typeof NProgress

if (!isServer) {
    progress.configure({ showSpinner: false, speed: 300, minimum: 0.2 })
}

export default progress
