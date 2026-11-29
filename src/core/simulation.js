// Coordinates are metres, heading clockwise from world +z, speed in m/s.
const dt = 1 / 60;
const ruleVersion = 'JP-training-2026-11-28.1';
// Published overall dimensions. Position is the geometric centre of the body.
const vehicleModels = {
  yaris: {width:1.695, length:3.950, wheelbase:2.550},
  legacy: {width:1.70, length:3.80, wheelbase:2.60}
};
function vehicleFor(state){return vehicleModels[state.vehicle] || vehicleModels.legacy;}
const surfaces = {
  dry: {longitudinal:.90, lateral:.85}, wet: {longitudinal:.57, lateral:.52},
  snow: {longitudinal:.30, lateral:.25}, ice: {longitudinal:.12, lateral:.09}
};
const blackIceGrip = {longitudinal:.11, lateral:.08};
const clamp = (v,lo,hi) => Math.max(lo, Math.min(hi,v));
const angleDiff = (a,b) => Math.atan2(Math.sin(a-b),Math.cos(a-b));

function buildRoute(name,description,pieces,sections,events,hazards=[]) {
  let x=0,z=0,s=0,heading=0;
  const points=[{x,z,s}];
  for(const piece of pieces) {
    const [length,yaw=0,direction]=piece;
    const turn=yaw*Math.PI/180;
    const segments=Math.ceil(length/(turn ? 1 : 12));
    if(direction) {
      const radius=length/Math.abs(turn);
      const ahead=radius*Math.tan(Math.abs(turn)/2);
      events.push({type:'turn',s, direction,radius,entryHeading:heading,
        exitHeading:heading+turn,end:s+length,center:{x:x+ahead*Math.sin(heading),z:z+ahead*Math.cos(heading)},
        label:direction==='left'?'路口左轉（左小彎・防左盲區）':'路口右轉（右大彎・防逆向）'});
    }
    for(let i=0;i<segments;i++) {
      const mid=heading+turn/(2*segments);
      x+=length/segments*Math.sin(mid); z+=length/segments*Math.cos(mid);
      s+=length/segments; heading+=turn/segments; points.push({x,z,s});
    }
  }
  const length=s;
  events.push({s:length-5,type:'finish',label:'終點停車線'});
  return {name,description,points,length,sections:sections.map(([start,limit,label,source='路側指定',grade=0,divided=false])=>
    ({start,limit,label,source,grade,divided})),events:events.sort((a,b)=>a.s-b.s),hazards};
}

