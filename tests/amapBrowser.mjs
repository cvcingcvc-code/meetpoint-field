import assert from 'node:assert/strict'
import { loadAmap } from '../src/amapLoader.ts'

// 只用明显无效的占位文本。脚本、时钟和 SDK 都在内存中模拟，不会访问网络。
export const config = { amapKey: ' mock & only ', securityJsCode: ' mock code ' }

export function browser(protocol = 'https:') {
  const scripts = []
  const timers = new Map()
  const host = {
    location: { protocol },
    document: {
      createElement(tag) {
        assert.equal(tag, 'script')
        return {
          remove() {
            this.removed = true
          },
        }
      },
      head: {
        appendChild(script) {
          scripts.push(script)
        },
      },
    },
    setTimeout(fn, ms) {
      timers.set(fn, ms)
      return fn
    },
    clearTimeout(fn) {
      timers.delete(fn)
    },
  }
  function tick(delay) {
    for (const [fn, ms] of timers) {
      if (ms === delay) {
        timers.delete(fn)
        fn()
      }
    }
  }
  const ready = []
  const fallback = []
  function load(input = config) {
    return loadAmap(input, (sdk) => ready.push(sdk), (message) => fallback.push(message), host)
  }
  return { host, scripts, timers, tick, load, ready, fallback }
}
