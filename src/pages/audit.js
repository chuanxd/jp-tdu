'use strict';
const $audit=id=>document.getElementById(id);
const lawById=new Map(LAW_SOURCES.map(s=>[s.id,s]));
const inventory=[];
for(const article of LAW_ARTICLES){
  const source=lawById.get(article.law);
  for(const [paragraph,text] of article.paragraphs)inventory.push({
    id:article.law+'/'+article.number+'/'+paragraph,source,
    title:source.title+' '+article.label+' 第'+paragraph+'項 '+article.title,text});
}
const order=LAW_SOURCES.at(-1);
for(const table of SIGN_TABLES){
  table.rows.forEach((row,i)=>inventory.push({id:order.id+'/'+table.id+'/'+(i+1),source:order,
    title:table.appendix+' '+table.title+' 第'+(i+1)+'列',text:row.map(c=>c.text).join(' ｜ ')}));
}
for(const item of NATIONAL_MATERIAL){
  const source=lawById.get(item.law);
  for(const [ref,label,text] of item.parts){
    inventory.push({id:item.law+'/'+item.id+'/'+ref,source,
      title:source.title+' '+item.title+' '+(label||ref),text: text||'請查閱固定版本的原圖或附件。'});
  }
}
for(const local of REGIONAL_RULES){
  const entries=local.articles.length?local.articles:local.text?[[local.reference,local.text]]:[];
  for(const [number,text] of entries){
    inventory.push({id:local.region+'/'+number,title:local.region+' '+number+' '+local.title,text,
      source:{url:local.url,revision:local.digest||REGIONAL_COLLECTED,effective:local.version}});
  }
}
const ledgerKey='jp-law-audit-v1';
function readLedger(fallback){
  try{return JSON.parse(localStorage.getItem(ledgerKey))||fallback;}catch{return fallback;}
}
let ledger=readLedger({});
let selected=null;
const fields=['kind','scope','exceptions','lessonText','cases','tested'];
function keyOf(row){return row.source.revision+':'+row.id;}
function values(){return Object.fromEntries(fields.map(k=>[k,k==='tested'?$audit(k).checked:$audit(k).value.trim()]));}
function summary(){
  const completed=inventory.map(r=>ledger[keyOf(r)]?.at(-1)).filter(Boolean);
  const double=completed.filter(r=>new Set(r.reviewers.map(person=>person.name)).size>=2).length;
  const regional=inventory.filter(row=>row.source.url).length;
  const interactive=completed.filter(r=>r.fields.kind==='driving');
  $audit('coverage').textContent='目前全國匯入 '+(inventory.length-regional)+' 個條項／表列，地方匯入 '+regional+' 條索引／節錄。雙人確認 '+double+' 筆。已分類為可操作 '+interactive.length+' 筆，其中案例測試通過 '+interactive.filter(r=>r.fields.tested).length+' 筆。完整官方分母及地方清冊仍待核定。';
}
function select(row){
  if(!row)return;
  selected=row;const saved=ledger[keyOf(row)]?.at(-1);
  $audit('title').textContent=row.title;$audit('original').textContent=row.text;
  $audit('source').href=row.source.url||'https://laws.e-gov.go.jp/api/2/law_file/xml/'+encodeURIComponent(row.source.revision);
  for(const k of fields){
    if(k==='tested')$audit(k).checked=saved?.fields.tested===true;
    else $audit(k).value=saved?.fields[k]??(k==='kind'?'pending':'');
  }
  $audit('history').textContent='法規版本 '+row.source.revision+'　審查人 '+(saved?.reviewers.map(r=>r.name).join('、')||'待審');
  $audit('feedback').textContent='';
}
function search(){
  const q=$audit('search').value.trim().normalize('NFKC');
  const found=inventory.filter(row=>!q||(row.title+row.id+row.text).normalize('NFKC').includes(q));
  const list=$audit('entries');list.replaceChildren();
  for(const row of found)list.add(new Option(row.title,row.id));
  $audit('counts').textContent='符合 '+found.length+' 筆';
  if(found.length){list.selectedIndex=0;select(found[0]);}
  else{selected=null;$audit('title').textContent='查無條目';$audit('original').textContent='';$audit('source').removeAttribute('href');}
}
function save(approve){
  if(!selected)return;
  ledger=readLedger(ledger);
  const key=keyOf(selected),history=ledger[key]||[],old=history.at(-1),content=values();
  const current=old&&JSON.stringify(content)===JSON.stringify(old.fields)?structuredClone(old):{fields:content,reviewers:[]};
  if(approve){
    const name=$audit('reviewer').value.trim();
    if(!name||!content.scope||!content.lessonText||!content.exceptions||content.kind==='pending'||(content.kind==='driving'&&(!content.cases||!content.tested))){
      $audit('feedback').textContent='請填審查人、用途、條件、例外與解說；操作情境需補上已通過的案例。';return;
    }
    if(current.reviewers.some(r=>r.name===name)){$audit('feedback').textContent='此人已確認本版';return;}
    current.reviewers.push({name,date:new Date().toISOString()});
  }
  current.updated=new Date().toISOString();
  current.draft=current.draft||current.updated;
  const next={...ledger,[key]:history.concat(current)};
  try{localStorage.setItem(ledgerKey,JSON.stringify(next));ledger=next;}
  catch{$audit('feedback').textContent='無法寫入瀏覽器，請先匯出既有紀錄';return;}
  select(selected);summary();$audit('feedback').textContent='已儲存';
}
$audit('search').oninput=search;$audit('entries').onchange=e=>select(inventory.find(row=>row.id===e.target.value));
$audit('save').onclick=()=>save(false);$audit('approve').onclick=()=>save(true);
$audit('backup').onclick=()=>{
  const url=URL.createObjectURL(new Blob([JSON.stringify({edition:COURSE_EDITION,ledger},null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.download='法規編審紀錄.json';a.href=url;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
function validatedRecords(history){
  if(!Array.isArray(history))throw Error('審查紀錄格式不符');
  return history.map(row=>{
    if(!row||!row.fields||!Number.isFinite(Date.parse(row.updated))||!Array.isArray(row.reviewers)||
      !['pending','driving','reference'].includes(row.fields.kind)||!fields.every(k=>typeof row.fields[k]===(k==='tested'?'boolean':'string')))throw Error('審查欄位格式不符');
    const reviewers=row.reviewers.map(({name,date})=>{
      if(typeof name!=='string'||!name.trim()||!Number.isFinite(Date.parse(date)))throw Error('審查人資料格式不符');
      return {name:name.trim(),date};
    });
    return {draft:Number.isFinite(Date.parse(row.draft))?row.draft:row.updated,fields:Object.fromEntries(fields.map(k=>[k,row.fields[k]])),reviewers,updated:row.updated};
  });
}
function mergeReviews(existing,incoming){
  const byContent=new Map();
  for(const row of [...(existing||[]),...validatedRecords(incoming)]){
    const identity=(row.draft||row.updated)+JSON.stringify(row.fields);
    const relevant=byContent.get(identity);
    const reviewers=new Map((relevant?.reviewers||[]).map(person=>[person.name,person]));
    for(const person of row.reviewers)if(!reviewers.has(person.name))reviewers.set(person.name,person);
    byContent.set(identity,{draft:row.draft||row.updated,fields:row.fields,reviewers:[...reviewers.values()],updated:
      relevant&&Date.parse(relevant.updated)>Date.parse(row.updated)?relevant.updated:row.updated});
  }
  return [...byContent.values()].sort((a,b)=>Date.parse(a.draft)-Date.parse(b.draft));
}
$audit('restoreAudit').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  try{
    const saved=JSON.parse(await file.text());
    if(!saved.ledger||Array.isArray(saved.ledger)||typeof saved.ledger!=='object')throw Error('請選擇法規編審工具匯出的 JSON');
    const next={...readLedger(ledger)};let merged=0;
    for(const [key,history] of Object.entries(saved.ledger)){
      if(!/^[A-Za-z0-9_-]+:.+\/.+$/.test(key))throw Error('條目識別碼無效');
      next[key]=mergeReviews(next[key],history);merged++;
    }
    localStorage.setItem(ledgerKey,JSON.stringify(next));ledger=next;
    select(selected);summary();$audit('auditFileStatus').textContent='已合併 '+merged+' 個條目版本';
  }catch(error){$audit('auditFileStatus').textContent=error.message;}
  e.target.value='';
};
search();summary();

// Explicit hooks for browser smoke coverage; legal datasets remain top-level const bindings.
Object.defineProperties(window, {
  $audit: { value: $audit },
  ledger: { get: () => ledger },
  selected: { get: () => selected },
  keyOf: { value: keyOf },
  save: { value: save },
  mergeReviews: { value: mergeReviews }
});
