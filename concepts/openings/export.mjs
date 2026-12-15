import {spawnSync} from 'node:child_process'
import {writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
const dir=resolve('test-results/opening-studies')
const out=resolve('../AXIOM-Openings')
const items=['A-Load-Path','B-Keystone','C-Resonance']
function run(...args){
  const p=spawnSync('ffmpeg',['-v','error','-y',...args],{cwd:dir,stdio:'inherit'})
  if(p.status!==0)throw p.error||new Error('Encoding failed')
}
for(const [i,name] of items.entries()){
  const source=['-framerate','24','-i',i+'f%03d.jpg']
  run(...source,'-f','s16le','-ar','44100','-i',i+'.pcm',
    '-c:v','libvpx-vp9','-b:v','0','-crf','21','-deadline','good','-cpu-used','5','-threads','4',
    '-row-mt','1','-pix_fmt','yuv420p','-c:a','libopus','-b:a','112k',name+'.webm')
  run(...source,'-filter_complex','fps=12,scale=480:-2:flags=lanczos,split[a][b];[a]palettegen=max_colors=240[p];[b][p]paletteuse=dither=bayer:bayer_scale=4','-loop','0',resolve(out,name+'.gif'))
}
writeFileSync(resolve(dir,'sequence.txt'),items.map(n=>"file '"+n+".webm'").join('\n'))
run('-f','concat','-safe','0','-i','sequence.txt','-c','copy',resolve(out,'Three-openings.webm'))
