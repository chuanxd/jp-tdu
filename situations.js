'use strict';
(() => {
const trafficAct='https://laws.e-gov.go.jp/law/335AC0000000105';
const order='https://laws.e-gov.go.jp/law/335CO0000000270';
const lessons=[
  {id:'ambulance',name:'救護車接近',question:'你還在雙向道路的路口外。後方救護車亮紅燈並鳴笛，路口前的左側有足夠空間。你要怎麼做？',
    choices:['進入路口中央停車','避開路口，靠左停車讓行','加速穿過路口再停'],answer:1,
    explain:'緊急車輛接近路口時，普通車應避開路口、靠道路左側暫停，讓救護車先通過。適用情境為雙向道路，單行道另有條件。',
    law:'道路交通法第40條第1項',url:trafficAct+'#Mp-At_40'},
  {id:'passing',name:'穿越道前超車',question:'前方慢行的小客車已進入無號誌行人穿越道前 20 公尺。你與它同向，正考慮變換路線從右側超越。',
    choices:['先按喇叭再超越','只要對向無車即可超越','保持車距，留在前車後方'],answer:2,
    explain:'穿越道及其前方 30 公尺內，對本題正在行駛的小客車禁止超車。保持跟車距離並留意被前車遮住的行人。',
    law:'道路交通法第30條第3號',url:trafficAct+'#Mp-At_30'},
  {id:'parking',name:'選擇上下客地點',question:'乘客想在行人穿越道前 3 公尺下車。前方另有允許上下客的設施，這裡沒有突發危險。',
    choices:['駛至允許上下客的地點','靠左打雙黃燈讓乘客下車','留在車上就能臨時停靠'],answer:0,
    explain:'穿越道上及其前後側端 5 公尺內原則上禁止駐停車。一般上下客屬主動停車，應另選允許停靠的位置。',
    law:'道路交通法第44條第1項第3號',url:trafficAct+'#Mp-At_44'},
  {id:'officer',name:'辨識員警手勢',question:'號誌故障。路口的警察正面朝向你，雙臂向兩側水平伸展。你應如何回應？',
    choices:['兩臂打開表示可直行','靠右繞開警察','在停止線前停車等候'],answer:2,
    explain:'面對或背對警察時，警察側向水平伸臂，對你的方向相當於紅燈；與伸臂平行的交通方向相當於綠燈。',
    law:'警視廳手勢圖解・道路交通法施行令第4條',url:'https://www.keishicho.metro.tokyo.lg.jp/kotsu/jikoboshi/torikumi/hand_signal.html'},
  {id:'arrow',name:'圓形紅燈與方向箭頭',question:'你駕駛普通小客車，打算直行。圓形紅燈亮起，下方只有向右的綠色箭頭。此時你可以直行嗎？',
    choices:['可以，箭頭放行所有方向','在停止線等候直行放行','可跟隨右轉車進入後改直行'],answer:1,
    explain:'綠色箭頭只放行箭頭指示的行進方向。本課車輛要直行，應留在停止線前，等到自己的方向放行。',
    law:'道路交通法施行令第2條',url:order+'#Mp-At_2'},
  {id:'oneway',name:'單行道路口',question:'你在 T 字路口要進入橫向道路。該路對普通小客車全時段單行，藍底白色「一方通行」箭頭指向右方，沒有補助牌。',
    choices:['看清行人與車流後向右轉','短距離行駛可向左轉','沿路邊向左慢行'],answer:0,
    explain:'單行道上的車輛須依標誌指示的方向通行。進入前也要檢查交叉車流與行人。',
    law:'警視廳外國駕駛人交通規則・一方通行',url:'https://www.keishicho.metro.tokyo.lg.jp/kotsu/jikoboshi/torikumi/kotsu_joho/foreigner.files/basic_rules_for_drivers.pdf'},
  {id:'bicycle',name:'自行車橫越帶',question:'一部自行車即將利用無號誌的自行車橫越帶穿越你的車道，汽車這一側有停止線。你應如何行駛？',
    choices:['鳴喇叭要求自行車讓路','減速後從車頭前穿過','在線前停穩，讓自行車通過'],answer:2,
    explain:'接近自行車橫越帶，遇自行車正在或正要橫越時，駕駛人應在停止線前暫停，避免妨礙其通行。',
    law:'道路交通法第38條第1項',url:trafficAct+'#Mp-At_38'}
];
const el=id=>document.getElementById(id),ctx=el('view').getContext('2d');
const answers=new Map();
let index=0,start=0,frame=0,explained=false;
for(const [i,item] of lessons.entries())el('list').add(new Option(item.name,String(i)));
function rect(x,y,w,h,color){ctx.fillStyle=color;ctx.fillRect(x,y,w,h);}
function line(x,y,x2,y2,color,width=2){
  ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x2,y2);ctx.stroke();
}
function dot(x,y,r,color){ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fill();}
function label(text,x,y,bg='#f5f3e9',ink='#243a33'){
  ctx.font='bold 14px system-ui';const w=ctx.measureText(text).width+16;
  rect(x,y-18,w,24,bg);ctx.fillStyle=ink;ctx.fillText(text,x+8,y);
}
function vehicle(x,y,color){
  rect(x-11,y-20,22,40,color);rect(x-8,y-12,16,8,'#b8ded8');
  rect(x-8,y+7,16,6,'#7faaa0');rect(x-9,y-20,5,2,'#fff3ad');rect(x+4,y-20,5,2,'#fff3ad');
}
function road(junction,t){
  rect(0,0,800,280,'#e4e5d7');
  rect(302,0,196,280,'#a6aa9f');rect(312,0,176,280,'#555d58');
  for(let y=0;y<280;y+=32)line(400,y,400,y+16,'#e9e6d9',3);
  if(junction){rect(0,51,800,90,'#a6aa9f');rect(0,59,800,74,'#555d58');}
  line(314,158,396,158,'#faf5e8',4);
  for(let i=0;i<3;i++){dot(160+i*18,215+8*Math.sin(i),15,'#92a793');dot(600+i*16,38-i*4,13,'#a6b19b');}
}
function render(t) {
  const id=lessons[index].id, approach=Math.min(1,t/2.2),after=explained?Math.min(1,t/2.5):0;
  const street=!['passing','bicycle','parking'].includes(id);
  road(street,t);
  if(['passing','parking'].includes(id))for(let x=317;x<488;x+=19)rect(x,82,10,25,'#eee8d8');
  if(id==='passing'){
    vehicle(355,146-25*approach-8*after,'#c1a15b');label('慢行車',190,123);
    label('行人穿越道',510,98);
  }
  if(id==='parking'){
    label('旅客希望在此下車',104,133);
    line(290,126,327,126,'#b7734c',3);label('距穿越道 3 m',502,143);
    if(explained)label('前往允許上下客地點',92,51);
  }
  if(id==='ambulance'){
    const ay=explained?249-190*after:273-24*approach;
    vehicle(explained?380:355,ay,'#f3f0db');rect((explained?380:355)-8,ay-13,16,5,
      Math.floor(t*3)%2?'#b64437':'#ee8177');label('救護車・鳴笛',501,230);
  }
  if(id==='officer'){
    dot(398,93,8,'#deba8d');line(398,103,398,119,'#274664',7);
    line(398,106,375,106+7*(1-approach),'#274664',5);line(398,106,421,106+7*(1-approach),'#274664',5);
    rect(389,84,18,4,'#274664');label('員警面向來車',500,102);
  }
  if(id==='arrow'){
    rect(495,39,91,31,'#28332f');for(let i=0;i<3;i++)dot(511+29*i,54,9,i===2?'#f36d5f':'#52615b');
    rect(554,72,31,24,'#28332f');ctx.fillStyle='#93e496';ctx.font='bold 25px system-ui';ctx.fillText('→',557,92);
  }
  if(id==='oneway'){rect(308,0,185,48,'#e4e5d7');label('一方通行　→',479,51,'#2b648d','#fff');}
  if(id==='bicycle'){
    for(let x=313;x<487;x+=31){rect(x,93,20,3,'#eee8d8');rect(x,119,20,3,'#eee8d8');}
    const x=explained?312+199*after:278+34*approach;
    ctx.strokeStyle='#233630';ctx.lineWidth=2;for(const dx of [-9,10]){ctx.beginPath();ctx.arc(x+dx,109,6,0,2*Math.PI);ctx.stroke();}
    line(x-9,109,x-2,99,'#996639',3);line(x-2,99,x+10,109,'#996639',3);dot(x+1,94,4,'#996639');
    label('自行車橫越帶',502,113);
  }
  let x=355,y=explained?183:235-52*approach;
  if(id==='ambulance'&&explained)x-=27*after;
  if(id==='parking'&&explained)y-=165*after;
  if(id==='oneway'&&explained){
    if(after<.48)y-=84*after/.48;
    else {y=99;x+=175*(after-.48)/.52;}
  }
  if(id==='oneway'&&explained&&after>=.48){ctx.save();ctx.translate(x,y);ctx.rotate(Math.PI/2);vehicle(0,0,'#427953');ctx.restore();}
  else vehicle(x,y,'#427953');
  label('你的車',id==='oneway'&&after>.48?x+14:184,Math.max(42,y));
}
function play(){
  cancelAnimationFrame(frame);start=performance.now();
  function tick(now){
    const elapsed=(now-start)/1000;
    render(elapsed);
    if(elapsed<3 && !document.hidden)frame=requestAnimationFrame(tick);
  }
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)render(3);else frame=requestAnimationFrame(tick);
}
function updateStatus(){const score=[...answers.values()].filter((a)=>a).length;
  el('status').textContent='首次作答 '+score+' 題正確 ／ 已答 '+answers.size+' 題，共 '+lessons.length+' 題';}
function load(i){
  index=i;explained=false;el('list').value=String(i);const l=lessons[i];
  el('title').textContent=l.name;el('question').textContent=l.question;el('choices').replaceChildren();
  el('result').hidden=true;el('next').textContent=i===lessons.length-1?'回到第一題':'下一個情境';
  l.choices.forEach((choice,k)=>{
    const b=document.createElement('button');b.textContent=choice;
    b.onclick=()=>{
      if(!answers.has(i))answers.set(i,k===l.answer);explained=true;
      for(const [n,button] of [...el('choices').children].entries()){
        button.disabled=true;button.className=n===l.answer?'correct':n===k?'wrong':'';
      }
      el('result').hidden=false;el('verdict').textContent=k===l.answer?'判斷正確':'建議操作：'+l.choices[l.answer];
      el('explanation').textContent=l.explain;el('source').textContent=l.law;el('source').href=l.url;
      updateStatus();play();
    };el('choices').append(b);
  });updateStatus();play();
}
el('list').onchange=e=>load(Number(e.target.value));el('next').onclick=()=>load((index+1)%lessons.length);
el('replay').onclick=()=>load(index);document.addEventListener('visibilitychange',()=>{if(!document.hidden)play();});
load(0);
})();
