import * as THREE from 'three';
import { OrbitControls } from 'orbit';
import { observers, sky, rays, maker, search, floorArea } from './sky.js?v=1';

const $=i=>document.getElementById(i), V=(x,y,z)=>new THREE.Vector3(x,y,z);
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const INK='#0a0a0a', GREY='#c4c4c4', DATA='data/', VER='?v=1';
// A is the area on screen, L its lots, B the buildings around them, cur the open lot (null on the map).
let AREAS=[], A=null, L=[], B=null, cur=null, cut=null, pick=null, metric=false, tags=[], files={};
const on=k=>$('l-'+k).checked, tone=d=>A.rules[d.rule||0][1];

/* ---------- units: data comes in the area's own unit ---------- */
const FT=.3048;
const num=n=>Math.round(n).toLocaleString('en-US');
const storey=()=>cur?.floor||A.floor;   // some uses have their own floor height
const conv=(v,p)=>A.unit==='m'?(metric?v:v/FT**p):(metric?v*FT**p:v);
const len=v=>num(conv(v,1))+(metric?' m':' ft');
const area=v=>num(conv(v,2))+(metric?' m²':' sq ft');
const big=v=>{v=conv(v,2);return(v>=1e6?(v/1e6).toLocaleString('en-US',{maximumFractionDigits:v<1e7?1:0})+' million':num(v))+(metric?' m²':' sq ft')};

/* ---------- scene ---------- */
const stage=$('stage');
let R;
try{R=new THREE.WebGLRenderer({antialias:true})}catch(e){$('wait').textContent='this model needs WebGL, which isn\u2019t available here';throw e}
const el=R.domElement;stage.prepend(el);el.tabIndex=0;el.setAttribute('role','img');
const S=new THREE.Scene();S.background=new THREE.Color('#ffffff');
const ortho=new THREE.OrthographicCamera(-1,1,1,-1,-30000,60000), persp=new THREE.PerspectiveCamera(32,1,10,80000);
let cam=ortho, half=300;
[ortho,persp].forEach(c=>c.up.set(0,0,1));
const O=new OrbitControls(cam,el);O.maxPolarAngle=Math.PI/2;O.zoomSpeed=1.4;O.zoomToCursor=true;
let world=new THREE.Group();S.add(world);
let queued=false;const draw=()=>{if(!queued){queued=true;requestAnimationFrame(()=>{queued=false;paint()})}};
O.addEventListener('change',draw);

// Rings arrive as [x, y, dx, dy, ...] in tenths of a unit.
const ring=r=>{const o=[];let x=0,y=0;for(let i=0;i<r.length;i+=2){x+=r[i];y+=r[i+1];o.push([x/10,y/10])}return o};
const polys=g=>g.map(p=>p.map(ring));
// Walls and flat tops. Every slab is capped; the slab above covers it.
function solid(list,ox=0,oy=0,p=[]){
  for(const [z0,z1,ps] of list)for(const rings of ps){
    for(const r of rings)for(let i=0;i<r.length;i++){const a=r[i],b=r[(i+1)%r.length],ax=a[0]+ox,ay=a[1]+oy,bx=b[0]+ox,by=b[1]+oy;
      p.push(ax,ay,z0,bx,by,z0,bx,by,z1, ax,ay,z0,bx,by,z1,ax,ay,z1)}
    const v=rings.map(r=>r.map(q=>new THREE.Vector2(q[0],q[1]))),flat=v.flat();
    for(const t of THREE.ShapeUtils.triangulateShape(v[0],v.slice(1)))for(const i of t)p.push(flat[i].x+ox,flat[i].y+oy,z1)}
  return p}
// Outlines at given heights, plus verticals at corners.
function lines(list,ox,oy,levels,verticals=true,p=[]){
  for(const [z0,z1,ps] of list)for(const rings of ps)for(const r of rings){
    for(const z of levels(z0,z1))for(let i=0;i<r.length;i++){const a=r[i],b=r[(i+1)%r.length];p.push(a[0]+ox,a[1]+oy,z,b[0]+ox,b[1]+oy,z)}
    if(verticals)r.forEach((b,i)=>{const a=r[(i-1+r.length)%r.length],c=r[(i+1)%r.length];
      const t=Math.atan2(c[1]-b[1],c[0]-b[0])-Math.atan2(b[1]-a[1],b[0]-a[0]);
      if(Math.abs(Math.sin(t))>.3)p.push(b[0]+ox,b[1]+oy,z0,b[0]+ox,b[1]+oy,z1)})}
  return p}
