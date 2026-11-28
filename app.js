'use strict';
const el=id=>document.getElementById(id);
const snapshots=[],commands=[];
const version='2026-11-28.1';
let session,config,state,mode='setup',last=0,debt=0,playing=false,playDebt=0,drag=null;
let accessories,firstBrakeFrame=-1,previousBrakeRun=null,cycle=-1,audio=null;
const defaults=()=>({look:0,wiper:0,signal:0,light:0,beam:false});
function readConfig(){
  return {vehicle:'yaris',route:el('route').value,weather:el('weather').value,surface:el('surface').value,night:el('night').value==='night',chains:el('chains').checked,device:el('device').value,lesson:el('lesson').value,date:el('ruleDate').value,seed:731,eye:+el('eye').value,fov:+el('fov').value};
}
const copy=obj=>structuredClone(obj);
function prepare(){
  config=readConfig();state=initialState(config);accessories=defaults();Object.assign(state,accessories,{eye:config.eye,fov:config.fov});
  el('courseTitle').textContent=routes[config.route].name;
  el('winterBrief').hidden=config.route!=='winter';
  el('hint').textContent=routes[config.route].description;
  draw(state);
}
function draw(s){
  drawScene(el('scene'),s,mode==='review'?{...config,eye:s.eye??config.eye,fov:s.fov??config.fov}:config);
  const road=roadAt(s,config);
  el('speed').textContent=Math.round(s.v*3.6);
  el('limit').textContent=mode==='review'?(s.limit??road.limit):(config.lesson==='exam'&&mode==='drive')?'—':road.limit;
  el('limitSource').textContent=mode==='review'?(s.limitSource??road.source):mode==='drive'&&config.lesson==='guide'?road.source:'';
  el('limitSource').title=road.source;
  el('progress').textContent=Math.round(road.s)+' m';
  el('throttle').value=s.gas;el('brake').value=s.brake;
}
function setMode(next){
  mode=next;el('settings').disabled=next==='drive'||next==='pause';
  el('bindings').inert=next==='drive';el('importRun').disabled=['drive','pause'].includes(next);
  el('review').hidden=next!=='review';el('finish').hidden=!['drive','pause'].includes(next);
  el('status').textContent={setup:'待出發',drive:'行駛中',pause:'已暫停',review:'講評回放'}[next];
  el('action').textContent={setup:'開始練習',drive:'暫停',pause:'繼續練習',review:'重新出發'}[next];
  playing=false;el('play').textContent='播放回放';
}
function setup(){setMode('setup');prepare();}
el('settings').addEventListener('change',e=>{
  if(e.target.id==='route'&&el('route').value==='winter'){el('weather').value='snow';el('surface').value='snow';}
  if(!['drive','pause'].includes(mode))setup();
});
for(const id of ['eye','fov'])el(id).oninput=()=>{
  config[id]=+el(id).value;draw(mode==='review'?snapshots[+el('timeline').value]:state);
};
function pause(reason='已暫停'){
  if(mode!=='drive')return;
  controls.clear();state.gas=state.brake=state.steer=0;
  setMode('pause');el('hint').textContent=reason;draw(state);
}
function toggle(key){
  switch(key){
    case 'pause':pause();break;
    case 'leftSignal':accessories.signal=-1;break;
    case 'rightSignal':accessories.signal=1;break;
    case 'cancel':accessories.signal=0;break;
    case 'wiper':accessories.wiper=(accessories.wiper+1)%4;break;
    case 'light':accessories.light=(accessories.light+1)%3;break;
    case 'beam':accessories.beam=!accessories.beam;break;
    case 'center':accessories.look=0;break;
  }
}
function start(resume=false){
  const cfg=resume?config:readConfig();
  const neutral=controls.sample(cfg.device);
  if(!neutral||cfg.device==='pad'&&(neutral.gas>.03||neutral.brake>.03)){
    el('hint').textContent='請連接裝置並校正通道，放開兩個踏板後再開始。';return false;
  }
  if(!resume){session=crypto.randomUUID();prepare();snapshots.length=commands.length=0;snapshots.push(copy(state));}
  try{audio??=new AudioContext();audio.resume().catch(()=>{});}catch{}
  controls.activate(toggle);setMode('drive');debt=0;last=performance.now();cycle=-1;
  el('hint').textContent=config.lesson==='guide'?routes[config.route].description:'測驗進行中';
  el('scene').focus({preventScroll:true});return true;
}
el('action').onclick=()=>mode==='drive'?pause():start(mode==='pause');
window.addEventListener('blur',()=>{pause('視窗失焦，輸入已清除');playing=false;});
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
window.addEventListener('gamepaddisconnected',event=>{if(config.device==='pad'&&(!event.gamepad||controls.usesPad(event.gamepad.index)))pause('裝置斷線，請重新連接並放開踏板');});
el('scene').onpointerdown=e=>{if(mode==='drive'){drag=e.clientX;el('scene').setPointerCapture(e.pointerId);}};
el('scene').onpointermove=e=>{if(mode==='drive'&&drag!==null){accessories.look=Math.max(-1.4,Math.min(1.4,accessories.look+(e.clientX-drag)*.006));drag=e.clientX;}};
el('scene').onlostpointercapture=()=>{drag=null;};
function clickSignal(s){
  const n=Math.floor(s.time*2);if(n===cycle||!s.signal||!audio)return;
  cycle=n;const o=audio.createOscillator(),gain=audio.createGain();
  o.frequency.value=n%2?560:760;gain.gain.value=.018;o.connect(gain);gain.connect(audio.destination);
  o.start();o.stop(audio.currentTime+.035);
}
function telemetry(series){
  const canvas=el('chart'),g=canvas.getContext('2d');
  g.clearRect(0,0,canvas.width,canvas.height);
  const runs=previousBrakeRun&&config.route==='braking'&&previousBrakeRun.surface!==config.surface?[previousBrakeRun.frames,series]:[series];
  const max=Math.max(...runs.map(r=>r.length),2)-1, left=32,right=canvas.width-54;
  let peakSpeed=0;
  for(const run of runs)for(const sample of run)peakSpeed=Math.max(peakSpeed,sample.v*3.6);
  const speedTop=Math.max(20,Math.ceil(peakSpeed/20)*20);
  const yAt=fraction=>78-fraction*64;
  const xAt=frame=>left+frame/max*(right-left);
  g.font='11px system-ui';g.textAlign='center';g.lineWidth=1;
  for(const fraction of [0,.5,1]){
    const y=yAt(fraction);g.beginPath();g.moveTo(left,y);g.lineTo(right,y);g.strokeStyle='#d1dcd3';g.stroke();
    g.fillStyle='#456052';g.fillText(fraction*100,left-16,y+4);g.fillText(fraction*speedTop,right+24,y+4);
  }
  for(const fraction of [0,.25,.5,.75,1])g.fillText((fraction*max*dt).toFixed(1)+' s',xAt(fraction*max),95);
  for(const run of runs){
    g.setLineDash(run===series?[]:[4,4]);g.globalAlpha=run===series?1:.55;
    for(const [key,color,scale] of [['v','#45535a',speedTop/3.6],['gas','#277447',1],['brake','#c65b29',1]]){
      g.beginPath();g.strokeStyle=color;g.lineWidth=2;
      for(let i=0;i<run.length;i++){const x=xAt(i),y=yAt(run[i][key]/scale);if(i)g.lineTo(x,y);else g.moveTo(x,y);}
      g.stroke();
    }
  }
  g.globalAlpha=1;g.setLineDash([]);
}
function seek(frame){
  frame=Math.max(0,Math.min(snapshots.length-1,frame));el('timeline').value=frame;
  draw(snapshots[frame]);el('clock').value=(frame*dt).toFixed(1)+' 秒';
}
function pedalSummary(frames){
  let overlaps=0,hold=0,longestHold=0,firstBrake=null,release=null;
  for(let i=1;i<frames.length;i++){
    const s=frames[i],prev=frames[i-1],speed=s.v*3.6;
    hold=speed>=13&&speed<=17?hold+dt:0;
    longestHold=Math.max(hold,longestHold);
    if(s.brake>=.1&&firstBrake===null)firstBrake=s.time;
    if(prev.gas>=.05&&s.gas<.05&&release===null)release=s.time;
    if(s.gas>=.15&&s.brake>=.15&&(prev.gas<.15||prev.brake<.15))overlaps++;
  }
  return {overlaps,longestHold,firstBrake,release};
}
function brakingReport(frames,cfg){
  const s=frames.at(-1),road=roadAt(s,cfg),line=routes[cfg.route].events.find(e=>e.type==='finish');
  const pedals=pedalSummary(frames);
  return {s:road.s,overshoot:Math.max(0,frontProgress(s,road)-line.s),braking:s.brakingDistance,
    onset:pedals.firstBrake,release:pedals.release,overlaps:pedals.overlaps};
}
const displayTime=t=>t==null?'未發生':t.toFixed(1)+' s';
function sourceLesson(event){
  if(event.code==='yield'&&event.rule.includes('43'))return 'stop';
  if(event.message.includes('閃')||event.code==='yield'&&event.rule.includes('第7'))return 'flashing';
  if(event.code==='stop'&&event.rule.includes('33'))return 'rail';
  if(event.code==='collision')return 'crash';
  return event.code;
}
function review(reason){
  controls.clear();setMode('review');const road=roadAt(state,config);
  el('result').textContent=reason+'。課程基準日 '+(config.date||'2026-11-28')+'，規則版本 '+(state.ruleVersion||ruleVersion)+'。';
  el('metrics').textContent='逆向 '+state.wrong.toFixed(1)+' 秒　超速 '+state.overspeed.toFixed(1)+' 秒　最小左側淨距 '+(Number.isFinite(state.minClearance)?state.minClearance:road.leftClearance).toFixed(2)+' m';
  if(config.route==='braking'){
    const stats=brakingReport(snapshots,config),over=stats.overshoot;
    el('metrics').textContent+='　首次鬆油 '+displayTime(stats.release)+'　開始煞車 '+displayTime(stats.onset);
    el('metrics').textContent+='　越線 '+over.toFixed(2)+' m　煞停距離 '+(state.brakingDistance===null?'尚未完成':state.brakingDistance.toFixed(2)+' m');
  }
  const pedals=pedalSummary(snapshots);
  el('metrics').textContent+='　雙踏板重疊 '+pedals.overlaps+' 次';
  if(config.route==='basic')el('metrics').textContent+='　維持 15 ± 2 km/h 最長 '+pedals.longestHold.toFixed(1)+' 秒';
  el('timeline').max=snapshots.length-1;el('events').replaceChildren();
  for(const event of state.events){
    const b=document.createElement('button');b.className='event';
    b.textContent=event.time.toFixed(1)+' s　'+event.message+'　'+Math.round(event.speed)+' km/h'+(event.limit?'　上限 '+event.limit+' km/h（'+event.limitSource+'）':'');
    b.onclick=()=>{playing=false;el('play').textContent='播放回放';seek(Math.max(0,event.frame-180));};el('events').append(b);
    if(['stop','yield','red','rail','speed','signal','lane','light','chains','closure','clearance','headway','collision'].includes(event.code)){const a=document.createElement('a');a.textContent=event.rule;a.href='rules.html#'+encodeURIComponent(sourceLesson(event));el('events').append(a);}
  }
  firstBrakeFrame=snapshots.findIndex(s=>s.brake>.02);el('prebrake').hidden=firstBrakeFrame<0;
  el('compare').hidden=config.route!=='braking';el('comparison').textContent='';
  if(config.route==='braking'&&previousBrakeRun&&previousBrakeRun.surface!==config.surface){
    const now=brakingReport(snapshots,config),old=previousBrakeRun.stats;
    const distance=x=>x===null?'未停穩':x.toFixed(2)+' m';
    el('comparison').textContent='前次／本次　煞車起點時間 '+displayTime(old.onset)+' ／ '+displayTime(now.onset)+'，煞停距離 '+distance(old.braking)+' ／ '+distance(now.braking)+'，越線量 '+distance(old.overshoot)+' ／ '+distance(now.overshoot)+'。虛線為前次紀錄。';
  }
  telemetry(snapshots);seek(snapshots.length-1);
  el('hint').textContent='選取事件可回到發生前三秒。';
}
el('finish').onclick=()=>review('已由學員結束練習');
el('timeline').oninput=()=>{playing=false;el('play').textContent='播放回放';seek(+el('timeline').value);};
el('play').onclick=()=>{
  if(+el('timeline').value===snapshots.length-1)seek(0);
  playing=!playing;playDebt=0;el('play').textContent=playing?'暫停回放':'播放回放';
};
el('retry').onclick=()=>{
  let i=+el('timeline').value;if(i===snapshots.length-1)i=Math.max(0,i-180);
  if(!start(true))return;
  session=crypto.randomUUID();state=copy(snapshots[i]);accessories=Object.fromEntries(Object.keys(defaults()).map(k=>[k,state[k]]));
  snapshots.length=i+1;commands.length=i;
};
el('prebrake').onclick=()=>{seek(Math.max(0,firstBrakeFrame-120));el('retry').click();};
el('compare').onclick=()=>{
  previousBrakeRun={surface:config.surface,stats:brakingReport(snapshots,config),frames:snapshots.map(({v,gas,brake})=>({v,gas,brake}))};
  el('surface').value=config.surface==='snow'?'dry':'snow';setup();start();
};
el('export').onclick=()=>{
  const url=URL.createObjectURL(new Blob([JSON.stringify({version,session,config,commands,snapshots,pedalSummary:pedalSummary(snapshots),brakingReport:config.route==='braking'?brakingReport(snapshots,config):undefined})],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='右駕練習紀錄.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
function tick(now){
  const elapsed=Math.min(.15,Math.max(0,(now-last)/1000));last=now;
  if(mode==='drive'){
    debt+=elapsed;
    while(debt>=dt&&mode==='drive'){
      const axes=controls.sample(config.device);
      if(!axes){pause('裝置通道無法讀取');break;}
      debt-=dt;if(config.device==='keyboard'){
        for(const [key,rate] of [['gas',2],['brake',3]]){
          axes[key]=state[key]+Math.sign(axes[key]-state[key])*Math.min(Math.abs(axes[key]-state[key]),rate*dt);
        }
      }
      const before=state.steer,command={...axes,...accessories};
      step(state,command,config);
      if(Math.abs(before)>.08&&Math.abs(state.steer)<=.08&&Math.sign(before)===accessories.signal)accessories.signal=0;
      Object.assign(state,accessories,{eye:config.eye,fov:config.fov});
      // The engine replaces changed event collections, so prior frames stay immutable.
      snapshots.push({...state});commands.push(command);
      const result=outcome(state,config);
      if(result){review(result);break;}
    }
    if(mode==='drive'){
      clickSignal(state);draw(state);
      if(config.lesson==='guide'){
        const upcoming=routes[config.route].events.find(e=>e.s>=state.s&&e.s-state.s<60);
        if(config.route==='basic'&&state.s<32){
          el('hint').textContent=state.s<8?'漸進踩下油門，加速至 15 km/h。':state.s<24?'調整油門，在 13 至 17 km/h 之間維持車速。':'放開油門滑行，觀察停止線並準備煞車。';
        }else el('hint').textContent=upcoming?'前方 '+Math.round(upcoming.s-state.s)+' m　'+upcoming.label:roadAt(state,config).label;
      }
    }
  }else if(mode==='review'&&playing){
    playDebt+=elapsed/dt;const advance=Math.floor(playDebt);playDebt-=advance;
    const i=Math.min(snapshots.length-1,+el('timeline').value+advance);seek(i);
    if(i===snapshots.length-1){playing=false;el('play').textContent='播放回放';}
  }
  requestAnimationFrame(tick);
}
const assessment=new URLSearchParams(location.search).get('assessment');
if(['city','cityExam'].includes(assessment)){el('route').value=assessment;el('lesson').value='exam';}
function shortcuts(){
  const bindings=controls.binds;
  const key=name=>bindings[name].replace(/^Key|^Digit/,'');
  el('shortcuts').textContent='油門 '+key('gas')+'　煞車 '+key('brake')+'　轉向 '+key('left')+'／'+key('right')+'　回正視線 '+key('center')+'　暫停 Esc';
}
document.addEventListener('bindingschange',shortcuts);
shortcuts();setup();requestAnimationFrame(tick);

el('importRun').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  try{
    const data=JSON.parse(await file.text()),cfg=data.config,frames=data.snapshots;
    if(data.version!==version||!cfg||!Object.hasOwn(routes,cfg.route)||!Array.isArray(frames)||!frames.length||
       !Array.isArray(data.commands)||data.commands.length!==frames.length-1)throw Error('無法讀取此版本的練習紀錄。');
    for(const [id,field] of [['surface','surface'],['weather','weather'],['device','device'],['lesson','lesson']]){
      if(!Array.from(el(id).options).some(o=>o.value===cfg[field]))throw Error('課程設定無效');
    }
    for(let i=0;i<frames.length;i++){
      const s=frames[i];
      if(s?.frame!==i||s.ruleVersion!==ruleVersion||!['x','z','v','heading','travelHeading','s','time','steer','gas','brake','wrong','overspeed'].every(k=>Number.isFinite(s[k]))||
        !Array.isArray(s.events)||!s.events.every(ev=>typeof ev.message==='string'&&typeof ev.rule==='string'&&Number.isFinite(ev.speed)&&Number.isFinite(ev.frame)&&Number.isFinite(ev.time)))throw Error('回放畫格或規則版本不相容');
    }
    if(['drive','pause'].includes(mode))throw Error('請結束目前練習再載入回放');
    setMode('setup');
    el('ruleDate').value=Array.from(el('ruleDate').options).some(o=>o.value===cfg.date)?cfg.date:'2026-11-28';
    for(const key of ['route','weather','surface','device','lesson','fov','eye'])el(key).value=cfg[key];
    el('chains').checked=cfg.chains;el('night').value=cfg.night?'night':'day';
    prepare();config=cfg;session=data.session;previousBrakeRun=null;
    snapshots.length=commands.length=0;
    for(const s of frames)snapshots.push(s);
    for(const c of data.commands)commands.push(c);
    state=copy(frames.at(-1));review(outcome(state)||'已載入先前結束的練習');seek(0);
    el('importStatus').textContent='已載入 '+frames.length+' 個畫格';
  }catch(err){el('importStatus').textContent=err.message;}
  e.target.value='';
};
