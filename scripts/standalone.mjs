import { readFile, writeFile } from 'node:fs/promises'

const read = (path) => readFile('dist/' + path, 'utf8')
const html = await read('index.html')
const jsFile = html.match(/<script[^>]+src="\.\/(assets\/[^"]+)"/)?.[1]
const cssFile = html.match(/<link[^>]+href="\.\/(assets\/[^"]+\.css)"/)?.[1]
if (!jsFile || !cssFile) throw Error('没有找到 Vite 构建资源，请先运行 npm run build')
const [js, css, icon] = await Promise.all([jsFile, cssFile, 'mark.svg'].map(read))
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
await writeFile('dist/MeetPoint.html', offline + '\n<!--\n' + licenses.join('\n') + '\n-->\n')
console.log('已生成 dist/MeetPoint.html，可在浏览器双击打开演示。')
