import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { preview } from 'vite'

// 只测试本地生产构建，另开临时端口。报告和测试记录不写入用户的浏览器。
const require = createRequire(import.meta.url)
if (!existsSync('dist/index.html')) throw new Error('请先运行 npm run offline 生成本次构建。')
let chromium
try {
  chromium = require('playwright').chromium
} catch {
  throw new Error('浏览器测试需要 Playwright，安装方法见 docs/CHECKS.md。')
}
const executable = process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium')
  ? '/usr/bin/chromium' : chromium.executablePath())
if (!existsSync(executable)) throw new Error('请安装 Chromium 或将 CHROMIUM_PATH 设为本机浏览器路径。')
const tests = (await readdir('tests/browser')).filter(file => file.endsWith('.cjs')).sort()
if (!tests.length) throw new Error('没有找到浏览器测试。')
await mkdir('playwright-report', { recursive: true })
const cwd = await mkdtemp(resolve('playwright-report', 'run-'))
const server = await preview({
  preview: { host: '127.0.0.1', port: 0, strictPort: true, open: false }, logLevel: 'error',
})
try {
  const url = 'http://127.0.0.1:' + server.httpServer.address().port + '/'
  for (const file of tests) {
    console.log('正在验证 ' + file)
    const child = spawn(process.execPath, [resolve('tests/browser', file)], {
      cwd, stdio: 'inherit', env: { ...process.env, CHROMIUM_PATH: executable, MEETPOINT_URL: url },
    })
    const [status] = await once(child, 'exit')
    if (status !== 0) throw new Error(file + ' 未通过，请检查上方输出。')
  }
  console.log(tests.length + ' 组生产构建浏览器测试通过，截图位于 ' + cwd)
} finally {
  await server.close()
}