const mat=(c,o=1)=>new THREE.MeshBasicMaterial({color:c,side:THREE.DoubleSide,transparent:o<1,opacity:o,depthWrite:o===1,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1});
// Diagonal stripes on white: the sign for "calculated, but read the note".
const stripes=(c,gap=7,w=.5)=>{const m=mat(c);m.onBeforeCompile=s=>{s.fragmentShader=s.fragmentShader.replace('#include <dithering_fragment>',
  `if(mod(gl_FragCoord.x+gl_FragCoord.y,${(gap*R.getPixelRatio()).toFixed(1)})>${(gap*w*R.getPixelRatio()).toFixed(1)})gl_FragColor=vec4(1.);`)};m.customProgramCacheKey=()=>`s${gap}${w}${R.getPixelRatio()}`;return m};
const lin=(c,o=1)=>new THREE.LineBasicMaterial({color:c,transparent:o<1,opacity:o});
const add=(p,m,name='')=>{if(!p.length)return null;const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  const x=m.isLineBasicMaterial?new THREE.LineSegments(g,m):new THREE.Mesh(g,m);x.name=name;world.add(x);return x};
const free=g=>{g.traverse(o=>{o.geometry&&o.geometry.dispose();o.material&&o.material.dispose()});g.removeFromParent()};
const clip=(sl,from,to)=>sl.filter(s=>s[0]<to&&s[1]>from).map(s=>[Math.max(s[0],from),Math.min(s[1],to),s[3]]);
const everyFloor=(a,b)=>{const f=storey(),o=[];for(let z=Math.ceil((a+.01*f)/f)*f;z<=b+.01*f;z+=f)o.push(z);return o};
const tag=(x,y,z,html,cls='')=>tags.push({p:V(x,y,z),html,cls});
const fill=d=>d.s===1?stripes(tone(d)):mat(tone(d));

/* ---------- the map: every lot of the area ---------- */
let hits=[], mark=null, thin=null;   // thin: the map's ink, lighter when the lots are small on screen
// Leave out edges that would run into each other at this scale.
const sparse=d=>{const gap=A.floor*2.5;let last=0;return(a,b)=>b===d.tall||b-last>=gap&&d.tall-b>=gap?(last=b,[b]):[]};
const shown=d=>on('s'+d.s);
function buildMap(){
  hits=[];
  const group={},ink=[],flat=[],flatInk=[],own=[];
  for(const d of L){
    if(!shown(d))continue;
    const [x,y]=d.at;
    if(d.s===2){const a=flat.length;solid([[0,1,d.lot]],x,y,flat);own.push([a,flat.length,d]);lines([[0,1,d.lot]],x,y,(a,b)=>[b],false,flatInk);continue}
    const k=d.s+'/'+(d.rule||0),g=group[k]??={d,p:[],own:[]},a=g.p.length;
    solid(d.v,x,y,g.p);g.own.push([a,g.p.length,d]);lines(d.v,x,y,sparse(d),true,ink)}
  for(const g of Object.values(group))hits.push({m:add(g.p,fill(g.d)),own:g.own});
  if(flat.length){hits.push({m:add(flat,stripes(INK,5,.3)),own});add(flatInk,lin(INK))}
  thin=add(ink,lin(INK,.99))?.material;
  if(B){add(lines(B.lots.filter(small).map(p=>[0,0,p]),0,0,()=>[0],false),lin('#d8d8d8'));
    const vis=new Set(L.filter(shown).map(d=>d.id));
    if(on('ex'))add(B.buildings.filter(b=>b.on.some(i=>vis.has(i))).reduce((p,b)=>lines([[0,b.h,b.p]],0,0,(a,z)=>[z],true,p),[]),lin('#ff00b0'))}
  for(const [n,x,y] of A.labels||[])tag(x,y,0,esc(n));
  ring3(pick)}
// Magenta outline on the lot under the pointer or finger.
function ring3(d){if(mark){free(mark);mark=null}
  if(d&&!cur){const p=lines(d.s===2?[[0,3,d.lot]]:d.v,d.at[0],d.at[1],(a,b)=>[a+.5,b+.5]),g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
    mark=new THREE.LineSegments(g,lin('#ff00b0'));mark.renderOrder=2;mark.material.depthTest=false;S.add(mark)}draw()}

// River and highway lots run for thousands of feet; leave them off the map.
const small=p=>{const k=A.unit==='m'?FT:1;return p.every(q=>{const x=q[0].map(a=>a[0]),y=q[0].map(a=>a[1]);return Math.max(...x)-Math.min(...x)<1500*k&&Math.max(...y)-Math.min(...y)<1500*k})};

