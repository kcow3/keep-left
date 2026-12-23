// Runs all checks:  node tests/run.mjs
// Part 1 tests the content and the driving logic on their own. Part 2 plays the game in a headless Chrome or Edge.
import {readFileSync,existsSync,mkdtempSync,rmSync} from "node:fs";
import {createServer} from "node:http";
import {spawn} from "node:child_process";
import {tmpdir} from "node:os";
import {join,dirname} from "node:path";
import {fileURLToPath} from "node:url";

const here=dirname(fileURLToPath(import.meta.url)),html=readFileSync(join(here,"../index.html"),"utf8");
let passed=0,failed=0;const ok=(c,name,more="")=>{if(c)passed++;else{failed++;console.log("  FAIL "+name+(more!==""?": "+JSON.stringify(more):""))}};
const part=id=>html.match(new RegExp(`<script id="${id}">([\\s\\S]*?)</script>`))[1];
const L=new Function(part("content")+part("logic")+";return{C:{UI,HADI,RULES,TIPS,DRIVES,AREAS,QUIZ,CATALOGUE,VERSION},newDrive,tick,choose,retry,pointOf,isSafe,copy,loadSave,fresh,record,coverage,checkContent,SIZE,half,inside,pathOf,uAt}")();
const {C}=L,DT=1/60,waits=d=>["ask","timing","explain","end"].includes(d.phase);
const run=(s,d,stop,max=60)=>{for(let t=0;t<max&&!stop(d);t+=DT)L.tick(s,d,DT)};

console.log("1. Content and logic");
ok(!L.checkContent(C).length,"content check",L.checkContent(C));
ok(C.CATALOGUE.length===110,"110 topics",C.CATALOGUE.length);
{ // the content check itself must notice mistakes
 const b=L.copy(C);b.RULES[0].rule.cz="";b.DRIVES[0].points[0].options[1].rule="nope";b.TIPS=[];const p=L.checkContent(b).join();
 ok(/no cz text/.test(p)&&/unknown rule/.test(p)&&/LEFT-5/.test(p),"content check finds mistakes",p)}
{const used=new Set([...html.matchAll(/\bT\("(\w+)"\)/g)].map(m=>m[1]));for(const k of used)ok(C.UI[k],"text exists: "+k)}

