import {build} from 'esbuild'
import {readFile,writeFile} from 'node:fs/promises'

const js=await build({entryPoints:['src/main.js'],write:false,bundle:true,minify:true,legalComments:'none',format:'iife',target:'es2020'})
const read=path=>readFile(path,'utf8')
const readCSS=await read('src/style.css')
const html=(await read('src/shell.html'))
  .replace('/* STYLE */',()=>readCSS)
  .replace('/* SCRIPT */',()=>js.outputFiles[0].text)
  .replace('THREE_LICENSE',await read('node_modules/three/LICENSE'))
await writeFile('index.html',html)
