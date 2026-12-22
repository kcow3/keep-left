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
const L=new Function(part("content")+part("logic")+";return{C:{UI,HADI,RULES,TIPS,DRIVES,AREAS,QUIZ,CATALOGUE,VERSION},newDrive,tick,choose,next,retry,pointOf,isSafe,copy,loadSave,fresh,record,coverage,checkContent}")();
const {C}=L,DT=1/60,waits=d=>["ask","timing","good","explain","end"].includes(d.phase);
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
   else if(d.phase==="good")L.next(d);
   else if(d.phase==="explain"){explained={point:d.point,pick:d.pick,rule:L.pointOf(s,d).options.find(o=>o.id===d.pick).rule,hoot:d.sim.ev.includes("hoot")};const before=d.snap.me.s;L.retry(s,d);ok(d.sim.me.s===before&&d.point===explained.point,"retry goes back to the same choice")}}
  return{d,explained}};
 const r=play();ok(r.d.phase==="end"&&r.d.miss===0&&!r.explained,s.id+": all right choices",r.d.phase);
 ok(r.d.asked===s.steps.filter(c=>c.do==="ask").length,s.id+": every point is asked");
 for(const p of s.points)for(const o of p.options.filter(o=>!o.ok)){const r=play(p.id,o.id);
  ok(r.explained&&r.explained.point===p.id&&r.explained.pick===o.id&&r.explained.rule===o.rule&&r.explained.hoot,`${s.id}/${p.id}/${o.id}: explained`,r.explained);ok(r.d.phase==="end"&&r.d.miss===1,`${s.id}/${p.id}/${o.id}: can still finish`)}
 // "safe" must really be safe: nobody brakes. Clearly unsafe must really cause trouble.
 for(const p of s.points.filter(p=>p.kind==="timing")){const base=L.newDrive(s);while(base.phase!=="timing"){run(s,base,waits);if(base.phase==="ask")L.choose(s,base,L.pointOf(s,base).options.find(o=>o.ok).id);else if(base.phase==="good")L.next(base)}
  let safe=0,unsafe=0;for(let t=0;t<45;t+=.25){const d=L.copy(base);for(let q=0;q<t;q+=DT)L.tick(s,d,DT);const is=L.isSafe(p,d.sim),far=d.sim.cars.filter(c=>!c.parked&&c.s-d.sim.me.s>-p.behind+12&&c.s-d.sim.me.s<p.clear-60).length;
   d.pick="go";d.phase="show";d.sub=[...p.options.find(o=>o.ok).then,...s.points[s.points.indexOf(p)+1].options.find(o=>o.ok).then];d.subStep=-1;let trouble=false;for(let q=0;q<12&&d.phase==="show";q+=DT){L.tick(s,d,DT);trouble=trouble||d.sim.me.blocked||d.sim.cars.some(c=>c.forMe)}
   if(is){safe++;ok(!trouble,`${p.id}: safe at ${t}s`)}else if(far){unsafe++;ok(trouble,`${p.id}: unsafe at ${t}s`)}}
  ok(safe>20&&unsafe>20,p.id+": both kinds of moment happen",[safe,unsafe])}
}
// every turn must look like a steered car: it moves where it points, it never jumps, it signals first and it touches nothing
for(const s of C.DRIVES)for(const p of s.points)for(const o of p.options){
 const d=L.newDrive(s);for(let g=0;g<40&&!(d.point===p.id&&d.phase!=="good");g++){run(s,d,waits);if(d.point===p.id&&d.phase!=="good")break;if(d.phase==="good")L.next(d);else{if(d.phase==="timing")run(s,d,d=>L.isSafe(L.pointOf(s,d),d.sim),90);L.choose(s,d,d.phase==="timing"?"go":L.pointOf(s,d).options.find(o=>o.ok).id)}}
 if(p.kind==="timing"&&o.ok)run(s,d,d=>L.isSafe(p,d.sim),90);else run(s,d,()=>false,.5);
 const from=d.sim.me.x;L.choose(s,d,p.kind==="timing"?"go":o.id);
 let slip=0,turn=0,signal=null,moved=null,t=0,edge=0,hit=1e9,tilt=0,done=0,m={...d.sim.me};
 for(let q=0;q<7;q+=DT){L.tick(s,d,DT);if(d.phase==="good"){if(!done){done=1;ok(Math.abs(d.sim.me.yaw)<.09&&Math.abs(d.sim.me.x-d.sim.me.xt)<6,p.id+": the move is finished before the answer appears",[d.sim.me.x,d.sim.me.yaw])}L.next(d)}const n=d.sim.me,h=d.ts*DT;if(d.phase==="ask"||h<1e-4){m={...n};continue}t+=h;
  const back=k=>[k.x-21*Math.sin(k.yaw),k.s-21*Math.cos(k.yaw)],[x0,s0]=back(m),[x1,s1]=back(n),mid=(m.yaw+n.yaw)/2;
  slip=Math.max(slip,Math.abs((x1-x0)*Math.cos(mid)-(s1-s0)*Math.sin(mid)));turn=Math.max(turn,Math.abs(n.yaw-m.yaw)/h);tilt=Math.max(tilt,Math.abs(n.yaw));
  if(signal==null&&n.ind)signal=t;if(moved==null&&Math.abs(n.x-from)>1.5)moved=t;
  for(const a of[-17,17])for(let b=-34;b<=34;b+=8.5){const x=n.x+a*Math.cos(n.yaw)+b*Math.sin(n.yaw),y=n.s-a*Math.sin(n.yaw)+b*Math.cos(n.yaw);edge=Math.max(edge,Math.abs(x));for(const c of d.sim.cars.filter(c=>c.parked)){const dx=Math.max(Math.abs(x-c.x)-18,0),dy=Math.max(Math.abs(y-c.s)-38,0);hit=Math.min(hit,Math.hypot(dx,dy))}}
  m={...n}}
 const w=`${p.id}/${o.id}`;
 ok(slip<.12,w+": back wheels follow, no sliding sideways",slip);ok(turn<1.6&&tilt<.5,w+": turns at a believable speed",[turn,tilt]);ok(edge<=48,w+": stays on the road",edge);ok(hit>8,w+": keeps clear of the parked van",hit);
 if(moved!=null&&signal!=null)ok(moved-signal>(p.id==="return"?.5:.9)||p.kind==="timing",w+": indicates before moving",[signal,moved]);
}
{const f=L.fresh();ok(L.loadSave(null).v===1&&L.loadSave("{broken").v===1,"broken save is ignored");
 const old=JSON.parse(readFileSync(join(here,"save-v0.1.0.json"),"utf8")),now=L.loadSave(JSON.stringify(old));
 ok(now.drives.practice.st==="miss"&&now.settings.lang==="cz"&&now.settings.explain==="sa"&&now.settings.fx===40,"save from 0.1.0 still loads",now);
 ok(L.loadSave('{"v":1,"settings":{"lang":"xx","fx":900}}').settings.fx===f.settings.fx,"odd settings are repaired");
 ok(f.settings.theme==="dark"&&f.settings.autoRead===true,"dark theme and reading aloud are on at first");
 ok(now.settings.theme==="dark"&&now.settings.autoRead===true,"older saves get the new defaults");
 const own=L.copy(now);own.settings.theme="light";own.settings.autoRead=false;const again=L.loadSave(JSON.stringify(own));ok(again.settings.theme==="light"&&again.settings.autoRead===false,"her own choice is kept after that");
 const s=L.fresh();L.record(s,"a",2);L.record(s,"a",0);L.record(s,"a",1);ok(s.drives.a.st==="clean"&&s.drives.a.n===3,"best result stays")}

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
 const url=`http://127.0.0.1:${srv.address().port}/`,sizes=[["small phone",360,640,3,true],["phone",412,820,2.6,true],["laptop",1366,680,1,false],["phone sideways",800,360,2.6,true]];
 // layout: nothing sticks out, texts are 16 px or more, buttons are 44 px or more
 const layout=`(()=>{const bad=[];if(document.documentElement.scrollWidth>innerWidth)bad.push("page too wide");const sh=document.getElementById("sheet");if(sh.scrollWidth>sh.clientWidth+1)bad.push("panel too wide");
  for(const e of document.querySelectorAll("#sheet *,#hud *,#toast *")){if(sh.inert&&sh.contains(e))continue;if(e.matches("button,input")){const r=e.getBoundingClientRect();if(r.height<43.5||r.width<43.5)bad.push("small button "+e.textContent.slice(0,20)+" "+Math.round(r.width)+"x"+Math.round(r.height))}
   if([...e.childNodes].some(n=>n.nodeType===3&&n.data.trim())&&!e.closest("svg")){if(parseFloat(getComputedStyle(e).fontSize)<16)bad.push("small text "+e.textContent.slice(0,20));if(e.scrollWidth>e.clientWidth+2&&getComputedStyle(e).display!=="inline")bad.push("cut text "+e.textContent.slice(0,30))}}
  // text against its background: at least 4.5 to 1
  const rgb=c=>c.match(/[\\d.]+/g).map(Number),lum=c=>{const [r,g,b]=c.map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4});return .2126*r+.7152*g+.0722*b};
  for(const e of document.querySelectorAll("#sheet *,#hud *,#toast *"))if([...e.childNodes].some(n=>n.nodeType===3&&n.data.trim())&&!e.closest("svg")){let p=e,b;while(p&&!(b=rgb(getComputedStyle(p).backgroundColor),b.length<4||b[3]>0))p=p.parentElement;const a=lum(rgb(getComputedStyle(e).color).slice(0,3)),z=lum((b||[255,255,255]).slice(0,3)),k=(Math.max(a,z)+.05)/(Math.min(a,z)+.05);if(k<4.5)bad.push("hard to read "+k.toFixed(1)+" "+e.textContent.slice(0,20))}
  if(/undefined|\\[object|NaN/.test(document.body.innerText))bad.push("broken text");return bad})()`;
 const play=async([name,w,h,dpr,mobile],theme)=>{const {send,js}=await tab();for(const lang of["en","cz"])for(const mode of["sa","compare"]){
  await send("Emulation.setDeviceMetricsOverride",{width:w,height:h,deviceScaleFactor:dpr,mobile});await send("Page.navigate",{url});await new Promise(r=>setTimeout(r,350));
  const where=`${name} ${lang} ${mode} ${theme}`,chk=async x=>{const b=await js(layout);ok(b&&!b.length,where+" "+x,b)};
  await js(`localStorage.clear();window.act=a=>{const b=document.querySelector('[data-a="'+a+'"]');if(!b)throw Error("no button "+a);b.click()};window.till=f=>{for(let i=0;i<9000&&!f(SADS.S.drive);i++)SADS.advance(1/60);return SADS.S.drive.phase};act("language:${lang}");act("settings");act("explain:${mode}");if(document.documentElement.dataset.theme!=="${theme}")act("dark")`);ok(await js(`document.documentElement.dataset.theme`)===theme,where+" theme is on");
  await chk("settings");await js(`act("reset")`);await chk("reset question");await js(`act("resetNo");act("closeSettings")`);await chk("home");await js(`act("tips")`);await chk("tips");await js(`act("home");act("open:practice")`);await chk("tip card");await js(`act("begin")`);
  const drive=C.DRIVES[0];
  for(const p of drive.points){
   ok(["ask","timing"].includes(await js(`till(d=>(d.phase==="ask"||d.phase==="timing")&&d.point==="${p.id}")`)),where+" reaches "+p.id);await chk(p.id);
   if(p.kind==="timing"){const see=await js(`new Promise(r=>{let n=0;const look=()=>{const v=SADS.view();++n<150?requestAnimationFrame(look):r([v.y/v.z,v.sheetH])};look()})`);ok(see[0]>=p.clear+20,where+": she can see far enough up the road",see)}
   for(const o of p.options.filter(o=>!o.ok)){
    await js(`act("pick:${p.kind==="timing"?"go":o.id}")`);ok(await js(`till(d=>d.phase==="explain")`)==="explain",where+` ${p.id}/${o.id} explains`);await chk(`${p.id}/${o.id}`);
    const txt=await js(`document.getElementById("sheet").innerText`),rule=C.RULES.find(r=>r.id===o.rule);
    ok(txt.includes(o.result[lang])&&txt.includes(rule.rule[lang]),where+` ${o.id}: right texts`);ok(!rule.czech||txt.includes(rule.czech[lang])===(mode==="compare"),where+` ${o.id}: Czech comparison`);
    await js(`act("retry")`)}
   if(p.kind==="timing")await js(`till(d=>!d.sim.cars.some(c=>!c.parked&&c.s-d.sim.me.s>-45&&c.s-d.sim.me.s<${p.clear}))`);
   await js(`act("pick:${p.options.find(o=>o.ok).id}")`);ok(await js(`till(d=>d.phase==="good")`)==="good",where+` ${p.id}: right choice`);await chk(p.id+" good");await js(`act("pause")`);await chk("pause");await js(`act("resume");act("next")`)}
  ok(await js(`till(d=>d.phase==="end")`)==="end",where+" finishes");await chk("end");
  ok(await js(`JSON.parse(localStorage["sads.progress.v1"]).drives.practice.st`)==="miss",where+" result is saved");
 }return{send,js}};
 const {send,js}=(await Promise.all(["light","dark"].flatMap(theme=>sizes.map(s=>play(s,theme)))))[1];
 // saved data and settings come back; keyboard; review screen; blocked storage
 await send("Page.navigate",{url});await new Promise(r=>setTimeout(r,400));ok(await js(`document.documentElement.dataset.theme`)==="light","theme is remembered");ok(await js(`SADS.S.screen==="home"&&document.documentElement.lang==="cs"&&document.querySelector(".st").innerText.includes("s chybami")`),"language and result are remembered");
 const key=async(k,c=k)=>{await send("Input.dispatchKeyEvent",{type:"keyDown",key:k,code:c,text:k.length===1?k:undefined});await send("Input.dispatchKeyEvent",{type:"keyUp",key:k,code:c})};
 await js(`window.till=f=>{for(let i=0;i<9000&&!f(SADS.S.drive);i++)SADS.advance(1/60);return SADS.S.drive.phase};SADS.act("open:practice");SADS.act("begin");till(d=>d.phase==="ask")`);
 await key("Escape");ok(await js(`SADS.S.paused`),"Esc pauses");await key("Escape");ok(await js(`!SADS.S.paused`),"Esc goes on");await key("1");ok(await js(`SADS.S.drive.pick`)==="left","key 1 chooses");
 await js(`till(d=>d.phase==="good")`);await key(" ","Space");ok(await js(`SADS.S.drive.phase`)==="drive","Space goes on");
 await js(`SADS.act("home");SADS.act("settings");for(let i=0;i<5;i++)SADS.act("version")`);const rev=await js(`document.getElementById("page").hidden?"":document.getElementById("page").innerText`);ok(C.RULES.every(r=>rev.includes(r.rule.en)&&rev.includes(r.rule.cz))&&rev.includes("found no problems"),"review screen shows every rule in both languages");
 // scenery: varied, complete, and never on the road
 const sc=await js(`(()=>{const o=[];for(let i=-4;i<60;i++)o.push(SADS.scenery(i));return o})()`),kinds=new Set(sc.flat().map(o=>o.k)),front=d=>sc.map(b=>b.find(o=>/^h\d/.test(o.k)&&Math.sign(o.x)===d&&Math.abs(o.x)<200)?.k);
 ok(sc.flat().every(o=>o.box),"every thing in the street has a drawing",[...kinds].filter(k=>sc.flat().some(o=>o.k===k&&!o.box)));
 ok([...kinds].filter(k=>/^h\d/.test(k)).length===14&&kinds.size>=40,"many kinds of houses, trees and gardens",kinds.size);
 for(const d of[-1,1]){const l=front(d);ok(l.every((k,i)=>!k||!l.slice(i+1,i+6).includes(k)),"no house comes back within six properties")}
 ok(sc.flat().every(o=>/^p\d/.test(o.k)||Math.abs(o.x)+(o.car?-27:o.box[0])>=48),"nothing stands on the road",sc.flat().filter(o=>!/^p\d/.test(o.k)&&Math.abs(o.x)+(o.car?-27:o.box[0])<48).slice(0,4));
 // the cars that matter are on the screen, once the camera has settled
 await Promise.all([["small phone",360,640],["phone",412,820]].map(async([name,w,h])=>{const {send,js}=await tab();await send("Page.navigate",{url});await new Promise(r=>setTimeout(r,600));await send("Emulation.setDeviceMetricsOverride",{width:w,height:h,deviceScaleFactor:1,mobile:true});
  await js(`window.see=()=>new Promise(r=>{let n=0;const go=()=>{if(++n<110)return requestAnimationFrame(go);const v=SADS.view(),m=SADS.S.drive.sim.me,at=c=>v.y-(c.s-m.s)*v.z,b=v.H-v.sheetH;r({her:at(m),other:Math.max(-999,...SADS.S.drive.sim.cars.filter(c=>!c.parked&&c.s>m.s).map(at)),room:b})};go()});window.to=(f)=>{for(let i=0;i<9000&&!f(SADS.S.drive);i++)SADS.advance(1/60)};window.stop=d=>["ask","timing","good","explain","end"].includes(d.phase);SADS.act("language:en");SADS.act("home");SADS.act("open:practice");SADS.act("begin")`);
  for(const p of C.DRIVES[0].points){await js(`to(d=>d.point==="${p.id}"&&(d.phase==="ask"||d.phase==="timing"))`);
   if(p.id==="noline"){const q=await js("see()");ok(q.other>12&&q.other<q.her&&q.her<q.room-10,name+": the oncoming car can be seen when she is asked",q)}
   for(const o of p.options.filter(o=>!o.ok)){await js(`SADS.act("pick:${p.kind==="timing"?"go":o.id}");to(d=>d.phase==="explain")`);const q=await js("see()");ok(q.other>5&&q.her<q.room-10,`${name} ${p.id}/${o.id}: both cars can be seen in the explanation`,q);await js(`SADS.act("retry")`)}
   if(p.kind==="timing")await js(`to(d=>!d.sim.cars.some(c=>!c.parked&&c.s-d.sim.me.s>-45&&c.s-d.sim.me.s<${p.clear}))`);
   await js(`SADS.act("pick:${p.options.find(o=>o.ok).id}");to(d=>d.phase==="good");SADS.act("next")`)}}));
 // the car is silent when it stands still, and explanations are read by themselves unless the sound is off
 await js(`SpeechSynthesis.prototype.speak=function(u){(window.spoken=window.spoken||[]).push(u.text)};SADS.act("language:en");SADS.act("home");SADS.act("open:practice");SADS.act("begin");window.purrs=[];for(let i=0;i<9000&&SADS.S.drive.phase!=="ask";i++){SADS.advance(1/60);purrs.push([SADS.S.drive.sim.me.v,SADS.purr()])}`);
 ok(await js(`SADS.purr()===0`),"no engine sound while she chooses");
 await js(`SADS.act("pick:left");for(let i=0;i<25000&&SADS.S.drive.phase!=="timing";i++){SADS.advance(1/60);purrs.push([SADS.S.drive.sim.me.v,SADS.purr()]);const p=SADS.S.drive.phase;if(p==="good")SADS.act("next");if(p==="ask")SADS.act("pick:left")}for(let i=0;i<400;i++){SADS.advance(1/60);purrs.push([SADS.S.drive.sim.me.v,SADS.purr()])}`);
 ok(await js(`purrs.every(([v,p])=>v>3||p===0)&&purrs.some(([v,p])=>v>30&&p>.5)&&SADS.S.drive.sim.me.v<1&&SADS.purr()===0`),"engine sound only while the car moves");
 const upTo=(pick,ph)=>`(async()=>{SADS.act("restart");const till=p=>{for(let i=0;i<9000&&SADS.S.drive.phase!==p;i++)SADS.advance(1/60)};till("ask");window.spoken=[];SADS.act("pick:${pick}");till("${ph}");await new Promise(r=>setTimeout(r,900));return spoken})()`,rule=C.RULES.find(r=>r.id==="keep-left").rule.en;
 await js(`SADS.save.settings.autoRead=true;SADS.save.settings.sound=true`);
 for(const [pick,ph] of[["right","explain"],["left","good"]]){const heard=await js(upTo(pick,ph));ok(heard.join(" ").includes(rule),`explanation is read by itself (${ph})`,heard)}
 // the voice: American English first, Czech for Czech, and no text to an online voice when it fails
 const voices=list=>`(async()=>{const G=SpeechSynthesis.prototype.getVoices,K=SpeechSynthesis.prototype.speak,U=window.SpeechSynthesisUtterance,used=[];window.SpeechSynthesisUtterance=function(t){this.text=t};SpeechSynthesis.prototype.getVoices=()=>(${JSON.stringify(list)}).map(([lang,name,localService])=>({lang,name,localService}));
  SpeechSynthesis.prototype.speak=u=>{used.push(u.voice&&u.voice.name);if(u.voice&&!u.voice.localService&&window.offline)setTimeout(()=>u.onerror({type:"error"}),5)};const out=[];for(const l of["en","cz"]){SADS.act("home");SADS.act("language:"+l);used.length=0;SADS.act("open:practice");await new Promise(r=>setTimeout(r,900));out.push(used[used.length-1])}SADS.act("language:en");SADS.act("home");
  SpeechSynthesis.prototype.getVoices=G;SpeechSynthesis.prototype.speak=K;window.SpeechSynthesisUtterance=U;return out.join()})()`;
 const all=[["en-GB","British",true],["en-ZA","South African",true],["cs-CZ","Czech",true],["en-US","American online",false],["en_US","American",true]];
 ok(await js(voices(all))==="American,Czech","American and Czech voices are chosen");
 ok(await js(voices(all.slice(0,4)))==="American online,Czech","online American voice when the device has none");
 ok(await js("window.offline=true;"+voices(all.slice(0,4)))==="British,Czech","without internet a voice from the device goes on");
 const tip=`(async()=>{window.spoken=[];SADS.act("home");SADS.act("open:practice");await new Promise(r=>setTimeout(r,900));const a=Math.min(1,spoken.length);SADS.act("begin");return a})()`;
 ok(await js(tip)===1,"tip card is read by itself");
 await js(`SADS.act("sound")`);ok((await js(upTo("right","explain"))).length===0&&(await js(upTo("left","good"))).length===0&&await js(tip)===0,"nothing is read by itself with the sound off");await js(`SADS.act("sound")`);
 await js(`SADS.act("settings");SADS.act("autoRead");SADS.act("closeSettings")`);ok((await js(upTo("right","explain"))).length===0&&await js(tip)===0,"nothing is read by itself when that is switched off");
 ok(await js(`(async()=>{window.spoken=[];SADS.act("home");SADS.act("settings");SADS.act("autoRead");SADS.act("home");SADS.act("open:practice");SADS.act("begin");await new Promise(r=>setTimeout(r,900));return spoken.length})()`)===0,"going on quickly cancels the reading");
 ok(await js(`(async()=>{const s=SpeechSynthesis.prototype.speak;SpeechSynthesis.prototype.speak=u=>setTimeout(()=>u.onend&&u.onend(),5);SADS.act("home");SADS.act("open:practice");await new Promise(r=>setTimeout(r,900));SpeechSynthesis.prototype.speak=s;return document.getElementById("sheet").innerText})()`).then(x=>x.includes(C.UI.noSpeech.en)),"a note appears when the browser can't speak");
 await send("Page.addScriptToEvaluateOnNewDocument",{source:`Object.defineProperty(window,"localStorage",{get(){throw new Error("blocked")}})`});await send("Page.navigate",{url});await new Promise(r=>setTimeout(r,400));ok(await js(`SADS.act("settings"),SADS.act("sound"),SADS.act("closeSettings"),document.getElementById("sheet").innerText.length>50`),"works when saving is blocked");
 ok(!errors.length,"no errors in the browser",[...new Set(errors)].slice(0,5));ok(!outside.length,"nothing is loaded from other sites",outside);
 ws.close();ch.kill();srv.close();await new Promise(r=>ch.once("exit",r));try{rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200})}catch(e){}
}
console.log(`\n${passed} checks passed, ${failed} failed.`);process.exit(failed?1:0);
