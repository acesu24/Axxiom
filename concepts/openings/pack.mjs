import {rolldown} from 'rolldown'
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {join} from 'node:path'
const folder='concepts/openings'
const bundle=await rolldown({input:join(folder,'player.mjs')})
const {output}=await bundle.generate({format:'iife',minify:true})
const html=await readFile(join(folder,'screen.html'),'utf8')
const license=await readFile('node_modules/three/LICENSE','utf8')
const out='../AXIOM-Openings'
await mkdir(out,{recursive:true})
await writeFile(join(out,'AXIOM.html'),html.replace('<!--bundle-->',()=>'<!--'+license+'--><script>'+output[0].code.replaceAll('</script','<\\/script')+'</script>'))
await bundle.close()
