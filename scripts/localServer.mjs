import { createServer } from 'node:http'

export const host = '127.0.0.1'
const marker = 'x-meetpoint-preview'

export function readPort(input = '3000') {
  if (!/^\d+$/.test(input) || Number(input) < 1024 || Number(input) > 65535)
    throw new Error('请用 MEETPOINT_PORT 指定 1024 到 65535 之间的端口。')
  return Number(input)
}

// 仅提供这次构建的单文件。源码、配置和本地目录不在服务范围内。
export function pageServer(html) {
  return createServer((req, res) => {
    if (req.headers.host !== host + ':' + req.socket.localPort) {
      res.writeHead(403).end()
      return
    }
    if (!['GET', 'HEAD'].includes(req.method) || !['/', '/MeetPoint.html'].includes(req.url)) {
      res.writeHead(404).end()
      return
    }
    res.writeHead(200, {
      [marker]: 'single-file',
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Length': html.length,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      // 仅带站点来源供高德核对域名，不传递路径和查询串。
      'Referrer-Policy': 'strict-origin',
    })
    res.end(html)
  })
}

// 启动前只探测服务标识。打开浏览器前再核对整个页面，避免误用另一版本。
export async function inspect(port, html) {
  try {
    const res = await fetch('http://' + host + ':' + port + '/', {
      method: html ? 'GET' : 'HEAD',
      signal: AbortSignal.timeout(3000),
      redirect: 'manual',
    })
    if (res.status !== 200 || res.headers.get(marker) !== 'single-file') {
      await res.body?.cancel()
      return 'other'
    }
    if (!html) return 'meetpoint'
    if (Number(res.headers.get('content-length')) !== html.length) {
      await res.body?.cancel()
      return 'stale'
    }
    return Buffer.from(await res.arrayBuffer()).equals(html) ? 'ready' : 'stale'
  } catch (error) {
    return error.cause?.code === 'ECONNREFUSED' ? 'free' : 'other'
  }
}
