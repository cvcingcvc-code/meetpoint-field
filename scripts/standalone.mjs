import { readFile, writeFile } from 'node:fs/promises'
import { build } from 'vite'

// 在线版本允许按需加载 3D，离线版本在内存中合并同一源码的所有动态导入。
const result = await build({ mode: 'standalone', logLevel: 'error', build: { write: false } })
const assets = (Array.isArray(result) ? result : [result]).flatMap((entry) => entry.output)
const html = assets.find((a) => a.fileName === 'index.html')?.source
const js = assets.find((a) => a.type === 'chunk' && a.isEntry)?.code
const css = assets.find((a) => a.fileName.endsWith('.css'))?.source
if (!html || !css || !js || assets.length !== 3)
  throw Error('离线包仍有外部资源，无法生成单文件。')
const icon = await readFile('public/mark.svg', 'utf8')
const licenses = await Promise.all(
  ['react', 'react-dom', 'scheduler', 'three', 'lucide-react'].map(
    async (dep) => dep + '\n' + (await readFile('node_modules/' + dep + '/LICENSE', 'utf8')),
  ),
)
const offline = html
  .replace(/<script[^>]+src=.*?<\/script>/, '')
  .replace(/<link rel="stylesheet".*?>/, () => '<style>' + css + '</style>')
  .replace('./mark.svg', () => 'data:image/svg+xml,' + encodeURIComponent(icon))
  .replace(
    '</body>',
    () => '<script type="module">' + js.replace(/<\/script/gi, '<\\/script') + '</script>\n</body>',
  )
if (offline.includes('./assets/') || offline.includes('<script src='))
  throw Error('离线页面还引用了单独的资源文件。')
await writeFile('dist/MeetPoint.html', offline + '\n<!--\n' + licenses.join('\n') + '\n-->\n')
console.log('已生成 dist/MeetPoint.html，可在浏览器双击打开演示。')