/* ---------- one lot ---------- */
function buildLot(){
  const d=cur,[x,y]=d.at,M=d.sl?mass():null,to=Math.min(cut*storey(),on('env')&&d.top?1e9:M?M.cap:0),near=A.near;
  const by=(px,py)=>Math.hypot(px-x,py-y)<near;
  add(L.filter(q=>q!==d&&by(...q.at)).reduce((p,q)=>lines([[0,0,q.lot]],q.at[0]-x,q.at[1]-y,()=>[-1],false,p),[]),lin('#d8d8d8'));
  let roof=0;
  if(B){
    add(B.lots.filter(p=>by(...p[0][0][0])).reduce((p,q)=>lines([[0,0,q]],-x,-y,()=>[-1],false,p),[]),lin('#d8d8d8'));
    const nb=B.buildings.filter(b=>!b.on.includes(d.id)&&by(...b.c));
    if(on('nb')){add(nb.reduce((p,b)=>solid([[-2,-1.5,b.p]],-x,-y,p),[]),mat(INK));add(nb.reduce((p,b)=>lines([[0,b.h,b.p]],-x,-y,(a,z)=>[z],true,p),[]),lin(GREY))}
    for(const b of B.buildings)if(b.on.includes(d.id)){roof=Math.max(roof,b.h);if(on('ex'))add(lines([[0,b.h,b.p]],-x,-y,(a,z)=>[z]),lin(INK))}}
  if(d.sl){
    const l=clip(M.sl,0,Math.min(to,M.cap));
    if(on('far')){add(solid(l),fill(d),'far');add(lines(l,0,0,everyFloor),lin(INK));add(lines(l.slice(-1),0,0,(a,b)=>[b],false),lin(INK))}
    if(on('env')&&d.top){const e=clip(d.sl,on('far')&&!alt?d.cap:0,to),k=storey()*5;
      if(e.length){add(solid(e),mat(tone(d),.1),'env');add(lines(e,0,0,(a,b)=>everyFloor(a,b).filter(z=>Math.abs(z/k-Math.round(z/k))<.01||z===to)),lin(tone(d)))}}
    for(const s of d.st)tag(s.p[0]+s.o[0]*s.w*.5,s.p[1]+s.o[1]*s.w*.5,0,`${s.n?esc(s.n)+'<br>':''}${s.m?'about ':''}${len(s.w)} wide`);
    if(on('ray')&&d.obs){const o=sky(clip(M.sl,0,M.cap).map(s=>[s[0],s[1],0,s[2]]),d.obs).at,open=[],shut=[],far=300*(A.unit==='m'?FT:1);
      for(const q of rays(clip(M.sl,0,M.cap).map(s=>[s[0],s[1],0,s[2]]),o)){const hit=q.hit<Infinity,c=Math.cos(q.alt),t=hit?q.hit/c:far;(hit?shut:open).push(o.x,o.y,o.z,o.x+q.x*c*t,o.y+q.y*c*t,o.z+Math.sin(q.alt)*t)}
      add(shut,lin('#ff00af'));add(open,lin('#00c8ff'))}
    if(on('far'))tag(0,0,Math.min(to,M.cap),to>=M.cap?`${alt?'Same floor area':d.why0?'Envelope is full':'Floor area used up'} at ${len(M.cap)}`:`Cut at ${len(to)}`,'key');
    if(on('env')&&to>M.cap)tag(0,0,Math.min(to,d.top),to>=d.top-2*storey()?`Envelope closes at ${len(d.top)}`:`Cut at ${len(to)}`,'key')}
  else add(solid([[-1,0,d.lot]]),stripes(INK,5,.3));
  add(lines([[0,.5,d.lot]],0,0,()=>[.6],false),lin(INK));
  if(on('ex')&&roof)tag(0,0,roof,`Today ${len(roof)}`);
}
function build(){free(world);world=new THREE.Group();S.add(world);tags=[];hits=[];thin=null;
  cur?buildLot():buildMap();$('tags').innerHTML=tags.map(t=>`<span class="${t.cls}">${t.html}</span>`).join('');draw()}
// The open lot's mass: the allowance stacked plainly, or the shape the search found.
let alt=null, hunt=0;
const mass=()=>alt||{sl:cur.sl,cap:cur.cap};
const roofOf=d=>B?B.buildings.reduce((m,b)=>b.on.includes(d.id)?Math.max(m,b.h):m,0):0;

function paint(){
  const w=stage.clientWidth,h=stage.clientHeight,a=w/h;
  ortho.left=-half*a;ortho.right=half*a;ortho.top=half;ortho.bottom=-half;ortho.updateProjectionMatrix();persp.aspect=a;persp.updateProjectionMatrix();
  if(!cur&&thin)thin.opacity=Math.min(1,Math.max(.3,12*R.getPixelRatio()*h/(cam===ortho?2*half/ortho.zoom:2*cam.position.distanceTo(O.target)*Math.tan(16*Math.PI/180))));
  R.render(S,cam);
  const boxes=[];[...$('tags').children].forEach((e,i)=>{const p=tags[i].p.clone().project(cam);let x=(p.x+1)/2*w,y=(1-p.y)/2*h;
    const bw=e.offsetWidth,bh=e.offsetHeight,up=cur&&tags[i].p.z>0;x-=bw/2;y-=up?bh+6:bh/2;
    let out=x<-bw||y<-bh||x>w||y>h;x=Math.min(Math.max(x,4),w-bw-4);if(up)y=Math.max(y,$('views').offsetHeight+6);
    for(let k=0;k<6;k++){const hit=boxes.find(b=>x<b[0]+b[2]+4&&x+bw+4>b[0]&&y<b[1]+b[3]+4&&y+bh+4>b[1]);if(!hit)break;if(!cur){out=true;break}y=up?hit[1]-bh-5:hit[1]+hit[3]+5}
    if(!out)boxes.push([x,y,bw,bh]);e.style.visibility=out?'hidden':'';e.style.transform=`translate(${x}px,${y}px)`});
  const up=V(0,1,0).transformDirection(cam.matrixWorldInverse);
  $('needle').setAttribute('transform',`rotate(${Math.atan2(up.x,up.y)*180/Math.PI})`)}

