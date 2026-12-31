import {build} from 'esbuild'
import {workspace} from './workspace.mjs'
import {readdir} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
const tests=(await readdir('tests')).filter(s=>s.endsWith('.ts'))
if (!tests.length) throw Error('Missing tests')
await build({entryPoints:tests.map(s=>'tests/'+s),plugins:[workspace],outdir:'.cache/tests',platform:'node',format:'esm',bundle:true})
execFileSync(process.execPath,['--test', ...tests.map(s=>'.cache/tests/'+s.replace(/\.ts$/,'.js'))],{stdio:'inherit'})

