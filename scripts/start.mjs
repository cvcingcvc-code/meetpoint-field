import { spawnSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { once } from 'node:events'
import { host, inspect, pageServer, readPort } from './localServer.mjs'

const windows = process.platform === 'win32'
const root = fileURLToPath(new URL('../', import.meta.url))
const noOpen = process.argv.includes('--no-open')
const bundled = process.argv.includes('--bundled')

// Windows 的 npm.cmd 需要由命令解释器执行。这里只接收本脚本中的固定参数。
function npm(args, quiet = false) {
  const command = windows ? process.env.ComSpec || 'cmd.exe' : 'npm'
  const options = windows ? ['/d', '/c', 'npm.cmd', ...args] : args
  const result = spawnSync(command, options, { cwd: root, stdio: quiet ? 'ignore' : 'inherit' })
  return result.status === 0
}

let server
async function start() {
  const [major, minor] = process.versions.node.split('.').map(Number)
  if (major < 22 || (major === 22 && minor < 13))
    throw new Error('Node.js 版本过低，请安装 Node.js 24。')
  if (!bundled && !npm(['--version'], true)) throw new Error('未能运行 npm，请检查 Node.js 安装和 PATH。')
  const port = readPort(process.env.MEETPOINT_PORT)
  const url = 'http://' + host + ':' + port + '/' + (process.argv.includes('--amap') ? '#amap' : '')
  const conflict = '端口 ' + port + ' 已被其他服务占用或无法确认身份。未停止任何进程。请核对原窗口，或按 README 手动换端口。'
  if (port !== 3000) console.warn('已更换端口。此地址的浏览器记录独立，高德白名单也需重新核对。')
  if (await inspect(port) === 'other') throw new Error(conflict)
  if (bundled) {
    console.log('正在打开随包提供的单文件版本，未重新编译源码。')
  } else {
    console.log('正在检查依赖…')
    if (!npm(['ls', '--depth=0', '--include=dev'], true)) {
      console.log('缺少依赖或版本不符，正在按 package-lock.json 安装…')
      if (!npm(['ci', '--include=dev', '--no-audit', '--no-fund']))
        throw new Error('安装失败，请检查 npm 网络连接和目录权限。')
    }
    console.log('正在生成本次演示版本…')
    if (!npm(['run', 'offline'])) throw new Error('构建失败，请查看上方报错。')
  }
  const html = await readFile(new URL('../dist/MeetPoint.html', import.meta.url))
  const existing = await inspect(port, html)
  if (existing === 'other') throw new Error(conflict)
  if (existing === 'stale') throw new Error('此端口正在运行另一版见一面，请先在原窗口按 Ctrl+C 停止，再重新启动。')
  if (existing === 'free') {
    server = pageServer(html)
    server.listen(port, host)
    await once(server, 'listening')
    if (await inspect(port, html) !== 'ready') throw new Error('本机页面校验失败，请检查端口与代理。')
    console.log('请保留这个窗口，按 Ctrl+C 停止本机服务。')
  } else {
    console.log('已确认同一版本正在运行。如需停止，请回到原窗口按 Ctrl+C。')
  }
  console.log('见一面已就绪，请在浏览器访问 ' + url)
  if (windows && !noOpen) {
    const result = spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/c', 'start', url])
    if (result.status !== 0) console.warn('未能自动打开浏览器，请手动打开上方地址。')
  }
}

start().catch((error) => {
  server?.close()
  console.error('启动失败：' + error.message)
  console.error('有备用包时，可直接打开 dist/MeetPoint.html 进行无密钥演示。')
  process.exitCode = 1
})
