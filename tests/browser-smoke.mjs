// Run against an isolated Chromium test profile. The test navigates its first tab.
import assert from 'node:assert/strict';
import {fileURLToPath,pathToFileURL} from 'node:url';
const directory=fileURLToPath(new URL('../',import.meta.url));
const port=Number(process.argv[2]);
assert(Number.isInteger(port)&&port>0&&port<65536,'Pass the loopback DevTools port of the test browser.');
const tabs=await (await fetch('http://127.0.0.1:'+port+'/json')).json();
const target=tabs.find(t=>t.type==='page');
const ws=new WebSocket(target.webSocketDebuggerUrl), callbacks=new Map(),errors=[];
await new Promise(r=>ws.onopen=r);
let id=0;
ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){callbacks.get(m.id)?.(m);callbacks.delete(m.id);} if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);};
const call=(method,params={})=>new Promise(resolve=>{callbacks.set(++id,resolve);ws.send(JSON.stringify({id,method,params}));});
async function run(expression){const m=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(m.result?.exceptionDetails)throw Error([m.result.exceptionDetails.exception?.description,...errors].join('\n'));return m.result?.result?.value;}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
await call('Runtime.enable');
await call('Page.navigate',{url:pathToFileURL(directory+'index.html').href});await wait(800);
console.log(await run('document.title+" "+el("courseTitle").textContent'));
console.log(await run(`(()=>{
 const canvas=document.createElement('canvas');canvas.width=1000;canvas.height=440;
 const ctx=canvas.getContext('2d',{willReadFrequently:true});
 const cfg={...config,weather:'rain',night:false,eye:1.3};
 const sample={...initialState(cfg),time:.14,wiper:2};
 function bladePositions(look){
   drawScene(canvas,{...sample,look},cfg);
   const row=ctx.getImageData(0,165,canvas.width,1).data;
   return Array.from({length:canvas.width},(_,x)=>x).filter(x=>
     row[x*4]===32&&row[x*4+1]===43&&row[x*4+2]===49);
 }
 const center=bladePositions(0);
 for(const look of [-.4,.4]){
   const panned=bladePositions(look),shift=-Math.sin(look)*350;
   if(center.length<2||panned.length<2||Math.abs(panned[0]-center[0]-shift)>1||
       Math.abs(panned.at(-1)-center.at(-1)-shift)>1)throw Error('wiper blades drift relative to the cockpit');
 }
 return 'wiper blades stay aligned with the cockpit when looking left and right';
})()`));
console.log(await run(`(async()=>{
const waitFor=async predicate=>{
  const deadline=performance.now()+4000;
  while(!predicate()&&performance.now()<deadline)await new Promise(r=>setTimeout(r,25));
  return predicate();
};
for(const route of Object.keys(routes)){
el('route').value=route;el('route').dispatchEvent(new Event('change',{bubbles:true}));
el('night').value='night';el('weather').value='snow';setup();
el('action').click();
if(!await waitFor(()=>config.route===route&&mode==='drive'&&snapshots.length>=2))throw Error('start '+route+' ('+mode+', '+snapshots.length+' frames)');
el('action').click();if(mode!=='pause')throw Error('pause');
el('action').click();el('finish').click();if(mode!=='review')throw Error('review');
seek(0);el('retry').click();if(mode!=='drive')throw Error('retry');
el('finish').click();}
el('route').value='basic';setup();start();
const key=(code,type='keydown',repeat=false)=>dispatchEvent(new KeyboardEvent(type,{code,repeat,cancelable:true}));
if(key('ArrowUp'))throw Error('driving arrow scrolled the page');
if(!await waitFor(()=>state.gas>0)||snapshots[1].gas>=1)throw Error('keyboard ramp');
key('ArrowUp','keyup');key('ArrowDown');key('ArrowLeft');
if(controls.sample('keyboard').steer!==-1||controls.sample('keyboard').gas!==0||controls.sample('keyboard').brake!==1)throw Error('arrow steering and braking');
key('ArrowLeft','keyup');key('ArrowRight');
if(controls.sample('keyboard').steer!==1)throw Error('right arrow steering');
dispatchEvent(new Event('blur'));if(mode!=='pause'||state.gas!==0)throw Error('focus loss');
if(Object.values(controls.sample('keyboard')).some(Boolean))throw Error('focus loss left a key held');
el('finish').click();
for(const [seat,left,cancel,right,wiper] of [
  ['right','KeyI','KeyO','KeyP','KeyW'],['left','KeyQ','KeyW','KeyE','KeyO']
]){
  el('seat').value=seat;el('seat').dispatchEvent(new Event('change',{bubbles:true}));
  const opposite=seat==='left'?'right':'left';
  if(!el(seat+'Hand').textContent.endsWith('方向燈')||!el(opposite+'Hand').textContent.endsWith('雨刷'))throw Error('stalk guide '+seat);
  start();
  key(left);key(wiper);key(wiper,'keydown',true);
  if(!await waitFor(()=>state.signal===-1&&state.wiper===1&&el(opposite+'Stalk').value.includes('間歇')))throw Error('left signal and wiper '+seat);
  key(cancel);if(accessories.signal!==0||accessories.wiper!==1)throw Error('cancel signal '+seat);
  key(right);if(accessories.signal!==1)throw Error('right signal '+seat);
  key(wiper,'keyup');key(wiper);if(accessories.wiper!==2)throw Error('change wiper speed '+seat);
  el('finish').click();
}
// Change an auxiliary shortcut while protecting both training layouts.
const original=controls.binds.light;
el('bindings').querySelector('button').click();key('KeyI');
if(controls.binds.light!==original||!el('bindingStatus').textContent)throw Error('reserved stalk binding');
el('bindings').querySelector('button').click();
key('KeyU');if(controls.binds.light!=='KeyU')throw Error('rebind');
el('bindings').querySelector('button').click();key(original);
// Synthetic Gamepad API fixture covers software channels independently of hardware certification.
const pad={index:0,axes:[0],buttons:Array.from({length:8},()=>({value:0}))};
Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[pad]});
el('device').value='pad';setup();if(!start())throw Error('gamepad acquire');
pad.buttons[7].value=.5;pad.buttons[6].value=.25;await new Promise(r=>setTimeout(r,100));
if(!(state.gas>state.brake&&state.brake>0))throw Error('pedals not independent');
dispatchEvent(new Event('gamepaddisconnected'));if(mode!=='pause'||state.gas!==0)throw Error('disconnect');
if(start(true))throw Error('non-neutral reconnect accepted');
pad.buttons[7].value=pad.buttons[6].value=0;if(!start(true))throw Error('neutral resume');
el('finish').click();
const steering=el('channels').firstElementChild.querySelectorAll('button');
try{
  pad.axes[0]=1;steering[0].click();pad.axes[0]=.2;steering[1].click();pad.axes[0]=-1;steering[2].click();
  pad.axes[0]=.2;if(Math.abs(controls.sample('pad').steer)>1e-9)throw Error('offset steering center');
  pad.axes[0]=-1;if(controls.sample('pad').steer!==1)throw Error('inverted steering axis');
}finally{
  pad.axes[0]=-1;steering[0].click();pad.axes[0]=0;steering[1].click();pad.axes[0]=1;steering[2].click();
}
el('device').value='keyboard';delete navigator.getGamepads;
const f=new File([JSON.stringify({version,session,config,commands,snapshots})],'drive.json');
const transfer=new DataTransfer();transfer.items.add(f);el('importRun').files=transfer.files;
await el('importRun').onchange({target:el('importRun')});
if(!el('importStatus').textContent.startsWith('已載入'))throw Error(el('importStatus').textContent);
if(config.seat!=='left'||controls.binds.wiper!=='KeyO')throw Error('left seat replay');
const legacy={...config};delete legacy.seat;
const legacyTransfer=new DataTransfer();
legacyTransfer.items.add(new File([JSON.stringify({version,session,config:legacy,commands,snapshots})],'legacy.json'));
el('importRun').files=legacyTransfer.files;
await el('importRun').onchange({target:el('importRun')});
if(!el('importStatus').textContent.startsWith('已載入')||config.seat!=='right'||controls.binds.wiper!=='KeyW')throw Error('legacy right seat replay');
return Object.keys(routes).length+' routes, arrow controls, mirrored stalks, pause/resume/retry and both replay formats passed';
})()`));
await call('Page.navigate',{url:pathToFileURL(directory+'rules.html').href+'#stop'});await wait(500);
console.log(await run("document.title+' '+document.querySelector('#results').innerText.slice(0,120)"));
await call('Page.navigate',{url:pathToFileURL(directory+'rules.html').href+'#regions'});await wait(250);
console.log(await run(`(()=>{
 const query=document.querySelector('#query');
 query.value='鹿児島県';query.dispatchEvent(new Event('input'));
 if(!document.querySelector('#results').innerText.includes('第12条第4号'))throw Error('local article missing');
 if(REGIONAL_RULES.length!==47||new Set(REGIONAL_RULES.map(r=>r.region)).size!==47)throw Error('regional source coverage');
 return '47 distinct official regional sources and local article search passed';
})()`));
await call('Page.navigate',{url:pathToFileURL(directory+'rules.html').href+'#material'});await wait(250);
console.log(await run(`(()=>{
 if(NATIONAL_MATERIAL.length!==550)throw Error('official supplementary data missing');
 const item=document.querySelector('#results details');item.open=true;
 return new Promise((resolve,reject)=>setTimeout(()=>item.querySelector('a')?.href.includes('/law_file/xml/')?resolve('pinned supplementary material passed'):reject(Error('pinned XML link missing')),30));
})()`));
await call('Page.navigate',{url:pathToFileURL(directory+'situations.html').href});await wait(250);
console.log(await run(`(()=>{
 const list=document.querySelector('#list');
 for(let i=0;i<list.options.length;i++){
   list.value=i;list.dispatchEvent(new Event('change'));
   document.querySelector('#choices button').click();
   if(document.querySelector('#result').hidden)throw Error('missing situation feedback');
 }
 return list.options.length+' interactive situations passed';
})()`));
await call('Page.navigate',{url:pathToFileURL(directory+'validation.html').href});await wait(300);
console.log(await run(`(async()=>{
 const f=route=>new File([JSON.stringify({session:route,config:{route,lesson:'exam'},snapshots:[{events:[{code:'finish'}],wrong:0}]})],'test.json');
 if(!(await loadTrial(f('cityExam'))).pass)throw Error('comparison route grading');
 return 'comparison route scoring passed';
})()`));
await call('Page.navigate',{url:pathToFileURL(directory+'audit.html').href});await wait(400);
console.log(await run(`(()=>{
 const id=keyOf(selected),original=localStorage.getItem('jp-law-audit-v1');
 try {
 $audit('kind').value='reference';for(const k of ['scope','exceptions','lessonText'])$audit(k).value='自動化測試';
 $audit('reviewer').value='QA-A';save(true);save(true);if(ledger[id].at(-1).reviewers.length!==1)throw Error('duplicate reviewer');
 const reviewA=structuredClone(ledger[id]);
 $audit('reviewer').value='QA-B';save(true);if(ledger[id].at(-1).reviewers.length!==2)throw Error('two reviewers');
 const reviewB=structuredClone(ledger[id].at(-1));reviewB.reviewers=reviewB.reviewers.filter(r=>r.name==='QA-B');
 if(mergeReviews(reviewA,[reviewB]).at(-1).reviewers.length!==2)throw Error('merge independent approvals');
 $audit('lessonText').value='更新';save(false);if(ledger[id].at(-1).reviewers.length!==0)throw Error('stale approvals');
 return 'audit history, independent approvals and offline merge passed';
 }finally{if(original===null)localStorage.removeItem('jp-law-audit-v1');else localStorage.setItem('jp-law-audit-v1',original);}
})()`));
if(errors.length)throw Error(errors.join('\n'));
if(process.argv.includes('--close'))await call('Browser.close');else ws.close();
