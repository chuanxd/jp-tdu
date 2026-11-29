import test from 'node:test';
import assert from 'node:assert/strict';
import { routes, initialState, pointAt, roadAt, step, outcome, sectionAt, hazardsAt, effectiveGrip, scenarioActors, signalAspect, dt, vehicleFor, routeFor, frontProgress, vehicleModels, surfaces, blackIceGrip, ruleVersion } from '../src/core/simulation.js';
function place(config,s,offset=-1.75) {
  const pose=pointAt(s,config,offset);
  return Object.assign(initialState(config),pose,{travelHeading:pose.heading});
}
function runUntil(state,input,config,predicate,maxFrames=3600) {
  for(let i=0;i<maxFrames && !predicate(state) && !outcome(state);i++) step(state,input,config);
  return state;
}
test('each lane graph has increasing distance and contiguous poses',()=>{
  for(const [route,map] of Object.entries(routes)){
    const config={route};
    assert(map.events.find(e=>e.type==='finish'));
    for(let s=0;s<map.length;s+=.7){
      const pose=pointAt(s,config,-1.75),road=roadAt(pose,config);
      assert(Math.abs(s-road.s)<.4,route+' near '+s);
      assert(Math.abs(road.offset+1.75)<.04);
    }
  }
});
test('the comparison run has the same initial speed and longer stopping distances on slippery surfaces',()=>{
  const distances=[];
  for(const surface of ['dry','wet','snow','ice']){
    const config={route:'braking',surface},state=initialState(config);
    assert.equal(state.v,30/3.6);
    runUntil(state,{brake:1},config,s=>s.v===0);
    assert.equal(state.v,0);
    distances.push(state.brakingDistance);
  }
  assert(distances.every((d,i)=>i===0 || d>distances[i-1]));
});
test('the original stationary course includes line-before, rolling-over and out-of-bounds results',()=>{
  const cfg={route:'basic'};
  assert.equal(initialState(cfg).v,0);
  assert.deepEqual(scenarioActors(initialState(cfg),cfg),[]);
  const stopped=place(cfg,59.5);
  step(stopped,{},cfg);assert.match(outcome(stopped),/停穩/);
  const rolling=place(cfg,60.05);rolling.v=4;step(rolling,{},cfg);assert.match(outcome(rolling),/越過/);
  const edge=place(cfg,4,-3.6);step(edge,{},cfg);assert.match(outcome(edge),/邊界/);
});
test('date, assigned signs, both directions of zone transition and variable sign phase select limits',()=>{
  const cfg={route:'city',date:'2026-09-01'};
  assert.equal(sectionAt(60,{...cfg,date:'2026-08-31'}).limit,60);
  for(const [s,expected] of [[64.99,30],[65,40],[151.9,40],[152,30],[151.9,40],[63,30]])
    assert.equal(sectionAt(s,cfg).limit,expected);
  assert.equal(sectionAt(68,{...cfg,date:'2020-01-01'}).limit,40);
  assert.equal(sectionAt(188,{route:'highway'},35).limit,60);
  assert.equal(sectionAt(188,{route:'highway'},70).limit,80);
});
test('a line stop clears its own violation but not a later failure to yield',()=>{
  const cfg={route:'city',seed:0},state=place(cfg,57.8);
  step(state,{},cfg);
  assert(state.stops['stop@60']);
  state.frame=60;state.time=1;
  runUntil(state,{gas:1},cfg,s=>s.s>63);
  assert(!state.events.some(e=>e.code==='stop'));
  assert(state.events.some(e=>e.code==='yield' || e.code==='collision'));
  const rolling=place(cfg,58.08);rolling.v=4;step(rolling,{},cfg);assert(rolling.events.some(e=>e.code==='stop'));
});
test('red lights, rail alarms, missing chains and wrong-way driving score separate events',()=>{
  for(const [route,type,time,code] of [['city','signal',18,'red'],['mountain','rail',19,'rail'],['winter','chains',2,'chains']]){
    const cfg={route,seed:0};
    const event=routes[route].events.find(e=>e.type===type);
    const state=place(cfg,event.s-1.93);state.frame=time*60;state.time=time;state.v=4;
    step(state,{},cfg);assert(state.events.some(e=>e.code===code),code);
  }
  const cfg={route:'basic'},state=place(cfg,14,1.5);step(state,{},cfg);assert.equal(state.wrong,dt);
  const highway=place({route:'highway'},125,1.5);step(highway,{}, {route:'highway'});assert.equal(highway.wrong,0);
});
test('snapshots and seeded actor replay produce identical futures without changing past events',()=>{
  const cfg={route:'city',seed:7},state=place(cfg,56);
  state.v=6;
  const snap=structuredClone(state),shallow={...state};
  for(let i=0;i<220;i++)step(state,{gas:.18},cfg);
  const restored=structuredClone(snap);
  for(let i=0;i<220;i++)step(restored,{gas:.18},cfg);
  assert.deepEqual(restored,state);
  assert.deepEqual(scenarioActors(restored,cfg),scenarioActors(state,cfg));
  assert.equal(shallow.events.length,0);
  const event=routes.city.events.find(e=>e.type==='signal');
  assert.notEqual(signalAspect({time:6},cfg,event),signalAspect({time:6},{...cfg,seed:0},event));
});
test('an equipped vehicle can enter the snow-chain zone, and the straight branch reaches a physical closure',()=>{
  const cfg={route:'winter',surface:'snow',chains:true};
  const car=place(cfg,44.08);car.v=6;step(car,{},cfg);
  assert(!outcome(car));
  car.z=99;car.x=-1.75;car.s=80;
  assert(roadAt(car,cfg).onClosedBranch);
  runUntil(car,{gas:.3},cfg,s=>Boolean(outcome(s)));
  assert.match(outcome(car),/封閉/);
});
test('all routes including both city assessments can be driven continuously to a line stop from their default starting pose',()=>{
  for(const [route,map] of Object.entries(routes)){
    const cfg={route,vehicle:'yaris',surface:route==='winter'?'snow':'dry',chains:true},state=initialState(cfg);
    const finish=map.events.find(e=>e.type==='finish');
    for(let i=0;i<12000 && !outcome(state);i++){
      const road=roadAt(state,cfg);
      const approachSpeed=s=>Math.sqrt(Math.max(0,1.9*(s-2.8-road.s)));
      let speed=Math.min(4,approachSpeed(finish.s));
      for(const line of map.events.filter(e=>e.type==='stop'||e.type==='rail')){
        if(!state.stops[line.type+'@'+line.s] && line.s>road.s)speed=Math.min(speed,approachSpeed(line.s));
      }
      for(const e of map.events.filter(e=>e.type==='signal'&&e.s-2.5>road.s)){
        const aspect=signalAspect(state,cfg,e);
        const stopFlash=aspect==='flashing-red' && !state.stops['signal@'+e.s];
        if(aspect==='red' || aspect==='amber' || stopFlash)speed=Math.min(speed,approachSpeed(e.s));
      }
      const crosswalk=map.events.find(e=>e.type==='crosswalk');
      if(crosswalk && road.s<crosswalk.s+1 && road.s>crosswalk.s-12 &&
          (state.time%16<4.9 || state.time%16>9.4)) {
        speed=Math.min(speed,Math.sqrt(Math.max(0,2*(crosswalk.s-4-road.s))));
      }
      const target=pointAt(road.s+4,cfg,-1.75);
      const dx=target.x-state.x,dz=target.z-state.z;
      const lateral=dx*Math.cos(state.heading)-dz*Math.sin(state.heading);
      const steer=Math.atan(5.2*lateral/(dx*dx+dz*dz))/.49;
      const turn=map.events.find(e=>e.type==='turn' && road.s>=e.s-4 && road.s<e.end);
      step(state,{gas:Math.max(0,(speed-state.v)*1.2+.07),brake:speed<.2?1:Math.max(0,(state.v-speed)*.75),
        steer,signal:turn?.direction},cfg);
    }
    assert.match(outcome(state),/課程完成/,route+' '+outcome(state));
  }
});
test('braking trial measures overshoot to the final resting point',()=>{
  const cfg={route:'braking',surface:'ice'},car=place(cfg,58);
  car.v=7;runUntil(car,{brake:1},cfg,s=>s.v===0);
  assert.equal(car.v,0);assert.match(outcome(car),/超過目標線/);
  assert(car.s+1.9-62>8);
  assert(car.events.find(e=>e.code==='overline').frame<car.frame);
});
test('expressway sections distinguish road class and dated, timed designated limits',()=>{
  const cfg={route:'expressway',date:'2026-11-28'};
  for(const [s,t,speed,posted] of [[71.9,0,60,false],[72,0,50,true],[72,20,70,true],[120,0,60,false],
    [150,0,60,false],[266,0,100,false],[360,0,40,true],[265.9,0,60,false]])
    assert.deepEqual([sectionAt(s,cfg,t).limit,sectionAt(s,cfg,t).posted],[speed,posted]);
  for(const date of ['2026-10-31','2027-04-01'])assert.equal(sectionAt(72,{...cfg,date},0).limit,70);
});
test('amber checks stopping space at the change and flashing red requires a stop',()=>{
  const cfg={route:'city',seed:0};
  const line=routes.city.events.find(e=>e.type==='signal').s;
  for(const [offset,speed,expected] of [[5,2,true],[2,5,false]]){
    const car=place(cfg,line-offset);car.frame=659;car.time=659*dt;car.v=speed;
    runUntil(car,{gas:.2},cfg,state=>state.s>line);
    assert.equal(car.events.some(e=>e.message.includes('黃燈亮起時')),expected);
  }
  const mountain={route:'mountain',seed:0},red=125;
  const stopped=place(mountain,red-2.1);
  step(stopped,{brake:1},mountain);
  assert(stopped.stops['signal@'+red]);
  runUntil(stopped,{gas:.2},mountain,s=>s.s>red);
  assert(!stopped.events.some(e=>e.code==='red'));
  const rolling=place(mountain,red-1.95);rolling.v=4;
  step(rolling,{},mountain);
  assert(rolling.events.some(e=>e.message.includes('閃紅燈')));
});
test('a replay event records the speed limit and source of the frame where the error occurred',()=>{
  const config={route:'expressway',date:'2026-11-28'},state=place(config,80);
  state.v=55/3.6;
  step(state,{},config);
  const row=state.events.find(event=>event.code==='speed');
  assert.equal(row.limit,50);
  assert.equal(row.limitSource,'施工區指定');
  assert.equal(row.frame,state.frame);
  assert.equal(row.ruleVersion,state.ruleVersion);
  assert(row.speed>row.limit);
});
test('winterCity black-ice zone drops effective grip and lengthens stopping distance with ABS active',()=>{
  const cfg={route:'winterCity',surface:'snow'};
  assert.equal(effectiveGrip(80,cfg).blackIce,false);
  assert.equal(effectiveGrip(132,cfg).blackIce,true);
  assert(effectiveGrip(132,cfg).longitudinal<effectiveGrip(80,cfg).longitudinal);
  const normal=place(cfg,80);normal.v=30/3.6;runUntil(normal,{brake:1},cfg,s=>s.v===0);
  const ice=place(cfg,122);ice.v=30/3.6;
  step(ice,{brake:1},cfg);
  assert.equal(ice.onBlackIce,true);
  assert.equal(ice.absActive,true);
  runUntil(ice,{brake:1},cfg,s=>s.v===0);
  assert(ice.brakingDistance>normal.brakingDistance*1.8);
});
test('B gear engine braking decelerates on snowy descents faster than D gear, and R gear reverses safely',()=>{
  const cfg={route:'winterCity',surface:'snow'};
  const inD=place(cfg,220);inD.v=9;
  const inB=place(cfg,220);inB.v=9;
  for(let i=0;i<120;i++){step(inD,{gear:'D'},cfg);step(inB,{gear:'B'},cfg);}
  assert(inB.v<inD.v-1.2);
  const rev=place(cfg,20);
  for(let i=0;i<60;i++)step(rev,{gas:.5,gear:'R'},cfg);
  assert(rev.v<0 && rev.s<20);
  runUntil(rev,{brake:1,gear:'R'},cfg,s=>s.v===0);
  assert.equal(rev.v,0);
});
test('softCurb allows coaching recovery on minor edge brush while strict mode still terminates',()=>{
  const cfg={route:'basic',surface:'snow'};
  const soft=place(cfg,15,-3.0);soft.v=4;
  step(soft,{softCurb:true},cfg);
  assert.equal(outcome(soft),'');
  assert(soft.events.some(e=>e.code==='clearance'));
  const strict=place(cfg,15,-3.0);strict.v=4;
  step(strict,{softCurb:false},cfg);
  assert.match(outcome(strict),/邊界/);
});

test('simulation ESM exports the shared contract', () => {
  assert.equal(typeof vehicleFor, 'function');
  assert.equal(typeof routeFor, 'function');
  assert.equal(typeof frontProgress, 'function');
  assert(vehicleModels.yaris);
  assert(surfaces.snow);
  assert(blackIceGrip.longitudinal > 0);
  assert.match(ruleVersion, /^JP-training-/);
});
