// Resolve within the project without scanning parent directories (Windows sandbox).
import { readFile } from 'node:fs/promises'
import { resolve, dirname, extname } from 'node:path'
import { createRequire } from 'node:module'
const require=createRequire(import.meta.url)
export const workspace={
  name:'workspace',
  setup(build){
    build.onResolve({filter:/.*/},({path,importer})=>{
      if (path.startsWith('node:')) return {path,external:true}
      if (path==='three') path='node_modules/three/build/three.module.js'
      else if (path.startsWith('three/')) path=require.resolve(path)
      else path=resolve(importer?dirname(importer):'.',path)
      if(!extname(path))path+='.ts'
      return {path:resolve(path),namespace:'project'}
    })
    build.onLoad({filter:/.*/,namespace:'project'},async({path})=>({
      contents:await readFile(path),
      loader:({'.ts':'ts','.js':'js','.css':'css','.woff2':'dataurl'})[extname(path)]
    }))
  }
}