/* ---------- views ---------- */
const turn=()=>A.turn*Math.PI/180;
// Azimuth, on the street grid, of the corner where the lot meets its streets.
const corner=()=>{const st=cur?.st;if(!st)return-135;let n=0,e=0;for(const s of st){const u=s.o[0]*Math.sin(turn())+s.o[1]*Math.cos(turn()),v=s.o[0]*Math.cos(turn())-s.o[1]*Math.sin(turn());if(Math.abs(u)>Math.abs(v))n+=u<0?-9:1;else e+=v>0?1:0}
  return n>0?(e?45:135):(e?-45:-135)};
const VIEWS={Axo:[0,32],Plan:[-90,90],South:[-90,0],West:[180,0],North:[90,0],East:[0,0]};
let view='Axo';
function look(name){
  view=name;
  const ev=VIEWS[name][1],az=name==='Axo'?(cur?corner():-120):VIEWS[name][0],a=(az*Math.PI/180)-turn(),e=Math.min(ev,89.9)*Math.PI/180,ce=Math.cos(e),se=Math.sin(e),asp=stage.clientWidth/stage.clientHeight;
  const dir=V(Math.cos(a)*ce,Math.sin(a)*ce,se),t=V(0,0,0);
  if(cur){const k=A.unit==='m'?FT:1,top=Math.max(cur.sl?mass().cap:0,on('ex')?roofOf(cur):0,on('env')?cur.top||0:0,60*k),rad=Math.sqrt(cur.area||4000*k*k)*.95;
    half=Math.max((top*ce+2*(rad+70*k)*se)/2*1.3,(rad+110*k)*1.05/asp);t.z=ev===0?top/2:top*ce*ce/2;t.z+=ce*half*.08}
  else{ // fit every lot on screen
    const rx=V(-Math.sin(a),Math.cos(a),0),ux=V(-Math.cos(a)*se,-Math.sin(a)*se,ce);let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;const p=V(0,0,0);
    for(const d of L)for(const z of[0,d.tall||0]){p.set(d.at[0],d.at[1],z);const x=p.dot(rx),y=p.dot(ux);x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}
    t.addScaledVector(rx,(x0+x1)/2).addScaledVector(ux,(y0+y1)/2);half=Math.max((y1-y0)/2*1.12,(x1-x0)/2*1.16/asp);
    if(se>.1)t.addScaledVector(dir,-t.z/se)}
  O.target.copy(t);ortho.zoom=1;ortho.position.copy(t).addScaledVector(dir,cur?3000:12000);
  persp.position.copy(t).addScaledVector(dir,half/Math.tan(16*Math.PI/180)*1.08);O.update();draw()}
$('views').innerHTML=Object.keys(VIEWS).map(v=>`<button type="button" data-v="${v}"${VIEWS[v][1]?'':` title="Seen from the ${v.toLowerCase()}"`}>${v.toLowerCase()}</button>`).join('')+'<button type="button" id="pp" aria-pressed="false">perspective</button>';
$('views').addEventListener('click',e=>{const v=e.target.dataset.v;if(v)look(v);if(e.target.id==='pp'){const go=cam===ortho,dir=V().subVectors(cam.position,O.target).normalize();
  if(go){persp.position.copy(O.target).addScaledVector(dir,half/ortho.zoom/Math.tan(16*Math.PI/180))}else{half=cam.position.distanceTo(O.target)*Math.tan(16*Math.PI/180);ortho.zoom=1;ortho.position.copy(O.target).addScaledVector(dir,cur?3000:12000)}
  cam=go?persp:ortho;O.object=cam;e.target.setAttribute('aria-pressed',go);O.update();draw()}});

/* ---------- panel ---------- */
const plate=(d,z)=>{const s=mass().sl.find(s=>z>s[0]+.001&&z<=s[1]+.001);return s?s[2]:0};
function sayCut(){const d=cur,z=Math.min(cut*storey(),on('env')?1e9:mass().cap),a=plate(d,z);$('cut').setAttribute('aria-valuetext',`Floor ${cut}, ${len(z)}`);
  $('cutsay').innerHTML=`Floor ${cut}, up to ${len(z)}. ${alt?'This shape has':'The rules allow'} a plate of <b>${area(a)}</b> here, ${a/d.area<.01?'under 1':Math.round(a/d.area*100)}% of the lot.`}
