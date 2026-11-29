import { dt, frontProgress, initialState, pointAt, roadAt, routes, ruleVersion } from '../core/simulation.js';
import { drawScene } from '../render/scene.js';
'use strict';
const byId=id=>document.getElementById(id);
function download(name,result){
  const url=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
let run=null;
function cancelBench(message){
  run=null;byId('screen').hidden=true;byId('bench').textContent='開始 10 分鐘量測';byId('perf').textContent=message;
}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&run)cancelBench('分頁切至背景，請重新量測。');});
byId('bench').onclick=()=>{
  if(run){cancelBench('量測已取消');return;}
  const cfg={route:'city',weather:'snow',night:true,surface:'snow',seed:731,fov:82,eye:1.3};
  run={cfg,state:initialState(cfg),last:null,start:null,intervals:[]};
  byId('screen').hidden=false;byId('bench').textContent='取消量測';requestAnimationFrame(benchFrame);
};
function benchFrame(now){
  if(!run)return;
  const r=run;r.start??=now;if(r.last!==null)r.intervals.push(now-r.last);r.last=now;
  const seconds=(now-r.start)/1000,distance=seconds*7%routes.city.length;
  Object.assign(r.state,pointAt(distance,r.cfg,-1.75),{time:seconds,frame:Math.round(seconds/dt),light:2,wiper:2,v:7,look:0});
  drawScene(byId('screen'),r.state,r.cfg);
  byId('perf').textContent=Math.floor(seconds)+' / 600 秒';
  if(seconds<600){requestAnimationFrame(benchFrame);return;}
  const sorted=r.intervals.sort((a,b)=>a-b);
  const p95=sorted[Math.ceil(sorted.length*.95)-1],fraction=sorted.filter(t=>t<=33.3).length/sorted.length;
  const result={ruleVersion,date:new Date().toISOString(),viewport:[1920,1080],browser:navigator.userAgent,seconds,frames:sorted.length,p95,fraction,pass:fraction>=.95};
  cancelBench('P95 '+p95.toFixed(2)+' ms，達標畫格 '+(fraction*100).toFixed(1)+'%');download('雪夜效能量測.json',result);
}
let trials=[];
try{trials=JSON.parse(localStorage.getItem('jp-trials-v1'))||[];}catch{}
function summarize(){
  const passed=trials.filter(t=>t.post.pass).length;
  byId('summary').textContent='已收錄 '+trials.length+' 位，後測達標 '+passed+' 位。試行目標為至少 12 位參與、至少 10 位後測達標。';
}
async function loadTrial(file){
  if(!file)throw Error('請選擇兩份紀錄');
  const data=JSON.parse(await file.text()),frames=data.snapshots,final=frames?.at(-1);
  if(data.config?.lesson!=='exam'||!['city','cityExam'].includes(data.config?.route)||!Array.isArray(final?.events)||!Number.isFinite(final.wrong))throw Error('請使用住宅區測驗模式的有效紀錄');
  const sig=final.events.some(e=>e.code==='red'&&!e.message?.includes('黃燈')),stop=final.events.some(e=>['stop','overline'].includes(e.code));
  const finish=final.events.some(e=>e.code==='finish');
  return {route:data.config.route,session:data.session,version:data.version,seconds:final.time,wrongSeconds:final.wrong,red:sig,stopViolation:stop,finish,pass:finish&&!sig&&!stop&&final.wrong===0};
}
byId('record').onclick=async()=>{
  try{
    const id=byId('participant').value.trim();if(!id)throw Error('請填匿名代號');
    const [pre,post]=await Promise.all(['pre','post'].map(id=>loadTrial(byId(id).files[0])));
    if(pre.route===post.route)throw Error('前後測需分別使用兩條不同的住宅區路線');
    if(!pre.session||!post.session||pre.session===post.session)throw Error('請選擇兩次不同的測驗紀錄');
    if(trials.some(t=>t.id===id||[t.pre.session,t.post.session].some(s=>[pre.session,post.session].includes(s))))throw Error('此代號或測驗紀錄已登錄');
    const file=byId('snowTrial').files[0],manual=byId('pedalErrors');
    let snowOverline=null;
    if(file){
      const snow=JSON.parse(await file.text());
      const last=snow.snapshots?.at(-1);
      if(snow.config?.route!=='braking'||snow.config?.surface!=='snow'||!last||last.v!==0||!last.terminal)throw Error('請選擇已停穩的壓實雪煞停紀錄');
      const road=roadAt(last,snow.config),line=routes.braking.events.find(e=>e.type==='finish');
      snowOverline=Math.max(0,frontProgress(last,road)-line.s);
    }
    if(!manual.validity.valid)throw Error('踏板誤用次數需為非負整數');
    const next=trials.concat({id,pre,post,snowOverline,pedalErrors:manual.value===''?null:manual.valueAsNumber});localStorage.setItem('jp-trials-v1',JSON.stringify(next));trials=next;summarize();byId('trialStatus').textContent='已儲存';
  }catch(e){byId('trialStatus').textContent=e.message;}
};
byId('download').onclick=()=>download('前後測研究摘要.json',trials);
summarize();

Object.defineProperty(window, 'loadTrial', { value: loadTrial });