const routes={
  winterCity:buildRoute('雪國市區綜合・冬季右駕實戰',
    '專為左駕者設計的日本雪季實戰：練習靠左車寬、雪壁盲區二段停止、左轉小彎、路口鏡面黑冰、右轉大彎防逆向與下坡 B 檔引擎煞車。',
    [[64],[14,-90,'left'],[82],[18,90,'right'],[52],[38,-42],[58]],
    [[0,30,'雪壁住宅巷道','無中央線、無通行帶及對向分隔的一般道路'],
     [64,40,'積雪幹道（矢羽根引導）','路側指定'],
     [160,40,'市區積雪道路','路側指定'],
     [212,30,'雪坡彎道（建議切 B 檔）','路側指定',-.045]],
    [{s:59,type:'stop',label:'止まれ・雪壁盲區（請停穩後再探頭左右確認）'},
     {s:62,type:'crosswalk',label:'行人穿越道'},
     {s:144,type:'signal',label:'黑冰路口號誌（提前減速）'},
     {s:228,type:'curve',label:'下坡左彎・雪轍路段'}],
    [{type:'snowWall',start:0,end:62},
     {type:'yabane',start:64,end:320},
     {type:'blackIce',start:120,end:150,label:'路口壓光黑冰（ブラックアイスバーン）'},
     {type:'snowRut',start:205,end:285,label:'積雪車轍（わだち）'}]),
  city:buildRoute('住宅巷道與市區幹道','從左側停車格匯出，停讓行人後左轉進入幹道，再右轉返回住宅區。',[
    [65],[14,-90,'left'],[55],[18,90,'right'],[65]],
    [[0,30,'住宅巷道','無中央線、無通行帶及對向分隔的一般道路'],[65,40,'市區幹道'],[152,30,'住宅巷道','無中央線、無通行帶及對向分隔的一般道路']],
    [{s:60,type:'stop',label:'止まれ'},{s:63,type:'crosswalk',label:'行人穿越道'},{s:130,type:'signal',label:'路口號誌'}]),
  cityExam:buildRoute('住宅巷道與市區幹道・對照路線','從另一處停車格起步，停讓後先右轉進入幹道，再左轉進入住宅區。',[
    [58],[18,90,'right'],[65],[14,-90,'left'],[62]],
    [[0,30,'住宅巷道','無中央線、無通行帶及對向分隔的一般道路'],[58,40,'市區幹道'],[155,30,'住宅巷道','無中央線、無通行帶及對向分隔的一般道路']],
    [{s:53,type:'stop',label:'止まれ'},{s:56,type:'crosswalk',label:'行人穿越道'},{s:137,type:'signal',label:'路口號誌'}]),
  mountain:buildRoute('郊區國道與山路','沿一般道路上坡，通過施工區、連續彎及平交道。',[
    [65],[55,52],[30],[42,-64],[65]],
    [[0,60,'郊區一般道路','有中央線的一般道路'],[55,40,'上坡彎道','路側指定',.045],[116,30,'施工路段','臨時指定',-.045],[192,60,'郊區一般道路','有中央線的一般道路']],
    [{s:31,type:'signal',aspect:'flashing-amber',label:'閃黃燈・注意交叉車流'},{s:82,type:'curve',label:'上坡右彎'},{s:125,type:'signal',aspect:'flashing-red',label:'閃紅燈・一時停止'},{s:162,type:'curve',label:'下坡左彎'},{s:209,type:'rail',label:'踏切・平交道'}],
    [{type:'yabane',start:50,end:245}]),
  highway:buildRoute('高速道路與交流道','沿匝道加速匯入，留意前車及可變速限，再由出口減速。',[
    [35],[50,19],[185],[38,-26],[65]],
    [[0,40,'入口匝道'],[85,80,'高速分隔主線','區間指定',0,true],[180,80,'可變速限區','可變標誌',0,true],[275,40,'出口匝道']],
    [{s:83,type:'merge',label:'合流・匯入主線'},{s:273,type:'exit',label:'出口・駛離主線'}]),
  winter:buildRoute('積雪山區與管制','確認雪鏈，通過管制點後在封路前依指示左轉改道。',[
    [80],[20,-90,'left'],[48],[35,32],[45]],
    [[0,40,'雪鏈管制預告'],[48,30,'雪鏈管制區'],[80,30,'積雪替代道路','路側指定',-.025]],
    [{s:46,type:'chains',label:'チェーン規制・雪鏈管制'},
     {s:79,type:'closure',label:'前方通行止・左轉改道',x:0,z:102,heading:0}],
    [{type:'yabane',start:0,end:220},{type:'snowWall',start:0,end:220},
     {type:'blackIce',start:62,end:82,label:'改道口鏡面結冰'},
     {type:'snowRut',start:100,end:215,label:'深雪車轍'}]),
  braking:buildRoute('定點煞停','以 30 km/h 的相同初速接近白線，比對不同路面的煞停距離。',
    [[150]],[[0,40,'煞車練習道路']],[])
};
// The comparison course has a fixed line regardless of the approach surface.
routes.braking.events[0].s=62;
routes.basic=buildRoute('起步與線前煞停','從靜止起步，沿左側車道前進，在白線前 2 公尺內停穩。',
  [[72]],[[0,40,'基礎練習道路']],[]);
routes.basic.events[0].s=62;
routes.expressway=buildRoute('自動車專用道路與對向本線',
  '比較自動車專用道路、未分隔對向本線與分隔本線。注意施工速限的起點、終點與啟用期間。',
  [[96],[54,12],[116],[54,-12],[110]],[],[
    {s:72,type:'zone',label:'臨時施工速限起點'},
    {s:120,type:'zone',label:'施工管制終點'},
    {s:150,type:'zone',label:'高速自動車國道・未分隔對向本線'},
    {s:266,type:'zone',label:'高速自動車國道・分隔本線'},
    {s:360,type:'exit',label:'出口匝道・指定 40 km/h'}
  ]);