function range(reset){const max=Math.max(1,on('env')&&cur.top?Math.floor(cur.sl[cur.sl.length-1][1]/storey()+.001):Math.ceil(mass().cap/storey()-.01));const atTop=cut>=+$('cut').max;$('cut').max=max;if(reset||atTop||cut>max)cut=max;$('cut').value=cut;sayCut()}
const bars=(l,full)=>{l=l.filter(x=>x[1]);const m=full||Math.max(...l.map(x=>x[1]));return l.map(([t,v,s,c])=>`<div class="bar"><div><span>${t}</span><b>${s}</b></div><i class="${c}" style="width:${v/m*100}%"></i></div>`).join('')};
const say=([k,...a])=>{let s=A.text[k];a.forEach((v,i)=>s=s.replace(`{${i}}`,v));return esc(s)};
const list=l=>`<ul>${l.map(x=>`<li>${x}</li>`).join('')}</ul>`;
const SIGN=['solid','striped','none'], WORD=['Calculated','Calculated, check the note','Not calculated'];
const key=(s,c)=>`<i class="sign ${SIGN[s]}" style="--rule:${c}"></i>`;
const zoning=d=>(d.zone||[]).map(esc).join(' / ');
function panel(){
  const d=cur;document.documentElement.style.setProperty('--rule',d?tone(d):A.rules[0][1]);
  $('one').hidden=$('back').hidden=$('k-nb').hidden=$('k-env').hidden=!d;$('all').hidden=$('k-all').hidden=!!d;
  $('k-ray').hidden=!d?.obs;$('cutbox').hidden=$('k-far').hidden=!d||!d.sl;if(d&&!d.top)$('k-env').hidden=true;
  $('exsign').style.borderColor=d?'':'#ff00b0';
  $('l-ex').checked=d?keep.lot:keep.map;
  if(d){
    const over=d.built-d.allow,roof=roofOf(d);
    let h=`<h2 class="lot">${esc(d.name)}</h2><p class="state">${key(d.s,tone(d))}${WORD[d.s]}</p>`;
    if(d.why)h+=list(d.why.map(say));
    if(d.s<2)h+=`<div class="big"><div><b>${len(d.cap)}</b>height when the ${d.full?'envelope':'floor area'} runs out</div><div><b>${area(d.allow)}</b>allowed floor area, FAR ${(d.allow/d.area).toFixed(1)}</div></div>
${d.obs?'<div id="skybox"></div>':''}
<h2>floor area</h2>${bars([['Allowed by the coded rules',d.allow,area(d.allow),'allow'],[`Built today${d.year?` (${d.year})`:''}`,d.built,area(d.built||0),'today']])}<p class="quiet">${d.built?(over>0?`Today’s building has ${area(over)} more than the coded rules allow.`:`${area(-over)} of the allowance is unused.`)+' The city records gross area, and zoning counts less than gross.':'The city records no floor area here today.'}</p>
<h2>height</h2>${bars([[d.full?'Envelope is full':'Floor area runs out',d.cap,len(d.cap),'allow'],['Roof today',roof,len(roof),'today'],['Legal envelope closes',d.top,len(d.top||0),'legal']])}`;
    else if(d.built)h+=`<p>${area(d.built)} stand here today${d.year?`, from ${d.year}`:''}${roof?`, with the roof at ${len(roof)}`:''}.</p>`;
    h+=`<p class="quiet">${zoning(d)?zoning(d)+', ':''}${d.area?`lot of ${area(d.area)}, `:''}${esc(A.idname)} ${esc(d.id)}.${d.day?` This massing scores ${Math.round(d.day)}% daylight. The alternative daylight route asks for 75%.`:''}</p>`;
    $('one').innerHTML=h;if(d.obs)saySky();if(d.sl)range(false)
  }else{
    const sum=L.filter(d=>d.s<2&&shown(d)),al=sum.reduce((a,d)=>a+d.allow,0),bu=sum.reduce((a,d)=>a+(d.built||0),0);
    $('all').innerHTML=(sum.length?`<h2>${num(sum.length)} lots together</h2>`+bars([['Allowed',al,big(al),'allow'],['Built today',bu,big(bu),'today']])+`<p class="quiet">Together ${num(sum.filter(d=>(d.built||0)>d.allow).length)} of these lots already hold more than the coded rules allow. Older rules, merged lots and bonuses can explain that.</p>`:'')
      +(A.picks?.length?`<h2>start with</h2><div class="picks">${A.picks.map(i=>L.find(d=>d.id===i)).filter(Boolean).map(d=>`<button type="button" data-i="${d.id}">${esc(d.name)}</button>`).join('')}</div>`:'')}
  const ft=len(storey());
  $('care').innerHTML=`<h2>read with care</h2>${list([...(d?(d.info||[]).map(say):A.rules.length>1?[`Colour shows which rules apply: ${[...new Set(L.map(d=>d.rule||0))].sort().map(i=>`${esc(A.rules[i][0])} ${key(0,A.rules[i][1])}`).join(', ')}.`]:[]),
    ...(d?[]:['The map joins small steps so that it stays light. Open a lot for the exact shape.']),
    `Every floor is taken as ${ft} high, filled to the envelope from the ground up. The last floor is drawn whole, even when the allowance covers only part of it.`,'No bonuses, air rights, landmark limits or lot mergers are included.','The ground is drawn flat, and today’s buildings are plain extrusions to the main roof height.'])}<p class="quiet">${esc(A.source)}</p>`;
}
const keep={lot:true,map:false};