for(const s of C.DRIVES){
 const play=(wrongPoint,wrongId)=>{const d=L.newDrive(s);let explained=null,guard=0,did=false;
  while(d.phase!=="end"&&guard++<80){run(s,d,waits);
   if(d.phase==="ask"){const p=L.pointOf(s,d),w=!did&&p.id===wrongPoint;if(w)did=true;L.choose(s,d,w?wrongId:p.options.find(o=>o.ok).id)}
   else if(d.phase==="timing"){const p=L.pointOf(s,d);if(!did&&p.id===wrongPoint){did=true;ok(!L.isSafe(p,d.sim),p.id+": not safe at first")}else run(s,d,d=>L.isSafe(p,d.sim),90);L.choose(s,d,"go")}
   else if(d.phase==="explain"){explained={point:d.point,pick:d.pick,rule:L.pointOf(s,d).options.find(o=>o.id===d.pick).rule,hoot:d.sim.ev.includes("hoot")||d.sim.cars.some(c=>c.hoot!=null)};const before=d.snap.me;L.retry(s,d);ok(d.sim.me.s===before.s&&d.sim.me.x===before.x&&d.point===explained.point,"retry goes back to the same choice")}}
  return{d,explained}};
 const r=play();ok(r.d.phase==="end"&&r.d.miss===0&&!r.explained,s.id+": all right choices",r.d.phase);
 ok(r.d.asked===s.steps.filter(c=>c.do==="ask").length,s.id+": every point is asked");
 for(const p of s.points)for(const o of p.options.filter(o=>!o.ok)){const r=play(p.id,o.id);
  ok(r.explained&&r.explained.point===p.id&&r.explained.pick===o.id&&r.explained.rule===o.rule&&r.explained.hoot,`${s.id}/${p.id}/${o.id}: explained`,r.explained);ok(r.d.phase==="end"&&r.d.miss===1,`${s.id}/${p.id}/${o.id}: can still finish`)}
 // "safe" must really be safe: nobody brakes. Clearly unsafe must really cause trouble.
 for(const p of s.points.filter(p=>p.kind==="timing")){const base=L.newDrive(s);while(base.phase!=="timing"){run(s,base,waits);if(base.phase==="ask")L.choose(s,base,L.pointOf(s,base).options.find(o=>o.ok).id)}
  let safe=0,unsafe=0;for(let t=0;t<45;t+=.25){const d=L.copy(base);for(let q=0;q<t;q+=DT)L.tick(s,d,DT);const is=L.isSafe(p,d.sim),far=d.sim.cars.filter(c=>!c.parked&&c.s-d.sim.me.s>-p.behind+12&&c.s-d.sim.me.s<p.clear-60).length;
   d.pick="go";d.phase="show";d.sub=[...p.options.find(o=>o.ok).then,...s.points[s.points.indexOf(p)+1].options.find(o=>o.ok).then];d.subStep=-1;let trouble=false;for(let q=0;q<12&&d.phase==="show";q+=DT){L.tick(s,d,DT);trouble=trouble||d.sim.me.blocked||d.sim.cars.some(c=>c.forMe)}
   if(is){safe++;ok(!trouble,`${p.id}: safe at ${t}s`)}else if(far){unsafe++;ok(trouble,`${p.id}: unsafe at ${t}s`)}}
  ok(safe>20&&unsafe>20,p.id+": both kinds of moment happen",[safe,unsafe])}
}
// every turn must look like a steered car: it moves where it points, it never jumps, it signals first and it touches nothing
for(const s of C.DRIVES.filter(s=>!s.map))for(const p of s.points)for(const o of p.options){
 const d=L.newDrive(s);for(let g=0;g<40&&d.point!==p.id;g++){run(s,d,waits);if(d.point===p.id)break;{if(d.phase==="timing")run(s,d,d=>L.isSafe(L.pointOf(s,d),d.sim),90);L.choose(s,d,d.phase==="timing"?"go":L.pointOf(s,d).options.find(o=>o.ok).id)}}
 if(p.kind==="timing"&&o.ok)run(s,d,d=>L.isSafe(p,d.sim),90);else run(s,d,()=>false,.5);
 const from=d.sim.me.x;L.choose(s,d,p.kind==="timing"?"go":o.id);
 let slip=0,turn=0,signal=null,moved=null,t=0,edge=0,hit=1e9,tilt=0,m={...d.sim.me};
 for(let q=0;q<7;q+=DT){L.tick(s,d,DT);const n=d.sim.me,h=d.ts*DT;if(d.phase==="ask"||h<1e-4){m={...n};continue}t+=h;
  const back=k=>[k.x-21*Math.sin(k.yaw),k.s-21*Math.cos(k.yaw)],[x0,s0]=back(m),[x1,s1]=back(n),mid=(m.yaw+n.yaw)/2;
  slip=Math.max(slip,Math.abs((x1-x0)*Math.cos(mid)-(s1-s0)*Math.sin(mid)));turn=Math.max(turn,Math.abs(n.yaw-m.yaw)/h);tilt=Math.max(tilt,Math.abs(n.yaw));
  if(signal==null&&n.ind)signal=t;if(moved==null&&Math.abs(n.x-from)>1.5)moved=t;
  for(const a of[-17,17])for(let b=-34;b<=34;b+=8.5){const x=n.x+a*Math.cos(n.yaw)+b*Math.sin(n.yaw),y=n.s-a*Math.sin(n.yaw)+b*Math.cos(n.yaw);edge=Math.max(edge,Math.abs(x));for(const c of d.sim.cars.filter(c=>c.parked)){const dx=Math.max(Math.abs(x-c.x)-18,0),dy=Math.max(Math.abs(y-c.s)-38,0);hit=Math.min(hit,Math.hypot(dx,dy))}}
  m={...n}}
 const w=`${p.id}/${o.id}`;
 ok(slip<.12,w+": back wheels follow, no sliding sideways",slip);ok(turn<1.6&&tilt<.5,w+": turns at a believable speed",[turn,tilt]);ok(edge<=48,w+": stays on the road",edge);ok(hit>8,w+": keeps clear of the parked van",hit);
 if(moved!=null&&signal!=null)ok(moved-signal>(p.id==="return"?.5:.9)||p.kind==="timing",w+": indicates before moving",[signal,moved]);
}
// the drives with corners: every car drives like a car, nobody touches anybody, and there is time between the choices
const corners=c=>{const [w,h]=c.kind==="me"?L.SIZE.me:L.half(c.kind),o=[];for(const a of[-w,0,w])for(const b of[-h,-h/2,0,h/2,h])o.push([c.x+a*Math.cos(c.yaw)+b*Math.sin(c.yaw),c.s-a*Math.sin(c.yaw)+b*Math.cos(c.yaw)]);return o},touch=(a,b)=>corners(a).some(([x,s])=>L.inside(b,x,s,0))||corners(b).some(([x,s])=>L.inside(a,x,s,0));
// on the road: inside a road, or in the rounded part of a junction
const onBend=(q,x,s,w=48.5,near=1)=>{const X=x-q.arc[0],S=s-q.arc[1],m=(q.from+q.to)/2;return X*Math.cos(m)>=-near&&-S*Math.sin(m)>=-near&&Math.abs(Math.hypot(X,S)-q.r)<=w};
const onRoad=(M,x,s)=>M.roads.some(q=>{const w=q.drive?26:48;if(q.arc)return onBend(q,x,s);return x>=Math.min(q.a[0],q.b[0])-w-.5&&x<=Math.max(q.a[0],q.b[0])+w+.5&&s>=Math.min(q.a[1],q.b[1])-w-.5&&s<=Math.max(q.a[1],q.b[1])+w+.5})||M.joints.some(j=>{const w=j.drive?26:48,r=j.drive?36:60,X=Math.abs(x-j.at[0])-w,S=Math.abs(s-j.at[1])-48;return X>=0&&S>=0&&X<=r&&S<=r&&j.arms.includes(x>j.at[0]?"E":"W")&&j.arms.includes(s>j.at[1]?"N":"S")&&Math.hypot(r-X,r-S)>=r-.5});
const speak=o=>Math.max(...["en","cz"].map(l=>.65+o[l].split(/\s+/).length*.42+.5));
for(const s of C.DRIVES.filter(s=>s.map))for(const p of s.points)for(const o of p.options){
 const d=L.newDrive(s),w=`${s.id}/${p.id}/${o.id}`,seen=new Set;let time=0,since=0,last=null,over=0,off=0,spin=0,jerk=0,late=0,slide=0,bent=0,hoots=false,done=false,m=null,indAt=null;
 for(let i=0;i<60*150&&!done;i++){const was=d.phase;L.tick(s,d,DT);if(d.phase==="ask"){if(was!=="ask"){
    if(last){const r=C.RULES.find(r=>r.id===last.rule),key=last.short?last.rule+last.id:last.rule,gap=time-since;ok(gap>=3,w+": at least 3 seconds before "+d.point,gap);if(!seen.has(key))ok(gap>=speak(last.short||r.short),w+": the voice has finished before "+d.point,[gap,speak(last.short||r.short)]);seen.add(key)}}
   const q=L.pointOf(s,d),c=q.id===p.id?o:q.options.find(o=>o.ok);last=c;since=time;L.choose(s,d,c.id);continue}
  time+=d.ts*DT;const all=[{...d.sim.me},...d.sim.cars.map(c=>({...c}))];
  for(let a=0;a<all.length;a++)for(let b=a+1;b<all.length;b++)if(Math.hypot(all[a].x-all[b].x,all[a].s-all[b].s)<90&&touch(all[a],all[b]))over++;
  const n=all[0];if(corners(n).some(([x,y])=>!onRoad(s.map,x,y)))off++;
  if(m&&d.ts===1){const turn=Math.abs(Math.atan2(Math.sin(n.yaw-m.yaw),Math.cos(n.yaw-m.yaw)))/DT,back=k=>[k.x-21*Math.sin(k.yaw),k.s-21*Math.cos(k.yaw)],[x0,s0]=back(m),[x1,s1]=back(n),mid=n.yaw;spin=Math.max(spin,turn);jerk=Math.max(jerk,Math.abs(n.steer-m.steer)/DT);slide=Math.max(slide,Math.abs((x1-x0)*Math.cos(mid)-(s1-s0)*Math.sin(mid)));
   if(n.ind&&indAt==null)indAt=time;if(!n.ind&&turn<.01)indAt=null;const bend=s.map.roads.some(q=>q.arc&&onBend(q,n.x,n.s,70,70));if(bend&&n.ind)bent++;if(!bend&&turn>.35&&(indAt==null||time-indAt<1.2))late++}
  m={...n};
  if(d.phase==="explain"){hoots=d.sim.cars.some(c=>c.hoot>=d.since);ok(hoots&&d.pick===o.id,w+": another driver has to react",d.pick);const b=d.snap.me;L.retry(s,d);ok(d.sim.me.u===b.u&&d.point===p.id,w+": retry goes back");L.choose(s,d,p.options.find(o=>o.ok).id);last=p.options.find(o=>o.ok);since=time;m=null;hoots=false;indAt=d.sim.me.ind?time-9:null}
  if(d.phase==="end")done=true}
 ok(d.phase==="end"&&d.miss===(o.ok?0:1)&&d.done===s.points.length,w+": the drive can be finished",d.phase);ok(!over,w+": no car touches another",over);
 ok(!off,w+": she stays on the road",off);ok(spin<1.4&&jerk<2.6,w+": turns at a believable speed",[spin,jerk]);ok(slide<.12,w+": no sliding",slide);ok(!late,w+": indicates before turning",late);ok(!bent,w+": no indicator when the road itself bends",bent)}
