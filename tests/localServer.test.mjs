import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { host, inspect, pageServer, readPort } from '../scripts/localServer.mjs'

async function listen(t, server) {
  server.listen(0, host)
  await once(server, 'listening')
  t.after(() => server.close())
  const { port, address } = server.address()
  assert.equal(address, '127.0.0.1')
  return port
}

test('双击启动默认使用固定端口，只接受合法备用端口', () => {
  assert.equal(readPort(), 3000)
  assert.equal(readPort('3001'), 3001)
  for (const invalid of ['0', '80', '-1', '3000.1', '65536', '3000 & exit', '']) {
    assert.throws(() => readPort(invalid), /端口/)
  }
})

test('启动器核对完整页面，拒绝其他版本、任意目录与写请求', async (t) => {
  const html = Buffer.from('<title>见一面</title>')
  const port = await listen(t, pageServer(html))
  const url = 'http://' + host + ':' + port
  assert.equal(await inspect(port), 'meetpoint')
  assert.equal((await fetch(url, {method:'HEAD'})).headers.get('Referrer-Policy'), 'strict-origin')
  assert.equal(await inspect(port, html), 'ready')
  assert.equal(await inspect(port, Buffer.from('<title>旧版本</title>')), 'stale')
  assert.equal(await inspect(port, Buffer.from('old')), 'stale')
  assert.equal(await (await fetch(url + '/MeetPoint.html')).text(), html.toString())
  for (const path of ['/.env', '/package.json', '/src/App.tsx', '/index.html']) {
    assert.equal((await fetch(url + path)).status, 404)
  }
  assert.equal((await fetch(url, { method: 'POST' })).status, 404)
})

test('端口冲突不会打开未知站点、跟随重定向或停止已有进程', async (t) => {
  let count = 0
  const server = createServer((req, res) => {
    count++
    res.writeHead(302, { Location: '/other' }).end()
  })
  const port = await listen(t, server)
  assert.equal(await inspect(port), 'other')
  assert.equal(count, 1)
  assert.equal(server.listening, true)
})