/* ---------- the sky from the street, and the search for more of it ---------- */
const pct=v=>Math.round(v*100)+'%';
const stack=d=>clip(d.sl,0,d.cap).map(s=>[s[0],s[1],0,s[2]]);
function saySky(){
  const d=cur,own=B?B.buildings.filter(b=>b.on.includes(d.id)&&b.h>0).map(b=>[0,b.h,0,b.p.map(q=>q.map(g=>g.map(c=>[c[0]-d.at[0],c[1]-d.at[1]])))]):[],a=d.sky??=sky(stack(d),d.obs).share,t=own.length?sky(own,d.obs).share:0;
  const best=d.best&&sky(d.best.sl,d.obs).share,room=!d.full;
  $('skybox').innerHTML=`<h2>sky from the street</h2>${bars([['Allowed floor area, stacked',a,pct(a),'allow'],['Building there today',t,pct(t),'today'],['Best shape found',best,best?pct(best):'','found']],1)}
<p>${best?(Math.round(best*100)>Math.round(a*100)?`The same floor area can leave ${pct(best)} of the sky open instead of ${pct(a)}. The price is height: ${len(d.best.cap)} instead of ${len(d.cap)}.`:'The search found nothing better than the plain stack.'):room?'Can the same floor area leave more sky? A genetic search moves it into a slimmer, taller shape inside the legal envelope.':'The envelope is already full, so the floor area has nowhere else to go.'}</p>
${room?`<div class="acts"><button type="button" id="hunt">${best?'Search again':'Search for more sky'}</button>${best?`<button type="button" id="swap">${alt?'Show the plain stack':'Show the best shape'}</button>`:''}</div><p id="gen" class="quiet" role="status"></p>`:''}
<p class="quiet">The weighted share of sky left open by this lot alone, at the worst point on the street centrelines around it. It is a simplified measure, not the zoning daylight score.</p>`;
  if(room){$('hunt').onclick=seek;if(best)$('swap').onclick=()=>{alt=alt?null:d.best;range(true);saySky();build();look(view);$('swap').focus({preventScroll:true})}}}
function seek(){
  const d=cur,me=++hunt,f=storey(),b=stack(d),legal=d.sl.map(s=>[s[0],s[1],s[2],s[3]]);
  const make=maker({legal,lot:d.lot,streets:d.st,floor:f,target:floorArea(b,f),lotArea:d.area,cap:d.cap}),it=search(make,d.obs);
  $('hunt').textContent='Stop';$('hunt').onclick=()=>{hunt++;finish()};if($('swap'))$('swap').hidden=true;
  const finish=()=>{if(cur!==d)return;range(true);saySky();build();look(view);$('hunt').focus({preventScroll:true})};
  const still=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const step=()=>{if(me!==hunt||cur!==d)return;const n=it.next();if(n.done){finish();return}
    const {gen,of,best}=n.value;
    if(best.m){d.best={sl:best.m.mass,cap:best.m.cap};alt=d.best}
    $('gen').textContent=still?'searching\u2026':`generation ${gen} of ${of}, ${pct(best.s)} open sky`;
    if(!still){range(true);build();look(view)}
    setTimeout(step,still?0:70)};
  step()}

/* ---------- finding a lot ---------- */
const ORD='first second third fourth fifth sixth seventh eighth ninth'.split(' ');
const plain=s=>s.toLowerCase().replace(/\bavenue of the americas\b/g,'sixth ave').replace(/[.,]/g,' ').replace(/\bavenue\b/g,'ave').replace(/\bstreet\b/g,'st').replace(/\beast\b/g,'e').replace(/\bwest\b/g,'w').replace(/\b(\d)(st|nd|rd|th)?(?= ave?\b)/g,(m,n)=>ORD[n-1]||m).replace(/(\d)(st|nd|rd|th)\b/g,'$1').replace(/\s+/g,' ').trim();
function find(q){q=plain(q);if(!q)return[];const w=q.split(' ');
  return L.filter(d=>w.every(x=>d.key.includes(' '+x))).sort((a,b)=>b.key.startsWith(' '+q)-a.key.startsWith(' '+q)||a.name.localeCompare(b.name,'en',{numeric:true}))}