// every car: the indicator points the way it then turns, and goes off after the turn
for(const s of C.DRIVES.filter(s=>s.map))for(const name in s.map.paths)for(const t of L.pathOf(s,name).turns){const P=L.pathOf(s,name),h=u=>P.P.reduce((a,b)=>Math.abs(b.u-u)<Math.abs(a.u-u)?b:a).h,a=h(t.to)-h(t.from);ok(t.dir===0||t.dir===Math.sign(a),`${s.id} path ${name}: indicates to the right side`,[t.dir,a])}
{const f=L.fresh();ok(L.loadSave(null).v===1&&L.loadSave("{broken").v===1,"broken save is ignored");
 const old=JSON.parse(readFileSync(join(here,"save-v0.1.0.json"),"utf8")),now=L.loadSave(JSON.stringify(old));
 ok(now.drives.practice.st==="miss"&&now.settings.lang==="cz"&&now.settings.explain==="sa"&&now.settings.fx===40,"save from 0.1.0 still loads",now);
 ok(L.loadSave('{"v":1,"settings":{"lang":"xx","fx":900}}').settings.fx===f.settings.fx,"odd settings are repaired");
 ok(f.settings.theme==="dark"&&f.settings.autoRead===true,"dark theme and reading aloud are on at first");
 ok(now.settings.theme==="dark"&&now.settings.autoRead===true,"older saves get the new defaults");
 const own=L.copy(now);own.settings.theme="light";own.settings.autoRead=false;const again=L.loadSave(JSON.stringify(own));ok(again.settings.theme==="light"&&again.settings.autoRead===false,"her own choice is kept after that");
 const s=L.fresh();L.record(s,"a",2);L.record(s,"a",0);L.record(s,"a",1);ok(s.drives.a.st==="clean"&&s.drives.a.n===3,"best result stays");ok(typeof now.rules==="object","older saves get a list of known rules")}

