const controls = (() => {
  const defaults={gas:'KeyW',brake:'KeyS',left:'KeyA',right:'KeyD',leftSignal:'KeyZ',rightSignal:'KeyX',cancel:'KeyC',wiper:'KeyR',light:'KeyL',beam:'KeyK',center:'KeyV'};
  const labels={gas:'油門',brake:'煞車',left:'左轉',right:'右轉',leftSignal:'左方向燈',rightSignal:'右方向燈',cancel:'取消方向燈',wiper:'雨刷',light:'車燈',beam:'遠近燈',center:'回正視線'};
  const baseline={steer:{id:'a0',low:-1,high:1},gas:{id:'b7',low:0,high:1},brake:{id:'b6',low:0,high:1}};
  function read(key,fallback){try{return JSON.parse(localStorage.getItem(key))||fallback;}catch{return fallback;}}
  function save(key,value){try{localStorage.setItem(key,JSON.stringify(value));}catch{}}
  const binds={...defaults,...read('jp-bindings',{})}, calibration=read('jp-pedals',baseline);
  let capture='', held=new Set(), padIndex=null, callback=()=>{}, enabled=false;
  const $=id=>document.getElementById(id);
  $('dead').value=read('jp-deadzone',.04);
  $('dead').onchange=()=>save('jp-deadzone',Number($('dead').value));
  function bindings(){
    $('bindings').replaceChildren();
    for(const [key,label] of Object.entries(labels)){
      const row=document.createElement('div'),button=document.createElement('button');
      row.append(label,button);button.textContent=capture===key?'按下新鍵':binds[key];
      button.onclick=()=>{capture=key;bindings();};$('bindings').append(row);
    }
  }
  bindings();
  window.addEventListener('keydown',e=>{
    if(capture){
      e.preventDefault();
      if(e.code!=='Escape'){
        const other=Object.keys(binds).find(k=>binds[k]===e.code);
        if(other)binds[other]=binds[capture];
        binds[capture]=e.code;save('jp-bindings',binds);document.dispatchEvent(new Event('bindingschange'));
      }
      capture='';bindings();return;
    }
    if(!enabled)return;
    const key=Object.keys(binds).find(k=>binds[k]===e.code);
    if(key||e.code==='Escape'){
      e.preventDefault();if(!e.repeat)callback(key||'pause');if(enabled)held.add(e.code);
    }
  });
  window.addEventListener('keyup',e=>held.delete(e.code));
  function connectedPads(){
    try{return Array.from(navigator.getGamepads?.()||[]).filter(Boolean);}catch{return [];}
  }
  function pad(){
    const preference=$('padChoice').value;
    return connectedPads().find(p=>padIndex!==null?p.index===padIndex:preference===''||p.index===Number(preference));
  }
  function refreshPads(){
    const select=$('padChoice'),previous=select.value;
    select.replaceChildren(new Option('自動選擇',''));
    for(const p of connectedPads())select.add(new Option(p.id||'控制器 '+p.index,String(p.index)));
    if(Array.from(select.options).some(o=>o.value===previous))select.value=previous;
  }
  window.addEventListener('gamepadconnected',refreshPads);
  window.addEventListener('gamepaddisconnected',refreshPads);
  $('calibration').addEventListener('toggle',refreshPads);
  function raw(p,id){const i=Number(id.slice(1));return id[0]==='a'?p.axes[i]:p.buttons[i]?.value;}
  for(const key of ['steer','gas','brake']){
    const row=document.createElement('div'),sel=document.createElement('select');
    row.className='cal';row.append(key==='steer'?'方向':labels[key],sel);
    sel.setAttribute('aria-label',key+' 通道');
    for(const [prefix,name,count] of [['a','軸',16],['b','鍵',32]])for(let i=0;i<count;i++)sel.add(new Option(name+' '+i,prefix+i));
    sel.value=calibration[key].id;
    sel.onchange=()=>{calibration[key]={id:sel.value,low:key==='steer'?-1:0,high:1};save('jp-pedals',calibration);};
    const points=key==='steer'?[['low','最左'],['center','置中'],['high','最右']]:[['low','放開'],['high','踩滿']];
    for(const [field,title] of points){
      const b=document.createElement('button');b.textContent=title;b.onclick=()=>{
        const p=pad(),value=p&&raw(p,sel.value);
        if(!Number.isFinite(value)){$('padState').textContent='找不到此裝置通道';return;}
        calibration[key][field]=value;save('jp-pedals',calibration);
        $('padState').textContent=title+'讀值 '+value.toFixed(2);
      };row.append(b);
    }
    $('channels').append(row);
  }
  function analog(p,key){
    const c=calibration[key],v=raw(p,c.id);
    if(!Number.isFinite(v)||Math.abs(c.high-c.low)<.01)return null;
    const dead=Number($('dead').value);
    if(key==='steer'){
      const center=c.center??(c.low+c.high)/2;
      if(center<=Math.min(c.low,c.high)+.005||center>=Math.max(c.low,c.high)-.005)return null;
      const towardRight=(v-center)*(c.high-center)>0;
      const t=(v-center)/((towardRight?c.high:c.low)-center);
      return (towardRight?1:-1)*Math.max(0,(Math.min(1,t)-dead)/(1-dead));
    }
    const t=Math.max(0,Math.min(1,(v-c.low)/(c.high-c.low)));
    return Math.max(0,(t-dead)/(1-dead));
  }
  function sample(device){
    if(device==='keyboard')return {gas:+held.has(binds.gas),brake:+held.has(binds.brake),steer:+held.has(binds.right)-+held.has(binds.left)};
    const p=pad();if(!p)return null;
    const value={gas:analog(p,'gas'),brake:analog(p,'brake'),steer:analog(p,'steer')};
    if(Object.values(value).includes(null))return null;
    return value;
  }
  return {sample,binds,activate(fn){enabled=true;callback=fn;padIndex=pad()?.index??null;held.clear();},clear(){enabled=false;padIndex=null;held.clear();},usesPad(index){return padIndex===index;}};
})();