function suggest(){const l=find($('q').value);$('found').innerHTML=l.slice(0,7).map(d=>`<button type="button" data-i="${d.id}">${key(d.s,tone(d))}${esc(d.name)}</button>`).join('')+($('q').value.trim()&&!l.length?`<p class="quiet">No lot in ${esc(A.name)} matches. Try a street and number, or its ${esc(A.idname)}.</p>`:l.length>7?`<p class="quiet">and ${num(l.length-7)} more</p>`:'')}
$('q').addEventListener('input',suggest);
$('seek').addEventListener('submit',e=>{e.preventDefault();const d=find($('q').value)[0];if(d)go(d.id,true)});
for(const i of['found','all'])$(i).addEventListener('click',e=>{const b=e.target.closest('button[data-i]');if(b)go(b.dataset.i,true)});

/* ---------- moving between map and lots ---------- */
const load=async f=>{const r=await fetch(DATA+f+VER);if(!r.ok)throw Error(f);return r.json()};
const file=(a,f)=>files[a+f]??=load(`${a}/${f}.json`).catch(e=>{delete files[a+f];throw e});
let asked=0;
async function go(id,push){
  const me=++asked,d=L.find(d=>d.id===id)||null;
  if(push)history.pushState(null,'','#'+A.id+(d?'/'+d.id:''));
  if(d&&d.s<2&&!d.sl){$('note').textContent='loading\u2026';$('note').hidden=false;
    try{const j=(await file(A.id,'d'+d.f))[d.id];d.sl=j.sl.map(s=>[s[0],s[1],s[2],polys(s[3])]);d.st=j.st;d.obs=d.st.length?observers(d.lot,d.st,5*(A.unit==='m'?FT:1)):null}
    catch(e){if(me===asked)$('note').textContent='couldn\u2019t load this lot \u00b7 check your connection and try again';return}
    if(me!==asked)return}
  $('note').hidden=true;cur=d;alt=null;hunt++;choose(null);$('q').value='';$('found').innerHTML='';
  O.touches.ONE=cur?THREE.TOUCH.ROTATE:THREE.TOUCH.PAN;O.touches.TWO=cur?THREE.TOUCH.DOLLY_PAN:THREE.TOUCH.DOLLY_ROTATE;O.screenSpacePanning=!!cur;
  el.setAttribute('aria-label',cur?`3D model of ${cur.name}. Drag or use the arrow keys to turn it, plus and minus to zoom.`:`3D map of ${num(L.length)} lots in ${A.name}. Use the search box to open one with the keyboard.`);
  $('hint').hidden=!!cur;
  document.title=`${cur?cur.name+' · ':''}${A.name.toLowerCase()} envelopes · kempff/seleme`;
  cut=1e4;panel();if(cur?.sl)range(true);build();look('Axo');if(push&&cur)$('back').focus({preventScroll:true})}
async function open(id,lot){
  A=AREAS.find(a=>a.id===id)||AREAS[0];B=null;cur=null;metric=A.unit==='m';$('l-m').checked=false;$('unit').textContent=A.unit==='m'?'Feet instead of metres':'Metres instead of feet';
  $('area').value=A.id;$('name').textContent=A.name.toLowerCase()+' envelopes';
  L=await file(A.id,'lots');
  if(!L.ready){for(const d of L){d.lot=polys(d.lot);d.v=d.v?.map(s=>[s[0],s[1],polys(s[2])]);d.tall=d.v?.length?d.v[d.v.length-1][1]:0;d.full=d.info?.some(i=>i[0]==='envelope');d.key=' '+plain(d.name)+' '+d.id}L.ready=true}
  A.counts.forEach((n,i)=>{$('n'+i).textContent=num(n);$('g'+i).className='sign '+SIGN[i];$('g'+i).style.setProperty('--rule',A.rules[0][1])});
  $('intro').textContent=`What zoning allows on ${num(L.length)} lots in ${A.name}, ${A.city}, against what stands there today.`;
  await go(lot);
  const me=A;file(A.id,'buildings').then(j=>{if(!j.ready){j.buildings=j.buildings.map(([h,on,p])=>{p=polys(p);return{h,on,p,c:p[0]?p[0][0][0]:[1e9,1e9]}});j.lots=j.lots.map(polys).filter(p=>p.length);j.ready=true}
    if(A!==me)return;B=j;panel();build();if(cur&&cam===ortho&&ortho.zoom===1)look(view)}).catch(()=>{$('note').textContent='couldn\u2019t load today\u2019s buildings \u00b7 reload to try again';$('note').hidden=false})}