console.log("2. In the browser");
const exe=["C:/Program Files/Google/Chrome/Application/chrome.exe","C:/Program Files (x86)/Google/Chrome/Application/chrome.exe","C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe","C:/Program Files/Microsoft/Edge/Application/msedge.exe","/usr/bin/google-chrome","/usr/bin/chromium","/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].find(existsSync);
if(!exe){console.log("  No Chrome or Edge found, so the browser part was skipped.");failed++}
else{
 const asked=[],srv=createServer((q,r)=>{asked.push(q.url);if(q.url==="/"){r.setHeader("content-type","text/html; charset=utf-8");r.end(html)}else{r.statusCode=404;r.end()}});await new Promise(r=>srv.listen(0,"127.0.0.1",r));
 const dir=mkdtempSync(join(tmpdir(),"keepleft-")),ch=spawn(exe,["--headless=new","--remote-debugging-port=0","--user-data-dir="+dir,"--no-first-run","--mute-audio","--autoplay-policy=no-user-gesture-required","about:blank"],{stdio:["ignore","ignore","pipe"]});
 const ws=new WebSocket(await new Promise((y,n)=>{let b="";ch.stderr.on("data",d=>{b+=d;const m=b.match(/ws:\/\/\S+/);if(m)y(m[0])});setTimeout(()=>n(new Error("browser did not start")),20000)}));await new Promise(r=>ws.onopen=r);
 let n=0;const wait={},errors=[],outside=[];
 ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){wait[m.id](m);delete wait[m.id]}else if(m.method==="Runtime.exceptionThrown")errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);else if(m.method==="Runtime.consoleAPICalled"&&m.params.type==="error")errors.push("console.error");else if(m.method==="Network.requestWillBeSent"&&!/^(data|blob|about):|127\.0\.0\.1/.test(m.params.request.url))outside.push(m.params.request.url)};
 const raw=(method,params={},sessionId)=>new Promise(r=>{wait[++n]=r;ws.send(JSON.stringify({id:n,method,params,sessionId}))});
 // every tab gets its own storage, so they can run at the same time
 const tab=async()=>{const browserContextId=(await raw("Target.createBrowserContext")).result.browserContextId,targetId=(await raw("Target.createTarget",{url:"about:blank",browserContextId})).result.targetId,sid=(await raw("Target.attachToTarget",{targetId,flatten:true})).result.sessionId,send=(m,p)=>raw(m,p,sid);
 for(const x of["Runtime","Page","Network"])await send(x+".enable");
 const js=async x=>{const r=(await send("Runtime.evaluate",{expression:x,awaitPromise:true,returnByValue:true,userGesture:true})).result;if(r.exceptionDetails)errors.push(r.exceptionDetails.exception?.description||x);return r.result?.value};return{send,js}};
 const url=`http://127.0.0.1:${srv.address().port}/`,sizes=[["small phone",360,640,1,true],["phone",412,820,1,true],["laptop",1366,680,1,false],["phone sideways",800,360,1,true]];
 // layout: nothing sticks out, texts are 16 px or more, buttons are 44 px or more
 const layout=`(()=>{const bad=[];if(document.documentElement.scrollWidth>innerWidth)bad.push("page too wide");const sh=document.getElementById("sheet");if(sh.scrollWidth>sh.clientWidth+1)bad.push("panel too wide");
  for(const e of document.querySelectorAll("#sheet *,#hud *,#toast *,#note *")){if(e.closest("[inert]"))continue;if(e.matches("button,input")){const r=e.getBoundingClientRect();if(r.height<43.5||r.width<43.5)bad.push("small button "+e.textContent.slice(0,20)+" "+Math.round(r.width)+"x"+Math.round(r.height))}
   if([...e.childNodes].some(n=>n.nodeType===3&&n.data.trim())&&!e.closest("svg")){if(parseFloat(getComputedStyle(e).fontSize)<16)bad.push("small text "+e.textContent.slice(0,20));if(e.scrollWidth>e.clientWidth+2&&getComputedStyle(e).display!=="inline")bad.push("cut text "+e.textContent.slice(0,30))}}
  // text against its background: at least 4.5 to 1
  const rgb=c=>c.match(/[\\d.]+/g).map(Number),lum=c=>{const [r,g,b]=c.map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4});return .2126*r+.7152*g+.0722*b};
  for(const e of document.querySelectorAll("#sheet *,#hud *,#toast *,#note *"))if(!e.closest("[inert]")&&[...e.childNodes].some(n=>n.nodeType===3&&n.data.trim())&&!e.closest("svg")){let p=e,b;while(p&&!(b=rgb(getComputedStyle(p).backgroundColor),b.length<4||b[3]>0))p=p.parentElement;const a=lum(rgb(getComputedStyle(e).color).slice(0,3)),z=lum((b||[255,255,255]).slice(0,3)),k=(Math.max(a,z)+.05)/(Math.min(a,z)+.05);if(k<4.5)bad.push("hard to read "+k.toFixed(1)+" "+e.textContent.slice(0,20))}
  if(/undefined|\\[object|NaN/.test(document.body.innerText))bad.push("broken text");return bad})()`;
 const play=async([name,w,h,dpr,mobile],theme)=>{const {send,js}=await tab();for(const lang of["en","cz"])for(const mode of["sa","compare"]){
  await send("Emulation.setDeviceMetricsOverride",{width:w,height:h,deviceScaleFactor:dpr,mobile});await send("Page.navigate",{url});await new Promise(r=>setTimeout(r,350));
  const where=`${name} ${lang} ${mode} ${theme}`,chk=async x=>{const b=await js(layout);ok(b&&!b.length,where+" "+x,b)};
  await js(`localStorage.clear();window.act=a=>{const b=document.querySelector('[data-a="'+a+'"]');if(!b)throw Error("no button "+a);b.click()};window.till=f=>{for(let i=0;i<9000&&!f(SADS.S.drive);i++)SADS.advance(1/60);return SADS.S.drive.phase};Object.assign(SADS.save,{tips:{},rules:{},drives:{}});act("language:${lang}");act("settings");act("explain:${mode}");if(document.documentElement.dataset.theme!=="${theme}")act("dark")`);ok(await js(`document.documentElement.dataset.theme`)===theme,where+" theme is on");
  await chk("settings");await js(`act("reset")`);await chk("reset question");await js(`act("resetNo");act("closeSettings")`);await chk("home");await js(`act("tips")`);await chk("tips");await js(`act("home");act("open:practice")`);await chk("tip card");await js(`act("begin")`);
  const known=new Set,text=()=>js(`document.getElementById("sheet").innerText`);
  for(const drive of mode==="sa"?C.DRIVES.slice(0,1):C.DRIVES){
  if(drive.id!=="practice"){await js(`act("open:${drive.id}")`);ok(await js(`SADS.S.screen`)==="drive",where+" "+drive.id+" starts at once");await chk(drive.id+" start")}
  for(const p of drive.points){
   const at=where+" "+drive.id+"/"+p.id;ok(["ask","timing"].includes(await js(`till(d=>(d.phase==="ask"||d.phase==="timing")&&d.point==="${p.id}")`)),at+": reached");await chk(at);
   await js(`act("hint")`);ok((await js(`document.getElementById("hint").innerText`)).includes(p.hint[lang]),at+": hint");await chk(at+" hint");await js(`act("hint")`);
   if(p.kind==="timing"){const see=await js(`new Promise(r=>{let n=0;const look=()=>{const v=SADS.view();++n<150?requestAnimationFrame(look):r([v.y/v.z,v.sheetH])};look()})`);ok(see[0]>=p.clear+20,where+": she can see far enough up the road",see)}
   for(const o of p.options.filter(o=>!o.ok)){
    await js(`act("pick:${p.kind==="timing"?"go":o.id}")`);ok(await js(`till(d=>d.phase==="explain")`)==="explain",`${at}/${o.id} explains`);await chk(`${at}/${o.id}`);
    const txt=await text(),rule=C.RULES.find(r=>r.id===o.rule);
    ok(txt.includes(o.result[lang])&&txt.includes(rule.rule[lang]),`${at}/${o.id}: right texts`);ok(!rule.czech||txt.includes(rule.czech[lang])===(mode==="compare"),`${at}/${o.id}: Czech comparison`);
    await js(`act("retry")`)}
   if(p.kind==="timing")await js(`till(d=>!d.sim.cars.some(c=>!c.parked&&c.s-d.sim.me.s>-45&&c.s-d.sim.me.s<${p.clear}))`);
   // a right choice: a slim note, the short sentence only the first time, and the car drives on by itself
   const o=p.options.find(o=>o.ok),rule=C.RULES.find(r=>r.id===o.rule),key=o.short?o.rule+p.id:o.rule;
   await js(`act("pick:${o.id}")`);const note=await js(`document.getElementById("note").textContent`);ok(await js(`document.getElementById("note").classList.contains("on")&&SADS.S.drive.phase!=="ask"`)&&note.includes(rule.title[lang])&&!note.includes(rule.rule[lang]),at+": slim note",note);
   ok(note.includes((o.short||rule.short)[lang])===!known.has(key),at+": short sentence only the first time",note);known.add(key);await chk(at+" note");
   if(p===drive.points[0]){await js(`act("why:${rule.id}")`);ok((await text()).includes(rule.rule[lang]),at+": Why? shows the whole rule");await chk(at+" why");await js(`act("closeWhy")`);await js(`act("pause")`);await chk("pause");await js(`act("resume")`)}}
  ok(await js(`till(d=>d.phase==="end")`)==="end",where+" "+drive.id+" finishes");await chk(drive.id+" end");
  const learned=[...new Set(drive.points.map(p=>p.options.find(o=>o.ok).rule))];ok(await js(`document.querySelectorAll('#sheet [data-a^="why:"]').length`)===learned.length,where+" "+drive.id+": the end lists the rules");
  await js(`act("why:${learned[0]}")`);await chk("rule at the end");await js(`act("closeWhy")`);
  for(const id of drive.after||[]){await js(`act("tip:${id}")`);await chk(id);await js(`act("tipBack")`);ok(await js(`SADS.S.drive.phase==="end"&&SADS.S.screen==="drive"`),where+": back to the end after the tip card")}
  ok(await js(`JSON.parse(localStorage["sads.progress.v1"]).drives["${drive.id}"].st`)==="miss",where+" "+drive.id+" result is saved");await js(`act("home")`)}
 }return{send,js}};
 // drives with corners: at every question she sees herself, the car that matters, her sign and the ways she can choose
 const MATTERS={"driveway/where":"blue","driveway/wait":"red","one-stop/green":"green","one-stop/left":"blue","two-way/left":"blue","two-way/first":"white"};
 async function lookAround(){await Promise.all([["small phone",360,640,true],["phone",390,780,true],["laptop",1366,680,false]].flatMap(size=>C.DRIVES.filter(s=>s.map).map(async s=>{const [name,w,h,mobile]=size,{send,js}=await tab();await send("Page.navigate",{url});await new Promise(r=>setTimeout(r,600));await send("Emulation.setDeviceMetricsOverride",{width:w,height:h,deviceScaleFactor:1,mobile});
  await js(`window.settle=()=>new Promise(r=>{let n=0;const go=()=>++n<100?requestAnimationFrame(go):r();go()});window.to=f=>{for(let i=0;i<9000&&!f(SADS.S.drive);i++)SADS.advance(1/60)};window.cars=()=>{const d=SADS.S.drive,v=SADS.view();return{me:SADS.at(d.sim.me.x,d.sim.me.s),cars:Object.fromEntries(d.sim.cars.map(c=>[c.id,SADS.at(c.x,c.s)])),hoot:d.sim.cars.filter(c=>c.hoot>=d.since).map(c=>SADS.at(c.x,c.s)),W:v.W,H:v.H-v.sheetH,flat:SADS.at(100,0)[1]===SADS.at(0,0)[1]&&SADS.at(0,100)[0]===SADS.at(0,0)[0]}};window.calm=pick=>new Promise(r=>{let n=0,last=cars().me,jump=0,parts=0;const start=last,o=new MutationObserver(m=>parts+=m.length);for(const i of["sheet","hud"])o.observe(document.getElementById(i),{childList:true});SADS.act(pick);const go=()=>{const v=cars();jump=Math.max(jump,Math.hypot(v.me[0]-last[0],v.me[1]-last[1]));last=v.me;if(++n<100)return requestAnimationFrame(go);o.disconnect();r({jump,moved:Math.hypot(last[0]-start[0],last[1]-start[1]),parts,flat:v.flat})};requestAnimationFrame(go)});SADS.act("open:${s.id}")`);
  const seen=(v,p,m=8)=>p&&p[0]>m&&p[0]<v.W-m&&p[1]>m&&p[1]<v.H-m;
  for(const p of s.points){const at=`${name} ${s.id}/${p.id}`;await js(`to(d=>d.phase==="ask"&&d.point==="${p.id}");settle()`);const v=await js("cars()");ok(seen(v,v.me,18),at+": she sees her car",v);const c=MATTERS[s.id+"/"+p.id];if(c)ok(seen(v,v.cars[c],6),at+": she sees the "+c+" car",v.cars[c]);
   ok(v.flat,at+": the houses stand still");
   if(p.id==="sign"||p.id==="who"){for(const {at:g} of s.map.signs){const q=await js(`SADS.at(${g})`);ok(q[0]>20&&q[1]>56&&q[1]<v.H-20,at+": she sees the sign",q)}}
   if(p.paths){const ends=await js(`SADS.wayLines(SADS.S.scn,SADS.S.drive,SADS.S.scn.points.find(p=>p.id==="${p.id}")).map(l=>SADS.at(...l.end))`);ok(ends.every(e=>seen(v,e,17))&&Math.hypot(ends[0][0]-ends[1][0],ends[0][1]-ends[1][1])>32,at+": both ways and their numbers can be seen",ends)}
   for(const o of p.options.filter(o=>!o.ok)){await js(`SADS.act("pick:${o.id}");to(d=>d.phase==="explain");settle()`);const v=await js("cars()");ok(seen(v,v.me,10)&&v.hoot.some(c=>seen(v,c,4)),`${at}/${o.id}: both cars can be seen in the explanation`,v);await js(`SADS.act("retry")`)}
   await js("settle()");{const c=await js(`calm("pick:${p.options.find(o=>o.ok).id}")`);ok(c.jump<3&&c.moved<6&&c.flat,at+": the picture does not jump after a choice",c);ok(c.parts<=4,at+": the panel and buttons are not rebuilt without need",c)}if(p===s.points[0]){const v=await js("cars()"),top=await js(`document.getElementById("note").getBoundingClientRect().top`);ok(!mobile||v.me[1]<top-30,at+": the note does not cover her car",[v.me,top])}}
  const wall=await js(`(()=>{const m=SADS.drawn(SADS.S.scn);return m.tall.length})()`);ok(wall>60,`${name} ${s.id}: there is a neighbourhood`,wall)})));}
 const sight=lookAround();
 const {send,js}=(await Promise.all(["light","dark"].flatMap(theme=>sizes.map(s=>play(s,theme)))))[1];
 // saved data and settings come back; keyboard; review screen; blocked storage
 await send("Page.navigate",{url});await new Promise(r=>setTimeout(r,400));ok(await js(`document.documentElement.dataset.theme`)==="light","theme is remembered");ok(await js(`SADS.S.screen==="home"&&document.documentElement.lang==="cs"&&document.querySelector(".st").innerText.includes("s chybami")`),"language and result are remembered");
 const key=async(k,c=k)=>{await send("Input.dispatchKeyEvent",{type:"keyDown",key:k,code:c,text:k.length===1?k:undefined});await send("Input.dispatchKeyEvent",{type:"keyUp",key:k,code:c})};
 await js(`window.till=f=>{for(let i=0;i<9000&&!f(SADS.S.drive);i++)SADS.advance(1/60);return SADS.S.drive.phase};SADS.act("open:practice");SADS.act("begin");till(d=>d.phase==="ask")`);
 await key("Escape");ok(await js(`SADS.S.paused`),"Esc pauses");await key("Escape");ok(await js(`!SADS.S.paused`),"Esc goes on");await key("2");ok(await js(`SADS.S.drive.pick`)==="right","key 2 chooses");
 await js(`till(d=>d.phase==="explain")`);await key(" ","Space");ok(await js(`SADS.S.drive.phase`)==="ask","Space tries again");await key("1");ok(await js(`SADS.S.drive.note.rule`)==="keep-left","key 1 chooses");
 await js(`SADS.act("home");SADS.act("settings");for(let i=0;i<5;i++)SADS.act("version")`);const rev=await js(`document.getElementById("page").hidden?"":document.getElementById("page").innerText`);ok(C.RULES.every(r=>rev.includes(r.rule.en)&&rev.includes(r.rule.cz))&&rev.includes("found no problems"),"review screen shows every rule in both languages");
 // scenery: varied, complete, and never on the road
 const sc=await js(`(()=>{const o=[];for(let i=-4;i<60;i++)o.push(SADS.scenery(i));return o})()`),kinds=new Set(sc.flat().map(o=>o.k)),front=d=>sc.map(b=>b.find(o=>/^h\d/.test(o.k)&&Math.sign(o.x)===d&&Math.abs(o.x)<200)?.k);
 ok(sc.flat().every(o=>o.box),"every thing in the street has a drawing",[...kinds].filter(k=>sc.flat().some(o=>o.k===k&&!o.box)));
 ok([...kinds].filter(k=>/^h\d/.test(k)).length===14&&kinds.size>=40,"many kinds of houses, trees and gardens",kinds.size);
 for(const d of[-1,1]){const l=front(d);ok(l.every((k,i)=>!k||!l.slice(i+1,i+6).includes(k)),"no house comes back within six properties")}
 ok(sc.flat().every(o=>/^p\d/.test(o.k)||Math.abs(o.x)+(o.car?-27:o.box[0])>=48),"nothing stands on the road",sc.flat().filter(o=>!/^p\d/.test(o.k)&&Math.abs(o.x)+(o.car?-27:o.box[0])<48).slice(0,4));
 // the cars that matter are on the screen, once the camera has settled
 await Promise.all([["small phone",360,640],["phone",412,820]].map(async([name,w,h])=>{const {send,js}=await tab();await send("Page.navigate",{url});await new Promise(r=>setTimeout(r,600));await send("Emulation.setDeviceMetricsOverride",{width:w,height:h,deviceScaleFactor:1,mobile:true});
  await js(`window.see=()=>new Promise(r=>{let n=0;const go=()=>{if(++n<110)return requestAnimationFrame(go);const v=SADS.view(),m=SADS.S.drive.sim.me,at=c=>SADS.at(c.x,c.s)[1],b=v.H-v.sheetH;r({her:at(m),other:Math.max(-999,...SADS.S.drive.sim.cars.filter(c=>!c.parked&&c.s>m.s).map(at)),room:b})};go()});window.to=(f)=>{for(let i=0;i<9000&&!f(SADS.S.drive);i++)SADS.advance(1/60)};window.stop=d=>["ask","timing","explain","end"].includes(d.phase);SADS.act("language:en");SADS.act("home");SADS.act("open:practice");SADS.act("begin")`);
  for(const p of C.DRIVES[0].points){await js(`to(d=>d.point==="${p.id}"&&(d.phase==="ask"||d.phase==="timing"))`);
   if(p.id==="noline"){const q=await js("see()");ok(q.other>12&&q.other<q.her&&q.her<q.room-10,name+": the oncoming car can be seen when she is asked",q)}
   for(const o of p.options.filter(o=>!o.ok)){await js(`SADS.act("pick:${p.kind==="timing"?"go":o.id}");to(d=>d.phase==="explain")`);const q=await js("see()");ok(q.other>5&&q.her<q.room-10,`${name} ${p.id}/${o.id}: both cars can be seen in the explanation`,q);await js(`SADS.act("retry")`)}
   if(p.kind==="timing")await js(`to(d=>!d.sim.cars.some(c=>!c.parked&&c.s-d.sim.me.s>-45&&c.s-d.sim.me.s<${p.clear}))`);
   await js(`SADS.act("pick:${p.options.find(o=>o.ok).id}");to(d=>d.phase==="drive")`)}}));
 // the car is silent when it stands still, and explanations are read by themselves unless the sound is off
 await js(`SpeechSynthesis.prototype.speak=function(u){(window.spoken=window.spoken||[]).push(u.text)};SADS.act("language:en");SADS.act("home");SADS.act("open:practice");SADS.act("begin");window.purrs=[];for(let i=0;i<9000&&SADS.S.drive.phase!=="ask";i++){SADS.advance(1/60);purrs.push([SADS.S.drive.sim.me.v,SADS.purr()])}`);
 ok(await js(`SADS.purr()===0`),"no engine sound while she chooses");
 await js(`SADS.act("pick:left");for(let i=0;i<25000&&SADS.S.drive.phase!=="timing";i++){SADS.advance(1/60);purrs.push([SADS.S.drive.sim.me.v,SADS.purr()]);const p=SADS.S.drive.phase;if(p==="ask")SADS.act("pick:left")}for(let i=0;i<400;i++){SADS.advance(1/60);purrs.push([SADS.S.drive.sim.me.v,SADS.purr()])}`);
 ok(await js(`purrs.every(([v,p])=>v>3||p===0)&&purrs.some(([v,p])=>v>30&&p>.5)&&SADS.S.drive.sim.me.v<1&&SADS.purr()===0`),"engine sound only while the car moves");
 const upTo=(pick,ph,again)=>`(async()=>{${again?"":"SADS.save.rules={};"}SADS.act("restart");const till=p=>{for(let i=0;i<9000&&SADS.S.drive.phase!==p;i++)SADS.advance(1/60)};till("ask");window.spoken=[];SADS.act("pick:${pick}");if("${ph}"==="explain")till("explain");await new Promise(r=>setTimeout(r,900));return spoken.join(" ")})()`,rule=C.RULES.find(r=>r.id==="keep-left"),result=C.DRIVES[0].points[0].options.find(o=>o.id==="right").result.en;
 await js(`SADS.save.settings.autoRead=true;SADS.save.settings.sound=true;SADS.act("home");SADS.act("open:practice");if(SADS.S.screen==="tip")SADS.act("begin")`);
 {const heard=await js(upTo("right","explain"));ok(heard.includes(result)&&heard.includes(rule.short.en)&&!heard.includes(rule.rule.en),"after a mistake the voice says what happened and the short sentence",heard)}
 {const again=await js(`(async()=>{SADS.act("retry");window.spoken=[];SADS.act("pick:right");for(let i=0;i<9000&&SADS.S.drive.phase!=="explain";i++)SADS.advance(1/60);await new Promise(r=>setTimeout(r,900));const a=spoken.join(" ");SADS.act("read");await new Promise(r=>setTimeout(r,60));return[a,spoken.join(" ")]})()`);ok(again[0]==="","the voice does not say the same thing twice in a drive",again[0]);ok(again[1].includes(rule.rule.en),"the button reads the whole explanation",again[1])}
 {const a=await js(upTo("left","note")),b=await js(upTo("left","note",true));ok(a===rule.short.en,"the first right choice is followed by one short sentence",a);ok(b==="","later right choices are quiet",b)}
 {const most=Math.max(...C.DRIVES.flatMap(s=>s.points.flatMap(p=>p.options.map(o=>{const r=C.RULES.find(r=>r.id===o.rule);return["en","cz"].map(l=>((o.result?o.result[l]+" ":"")+(o.short||p.options.find(o=>o.ok).short||r.short)[l]).split(/\s+/).length)}))).flat());ok(most*.42<=15,"the voice never speaks longer than 15 seconds by itself",most)}
 // the voice: American English first, Czech for Czech, and no text to an online voice when it fails
 const voices=list=>`(async()=>{const G=SpeechSynthesis.prototype.getVoices,K=SpeechSynthesis.prototype.speak,U=window.SpeechSynthesisUtterance,used=[];window.SpeechSynthesisUtterance=function(t){this.text=t};SpeechSynthesis.prototype.getVoices=()=>(${JSON.stringify(list)}).map(([lang,name,localService])=>({lang,name,localService}));
  SpeechSynthesis.prototype.speak=u=>{used.push(u.voice&&u.voice.name);if(u.voice&&!u.voice.localService&&window.offline)setTimeout(()=>u.onerror({type:"error"}),5)};const out=[];for(const l of["en","cz"]){SADS.act("home");SADS.act("language:"+l);used.length=0;SADS.save.tips={};SADS.act("open:practice");await new Promise(r=>setTimeout(r,900));out.push(used[used.length-1])}SADS.act("language:en");SADS.act("home");
  SpeechSynthesis.prototype.getVoices=G;SpeechSynthesis.prototype.speak=K;window.SpeechSynthesisUtterance=U;return out.join()})()`;
 const all=[["en-GB","British",true],["en-ZA","South African",true],["cs-CZ","Czech",true],["en-US","American online",false],["en_US","American",true]];
 ok(await js(voices(all))==="American,Czech","American and Czech voices are chosen");
 ok(await js(voices(all.slice(0,4)))==="American online,Czech","online American voice when the device has none");
 ok(await js("window.offline=true;"+voices(all.slice(0,4)))==="British,Czech","without internet a voice from the device goes on");
 const tip=`(async()=>{window.spoken=[];SADS.save.tips={};SADS.act("home");SADS.act("open:practice");await new Promise(r=>setTimeout(r,900));const a=Math.min(1,spoken.length);SADS.act("begin");return a})()`;
 ok(await js(tip)===1,"tip card is read by itself");
 await js(`SADS.act("sound")`);ok((await js(upTo("right","explain"))).length===0&&(await js(upTo("left","note"))).length===0&&await js(tip)===0,"nothing is read by itself with the sound off");await js(`SADS.act("sound")`);
 await js(`SADS.act("settings");SADS.act("autoRead");SADS.act("closeSettings")`);ok((await js(upTo("right","explain"))).length===0&&await js(tip)===0,"nothing is read by itself when that is switched off");
 ok(await js(`(async()=>{window.spoken=[];SADS.act("home");SADS.act("settings");SADS.act("autoRead");SADS.act("home");SADS.save.tips={};SADS.act("open:practice");SADS.act("begin");await new Promise(r=>setTimeout(r,900));return spoken.length})()`)===0,"going on quickly cancels the reading");
 ok(await js(`(async()=>{const s=SpeechSynthesis.prototype.speak;SpeechSynthesis.prototype.speak=u=>setTimeout(()=>u.onend&&u.onend(),5);SADS.save.tips={};SADS.act("home");SADS.act("open:practice");await new Promise(r=>setTimeout(r,900));SpeechSynthesis.prototype.speak=s;return document.getElementById("sheet").innerText})()`).then(x=>x.includes(C.UI.noSpeech.en)),"a note appears when the browser can't speak");
 await send("Page.addScriptToEvaluateOnNewDocument",{source:`Object.defineProperty(window,"localStorage",{get(){throw new Error("blocked")}})`});await send("Page.navigate",{url});await new Promise(r=>setTimeout(r,400));ok(await js(`SADS.act("settings"),SADS.act("sound"),SADS.act("closeSettings"),document.getElementById("sheet").innerText.length>50`),"works when saving is blocked");
 await sight;ok(!errors.length,"no errors in the browser",[...new Set(errors)].slice(0,5));ok(!outside.length,"nothing is loaded from other sites",outside);
 ws.close();ch.kill();srv.close();await new Promise(r=>ch.once("exit",r));try{rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200})}catch(e){}
}
console.log(`\n${passed} checks passed, ${failed} failed.`);process.exit(failed?1:0);
