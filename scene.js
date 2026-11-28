// Procedural road geometry in metres. All cameras query the same route and actors.
const drawScene = (() => {
  const roadWidth = 3.7;
  const worlds = new Map();
  const palette = {
    asphalt:'#55585a', patch:'#515457', wet:'#475157', snow:'#dfe5e5', ice:'#a6bdc9',
    track:'#c7d1d3', verge:'#b8b3a2', curb:'#dad5c7', mark:'#faf6d8', black:'#303b42',
    rail:'#b8c6c7', grass:'#91a581', leaf:'#537c69', darkLeaf:'#355a52', wood:'#82644e',
    ochre:'#bf9973', tile:'#596775', cream:'#e3dac7', plaster:'#cec2a9', shade:'#b0a892',
    glass:'#60777e', glare:'#a7b6af', red:'#be4d42', yellow:'#f5be59', blue:'#668fa5'
  };
  const rgb = {};
  for (const [key,hex] of Object.entries(palette)) {
    rgb[key]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
  }
  const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
  const mix=(a,b,t)=>a+(b-a)*t;
  function random(id){
    const n=Math.sin(id*78.233+41.37)*43758.5453;
    return n-Math.floor(n);
  }
  function local(origin,lateral,forward,y=0){
    const sn=Math.sin(origin.heading),cs=Math.cos(origin.heading);
    return [origin.x+cs*lateral+sn*forward,origin.z-sn*lateral+cs*forward,y];
  }
  function addGroup(groups,origin,radius=12){
    const group={x:origin.x,z:origin.z,radius,faces:[],signs:[]};
    groups.push(group);
    return group;
  }
  function face(group,material,...vertices){
    const center=vertices.reduce((a,v)=>[a[0]+v[0],a[1]+v[1]],[0,0]);
    group.faces.push({material,vertices,layer:vertices[0][2],x:center[0]/vertices.length,z:center[1]/vertices.length});
  }
  function box(group,o,x,z,w,d,base,top,colors){
    const a=local(o,x,z,base),b=local(o,x+w,z,base),c=local(o,x+w,z+d,base),e=local(o,x,z+d,base);
    const A=[a[0],a[1],top],B=[b[0],b[1],top],C=[c[0],c[1],top],E=[e[0],e[1],top];
    face(group,colors[0],a,b,B,A); face(group,colors[1],b,c,C,B);
    face(group,colors[0],c,e,E,C); face(group,colors[1],e,a,A,E);
    face(group,colors[2]||colors[0],A,B,C,E);
  }
  function buildWorld(cfg){
    const route=routes[cfg.route];
    const ground=[],objects=[];
    function elevation(distance){
      let y=0;
      for(let i=0;i<route.sections.length;i++){
        const part=route.sections[i],end=route.sections[i+1]?.start??route.length;
        if(distance<=part.start)break;
        y+=(Math.min(distance,end)-part.start)*part.grade;
      }
      return y;
    }
    const snowy=['snow','ice'].includes(cfg.surface);
    const roadMat=cfg.surface==='dry'?'asphalt':cfg.surface==='wet'?'wet':cfg.surface==='ice'?'ice':'snow';
    const paint=snowy?'cream':'mark';
    function at(s){
      const p=pointAt(clamp(s,0,route.length),cfg);
      const extra=s-clamp(s,0,route.length);
      return {x:p.x+Math.sin(p.heading)*extra,z:p.z+Math.cos(p.heading)*extra,heading:p.heading};
    }
    function strip(group,mat,start,end,left,right,height=.01,photographic=false){
      const a=at(start),b=at(end);
      face(group,mat,local(a,left,0,height),local(a,right,0,height),local(b,right,0,height),local(b,left,0,height));
      group.faces.at(-1).photographic=photographic;
    }
    function flat(group,p,mat,x0,x1,z0,z1,h=.01,photographic=false){
      face(group,mat,local(p,x0,z0,h),local(p,x1,z0,h),local(p,x1,z1,h),local(p,x0,z1,h));
      group.faces.at(-1).photographic=photographic;
    }
    const city=['city','cityExam','braking','basic'].includes(cfg.route);
    const upper=route.length+40;
    for(let s=-88;s<upper;s+=4){
      const p=at(s+2),g=addGroup(ground,p,11);
      if(!city){
        strip(g,snowy?'snow':'grass',s,s+4,-29,-3.69,-.09);
        strip(g,snowy?'snow':'grass',s,s+4,3.69,29,-.09);
        g.radius=31;
      }
      strip(g,roadMat,s,s+4,-roadWidth,roadWidth,0,true);
      if(!snowy){
        // Repairs and tyre wear are anchored to the map to avoid texture swimming.
        const k=random(s+cfg.seed);
        if(k>.78)strip(g,'patch',s+.35,s+.75+k,-2.6+k,-1.7+k,.001,true);
        if(k>.33)strip(g,'patch',s,s+3.8,1.1+k,1.14+k,.002);
      }
      if(!sectionAt(s,cfg).source.startsWith('無中央線')&&s%8===0)strip(g,paint,s,s+2.8,-.065,.065);
      for(const side of [-1,1]){
        const startBay=(cfg.route==='city'||cfg.route==='cityExam') && s<18 && s>=-4 && side===-1;
        if(!startBay){
          strip(g,'curb',s,s+4,side*3.7,side*3.82,.04);
          strip(g,snowy?'snow':city?'verge':'grass',s,s+4,side*3.82,side*(city?5.1:4.3),.03);
        }else{
          strip(g,roadMat,s,s+4,-6.7,-3.69,0,true);
          strip(g,paint,s,s+4,-6.6,-6.5);
          if(s%8===0)strip(g,paint,s,s+.12,-6.6,-3.8);
        }
        if(snowy){
          for(const wheel of [-.66,.66]){
            const x=side*1.85+wheel;
            strip(g,'track',s,s+4,x-.14,x+.14,.012,true);
          }
        }
      }
      if(sectionAt(s,cfg).divided){
        strip(g,'asphalt',s,s+4,4.9,12.3,0,true);
        strip(g,'curb',s,s+4,3.8,4.8,.48);
        if(s%8===0)strip(g,paint,s,s+2.8,8.53,8.64);
      }
      if(!city && s%12===0){
        const fence=addGroup(objects,p);
        for(const side of [-1,1]){
          if(!['highway','expressway'].includes(cfg.route) && side<0)continue;
          box(fence,p,side*4.25,-4,.12,.14,0,.84,['rail','shade','rail']);
          box(fence,p,side*4.25,-4,.11,12,.56,.76,['rail','shade','curb']);
        }
      }
    }
    // Cross streets extend both tangent approaches beyond the planned turn.
    for(const e of route.events.filter(e=>e.type==='turn'&&e.center)){
      const g=addGroup(ground,e.center,35);
      for(const heading of [e.entryHeading,e.exitHeading]){
        if(!Number.isFinite(heading))continue;
        const p={...e.center,heading};
        flat(g,p,roadMat,-3.7,3.7,-23,23,-.008,true);
      }
    }
    function townHouse(p,side,idx){
      const r=random(idx+cfg.seed),front=side*(7.6+r*1.8);
      const pos=local(p,front,0);
      const home={x:pos[0],z:pos[1],heading:p.heading+(side>0?-Math.PI/2:Math.PI/2)};
      const g=addGroup(objects,home,14);
      const shadow=addGroup(ground,home,15);
      const width=5.8+r*2,depth=4+r*1.5,h=r>.52?5:3.35;
      flat(shadow,home,snowy?'track':'shade',-width*.53,width*.53,-depth-.3,.65,.01);
      box(g,home,-width/2,-depth,width,depth,0,h,[r>.4?'cream':'ochre','shade','plaster']);
      const roofHeight=h+1.25;
      const roofMat=snowy?'snow':r>.65?'wood':'tile';
      for(const sideX of [-1,1]){
        const eave=sideX*(width/2+.38);
        face(g,roofMat,local(home,eave,.48,h-.12),local(home,0,.48,roofHeight),
          local(home,0,-depth-.48,roofHeight),local(home,eave,-depth-.48,h-.12));
      }
      face(g,'plaster',local(home,-width/2,0,h),local(home,width/2,0,h),local(home,0,0,roofHeight));
      for(let row=0;row<(h>4?2:1);row++){
        for(const x of [-width*.28,width*.22]){
          const y=1+2.1*row;
          face(g,'wood',local(home,x-1,.025,y-.12),local(home,x+1,.025,y-.12),local(home,x+1,.025,y+1.03),local(home,x-1,.025,y+1.03));
          for(const dx of [-.92,.04]){
            face(g,'glass',local(home,x+dx,.045,y),local(home,x+dx+.85,.045,y),local(home,x+dx+.85,.045,y+.92),local(home,x+dx,.045,y+.92));
          }
        }
      }
      // Door, rain canopy and side-wall windows break up the repeated facades.
      const doorX=width*.02;
      face(g,'wood',local(home,doorX-.42,.07,.1),local(home,doorX+.42,.07,.1),
        local(home,doorX+.42,.07,1.9),local(home,doorX-.42,.07,1.9));
      box(g,home,doorX-.68,0,1.36,.50,1.92,2.02,['tile','tile','tile']);
      for(const wall of [-1,1])for(const along of [-depth*.7,-depth*.28]){
        const x=wall*(width/2+.05);
        face(g,'glass',local(home,x,along-.46,1.2),local(home,x,along+.46,1.2),
          local(home,x,along+.46,2.13),local(home,x,along-.46,2.13));
      }
      box(g,home,-width*.5,.7,width*.65,.2,0,.63,['plaster','shade','curb']);
    }
    function tree(p,side,i){
      const a=local(p,side*(7.5+random(i)*5),0),o={x:a[0],z:a[1],heading:p.heading};
      const g=addGroup(objects,o,12),h=4.4+random(i+3)*4;
      box(g,o,-.16,-.16,.32,.32,0,h*.42,['wood','wood']);
      for(let l=0;l<2;l++){
        const y=h*(.24+l*.27),r=1.8-l*.5;
        for(let j=0;j<5;j++){
          const point=n=>local(o,r*Math.sin(n*Math.PI*.4),r*Math.cos(n*Math.PI*.4),y);
          face(g,snowy&&l?'snow':j%2?'leaf':'darkLeaf',point(j),point(j+1),local(o,0,0,y+h*.49));
        }
      }
    }
    for(let s=-66,i=0;s<upper;s+=14,i++){
      for(const side of [-1,1]){
        const p=at(s+side*2);
        if(route.events.some(e=>e.type==='turn'&&Math.abs(e.s-s)<16))continue;
        if(city&&i%4!==1)townHouse(p,side,i*3+side);
        else tree(p,side,i*3+side);
      }
      if(city&&i%2===0){
        const p=at(s),next=at(s+28),g=addGroup(objects,p,32);
        box(g,p,5.2,0,.20,.20,0,7.6,['shade','tile','curb']);
        box(g,p,4.8,-.1,1.25,.16,7.1,7.22,['black','black']);
        for(const x of [4.9,5.5]){
          const a=local(p,x,0,7.4),b=local(next,x,0,7.4),m=[(a[0]+b[0])/2,(a[1]+b[1])/2,6.75];
          for(const [u,v] of [[a,m],[m,b]])face(g,'black',u,v,[v[0],v[1],v[2]+.03],[u[0],u[1],u[2]+.03]);
        }
      }
    }
    for(const e of route.events){
      const g=addGroup(ground,at(e.s));
      if(['stop','signal','rail','finish'].includes(e.type))strip(g,paint,e.s,e.s+.32,-3.6,-.1);
      if(e.type==='crosswalk'){
        for(let x=-3.5;x<3.6;x+=.9)strip(g,paint,e.s-1.3,e.s+1.3,x,x+.48);
      }
      if(e.type==='rail'){
        for(const dz of [2,3.1])strip(g,'black',e.s+dz,e.s+dz+.12,-4.8,4.8);
      }
      if(['stop','signal','rail','chains','closure','finish','crosswalk','turn','curve','merge','exit'].includes(e.type)){
        const p=at(e.type==='turn'?e.s-5:e.s);
        const offset=e.type==='closure'&&Number.isFinite(e.x)?0:e.type==='crosswalk'?4.1:e.type==='turn'?-5.2:-4.1;
        const height=e.type==='turn'?3.4:2.8;
        const location=e.type==='closure'&&Number.isFinite(e.x)?{x:e.x,z:e.z,heading:e.heading}:p;
        const g=addGroup(objects,location,8);
        box(g,location,offset,-.05,.085,.085,0,height-(e.type==='stop'?.45:.24),['rail','shade']);
        const sign={p:local(location,offset,0,height),type:e.type,label:e.label,event:e};
        g.signs.push(sign);

        if(e.type==='closure'){
          for(let j=-3;j<0;j++){
            box(g,location,j,0,.46,.25,.5,.95,['yellow','black']);
            box(g,location,j+.46,0,.48,.25,.5,.95,['black','black']);
          }
        }
      }
    }
    for(const section of route.sections){
      if(section.class?!section.restrictions:section.source.startsWith('無中央線')||section.source==='有中央線的一般道路')continue;
      const o=at(section.start+1),g=addGroup(objects,o);
      box(g,o,-4.1,0,.085,.085,0,2.23,['rail','shade']);
      g.signs.push({p:local(o,-4.1,0,2.6),type:'speed',s:section.start});
    }
    if(route.sections.some(section=>section.grade)){
      const heights=new Map();
      function lift(v){
        const key=v[0]+','+v[1];
        if(!heights.has(key))heights.set(key,elevation(roadAt({x:v[0],z:v[1],heading:0,time:0},cfg).s));
        return [v[0],v[1],v[2]+heights.get(key)];
      }
      for(const g of [...ground,...objects]){
        for(const f of g.faces)f.vertices=f.vertices.map(lift);
        for(const sign of g.signs)sign.p=lift(sign.p);
      }
    }
    return {ground,objects,elevation};
  }
  function vehicles(actors,cfg,t){
    const groups=[];
    for(const [i,a] of actors.entries()){
      const g=addGroup(groups,a),o={...a,heading:a.heading||0};
      if(a.kind==='pedestrian'){
        const step=Math.sin(t*8)*.18;
        // Rounded head, coat and counter-swinging limbs keep a crossing
        // pedestrian recognisable even when viewed directly from the side.
        const ellipsoid=(x,z,y,rx,rz,ry,color)=>{
          const ring=(angle,lat)=>local(o,x+rx*Math.cos(lat)*Math.sin(angle),
            z+rz*Math.cos(lat)*Math.cos(angle),y+ry*Math.sin(lat));
          for(let row=0;row<4;row++){
            const lo=(row/4-.5)*Math.PI,hi=((row+1)/4-.5)*Math.PI;
            for(let col=0;col<7;col++){
              const a=col/7*Math.PI*2,b=(col+1)/7*Math.PI*2;
              face(g,color,ring(a,lo),ring(b,lo),ring(b,hi),ring(a,hi));
            }
          }
        };
        for(const side of [-1,1]){
          const x=side*.115,z=step*side;
          box(g,o,x-.068,z-.055,.14,.15,.07,.39,['tile','black']);
          box(g,o,x-.08,z*.5-.065,.16,.17,.36,.81,['tile','black']);
          box(g,o,x-.079,z-.05,.16,.24,.01,.10,['black','black']);
          ellipsoid(side*.232,-z*.53,1.10,.067,.08,.22,'wood');
          ellipsoid(side*.24,-z*.95,.92,.05,.055,.08,'ochre');
        }
        ellipsoid(0,0,1.10,.235,.145,.365,'wood');
        ellipsoid(0,0,1.52,.115,.116,.155,'ochre');
        ellipsoid(0,-.012,1.61,.117,.118,.098,'black');
      }else if(a.kind==='train'){
        box(g,o,-1.3,-5.8,2.6,11.6,.23,3.4,['rail','curb']);
        box(g,o,-1.32,-5.82,2.64,11.64,1.03,1.32,['leaf','leaf']);
        for(let z=-5;z<5;z+=2)box(g,o,-1.31,z,2.62,1.43,1.6,2.75,['glass','glass']);
      }else{
        const color=['blue','cream','red'][i%3];
        box(g,o,-.91,-2.14,1.82,4.28,.16,.35,['black','black']);
        box(g,o,-.91,-2.12,1.82,4.24,.32,.95,[color,color]);
        box(g,o,-.74,-1.30,1.48,2.5,.94,1.52,['glass','glass',color]);
        for(const x of [-.78,.51]){
          box(g,o,x,2.15,.27,.09,.57,.74,[cfg.night?'mark':'cream','rail']);
          box(g,o,x,-2.22,.27,.09,.58,.75,['red','red']);
        }
        box(g,o,-.20,-2.16,.40,.035,.36,.5,['mark','mark']);
      }
    }
    return groups;
  }
  function polygon(c,points,color){
    c.fillStyle=color; c.beginPath();
    points.forEach((v,i)=>i?c.lineTo(v[0],v[1]):c.moveTo(v[0],v[1]));
    c.closePath();c.fill();
  }
  function roundRect(c,x,y,w,h,r,color){
    c.fillStyle=color;c.beginPath();c.roundRect(x,y,w,h,r);c.fill();
  }
  function signFace(c,sign,x,y,size,s,cfg){
    c.save();c.translate(x,y);c.scale(size,size);
    c.lineWidth=.06;c.textAlign='center';c.textBaseline='middle';
    c.font='bold .37px system-ui,sans-serif';
    if(sign.type==='speed'){
      const speedRule=sectionAt(sign.s,cfg,s.time);
      c.fillStyle='#eceddf';c.strokeStyle='#c74640';
      c.beginPath();c.arc(0,0,.39,0,2*Math.PI);c.fill();c.stroke();
      c.fillStyle='#25364a';c.font='bold .34px sans-serif';c.fillText(String(speedRule.limit),0,.025);
    }else if(sign.type==='stop'){
      const triangle=[[-.50,-.35],[.5,-.35],[0,.48]];
      polygon(c,triangle,'#f4eddf');polygon(c,triangle.map(([x,y])=>[x*.89,y*.89]),'#b73c3a');
      c.fillStyle='white';c.font='bold .17px sans-serif';c.fillText('止まれ',0,-.12);
    }else if(sign.type==='signal'){
      roundRect(c,-.72,-.23,1.44,.46,.11,'#343c3e');
      const phase=signalAspect(s,cfg,sign.event);
      const flashing=phase.startsWith('flashing-');
      const aspect=flashing?(Math.floor(s.time*2)%2?'off':phase.slice(9)):phase;
      ['green','amber','red'].forEach((a,i)=>{
        c.beginPath();c.fillStyle=aspect===a?['#44dfaf','#ffd061','#ff6c63'][i]:'#535956';
        c.arc(-.44+i*.44,0,.15,0,Math.PI*2);c.fill();
      });
    }else if(sign.type==='crosswalk'){
      polygon(c,[[-.40,.33],[.40,.33],[0,-.4]],'#faf4e3');
      polygon(c,[[-.33,.29],[.33,.29],[0,-.32]],'#386c99');
      c.strokeStyle='#faf6df';c.lineWidth=.04;c.beginPath();
      c.moveTo(.03,-.1);c.lineTo(-.02,.04);c.lineTo(-.13,.18);c.moveTo(-.02,.04);c.lineTo(.1,.18);c.stroke();
    }else if(sign.type==='rail'){
      c.strokeStyle='#e2ac44';c.lineWidth=.12;c.beginPath();
      c.moveTo(-.37,-.4);c.lineTo(.37,.08);c.moveTo(.37,-.4);c.lineTo(-.37,.08);c.stroke();
      const active=signalAspect(s,cfg,sign.event)==='red';
      for(let i=0;i<2;i++){
        c.fillStyle=active&&Math.floor(s.time*2)%2===i?'#ff514a':'#433b36';
        c.beginPath();c.arc(-.19+i*.38,.24,.15,0,Math.PI*2);c.fill();
      }
    }else{
      const labels={turn:sign.event?.direction==='left'?'←':'→',rail:'踏切',chains:'チェーン',closure:'通行止',finish:'停止位置',curve:'カーブ',merge:'合流',exit:'出口'};
      const text=labels[sign.type]||sign.label;
      roundRect(c,-.7,-.25,1.4,.5,.04,sign.type==='closure'?'#a13b35':sign.type==='rail'?'#9e701f':'#365f6a');
      c.fillStyle='#fff9e9';c.font='bold .25px sans-serif';c.fillText(text,0,.01,1.28);
    }
    c.restore();
  }
  function backdrop(c,w,h,horizon,cfg,heading){
    const snow=cfg.weather==='blizzard'||cfg.weather==='snow',rain=cfg.weather==='rain';
    const grad=c.createLinearGradient(0,0,0,horizon+5);
    grad.addColorStop(0,cfg.night?'#192438':snow?'#aebdc7':rain?'#8c9eaa':'#7eafc9');
    grad.addColorStop(1,cfg.night?'#52606a':snow?'#e0e5e5':rain?'#c5d0d0':'#e4e8db');
    c.fillStyle=grad;c.fillRect(0,0,w,horizon+8);
    if(!snow&&!rain){
      const sun=w*(.77+.38*Math.sin(heading+1.9));
      c.fillStyle=cfg.night?'#edeedb':'#fff3cb';c.beginPath();c.arc(sun,horizon*.36,h*.036,0,Math.PI*2);c.fill();
    }
    for(let layer=0;layer<2;layer++){
      const points=[[0,horizon+5]];
      for(let i=0;i<=32;i++){
        const angle=heading+(i/32-.5)*1.4;
        const ridge=(.4+.17*Math.sin(angle*7+layer)+.29*Math.cos(angle*3.2+layer)+.12*Math.cos(angle*21));
        points.push([w*i/32,horizon-h*(layer?.055:.14)*ridge]);
      }
      points.push([w,horizon+5]);
      polygon(c,points,cfg.night?(layer?'#34444a':'#43505b'):snow?(layer?'#a6b4b3':'#b9c5c7'):(layer?'#90a497':'#a9bbad'));
    }
    c.fillStyle=cfg.night?'#343e40':snow?'#d6dddd':'#acb599';
    c.fillRect(0,horizon+3,w,h-horizon);
  }
  // The photographic luminance tile is bundled synchronously so file://
  // works without fetch, image decoding races, or cross-origin canvas reads.
  const photoPatterns=new WeakMap();
  let photoTile;
  function getAsphaltPattern(c){
    if(typeof asphaltPhotoLuma==='undefined')return null;
    if(photoPatterns.has(c))return photoPatterns.get(c);
    if(!photoTile){
      const raw=atob(asphaltPhotoLuma);
      photoTile=document.createElement('canvas');photoTile.width=photoTile.height=512;
      const context=photoTile.getContext('2d'),image=context.createImageData(512,512);
      for(let y=0;y<512;y++)for(let x=0;x<512;x++){
        const u=x<256?x:511-x,v=y<256?y:511-y;
        const measured=raw.charCodeAt(v*256+u);
        // An offset, rotated copy breaks up the mirrored aggregate.
        const secondary=raw.charCodeAt(((u+79)%256)*256+((v+131)%256));
        const deviation=.82*(measured-81)+.18*(secondary-81);
        const i=4*(512*y+x),tone=deviation>0?255:0;
        image.data[i]=image.data[i+1]=image.data[i+2]=tone;
        image.data[i+3]=Math.min(126,Math.abs(deviation)*7);
      }
      context.putImageData(image,0,0);
    }
    const pattern=c.createPattern(photoTile,'repeat');
    photoPatterns.set(c,pattern);return pattern;
  }
  function depthClip(points,bound,keepFar){
    const clipped=[];let prev=points.at(-1);
    for(const p of points){
      const a=keepFar?prev[1]>=bound:prev[1]<=bound,b=keepFar?p[1]>=bound:p[1]<=bound;
      if(a!==b){
        const t=(bound-prev[1])/(p[1]-prev[1]);
        clipped.push([mix(prev[0],p[0],t),bound,mix(prev[2],p[2],t)]);
      }
      if(b)clipped.push(p);
      prev=p;
    }
    return clipped;
  }
  function texturedRoad(c,points,pattern,px,camera,sin,cos,opacity){
    const scale=256/2.1;
    const least=Math.min(...points.map(p=>p[1])),greatest=Math.max(...points.map(p=>p[1]));
    if(least>=40||greatest<=1)return;
    const savedAlpha=c.globalAlpha;
    // Subdivide in camera depth before affine mapping. Each triangle samples
    // stable world X/Z coordinates; projection uses the actual road height.
    const bounds=[.42,2,3.2,4.8,6.6,8.8,12,16,22,29,40];
    const matrix=new DOMMatrix();
    for(let k=1;k<bounds.length;k++){
      const low=bounds[k-1],high=bounds[k];
      if(low>=greatest||high<=least)continue;
      let band=points;
      if(low>least)band=depthClip(band,low,true);
      if(high<greatest&&band.length)band=depthClip(band,high,false);
      if(band.length<3)continue;
      const corners=band.map(p=>{
        const [x,y]=px(p);
        return {x,y,u:(camera.x+p[0]*cos+p[1]*sin)*scale,
          v:(camera.z-p[0]*sin+p[1]*cos)*scale};
      });
      const a=corners[0],depth=(Math.max(low,least)+Math.min(high,greatest))*.5;
      c.globalAlpha=opacity*clamp((40-depth)/24,0,1);
      for(let i=1;i+1<corners.length;i++){
        const b=corners[i],d=corners[i+1];
        const bu=b.u-a.u,bv=b.v-a.v,du=d.u-a.u,dv=d.v-a.v;
        const determinant=bu*dv-bv*du;
        if(Math.abs(determinant)<1e-7)continue;
        matrix.a=((b.x-a.x)*dv-(d.x-a.x)*bv)/determinant;
        matrix.b=((b.y-a.y)*dv-(d.y-a.y)*bv)/determinant;
        matrix.c=((d.x-a.x)*bu-(b.x-a.x)*du)/determinant;
        matrix.d=((d.y-a.y)*bu-(b.y-a.y)*du)/determinant;
        matrix.e=a.x-matrix.a*a.u-matrix.c*a.v;
        matrix.f=a.y-matrix.b*a.u-matrix.d*a.v;
        pattern.setTransform(matrix);c.fillStyle=pattern;
        c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);c.lineTo(d.x,d.y);c.closePath();c.fill();
      }
    }
    c.globalAlpha=savedAlpha;
  }
  function cameraView(c,w,h,camera,world,actors,state,cfg,mirror){
    const heading=camera.heading,sin=Math.sin(heading),cos=Math.cos(heading);
    const f=w*.5/Math.tan(camera.fov*Math.PI/360),hz=h*(mirror?.45:.455);
    const half=w*.5,aspect=half/f,near=.42;
    const pattern=mirror?null:getAsphaltPattern(c);
    const visibility=cfg.weather==='blizzard'?48:cfg.weather==='snow'?105:cfg.weather==='rain'?145:225;
    const far=mirror?Math.min(visibility,90):visibility;
    backdrop(c,w,h,hz,cfg,heading);
    const fog=cfg.night?[49,62,71]:cfg.weather==='blizzard'?[210,219,220]:[171,188,181];
    const colors=new Map();
    function shade(mat,depth,lateral){
      const fogLevel=Math.min(16,Math.floor(16*depth/far));
      const reach=state.light===2?(state.beam?95:48):state.light===1?8:2;
      const yaw=heading-state.heading;
      const forward=depth*Math.cos(yaw)-lateral*Math.sin(yaw);
      const across=lateral*Math.cos(yaw)+depth*Math.sin(yaw);
      const illuminated=!mirror&&state.light>0&&forward>0&&Math.abs(across)<1.3+forward*(state.beam?.30:.49);
      const lightLevel=cfg.night?Math.round(12*clamp(.22+(illuminated?.8:0)*Math.max(0,1-depth/reach),.22,1)):12;
      const key=mat+'_'+fogLevel+'_'+lightLevel;
      let color=colors.get(key);
      if(!color){
        const values=rgb[mat]||rgb.asphalt;
        const opacity=clamp((fogLevel/16)**2*(cfg.weather==='blizzard'?.98:.76),0,1);
        color='rgb('+values.map((v,i)=>Math.round(mix(v*lightLevel/12,fog[i],opacity))).join(',')+')';
        colors.set(key,color);
      }
      return color;
    }
    function coords(p){
      const dx=p[0]-camera.x,dz=p[1]-camera.z;
      return [dx*cos-dz*sin,dx*sin+dz*cos,p[2]-camera.eye];
    }
    const px=p=>[half+p[0]*f/p[1],hz-p[2]*f/p[1]];
    function renderGroupList(list,ground){
      const items=[];
      for(const group of list){
        const dx=group.x-camera.x,dz=group.z-camera.z,d=dx*sin+dz*cos,l=dx*cos-dz*sin;
        if(d < -group.radius || d>far+group.radius || Math.abs(l)>Math.max(0,d)*aspect+group.radius*(1+aspect))continue;
        for(const face of group.faces){
          const dx=face.x-camera.x,dz=face.z-camera.z;
          const depth=dx*sin+dz*cos;
          items.push({face,depth,lateral:dx*cos-dz*sin});
        }
        for(const sign of group.signs){
          const at=coords(sign.p);
          if(at[1]>near)items.push({sign,at,depth:at[1],lateral:at[0]});
        }
      }
      if(ground){
        // Paint and wheel tracks remain visible from both travel directions.
        const layer=item=>item.face.layer;
        items.sort((a,b)=>layer(a)-layer(b)||b.depth-a.depth);
      }else items.sort((a,b)=>b.depth-a.depth);
      for(const item of items){
        if(item.sign){
          const [x,y]=px(item.at);signFace(c,item.sign,x,y,f/item.depth,state,cfg);continue;
        }
        let points=item.face.vertices.map(coords);
        if(points.every(p=>p[1]<near))continue;
        if(points.some(p=>p[1]<near)){
          const clipped=[];
          let prev=points[points.length-1];
          for(const p of points){
            if((prev[1]>=near)!==(p[1]>=near)){
              const t=(near-prev[1])/(p[1]-prev[1]);
              clipped.push([mix(prev[0],p[0],t),near,mix(prev[2],p[2],t)]);
            }
            if(p[1]>=near)clipped.push(p);
            prev=p;
          }
          points=clipped;
        }
        if(points.every(p=>p[0]<-p[1]*aspect)||points.every(p=>p[0]>p[1]*aspect))continue;
        const projected=points.map(px);
        const mat=item.face.material;
        const color=shade(mat,Math.max(0,item.depth),item.lateral);
        polygon(c,projected,color);
        if(ground&&['asphalt','ice','snow','wet'].includes(mat)){
          // Overlap subpixel edges of adjacent road quads at the horizon.
          c.strokeStyle=color;c.lineWidth=.55;c.stroke();
        }
        if(pattern&&ground&&item.face.photographic){
          const coverage=mat==='track'?.27:mat==='snow'?.085:mat==='ice'?.3:mat==='wet'?.65:1;
          const light=cfg.night?(state.light===2?.53:.18):1;
          texturedRoad(c,points,pattern,px,camera,sin,cos,coverage*light);
        }
      }
    }
    renderGroupList(world.ground,true);
    renderGroupList(world.objects.concat(actors),false);
  }
  const fixedDrops=Array.from({length:540},(_,i)=>[random(i*7)*1000,random(i*7+1)*356,random(i*7+2),random(i*7+3)]);
  function windshield(c,s,cfg){
    const wet=cfg.weather!=='clear',snow=cfg.weather!=='rain',t=s.time||0;
    const period=[0,4,1.5,.76][s.wiper||0];
    const sweep=period?Math.min(.94,period):0;
    const phase=period?(t%period)/sweep:0;
    const angle=-2.96+(phase<1?Math.sin(phase*Math.PI)*1.81:0);
    const arms=[[450,342,338],[958,345,322]];
    if(wet){
      const density=cfg.weather==='blizzard'?540:snow?275:220;
      c.save();
      for(let i=0;i<density;i++){
        const [x,y,k,v]=fixedDrops[i];
        let age=Infinity;
        if(period){
          for(const [ox,oy,r] of arms){
            const dx=x-ox,dy=y-oy,distance=Math.hypot(dx,dy);
            const fraction=(Math.atan2(dy,dx)+2.96)/1.81;
            if(distance<35||distance>r||fraction<0||fraction>1)continue;
            const a=Math.asin(fraction)/Math.PI*sweep;
            for(const crossing of [a,sweep-a]){
              age=Math.min(age,((t-crossing)%period+period)%period);
            }
          }
        }
        const opacity=clamp((age-.08-v*.28)*.66,0,snow?.7:.51);
        if(opacity<=0)continue;
        c.globalAlpha=opacity;c.fillStyle=snow?'#f3f8f4':'#c7dce0';
        c.beginPath();c.ellipse(x,y,1.1+k*1.9,snow?1.4+v*1.3:2+v*3,.28,0,Math.PI*2);c.fill();
      }
      c.globalAlpha=snow?.74:.48;
      c.strokeStyle=snow?'#f4f8f7':'#c4d9e3';c.lineWidth=snow?1.75:1;
      c.beginPath();
      for(let i=0;i<density/3;i++){
        const [bx,by,k]=fixedDrops[i];
        const x=(bx+t*(snow?16:25)*(1+k))%1000;
        const y=(by+t*(snow?29:170)*(1+k))%348;
        c.moveTo(x,y);c.lineTo(x+(snow?1.5:2),y+(snow?2.1:9));
      }
      c.stroke();c.restore();
    }
    for(const [x,y,r] of arms){
      const blade=period?angle:-2.96;
      c.lineCap='round';c.strokeStyle='#344149';c.lineWidth=3;
      c.beginPath();c.moveTo(x,y);c.lineTo(x+Math.cos(blade)*r*.68,y+Math.sin(blade)*r*.68);c.stroke();
      c.lineWidth=5;c.strokeStyle='#202b31';c.beginPath();
      c.moveTo(x+Math.cos(blade)*r*.42,y+Math.sin(blade)*r*.42);
      c.lineTo(x+Math.cos(blade)*r,y+Math.sin(blade)*r);c.stroke();
    }
  }
  function cockpit(c,s,cfg,world,actors){
    const shift=-Math.sin(s.look||0)*350;
    c.save();c.translate(shift,0);
    const eyeShift=((cfg.eye||1.3)-1.3)*45;
    c.translate(0,eyeShift);
    // Left hood corner remains visible from the offset driver eye.
    polygon(c,[[-100,320],[126,293],[309,294],[663,304],[964,317],[1000,340],[-100,340]],cfg.night?'#687078':'#a7b3b3');
    polygon(c,[[-170,0],[8,0],[92,261],[146,321],[100,337],[-50,204]],'#344044');
    polygon(c,[[7,0],[17,0],[106,260],[149,319],[140,317],[88,262]],'#7b8683');
    polygon(c,[[1005,-10],[1060,-10],[1008,206],[915,327],[869,327],[919,248]],'#384144');
    polygon(c,[[987,-10],[1005,-10],[929,247],[886,322],[868,327],[916,242]],'#83908d');
    roundRect(c,458,-15,11,39,3,'#253037');
    const mirror=(x,y,w,h,offset,yaw,fov)=>{
      roundRect(c,x-4,y-4,w+8,h+8,8,'#263235');
      c.save();c.beginPath();c.roundRect(x,y,w,h,5);c.clip();c.translate(x+w,y);c.scale(-1,1);
      const pos=local(s,offset,offset===0?-.6:.6);
      cameraView(c,w,h,{x:pos[0],z:pos[1],eye:world.elevation(s.s)+(cfg.eye||1.3),heading:s.heading+Math.PI+yaw,fov},world,actors,s,cfg,true);
      if(offset){
        // The inner edge of each wing mirror catches the flank and side repeater.
        const edge=offset<0?0:w,inside=offset<0?1:-1;
        polygon(c,[[edge,h*.45],[edge+inside*w*.09,h*.59],[edge+inside*w*.15,h],[edge,h]],cfg.night?'#48565c':'#91a1a2');
        if(s.signal===Math.sign(offset)&&Math.floor(s.time*2)%2===0){
          c.fillStyle='#ffbc56';c.fillRect(edge+inside*w*.065,h*.68,w*.04,1.9);
        }
      }
      if(cfg.weather==='snow'||cfg.weather==='blizzard'){
        c.fillStyle='rgba(237,245,244,.68)';
        for(let i=0;i<25;i++){const xx=random(i+97)*w,yy=random(i+37)*h;c.fillRect(xx,yy,1.2,1.5);}
      }
      c.restore();
    };
    mirror(367,17,176,40,0,0,46);
    mirror(-3,242,82,46,-.99,.22,53);
    mirror(921,239,79,48,.99,-.22,52);
    const dash=c.createLinearGradient(0,302,0,440);
    dash.addColorStop(0,'#536061');dash.addColorStop(.22,'#354344');dash.addColorStop(.27,'#263334');dash.addColorStop(.67,'#263133');dash.addColorStop(1,'#171f20');
    c.beginPath();c.moveTo(-460,342);c.quadraticCurveTo(130,273,432,311);
    c.quadraticCurveTo(622,327,664,313);c.quadraticCurveTo(834,290,1440,342);
    c.lineTo(1500,490);c.lineTo(-460,490);c.fillStyle=dash;c.fill();
    roundRect(c,74,350,255,12,4,'#182427');
    for(let i=0;i<28;i++){c.fillStyle='#435055';c.fillRect(80+i*8.8,352,1.8,7);}
    c.beginPath();c.ellipse(693,393,121,63,0,Math.PI,Math.PI*2);c.lineTo(814,436);c.lineTo(572,436);c.fillStyle='#152023';c.fill();
    c.beginPath();c.arc(693,395,49,Math.PI*.98,Math.PI*2.02);c.strokeStyle='#707d79';c.lineWidth=2;c.stroke();
    c.font='500 28px system-ui,sans-serif';c.textBaseline='middle';c.textAlign='center';c.fillStyle='#e0efda';c.fillText(Math.round(s.v*3.6),693,379);
    c.font='10px system-ui,sans-serif';c.fillStyle='#a3bdb4';c.fillText('km/h',693,397);
    if(s.light){c.fillStyle=s.beam&&s.light===2?'#71b5ff':'#8dd3a9';c.fillText(s.light===2?(s.beam?'遠燈':'近燈'):'位置燈',757,385);}
    if(s.signal&&Math.floor(s.time*2)%2===0){
      c.fillStyle='#80e8a7';c.font='bold 19px sans-serif';c.fillText(s.signal<0?'◀':'▶',s.signal<0?626:763,370);
    }
    c.save();c.translate(693,425);c.rotate(s.steer*.95);
    c.strokeStyle='#151d20';c.lineWidth=19;c.beginPath();c.arc(0,0,104,0,Math.PI*2);c.stroke();
    c.strokeStyle='#424f50';c.lineWidth=3;c.beginPath();c.arc(0,0,111,Math.PI,Math.PI*2);c.stroke();
    polygon(c,[[-102,-19],[-49,-7],[-22,-18],[24,-18],[48,-6],[104,-18],[100,-2],[39,13],[15,46],[-15,46],[-39,12],[-101,-3]],'#344043');
    roundRect(c,-28,-13,56,30,10,'#263235');
    c.strokeStyle='#87938e';c.lineWidth=2;c.beginPath();c.ellipse(0,-1,8,4,0,0,Math.PI*2);c.stroke();
    c.restore();c.restore();
  }
  return function drawScene(canvas,state,config){
    const c=canvas.getContext('2d');
    const cfg={...config,seed:Number(config.seed)||0};
    const key=[cfg.route,cfg.surface,cfg.seed,cfg.date].join('|');
    if(!worlds.has(key)){
      if(worlds.size>8)worlds.delete(worlds.keys().next().value);
      worlds.set(key,buildWorld(cfg));
    }
    const world=worlds.get(key);
    const roadActors=scenarioActors(state,cfg);
    const actors=vehicles(roadActors,cfg,state.time);
    for(const [i,g] of actors.entries()){
      const elevation=world.elevation(roadActors[i].s);
      if(elevation)for(const face of g.faces)face.vertices=face.vertices.map(([x,z,y])=>[x,z,y+elevation]);
    }
    const eye=local(state,.43,-.28);
    c.save();c.scale(canvas.width/1000,canvas.height/440);
    cameraView(c,1000,440,{x:eye[0],z:eye[1],eye:world.elevation(state.s)+(cfg.eye||1.3),
      heading:state.heading+(state.look||0),fov:cfg.fov||82},world,actors,state,cfg,false);
    windshield(c,state,cfg);cockpit(c,state,cfg,world,actors);
    c.restore();
  };
})();
