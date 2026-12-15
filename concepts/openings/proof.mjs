import {chromium} from 'playwright'
import {pathToFileURL} from 'node:url'
import {mkdir,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
const page=await browser.newPage({viewport:{width:1440,height:900}})
const errors=[]
page.on('pageerror',e=>errors.push(e.message))
page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
const dir='test-results/opening-studies'
await mkdir(dir,{recursive:true})
try{
  await page.goto(pathToFileURL('../AXIOM-Openings/AXIOM.html').href)
  if(errors.length)throw Error(errors.join(' ').slice(0,1200))
  await page.screenshot({path:dir+'/player.png'})
  const save=async(i,t,name,width)=>{
    const s=await page.evaluate(([i,t,w])=>window.frame(i,t,w),[i,t,width])
    await writeFile(dir+'/'+name+'.jpg',Buffer.from(s.split(',')[1],'base64'))
  }
  const now=Date.now()
  if(process.argv.includes('--animate')){
    for(let i=0;i<3;i++){
      const mix=await page.evaluate(i=>window.studioMix(i),i)
      assert.ok(mix.peak>.05&&mix.peak<1)
      console.log('Audio peak',i,mix.peak)
      await writeFile(dir+'/'+i+'.pcm',Buffer.from(mix.raw,'base64'))
      for(let n=0;n<192;n++)await save(i,n/24,i+'f'+String(n).padStart(3,'0'),1024)
      console.log('Rendered',i)
    }
  }else{
    for(let i=0;i<3;i++)for(const t of [0,1.6,3.4,5.5,7.4])await save(i,t,i+'-'+t,800)
    for(const key of ['a','b','c']){
      await page.keyboard.press(key)
      await page.waitForTimeout(450)
      await page.keyboard.press('Space')
      assert.ok(Number(await page.locator('input').inputValue())>0)
    }
    await page.locator('#sound').click()
    assert.equal(await page.locator('#sound').innerText(),'Muted')
    await page.locator('#all').click()
    for(const title of ['Load Path','Keystone','Resonance']){
      await page.waitForFunction(t=>document.querySelector('nav [aria-current=true] b')?.innerText===t,title,{timeout:14000})
    }
    await page.waitForFunction(()=>document.querySelector('#play').innerText.includes('Replay'),null,{timeout:13000})
    await page.locator('#play').click()
    await page.keyboard.press('Space')
    await page.keyboard.press('ArrowRight')
    assert.ok(Number(await page.locator('input').inputValue())>=.5)
    await page.locator('#full').click()
    await page.waitForFunction(()=>!!document.fullscreenElement)
    await page.keyboard.press('f')
    await page.waitForFunction(()=>!document.fullscreenElement)
    await page.setViewportSize({width:420,height:780})
    assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth))
    await page.screenshot({path:dir+'/compact.png'})
  }
  console.log('Seconds',(Date.now()-now)/1000)
  assert.deepEqual(errors,[])
} finally {await browser.close()}
