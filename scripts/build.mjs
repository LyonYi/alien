import { build } from 'esbuild'
import { workspace } from './workspace.mjs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'

const test = process.argv.includes('--test')
const dir = test ? '.cache' : 'release'
await mkdir(dir, { recursive:true })
const {outputFiles} = await build({
  entryPoints:['src/main.ts'], plugins:[workspace], bundle:true, format:'iife', minify:!test, target:'es2022',
  define:{__TEST__: String(test)}, charset:'utf8', outfile:'game.js',
  legalComments:'inline', loader:{'.woff2':'dataurl'}, write:false
})
const script = outputFiles.find(x => x.path.endsWith('.js')).text.replace(/<\/script/gi, '<\\/script')
const styles = outputFiles.find(x => x.path.endsWith('.css')).text
const licenses = await Promise.all(['node_modules/three/LICENSE', ...['noto-sans-sc','orbitron','oxanium'].map(n=>'src/assets/'+n+'-OFL.txt')].map(n=>readFile(n,'utf8')))
const html = `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>星环防线 · ALIEN INVASION</title><style>${styles}</style>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 36 36'%3E%3Cpath fill='%235ceaff' d='M18 0L1 34l17-9 17 9z'/%3E%3C/svg%3E"></head>
<body><canvas id="world"></canvas><canvas id="effects"></canvas><main id="app"></main><div id="notice" role="status"></div>
<noscript>需要启用 JavaScript 才能进入游戏。</noscript>
<script>${script}</script>
<!-- ${licenses.join('\n').replaceAll('--','—')} -->
</body></html>`
await writeFile(dir+'/index.html',html)
console.log(dir+'/index.html', (Buffer.byteLength(html)/1048576).toFixed(2)+' MiB')