routes.expressway.sections=[
  {start:0,label:'自動車專用道路',class:'motor-only',divided:false},
  {start:72,label:'自動車專用道路・施工區',class:'motor-only',divided:false,
    restrictions:[{limit:50,source:'施工區指定',from:'2026-11-01',until:'2027-04-01',startSecond:0,endSecond:20},
      {limit:70,source:'路側指定'}]},
  {start:120,label:'自動車專用道路・管制終點',class:'motor-only',divided:false},
  {start:150,label:'高速自動車國道・未分隔對向本線',class:'national-undivided',divided:false},
  {start:266,label:'高速自動車國道・分隔本線',class:'national-divided',divided:true},
  {start:360,label:'出口匝道',class:'ramp',divided:false,restrictions:[{limit:40,source:'路側指定'}]}
].map(section=>({...section,grade:0}));
const expresswayLaw={
  'motor-only':{limit:60,source:'施行令第11條・自動車專用道路'},
  'national-undivided':{limit:60,source:'施行令第11條及第27條之2・未分隔對向本線'},
  'national-divided':{limit:100,source:'施行令第27條・分隔本線普通小客車'},
  ramp:{limit:60,source:'施行令第11條・匝道'}
};
function applicableRestriction(rule,date,time){
  return (!rule.from||date>=rule.from)&&(!rule.until||date<rule.until)&&
    (rule.startSecond==null||time>=rule.startSecond)&&(rule.endSecond==null||time<rule.endSecond);
}
function routeFor(config={}) {return Object.hasOwn(routes,config.route) ? routes[config.route] : routes.braking;}
function pointAt(distance,config,offset=0) {
  const p=routeFor(config).points;
  let lo=0,hi=p.length-1;
  while(hi-lo>1){const mid=(lo+hi)>>1;if(p[mid].s<=distance)lo=mid;else hi=mid;}
  const a=p[lo],b=p[hi],t=(distance-a.s)/(b.s-a.s);
  const heading=Math.atan2(b.x-a.x,b.z-a.z);
  return {x:a.x+(b.x-a.x)*t+Math.cos(heading)*offset,z:a.z+(b.z-a.z)*t-Math.sin(heading)*offset,heading,s:distance};
}
function hazardsAt(distance,config={}) {
  const route=routeFor(config);
  const list=route.hazards||[];
  const active=[];
  for(const h of list){
    if(distance>=h.start && distance<=h.end)active.push(h);
  }
  return active;
}
function effectiveGrip(distance,config={}) {
  const base=surfaces[config.surface]||surfaces.dry;
  const winterSurface=['snow','ice'].includes(config.surface) || config.route==='winterCity' || config.route==='winter';
  if(winterSurface && hazardsAt(distance,config).some(h=>h.type==='blackIce')) {
    return {longitudinal:Math.min(base.longitudinal,blackIceGrip.longitudinal),
      lateral:Math.min(base.lateral,blackIceGrip.lateral),blackIce:true};
  }
  return {...base,blackIce:false};
}
function sectionAt(distance,config={},time=0) {
  const route=routeFor(config);
  const i=route.sections.findLastIndex(section=>section.start<=distance);
  const section=route.sections[Math.max(i,0)];
  if(section.class){
    const date=config.date||'2026-11-28';
    const active=section.restrictions?.find(rule=>applicableRestriction(rule,date,time));
    const {limit,source}=active||expresswayLaw[section.class];
    return {...section,limit,source,posted:!!active};
  }
  let limit=section.limit;
  if(section.source==='可變標誌' && (Math.floor(time/35)%2 || ['snow','ice','wet'].includes(config.surface))) limit=60;
  if(section.source.startsWith('無中央線') && config.date && config.date<'2026-09-01')limit=60;
  return {...section,limit};
}
function roadAt(state,config={}) {
  const route=routeFor(config);
  let nearest=Infinity,offset=0,s=0,heading=0;
  for(let i=1;i<route.points.length;i++) {
    const a=route.points[i-1],b=route.points[i],dx=b.x-a.x,dz=b.z-a.z;
    const ux=state.x-a.x,uz=state.z-a.z,squared=dx*dx+dz*dz;
    const projection=(ux*dx+uz*dz)/squared;
    const t=clamp(projection,i===1?-1:0,i===route.points.length-1?2:1);
    const rx=ux-t*dx,rz=uz-t*dz,d=rx*rx+rz*rz;
    if(d<nearest){nearest=d;offset=(rx*dz-rz*dx)/Math.sqrt(squared);s=a.s+t*(b.s-a.s);heading=Math.atan2(dx,dz);}
  }
  let onClosedBranch=false;
  if(route===routes.winter && state.z>=80 && state.z<=105 && Math.abs(state.x)<Math.sqrt(nearest)){
    // The original road continues straight to its barrier; the signed route turns left.
    onClosedBranch=true; s=80; heading=0; offset=state.x;
  }
  const section=sectionAt(s,config,state.time);
  const leftEdge=['city','cityExam'].includes(config.route) && s<18 && s>=-5 ? -6.6 : -3.7;
  const yaw=angleDiff(state.heading,heading);
  const vehicle=vehicleFor(state);
  const bodyRadius=(Math.abs(Math.cos(yaw))*vehicle.width+Math.abs(Math.sin(yaw))*vehicle.length)/2;
  return {...section,s,offset,heading,onClosedBranch,leftEdge,leftClearance:offset-leftEdge-bodyRadius,
    rightClearance:3.7-offset-bodyRadius,bodyRadius};
}
function initialState(config={}) {
  const offset=['city','cityExam'].includes(config.route)?-5:-1.75;
  const start=pointAt(0,config,offset);
  return {...start,vehicle:config.vehicle||'legacy',v:config.route==='braking'?30/3.6:0,travelHeading:start.heading,steer:0,gas:0,brake:0,
    gear:'D',pitch:0,roll:0,absActive:false,slipAngle:0,onBlackIce:false,onSnowRut:false,
    leftDriftWarning:false,centerLineWarning:false,shoulderRub:false,wiperMistake:0,headChecked:{},
    frame:0,time:0,wrong:0,overspeed:0,minClearance:roadAt(start,config).leftClearance,events:[],logged:{},stops:{},terminal:'',
    brakingAt:null,brakingDistance:null,odometer:0,signal:0,light:0,beam:0,lastSignal:0,amberDecision:{},limit:sectionAt(0,config).limit,limitSource:sectionAt(0,config).source,section:sectionAt(0,config).label,
    tooFast:false,wrongLane:false,headwayWarning:false,ruleVersion};
}
function positiveMod(value,modulus){return ((value%modulus)+modulus)%modulus;}
function seedPhase(config){return (Number(config?.seed)>>>0)%19;}
function signalAspect(state,config,event){
  if(event.aspect)return event.aspect;
  const phase=positiveMod(state.time+seedPhase(config),event.type==='rail'?28:24);
  if(event.type==='rail')return phase>=16 && phase<24?'red':'green';
  return phase<11?'green':phase<14?'amber':'red';
}
function scenarioActors(state,config={}) {
  const route=routeFor(config), result=[];
  if(route===routes.braking || route===routes.basic)return result;
  const t=state.time,phase=seedPhase(config),span=route.length+100;
  const opposingS=route.length+40-positiveMod(t*7+phase*3,span);
  if(!sectionAt(opposingS,config,t).divided) {
    const pose=pointAt(opposingS,config,1.75);
    result.push({...pose,heading:pose.heading+Math.PI,kind:'car',id:'oncoming'});
  }
  // A following driver holds a gap even when the learner is stationary.
  const follow=pointAt(Math.min(state.s-13,-22+t*5),config,-1.75);
  result.push({...follow,kind:'car',id:'following'});
  if(config.route==='highway'||config.route==='expressway'){
    const leadS=35+t*9+phase;
    if(leadS<span)result.push({...pointAt(leadS,config,-1.75),kind:'car',id:'lead'});
  }
  for(const event of route.events){
    if(event.type==='stop' || event.aspect==='flashing-amber'){
      // Cross traffic comes from the right. Its unobstructed swept path reaches
      // the learner's lane just beyond the line before it recedes to the left.
      const offset=37-positiveMod(t+phase,13)*5;
      const pose=pointAt(event.s+5,config,offset);
      result.push({...pose,heading:pose.heading-Math.PI/2,kind:'car',id:'cross-'+event.s,offset,
        conflict:offset>=-4 && offset<5});
    }
    if(event.type==='crosswalk'){
      const phaseT=positiveMod(t+phase,16);
      const offset=phaseT<=8 ? -4.7+phaseT*1.175 : 4.7-(phaseT-8)*1.175;
      const pose=pointAt(event.s,config,offset);
      result.push({...pose,heading:pose.heading+(phaseT<=8?1:-1)*Math.PI/2,kind:'pedestrian',id:'crosswalk',offset,conflict:offset<=.75 && (offset>=-3.7 || phaseT<=8)});
    }
    if(event.type==='rail' && signalAspect(state,config,event)==='red'){
      const offset=(positiveMod(t+phase,28)-20)*7;
      const pose=pointAt(event.s+3,config,offset);
      result.push({...pose,heading:pose.heading+Math.PI/2,kind:'train',id:'rail'});
    }
  }
  return result;
}
function logEvent(state,code,message,rule,key=code) {
  if(state.logged[key])return;
  state.events=[...state.events,{time:state.time,frame:state.frame,s:state.s,speed:state.v*3.6,code,message,rule,ruleVersion,limit:state.limit,limitSource:state.limitSource,section:state.section}];
  state.logged={...state.logged,[key]:true};
}
function stopRun(state,code,message,rule) {
  logEvent(state,code,message,rule);state.terminal=message;
}
function frontProgress(state,road) {
  return road.s+vehicleFor(state).length/2*Math.cos(angleDiff(state.heading,road.heading));
}
function scanEvents(state,config,road,oldFront,actors,oldSpeed) {
  const front=frontProgress(state,road);
  for(const event of routeFor(config).events){
    const key=event.type+'@'+event.s,remaining=event.s-front;
    const aspect=event.type==='signal' ? signalAspect(state,config,event) : '';
    if(aspect==='amber' && signalAspect({time:state.time-dt},config,event)!=='amber' && event.s>=oldFront){
      // At the change of aspect, compare remaining space with a modelled
      // reaction and ordinary deceleration. These are scenario parameters.
      const grip=effectiveGrip(road.s,config);
      const stopDistance=.75*oldSpeed+oldSpeed*oldSpeed/(2*Math.min(3.5,9.81*grip.longitudinal));
      state.amberDecision={...state.amberDecision,[key]:event.s-oldFront>=stopDistance};
    }
    if((['stop','rail','finish'].includes(event.type)||aspect==='flashing-red') && remaining>=-.00001 && remaining<=2 && Math.abs(state.v)===0) {
      if(!state.stops[key])state.stops={...state.stops,[key]:true};
      if(event.type==='finish'){
        if(road.offset+road.bodyRadius>0 && !road.divided)stopRun(state,'lane','終點停車時跨越道路中央','道路交通法第17條');
        else stopRun(state,'finish','已在線前停穩，課程完成','課程目標');
        return;
      }
    }
    if(event.type==='closure'){
      const along=(state.z-event.z)*Math.cos(event.heading)+(state.x-event.x)*Math.sin(event.heading);
      const side=(state.x-event.x)*Math.cos(event.heading)-(state.z-event.z)*Math.sin(event.heading);
      if(along>=-vehicleFor(state).length/2 && Math.abs(side)<3.7){stopRun(state,'closure','進入封閉路段','現場通行止標誌');return;}
    }
    if(!(oldFront<=event.s && front>event.s)) continue;
    if(event.type==='finish'){
      if(config.route==='braking'){
        logEvent(state,'overline','前保桿越線，繼續煞車以量測停止點','課程目標');
      }else{
        stopRun(state,'overline','前保桿越過終點停車線','課程目標');return;
      }
    }
    if(event.type==='chains' && !config.chains){stopRun(state,'chains','未裝雪鏈進入管制區','現場雪鏈管制標誌');return;}
    if(['stop','rail'].includes(event.type) && !state.stops[key])logEvent(state,'stop','通過前未在線前停穩',
      event.type==='rail'?'道路交通法第33條':'道路交通法第43條',key);
    if(event.type==='rail' && signalAspect(state,config,event)==='red')logEvent(state,'rail','警報中進入平交道','道路交通法第33條',key+'alarm');
    if((event.type==='stop' || aspect==='flashing-amber') && actors.some(a=>a.id==='cross-'+event.s && a.conflict))
      logEvent(state,'yield','交叉車流正在通過時駛入衝突區',event.type==='stop'?'道路交通法第43條':'道路交通法第7條・施行令第2條',key+'priority');
    if(aspect==='flashing-red' && !state.stops[key])
      logEvent(state,'red','閃紅燈時未先停穩便通過','道路交通法第7條・施行令第2條',key+'flash');
    if(aspect==='amber' && state.amberDecision[key])
      logEvent(state,'red','黃燈亮起時依本情境計算可安全停車，仍越過停止線','道路交通法第7條・施行令第2條',key+'amber');
    if(event.type==='signal' && aspect==='red')logEvent(state,'red','紅燈時越過停止線','道路交通法第7條',key);
    if(event.type==='crosswalk' && actors.some(a=>a.kind==='pedestrian' && a.conflict))
      logEvent(state,'yield','行人穿越或即將進入行車路徑時仍通過','道路交通法第38條',key);
    if(event.type==='turn'){
      const expected=event.direction==='left'?-1:1;
      if(state.signal!==expected)logEvent(state,'signal','進入轉彎時方向燈不符','道路交通法第53條',key);
    }
  }
}
function step(state,input={},config={}) {
  if(state.terminal)return state;
  const before=roadAt(state,config);
  const oldFront=frontProgress(state,before);
  const grip=effectiveGrip(before.s,config);
  const hazards=hazardsAt(before.s,config);
  const onSnowRut=['snow','ice'].includes(config.surface) && hazards.some(h=>h.type==='snowRut');
  state.onBlackIce=Boolean(grip.blackIce);
  state.onSnowRut=onSnowRut;
  state.gas=clamp(Number(input.gas)||0,0,1);
  state.brake=clamp(Number(input.brake)||0,0,1);
  const gear=input.gear==='R'||input.gear==='B'?'R'===input.gear?'R':'B':'D';
  state.gear=gear;
  const speedMag=Math.abs(state.v);
  // Speed-sensitive steering taper when interactive keyboard assist is active.
  const steerLimit=input.assistSteer ? 1/(1+speedMag*.045) : 1;
  const rawDemand=clamp(Number(input.steer)||0,-1,1)*steerLimit;
  const steerRate=input.assistSteer ? (Math.abs(rawDemand)<.02 ? 3.8 : 2.3) : 2.8;
  state.steer+=clamp(rawDemand-state.steer,-steerRate*dt,steerRate*dt);
  state.signal=input.signal==='left'?-1:input.signal==='right'?1:Number(input.signal)||0;
  state.light=Number(input.light)||0;state.beam=Number(input.beam)||0;
  const v0=state.v;
  const dir=gear==='R'?-1:1;
  // Optional CVT idle creep only when interactive driver explicitly enables creep and releases brake.
  const creepPower=(input.creep && state.brake<.05 && state.gas<.02 && speedMag<2.2) ? .55 : 0;
  const drivePower=(4.0*state.gas/(1+speedMag/27)+creepPower)*(gear==='R'?.6:1);
  // Engine braking in B gear provides steady deceleration on snowy descents without slamming wheel brakes.
  const engineBrake=(gear==='B' && state.gas<.05 && state.v>.8) ? (1.15+.06*state.v) : 0;
  const brakeForce=9.81*state.brake;
  const maxLongAccel=9.81*grip.longitudinal;
  // Detect ABS intervention when braking demand exceeds available tire friction.
  state.absActive=state.brake>.08 && speedMag>1.2 && brakeForce>maxLongAccel*.92;
  let acceleration;
  if(gear==='R'){
    const net=-drivePower+brakeForce*(state.v<0?1:-1);
    acceleration=clamp(net,-maxLongAccel,maxLongAccel)+(.18+.003*state.v*state.v)*(state.v<0?1:0)-9.81*before.grade;
    if(state.brake>.05 && Math.abs(state.v)<.3)state.v=0;
    else state.v=clamp(state.v+acceleration*dt,-3.5,0);
  }else{
    const pedalForce=drivePower-brakeForce-engineBrake;
    acceleration=clamp(pedalForce,-maxLongAccel,maxLongAccel)-.18-.003*state.v*state.v-9.81*before.grade;
    state.v=Math.max(0,state.v+acceleration*dt);
  }
  const travel=(v0+state.v)*.5*dt;
  // Subtle snow-rut steering tug on compacted winter wheel tracks.
  let rutYaw=0;
  if(onSnowRut && speedMag>2.5){
    const rutOffset=before.offset+1.75;
    rutYaw=-Math.sin(rutOffset*4.2)*0.025*clamp(speedMag/10,0,1)*dt;
  }
  state.heading+=travel*Math.tan(.49*state.steer)/vehicleFor(state).wheelbase+rutYaw;
  const longDemand=Math.abs(drivePower-brakeForce);
  const availableLateral=9.81*grip.lateral*Math.sqrt(Math.max(.04,1-Math.min(1,longDemand/maxLongAccel)**2));
  const maxYaw=availableLateral*dt/Math.max(.4,Math.abs(state.v));
  const travelTarget=state.v<0 ? state.heading+Math.PI : state.heading;
  if(state.v>=0){
    state.travelHeading+=clamp(angleDiff(state.heading,state.travelHeading),-maxYaw,maxYaw);
    state.x+=Math.sin(state.travelHeading)*travel;state.z+=Math.cos(state.travelHeading)*travel;
  }else{
    state.travelHeading=state.heading;
    state.x+=Math.sin(state.heading)*travel;state.z+=Math.cos(state.heading)*travel;
  }
  state.slipAngle=state.v>1 ? Math.abs(angleDiff(state.heading,state.travelHeading)) : 0;
  // Suspension pitch (brake dive / accel squat) & roll (lateral g) for 3D cockpit immersion.
  const targetPitch=clamp(acceleration*0.008,-0.04,0.03);
  const lateralG=clamp(state.v*state.v*Math.tan(.49*state.steer)/vehicleFor(state).wheelbase/9.81,-0.6,0.6);
  const targetRoll=clamp(-lateralG*0.045,-0.035,0.035);
  state.pitch=(state.pitch||0)+(targetPitch-(state.pitch||0))*Math.min(1,9*dt);
  state.roll=(state.roll||0)+(targetRoll-(state.roll||0))*Math.min(1,8*dt);
  if(state.brakingAt===null && state.brake>.02)state.brakingAt=state.odometer;
  state.odometer+=Math.abs(travel);
  if(state.v===0 && state.brakingDistance===null && state.brakingAt!==null)state.brakingDistance=state.odometer-state.brakingAt;
  state.frame++;state.time=state.frame*dt;
  const road=roadAt(state,config);
  state.s=road.s;state.minClearance=Math.min(state.minClearance,road.leftClearance);
  // Real-time RHD lane-position coaching flags.
  state.leftDriftWarning=road.leftClearance<0.42;
  state.centerLineWarning=!road.divided && (road.offset+road.bodyRadius)>-0.25 && road.offset<=0;
  state.shoulderRub=road.leftClearance<0.12 || road.rightClearance<0.12;
  // Track head-turn checks near stop lines for two-stage stop coaching.
  const look=Number(input.look)||0;
  if(Math.abs(look)>.32){
    for(const ev of routeFor(config).events){
      if(ev.type==='stop' && Math.abs(ev.s-road.s)<10){
        const k='stop@'+ev.s;
        const prev=state.headChecked[k]||{left:false,right:false};
        state.headChecked={...state.headChecked,[k]:{left:prev.left||look<-.32,right:prev.right||look>.32}};
      }
    }
  }
  const actors=scenarioActors(state,config);
  state.limit=road.limit;state.limitSource=road.source;state.section=road.label;
  scanEvents(state,config,road,oldFront,actors,v0);
  if(state.terminal)return state;
  if(config.route==='braking' && state.logged.overline){
    if(state.v===0){stopRun(state,'brake-end','已停穩，停止點超過目標線','課程目標');return state;}
    if(road.s>=routes.braking.length-3){stopRun(state,'runout','已抵達緩衝區末端','課程目標');return state;}
  }
  if(road.leftClearance<0 || road.rightClearance<0) {
    // In interactive soft-curb coaching mode, snowbank drag slows the car & nudges back instead of instant abort,
    // unless the car goes >0.55m outside the road edge.
    const overshoot=Math.max(-road.leftClearance,-road.rightClearance);
    if(input.softCurb && overshoot<0.55){
      state.v*=0.94;
      const pushDir=road.leftClearance<0?1:-1;
      state.x+=Math.cos(road.heading)*pushDir*0.04;
      state.z-=Math.sin(road.heading)*pushDir*0.04;
      logEvent(state,'clearance','車身擦過路緣／積雪邊界，請微調回車道中央','左駕轉右駕車寬練習','curb'+Math.floor(state.time/3));
    }else{
      stopRun(state,'clearance','車身駛出道路邊界','道路邊界');return state;
    }
  }
  const wrong=(!road.divided && road.offset>0) || Math.cos(angleDiff(state.heading,road.heading))<0;
  if(wrong){state.wrong+=dt;if(!state.wrongLane)logEvent(state,'lane','進入對向行車區','道路交通法第17條','lane'+state.frame);}
  state.wrongLane=wrong;
  if(state.v*3.6>road.limit+.01){
    state.overspeed+=dt;
    if(!state.tooFast)logEvent(state,'speed','超過本段 '+road.limit+' km/h 上限','道路交通法第22條','speed'+state.frame);
    state.tooFast=true;
  }else state.tooFast=false;
  if(state.slipAngle>.22 && state.v>4)
    logEvent(state,'curve','入彎速度超出當前路面側向抓地力','路面抓地力模型');
  for(const actor of actors){
    const dx=actor.x-state.x,dz=actor.z-state.z;
    const ahead=dx*Math.sin(state.heading)+dz*Math.cos(state.heading);
    const side=dx*Math.cos(state.heading)-dz*Math.sin(state.heading);
    if(actor.kind==='car' && actor.id==='lead' && ahead>0 && ahead<2*state.v && Math.abs(side)<1.7)
      logEvent(state,'headway','與前車間隔低於課程目標 2 秒','課程車距目標');
    if(actor.id==='oncoming' && config.night && state.light===2 && state.beam && ahead>0 && ahead<55)
      logEvent(state,'light','會車時仍開啟遠燈','道路交通法第52條');
    const width=actor.kind==='pedestrian'?.25:.82;
    if(Math.abs(side)<vehicleFor(state).width/2+width && Math.abs(ahead)<vehicleFor(state).length/2+(actor.kind==='pedestrian'?.25:1.8)){
      stopRun(state,'collision',actor.kind==='pedestrian'?'與行人發生碰撞':'與其他車輛發生碰撞','情境碰撞');return state;
    }
  }
  return state;
}
function outcome(state) {return state.terminal||'';}
export {
  dt, ruleVersion, vehicleModels, vehicleFor, surfaces, blackIceGrip, routes, routeFor,
  pointAt, hazardsAt, effectiveGrip, sectionAt, roadAt, initialState, signalAspect,
  scenarioActors, frontProgress, step, outcome
};