const route=()=>{const [a,l]=location.hash.slice(1).split('/');return A&&(a===A.id||!a)?go(l):open(a,l)};
addEventListener('popstate',route);
$('back').onclick=()=>go(null,true);
$('area').addEventListener('change',e=>{history.pushState(null,'','#'+e.target.value);route()});
const refresh=()=>{metric=on('m')!==(A.unit==='m');keep[cur?'lot':'map']=on('ex');if(cur?.sl)range(false);panel();build()};
for(const i of['far','ex','nb','ray','m','s0','s1','s2'])$('l-'+i).addEventListener('change',refresh);
$('l-env').addEventListener('change',()=>{refresh();look('Axo')});
$('cut').addEventListener('input',e=>{cut=+e.target.value;sayCut();build()});

/* ---------- pointer: heights on a lot, names on the map ---------- */
const ray=new THREE.Raycaster(),m2=new THREE.Vector2();
const aim=e=>{const b=el.getBoundingClientRect();m2.set((e.clientX-b.left)/b.width*2-1,1-(e.clientY-b.top)/b.height*2);ray.setFromCamera(m2,cam)};
const under=e=>{aim(e);let best=null;for(const h of hits){if(!h.m)continue;const x=ray.intersectObject(h.m)[0];if(x&&(!best||x.distance<best.x.distance))best={x,h}}
  if(!best)return null;const i=best.x.faceIndex*9;return best.h.own.find(o=>i>=o[0]&&i<o[1])[2]};
const line=d=>d.s===2?'not calculated':`${len(d.cap)}, ${area(d.allow)} allowed`;
function choose(d){pick=d;$('card').hidden=!d;if(d){$('card').innerHTML=`<button type="button">${key(d.s,tone(d))}<span><b>${esc(d.name)}</b><br>${line(d)}</span><span aria-hidden="true">&rarr;</span></button>`;$('card').firstChild.onclick=()=>go(d.id,true)}ring3(d)}
let down=null,busy=false;
el.addEventListener('pointerdown',e=>{down=down?{many:true}:{x:e.clientX,y:e.clientY}});
addEventListener('pointercancel',()=>down=null);
el.addEventListener('pointerup',e=>{const d=down;if(d?.many){if(e.pointerType!=='touch'||e.isPrimary)down=null;return}down=null;
  if(!d||cur||!L.length||e.button||Math.hypot(e.clientX-d.x,e.clientY-d.y)>7)return;const l=under(e);if(e.pointerType==='mouse'&&l)go(l.id,true);else choose(l)});
el.addEventListener('pointermove',e=>{if(e.buttons||e.pointerType!=='mouse'||!A||busy)return;busy=true;requestAnimationFrame(()=>{busy=false;
  if(cur){aim(e);const h=ray.intersectObjects(world.children.filter(o=>o.name==='far'||o.name==='env'))[0];$('tip').hidden=!h;if(h)$('tip').textContent=`${len(h.point.z)} above the street`}
  else{const d=under(e);el.style.cursor=d?'pointer':'';$('tip').hidden=!d;if(d)$('tip').innerHTML=`<b>${esc(d.name)}</b> ${line(d)}`;if(d!==pick){pick=d;ring3(d)}}})});
el.addEventListener('pointerleave',()=>{$('tip').hidden=true;if(!cur&&pick&&$('card').hidden){pick=null;ring3(null)}});
const size=()=>{R.setPixelRatio(Math.min(devicePixelRatio,2));R.setSize(stage.clientWidth,stage.clientHeight,false);draw()};
new ResizeObserver(size).observe(stage);
// Keyboard: arrows turn the model, plus and minus zoom.
el.addEventListener('keydown',e=>{
  const t=e.shiftKey?.26:.09,turn={ArrowLeft:[-t,0],ArrowRight:[t,0],ArrowUp:[0,-t],ArrowDown:[0,t]}[e.key];
  if(turn){const v=V().subVectors(cam.position,O.target),r=v.length(),az=Math.atan2(v.y,v.x)+turn[0],po=Math.min(Math.PI/2,Math.max(.002,Math.acos(v.z/r)+turn[1]));
    cam.position.set(O.target.x+r*Math.sin(po)*Math.cos(az),O.target.y+r*Math.sin(po)*Math.sin(az),O.target.z+r*Math.cos(po))}
  else if('+=-'.includes(e.key)){const k=e.key==='-'?1/1.15:1.15;if(cam===ortho)ortho.zoom*=k;else cam.position.sub(O.target).divideScalar(k).add(O.target)}
  else return;
  e.preventDefault();O.update();draw()});

load('index.json').then(async j=>{AREAS=j;$('area').innerHTML=j.map(a=>`<option value="${a.id}">${esc(a.name)}, ${esc(a.city)}</option>`).join('');$('areas').hidden=j.length<2;size();await route();$('wait').remove()})
  .catch(e=>{console.error(e);if($('wait'))$('wait').textContent='couldn\u2019t load the lots \u00b7 check your connection and reload'});
