import * as THREE from 'three';
import { OrbitControls } from 'orbit';
import { maker, search, floorArea, areaOf, SLIM } from './sky.js?v=4';
import { vantages, evaluate, rank, trace, up, VANTAGE, PASS, EACH, TOP } from './daylight.js?v=2';

const $=i=>document.getElementById(i), V=(x,y,z)=>new THREE.Vector3(x,y,z);
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const INK='#0a0a0a', GREY='#c4c4c4', DATA='data/', VER='?v=8', PINK='#ff00b1', CYAN='#30d6ff', ORANGE='#ff8000';
// A is the area on screen, L its lots, B the buildings around them, cur the open lot (null on the map).
// mode is what the map shows: the buildings standing today, or the volume zoning allows.
let mode='today', AREAS=[], A=null, L=[], B=null, cur=null, cut=null, pick=null, metric=false, tags=[], files={};
const on=k=>$('l-'+k).checked, tone=d=>d.s===2?INK:d.s===1?CYAN:PINK;

/* ---------- units: data comes in the area's own unit ---------- */
const FT=.3048;
const num=n=>Math.round(n).toLocaleString('en-US');
const storey=()=>cur?.floor||A.floor;   // some uses have their own floor height
const more=()=>A.ground?A.ground-A.floor:0, levelOf=n=>n>0?n*storey()+more():0;   // and some cities ask for a higher ground floor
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
// One sun and no other light: a face is either lit, and stays white, or in shade, and gets the hatch.
const sun=new THREE.DirectionalLight('#ffffff',3);S.add(sun,sun.target);sun.castShadow=true;
R.shadowMap.enabled=true;R.shadowMap.type=THREE.PCFShadowMap;R.shadowMap.autoUpdate=false;
const fine=matchMedia('(pointer: coarse)').matches?2048:4096;sun.shadow.mapSize.set(Math.min(fine,R.capabilities.maxTextureSize),Math.min(fine,R.capabilities.maxTextureSize));
const placeSun=(az,reach)=>{const e=52*Math.PI/180,c=sun.shadow.camera,d=reach*3;
  sun.position.set(Math.cos(az)*Math.cos(e)*d,Math.sin(az)*Math.cos(e)*d,Math.sin(e)*d);sun.target.position.set(0,0,0);
  c.left=c.bottom=-reach;c.right=c.top=reach;c.near=1;c.far=d*2;c.updateProjectionMatrix();sun.shadow.bias=-.0008;sun.shadow.normalBias=0;R.shadowMap.needsUpdate=true};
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
// The surveyed model of a building: corners in half feet, then faces. Edges between faces in one plane are left out.
function model(b,[vs,fs]){
  const q=[],tri=[],edge=[],E=new Map();let x=0,y=0,z=0;for(let i=0;i<vs.length;i+=3){x+=vs[i];y+=vs[i+1];z+=vs[i+2];q.push([x/2,y/2,z/2])}
  for(let i=0;i<fs.length;i+=fs[i]+1){const f=fs.slice(i+1,i+1+fs[i]).map(k=>q[k]),n=[0,0,0];
    f.forEach((a,k)=>{const c=f[(k+1)%f.length];n[0]+=(a[1]-c[1])*(a[2]+c[2]);n[1]+=(a[2]-c[2])*(a[0]+c[0]);n[2]+=(a[0]-c[0])*(a[1]+c[1])});
    const l=Math.hypot(...n)||1,u=n.map(v=>v/l),ax=Math.abs(u[2])>.6?2:Math.abs(u[0])>Math.abs(u[1])?0:1,i0=(ax+1)%3,i1=(ax+2)%3;
    if(f.length===3)tri.push(...f[0],...f[1],...f[2]);else for(const t of THREE.ShapeUtils.triangulateShape(f.map(p=>new THREE.Vector2(p[i0],p[i1])),[]))for(const k of t)tri.push(...f[k]);
    for(let k=0;k<f.length;k++){const a=fs[i+1+k],c=fs[i+1+(k+1)%f.length],key=a<c?a*65536+c:c*65536+a,o=E.get(key);if(o)o.push(u);else E.set(key,[u])}}
  for(const [k,n] of E)if(!(n.length===2&&Math.abs(n[0][0]*n[1][0]+n[0][1]*n[1][1]+n[0][2]*n[1][2])>.97))edge.push(...q[Math.floor(k/65536)],...q[k%65536]);
  b.tri=tri;b.edge=edge}
const bsolid=(b,ox=0,oy=0,p=[],z=-.6)=>{if(b.tri){for(let i=0;i<b.tri.length;i+=3)p.push(b.tri[i]+ox,b.tri[i+1]+oy,b.tri[i+2]);return p}return solid([[z,b.h,b.p]],ox,oy,p)};
const blines=(b,ox=0,oy=0,p=[])=>{if(b.edge){for(let i=0;i<b.edge.length;i+=3)p.push(b.edge[i]+ox,b.edge[i+1]+oy,b.edge[i+2]);return p}return lines([[0,b.h,b.p]],ox,oy,(a,z)=>[a,z],true,p)};
const mat=(c,o=1)=>new THREE.MeshBasicMaterial({color:c,side:THREE.DoubleSide,transparent:o<1,opacity:o,depthWrite:o===1,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1});
// White where the sun falls, diagonal pen hatching in shade and in cast shadow.
const hatched=(c,gap=6)=>{const m=new THREE.MeshLambertMaterial({color:'#ffffff',flatShading:true,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1}),k=new THREE.Color(c).convertLinearToSRGB();
  m.onBeforeCompile=s=>{s.uniforms.uPen={value:k};s.uniforms.uGap={value:gap};s.uniforms.uPR=PR;
    s.fragmentShader=s.fragmentShader.replace('void main() {','uniform vec3 uPen; uniform float uGap; uniform float uPR;\nvoid main() {').replace('#include <dithering_fragment>',
    `float lum=pow(clamp(gl_FragColor.r,0.,1.),2.2);
     float h=abs(fract((gl_FragCoord.x+gl_FragCoord.y)/uPR/uGap)-.5)*2.;
     gl_FragColor=vec4(mix(vec3(1.),uPen,(1.-smoothstep(.16,.4,h))*(1.-smoothstep(.12,.2,lum))),1.);`)};
  m.customProgramCacheKey=()=>'hatched';m.userData.draws=true;return m};
const PR={value:1};
const lin=(c,o=1)=>new THREE.LineBasicMaterial({color:c,transparent:o<1,opacity:o});
const add=(p,m,name='')=>{if(!p.length)return null;const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  if(m.userData.draws)g.computeVertexNormals();const x=m.isLineBasicMaterial?new THREE.LineSegments(g,m):new THREE.Mesh(g,m);x.name=name;if(m.userData.draws)x.castShadow=x.receiveShadow=true;world.add(x);return x};
const free=g=>{g.traverse(o=>{o.geometry&&o.geometry.dispose();o.material&&o.material.dispose()});g.removeFromParent()};
const clip=(sl,from,to)=>sl.filter(s=>s[0]<to&&s[1]>from).map(s=>[Math.max(s[0],from),Math.min(s[1],to),s[3]]);
const everyFloor=(a,b)=>{const f=storey(),g=more(),o=[];for(let z=Math.max(1,Math.ceil((a-g+.01*f)/f))*f+g;z<=b+.01*f;z+=f)o.push(z);return o};
// Where a volume steps back: the edge of the roof below and the foot of the walls above.
// Steps that fall between two floors are drawn only when they take off a visible part of the plate,
// and only along the walls that really step.
const onEdge=(x,y,ps,e)=>ps.some(q=>q.some(r=>r.some((a,i)=>{const b=r[(i+1)%r.length],dx=b[0]-a[0],dy=b[1]-a[1],t=Math.min(1,Math.max(0,((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy||1)));return Math.hypot(x-a[0]-t*dx,y-a[1]-t*dy)<e})));
function apart(ps,other,x,y,z,p){const N=24,e=A.unit==='m'?.15:.5;
  for(const q of ps)for(const r of q)r.forEach((a,i)=>{const b=r[(i+1)%r.length],at=t=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];let from=null;
    for(let k=0;k<=N;k++){const free=k<N&&!onEdge(...at((k+.5)/N),other,e);if(free&&from===null)from=k;if(!free&&from!==null){const u=at(from/N),v=at(k/N);p.push(u[0]+x,u[1]+y,z,v[0]+x,v[1]+y,z);from=null}}})}
function steps(list,x=0,y=0,ok=()=>true){
  const p=[],f=storey(),g=more();
  for(let i=1;i<list.length;i++){const a=list[i-1],b=list[i],z=b[0],A0=areaOf(a[2]),cut=(A0-areaOf(b[2]))/A0,level=Math.abs((z-g)/f-Math.round((z-g)/f))<.01;
    if(!level&&cut>.025&&ok(z)){apart(a[2],b[2],x,y,z,p);apart(b[2],a[2],x,y,z,p)}
    if(level&&cut>.001&&ok(z)){lines([a],x,y,()=>[z],false,p);lines([b],x,y,()=>[z],false,p)}}
  return p}
const tag=(x,y,z,html,cls='')=>tags.push({p:V(x,y,z),html,cls});
const fill=(d,gap)=>hatched(tone(d),gap);
const ground=(reach,c,gap)=>{const x=add([-reach,-reach,-.6, reach,-reach,-.6, reach,reach,-.6, -reach,-reach,-.6, reach,reach,-.6, -reach,reach,-.6],hatched(c,gap));x.castShadow=false;return x};

/* ---------- the map: every lot of the area ---------- */
let hits=[], mark=null, thin=null;   // thin: the map's ink, lighter when the lots are small on screen
// Leave out edges that would run into each other at this scale.
const sparse=d=>{const gap=A.floor*2.5,tall=highest(d);let last=0;return(a,b)=>b===tall||b-last>=gap&&tall-b>=gap?(last=b,[b]):[]};
const shown=d=>mode==='today'||on('s'+d.s);
// The volume drawn for a lot: the slender shape found for it, or the plain fill from the ground up.
const volume=d=>!on('plain')&&d.b||d.v, highest=d=>{const v=d.s<2&&volume(d);return v?.length?v[v.length-1][1]:0};
function buildMap(){
  hits=[];
  const group={},ink=[],flat=[],flatInk=[],own=[];
  if(mode==='today'){
    // Every building in the area, and the lots on the ground. A tap on a building opens its lot.
    if(B){const p=[],q=[],by=new Map(L.map(d=>[d.id,d])),mine=[];
      for(const b of B.buildings){const a=p.length;bsolid(b,0,0,p);blines(b,0,0,q);const d=by.get(b.on[0]);if(d)mine.push([a,p.length,d])}
      hits.push({m:add(p,hatched(INK,4)),own:mine});thin=add(q,lin(INK,.99))?.material}
    for(const d of L){const a=flat.length;solid([[-.5,-.4,d.lot]],d.at[0],d.at[1],flat);own.push([a,flat.length,d]);lines([[0,0,d.lot]],d.at[0],d.at[1],()=>[-.3],false,flatInk)}
    const g=add(flat,mat('#ffffff'));hits.push({m:g,own});add(flatInk,lin('#c4c4c4'))}
  else{
    for(const d of L){
      if(!shown(d))continue;
      const [x,y]=d.at;
      if(d.s===2){const a=flat.length;solid([[0,1,d.lot]],x,y,flat);own.push([a,flat.length,d]);lines([[0,1,d.lot]],x,y,(a,b)=>[b],false,flatInk);continue}
      const g=group[d.s]??={d,p:[],own:[]},a=g.p.length;
      const v=volume(d);solid(v,x,y,g.p);g.own.push([a,g.p.length,d]);const seen=sparse(d),at=new Set();lines(v,x,y,(a,b)=>{const o=seen(a,b);o.forEach(z=>at.add(z));return a===0?[0,...o]:o},true,ink);ink.push(...steps(v,x,y,z=>at.has(z)))}
    for(const g of Object.values(group))hits.push({m:add(g.p,fill(g.d,4)),own:g.own});
    if(flat.length){hits.push({m:add(flat,mat(INK)),own});add(flatInk,lin(INK))}
    thin=add(ink,lin(INK,.99))?.material;
    if(B&&on('ex')){const vis=new Set(L.filter(shown).map(d=>d.id));add(B.buildings.filter(b=>b.on.some(i=>vis.has(i))).reduce((p,b)=>blines(b,0,0,p),[]),lin(ORANGE))}}
  if(B)add(lines(B.lots.filter(small).map(p=>[0,0,p]),0,0,()=>[-.4],false),lin('#d8d8d8'));
  ground(9000*(A.unit==='m'?FT:1),'#8a8a8a',4);
  for(const [n,x,y] of A.labels||[])tag(x,y,0,esc(n));
  ring3(pick)}
// Pink on the lot under the pointer or finger.
function ring3(d){if(mark){free(mark);mark=null}
  if(d&&!cur){mark=new THREE.Group();const own=mode==='today'&&B?B.buildings.filter(b=>b.on.includes(d.id)):[],[x,y]=d.at,flat=d.s===2||mode==='today';
    const p=flat?own.reduce((p,b)=>blines(b,0,0,p),lines([[0,3,d.lot]],x,y,(a,b)=>[a+.5,b+.5])):lines(volume(d),x,y,(a,b)=>[a+.5,b+.5]),f=flat?own.reduce((p,b)=>bsolid(b,0,0,p),solid([[0,.5,d.lot]],x,y)):solid(volume(d),x,y);
    const geo=p=>{const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));return g};
    const o=new THREE.LineSegments(geo(p),lin(mode==='today'?PINK:INK)),m=new THREE.Mesh(geo(f),mat(PINK,mode==='today'?.12:.3));o.renderOrder=3;m.renderOrder=2;o.material.depthTest=m.material.depthTest=false;mark.add(m,o);S.add(mark)}draw()}

// River and highway lots run for thousands of feet; leave them off the map.
const small=p=>{const k=A.unit==='m'?FT:1;return p.every(q=>{const x=q[0].map(a=>a[0]),y=q[0].map(a=>a[1]);return Math.max(...x)-Math.min(...x)<1500*k&&Math.max(...y)-Math.min(...y)<1500*k})};

/* ---------- one lot ---------- */
// Neighbours stand as solids, except those in front of the lot: they are cut at the ground and read as black plan.
let around=[], cutKey=null, city=null;
function context(){
  if(!cur||!around.length)return;
  const v=V().subVectors(cam.position,O.target).normalize(),flat=Math.hypot(v.x,v.y)||1,hx=v.x/flat,hy=v.y/flat,se=v.z,ce=flat;
  const span=p=>{let a=1e9,b=-1e9,c=1e9,e=-1e9;for(const [x,y] of p){const u=-x*hy+y*hx,w=x*hx+y*hy;a=Math.min(a,u);b=Math.max(b,u);c=Math.min(c,w);e=Math.max(e,w)}return[a,b,c,e]};
  const L0=span(cur.lot.flatMap(p=>p[0])),m=A.unit==='m'?4:12;
  const gone=around.map(({b,pts})=>{const q=span(pts);return ce>.05&&((q[2]+q[3])/2>L0[3]||q[1]>L0[0]-m&&q[0]<L0[1]+m&&(q[2]+q[3])/2>(L0[2]+L0[3])/2&&b.h*ce-q[2]*se>-L0[3]*se-m)});
  const k=gone.map(g=>g?1:0).join('');if(k===cutKey)return;cutKey=k;
  if(city)free(city);city=new THREE.Group();const keep=world;world.add(city);world=city;
  const [x,y]=cur.at,up=around.filter((_,i)=>!gone[i]).map(a=>a.b),down=around.filter((_,i)=>gone[i]).map(a=>a.b);
  add(up.reduce((p,b)=>bsolid(b,-x,-y,p),[]),hatched('#6a6a6a'));add(up.reduce((p,b)=>blines(b,-x,-y,p),[]),lin('#6a6a6a'));
  add(down.reduce((p,b)=>solid([[-.6,-.2,b.p]],-x,-y,p),[]),mat(INK));
  world=keep;R.shadowMap.needsUpdate=true}

const WHY=d=>d.slim?'Floors get too small':d.full?'Envelope is full':'Floor area runs out';
// The two legal viewpoints of a street and the chart itself, standing on the street line.
function sight(d){
  const i=Math.min(eye,d.vs.length-1),v=d.vs[i],c=scoreOf(d,what(d)).views[i],P=(x,z,k=1)=>[v.x+(v.d[0]*x+v.s[0]*v.half)*k,v.y+(v.d[1]*x+v.s[1]*v.half)*k,z*k];
  d.vs.forEach((w,j)=>{const on=j===i,r=on?7:5,ring=[];for(let k=0;k<20;k++)for(const q of[k,k+1])ring.push(w.x+r*Math.cos(q*Math.PI/10),w.y+r*Math.sin(q*Math.PI/10),.8);
    add(ring,lin(on?PINK:INK));if(on){const disc=[];for(let k=0;k<20;k++)disc.push(w.x,w.y,.7,...ring.slice(k*6,k*6+6));add(disc,mat(PINK))}
    if(d.vs.length<5||w.front===v.front)tag(w.x,w.y,0,`view ${j+1}`,on?'key eye':'eye')});
  const line=[],far=Math.min(v.end,VANTAGE),back=Math.min(0,v.edge),Q=x=>[v.x+v.d[0]*x,v.y+v.d[1]*x];line.push(...Q(back),.8,...Q(far),.8);
  for(let x=Math.ceil(back/25)*25;x<=far;x+=25){const a=x%125?3:7,q=Q(x);line.push(q[0]-v.s[0]*a,q[1]-v.s[1]*a,.8,q[0]+v.s[0]*a,q[1]+v.s[1]*a,.8)}
  add(line,lin(INK));if(v.side<2)tag(...Q(VANTAGE*.5),0,len(VANTAGE));
  // blocked subsquares, the 70 degree line and the profile curve, a little in front of the street line
  const cells=[],z=g=>up(v.half,g),near=.985;for(let x=v.lo;x<v.hi;x++)for(let j=0;j<TOP-70;j++)if(c.hit[(x-v.lo)*20+j]){const a=P(x*5,z(70+j),near),b=P(x*5+5,z(70+j),near),e=P(x*5+5,z(71+j),near),f=P(x*5,z(71+j),near);cells.push(...a,...b,...e,...a,...e,...f)}
  const m=mat(PINK,.16);m.depthTest=false;const q=add(cells,m);if(q)q.renderOrder=3;
  const top=[],base=[...P(v.edge,z(70),near),...P(v.end,z(70),near)];if(v.curve)for(let k=0;k<TOP-72;k++)top.push(...P(v.curve[k],z(72+k),near),...P(v.curve[k+1],z(73+k),near));
  for(const [p,col] of[[top,PINK],[base,INK]]){const l=lin(col);l.depthTest=false;const o=add(p,l);if(o)o.renderOrder=4}
  // sight lines through the middle of the 25 ft columns
  const open=[],shut=[];for(let n=v.low;n<v.high;n++){const x=n*25+12.5,at=Math.floor(x/5);if(at<v.lo||at>=v.hi)continue;
    for(const g of[15,35,55,65,72,76,80]){const hit=g<70?c.low[(n-v.low)*7+Math.floor(g/10)]:c.hit[(at-v.lo)*20+g-70];(hit?shut:open).push(v.x,v.y,0,...P(x,z(g),hit?1:1.5))}}
  add(shut,lin(PINK,.55));add(open,lin(CYAN))}
function buildLot(){
  const d=cur,[x,y]=d.at,M=d.sl?mass():null,to=Math.min(levelOf(cut),on('env')&&d.top?1e9:M?M.cap:0),near=A.near;
  const by=(px,py)=>Math.hypot(px-x,py-y)<near;
  add(L.filter(q=>q!==d&&by(...q.at)).reduce((p,q)=>lines([[0,0,q.lot]],q.at[0]-x,q.at[1]-y,()=>[-.1],false,p),[]),lin('#d8d8d8'));
  let roof=0;
  ground(near*2.4,'#8a8a8a');
  if(B){
    add(B.lots.filter(p=>by(...p[0][0][0])).reduce((p,q)=>lines([[0,0,q]],-x,-y,()=>[-.1],false,p),[]),lin('#d8d8d8'));
    const nb=B.buildings.filter(b=>!b.on.includes(d.id)&&by(...b.c));
    if(on('nb')){around=nb.map(b=>({b,pts:b.p.flatMap(q=>q[0].map(c=>[c[0]-x,c[1]-y]))}));cutKey=null;context()}
    for(const b of B.buildings)if(b.on.includes(d.id)){roof=Math.max(roof,b.h);if(on('ex'))add(blines(b,-x,-y),lin(INK))}}
  if(d.sl){
    const l=clip(M.sl,0,Math.min(to,M.cap));
    const real=what(d)==='today';if(real){const o=ownOf(d);add(o.reduce((p,b)=>bsolid(b,-x,-y,p),[]),hatched(INK),'far').receiveShadow=false;if(!on('ex'))add(o.reduce((p,b)=>blines(b,-x,-y,p),[]),lin(INK))}
    if(on('far')&&!real){add(solid(l),hatched(PINK),'far').receiveShadow=false;add(lines(l,0,0,everyFloor),lin(INK));add(lines(l.slice(-1),0,0,(a,b)=>[b],false),lin(INK));add(steps(l),lin(INK))}
    if(on('env')&&d.top){const e=clip(d.sl,on('far')&&!alt?d.cap:0,to),k=storey()*5;
      if(e.length){add(solid(e),mat(PINK,.05),'env');add(lines(e,0,0,(a,b)=>everyFloor(a,b).filter(z=>Math.abs(z/k-Math.round(z/k))<.01||z===to)),lin(PINK,.6));add(steps(e),lin(PINK,.6))}}
    for(const s of d.st)tag(s.p[0]+s.o[0]*s.w*.5,s.p[1]+s.o[1]*s.w*.5,0,`${s.n?esc(s.n)+'<br>':''}${s.m?'about ':''}${len(s.w)} wide`);
    if(on('ray')&&d.vs?.length)sight(d);
    if(on('far')&&!real)tag(0,0,Math.min(to,M.cap),to>=M.cap?`${alt?'One allowed shape,':WHY(d)+' at'} ${len(M.cap)}`:`Cut at ${len(to)}`,'key');
    if(on('env')&&to>M.cap)tag(0,0,Math.min(to,d.top),to>=d.top-2*storey()?`Envelope closes at ${len(d.top)}`:`Cut at ${len(to)}`,'key')}
  else add(solid([[-1,0,d.lot]]),mat(PINK,.25));
  add(lines([[0,.5,d.lot]],0,0,()=>[.6],false),lin(INK));
  if((on('ex')||d.sl&&what(d)==='today')&&roof)tag(0,0,roof,`Today ${len(roof)}`);
}
function build(){city=null;around=[];free(world);world=new THREE.Group();S.add(world);tags=[];hits=[];thin=null;
  cur?buildLot():buildMap();R.shadowMap.needsUpdate=true;$('tags').innerHTML=tags.map(t=>`<span class="${t.cls}">${t.html}</span>`).join('');draw()}
// The open lot's mass: the allowance stacked plainly, or the shape the search found.
let alt=null, hunt=0;
const mass=()=>alt||{sl:cur.sl,cap:cur.cap};
const roofOf=d=>B?B.buildings.reduce((m,b)=>b.on.includes(d.id)?Math.max(m,b.h):m,0):0;

function paint(){
  const w=stage.clientWidth,h=stage.clientHeight,a=w/h;
  ortho.left=-half*a;ortho.right=half*a;ortho.top=half;ortho.bottom=-half;ortho.updateProjectionMatrix();persp.aspect=a;persp.updateProjectionMatrix();
  const full=mode==='today'&&B?.step===2;if(!cur&&thin)thin.opacity=Math.min(1,Math.max(full?.24:.3,(full?4:12)*R.getPixelRatio()*h/(cam===ortho?2*half/ortho.zoom:2*cam.position.distanceTo(O.target)*Math.tan(16*Math.PI/180))));
  PR.value=R.getPixelRatio();context();R.render(S,cam);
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
function fit(pts,a,se,ce,asp,t,my,mx){const rx=V(-Math.sin(a),Math.cos(a),0),ux=V(-Math.cos(a)*se,-Math.sin(a)*se,ce),p=V(0,0,0);let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;
  for(const q of pts){p.set(...q);const x=p.dot(rx),y=p.dot(ux);x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}
  t.addScaledVector(rx,(x0+x1)/2).addScaledVector(ux,(y0+y1)/2);half=Math.max((y1-y0)/2*my,(x1-x0)/2*mx/asp)}
function look(name){
  view=name;show();
  const ev=VIEWS[name][1],az=name==='Axo'?(cur?corner():-120):VIEWS[name][0],v=name==='Axo'&&on('ray')&&cur?.sl&&cur.vs?.[Math.min(eye,cur.vs.length-1)],a=v?Math.atan2(-v.s[1]*.8-v.d[1]*.6,-v.s[0]*.8-v.d[0]*.6):(az*Math.PI/180)-turn(),e=Math.min(ev,89.9)*Math.PI/180,ce=Math.cos(e),se=Math.sin(e),asp=stage.clientWidth/stage.clientHeight;
  const dir=V(Math.cos(a)*ce,Math.sin(a)*ce,se),t=V(0,0,0);
  if(cur&&on('ray')&&cur.vs?.length&&cur.sl){ // the lot and both viewpoints of the street in question
    const w=cur.vs[Math.min(eye,cur.vs.length-1)],hi=Math.max(mass().cap,on('ex')?roofOf(cur):0,on('env')?cur.top||0:0),pts=cur.lot.flatMap(p=>p[0]).flatMap(p=>[[...p,0],[...p,hi]]).concat(cur.vs.filter(q=>q.front===w.front).map(q=>[q.x,q.y,0]));
    fit(pts,a,se,ce,asp,t,1.16,1.14);if(ev===0)t.z=Math.max(t.z,half*.8)}
  else if(cur){const k=A.unit==='m'?FT:1,top=Math.max(cur.sl?mass().cap:0,on('ex')?roofOf(cur):0,on('env')?cur.top||0:0,60*k),rad=Math.sqrt(cur.area||4000*k*k)*.95;
    half=Math.max((top*ce+2*(rad+70*k)*se)/2*1.3,(rad+110*k)*1.05/asp);t.z=ev===0?top/2:top*ce*ce/2;t.z+=ce*half*.08}
  else{ // fit every lot on screen
    fit(L.flatMap(d=>[[...d.at,0],[...d.at,Math.min(highest(d),900)]]),a,se,ce,asp,t,1.12,1.16);
    if(se>.1)t.addScaledVector(dir,-t.z/se)}
  placeSun(a-70*Math.PI/180,cur?A.near*2:5600*(A.unit==='m'?FT:1));O.target.copy(t);ortho.zoom=1;ortho.position.copy(t).addScaledVector(dir,cur?3000:12000);
  persp.position.copy(t).addScaledVector(dir,half/Math.tan(16*Math.PI/180)*1.08);O.update();draw()}
// Axo, plan and the elevations are parallel projections; only the perspective view has a vanishing point.
function project(go){
  if(go===(cam===persp))return;
  const dir=V().subVectors(cam.position,O.target).normalize();
  if(go)persp.position.copy(O.target).addScaledVector(dir,half/ortho.zoom/Math.tan(16*Math.PI/180));
  else{half=cam.position.distanceTo(O.target)*Math.tan(16*Math.PI/180);ortho.zoom=1;ortho.position.copy(O.target).addScaledVector(dir,cur?3000:12000)}
  cam=go?persp:ortho;O.object=cam;O.update();draw()}
const show=()=>{for(const b of $('views').children)b.setAttribute('aria-pressed',b.id==='pp'?cam===persp:b.dataset.v===view&&cam===ortho)};
$('views').innerHTML=Object.keys(VIEWS).map(v=>`<button type="button" data-v="${v}"${VIEWS[v][1]?'':` title="Seen from the ${v.toLowerCase()}"`}>${v.toLowerCase()}</button>`).join('')+'<button type="button" id="pp" aria-pressed="false">perspective</button>';
$('views').addEventListener('click',e=>{const v=e.target.dataset.v;if(v){project(false);look(v)}if(e.target.id==='pp'){project(cam===ortho);show()}});

/* ---------- panel ---------- */
const plate=(d,z)=>{const s=mass().sl.find(s=>z>s[0]+.001&&z<=s[1]+.001);return s?s[2]:0};
function sayCut(){const d=cur,z=Math.min(levelOf(cut),on('env')?1e9:mass().cap),a=plate(d,z);$('cut').setAttribute('aria-valuetext',`Floor ${cut}, ${len(z)}`);
  $('cutsay').innerHTML=`Floor ${cut}, up to ${len(z)}. ${alt?'This shape has':'The rules allow'} a plate of <b>${area(a)}</b> here, ${a/d.area<.01?'under 1':Math.round(a/d.area*100)}% of the lot.`}
function range(reset){const max=Math.max(1,on('env')&&cur.top?Math.floor((cur.sl[cur.sl.length-1][1]-more())/storey()+.001):Math.ceil((mass().cap-more())/storey()-.04));const atTop=cut>=+$('cut').max;$('cut').max=max;if(reset||atTop||cut>max)cut=max;$('cut').value=cut;sayCut()}
const bars=(l,full)=>{l=l.filter(x=>x[1]);const m=full||Math.max(...l.map(x=>x[1]));return l.map(([t,v,s,c])=>`<div class="bar"><div><span>${t}</span><b>${s}</b></div><i class="${c}" style="width:${v/m*100}%"></i></div>`).join('')};
const put=(s,a)=>esc(s).replace(/\{(\d)(?::(ft|sq))?\}/g,(m,i,u)=>u==='ft'?len(a[i]):u==='sq'?area(a[i]):esc(a[i]));
const say=([k,...a])=>put(A.text[k],a);
// The articles behind a lot: wording and links come from the area, the figures from the lot. {0:ft} and {0:sq} follow the units switch.
const lawful=([k,...a])=>{const [s,refs]=A.law.text[k],own=refs||a[a.length-1];
  return `<li>${put(s,a)} <span class="art">${own.map(r=>`<a href="${esc(A.law.url[r])}" target="_blank" rel="noopener">${esc(A.law.short)} ${esc(r)}</a>`).join(' ')}</span></li>`};
const law=d=>d.law&&A.law?`<h2>the law behind it</h2><p>The rules coded for this lot, with their articles in the ${esc(A.law.name)}. Some only matter above the height where the floor area runs out.</p><ul class="law">${d.law.map(lawful).join('')}</ul><p class="quiet">No person has checked these rules yet. Articles read on ${esc(A.law.read)}, and each link opens the official text.</p>`:'';
const list=l=>`<ul>${l.map(x=>`<li>${x}</li>`).join('')}</ul>`;
const SIGN=['pen','pen','none'], WORD=['Calculated','Calculated, check the note','Not calculated'];
const key=(s,c)=>`<i class="sign ${SIGN[s]}" style="--rule:${c}"></i>`;
const zoning=d=>(d.zone||[]).map(esc).join(' / ');
function panel(){
  const d=cur;document.documentElement.style.setProperty('--rule',d?PINK:INK);
  $('one').hidden=$('back').hidden=$('k-nb').hidden=$('k-env').hidden=!d;$('all').hidden=!!d;$('k-all').hidden=!!d||mode==='today';$('mode').hidden=!!d;$('k-ex').hidden=!d&&mode==='today';
  $('k-ray').hidden=!d?.vs?.length;$('k-plain').hidden=!(d?d.best:A.shaped&&mode==='allow');$('cutbox').hidden=$('k-far').hidden=!d||!d.sl;if(d&&!d.top)$('k-env').hidden=true;
  $('exsign').style.borderColor=d?'':ORANGE;
  $('l-ex').checked=d?keep.lot:keep.map;
  if(d){
    const over=d.built-d.allow,roof=roofOf(d);
    let h=`<h2 class="lot">${esc(d.name)}</h2><p class="state">${key(d.s,tone(d))}${WORD[d.s]}</p>`;
    if(d.why)h+=list(d.why.map(say));
    if(d.s<2)h+=`<div class="big"><div><b>${len(alt?alt.cap:d.cap)}</b>${alt?'height of the slender shape, one of many the rules allow':d.slim?'height where the floors get too small':`height when the ${d.full?'envelope':'floor area'} runs out`}</div><div><b>${area(d.allow)}</b>allowed floor area, FAR ${(d.allow/d.area).toFixed(1)}</div></div>
${d.vs?.length?'<div id="daybox"></div>':''}
<h2>floor area</h2>${bars([['Allowed by the coded rules',d.allow,area(d.allow),'allow'],[`Built today${d.year?` (${d.year})`:''}`,d.built,area(d.built||0),'today']])}<p class="quiet">${d.built?(over>0?`Today’s building has ${area(over)} more than the coded rules allow.`:`${area(-over)} of the allowance is unused.`)+' '+esc(A.builtnote||'The city records gross area, and zoning counts less than gross.'):A.builtnote?'There is no data on the floor area here today.':'The city records no floor area here today.'}</p>
<h2>height</h2>${bars([['Slender shape',d.best?.cap,len(d.best?.cap||0),'found'],[d.best?'Plain fill':WHY(d),d.cap,len(d.cap),'allow'],['Roof today',roof,len(roof),'today'],['Legal envelope closes',d.top,len(d.top||0),'legal']])}${law(d)}`;
    else if(d.built)h+=`<p>${area(d.built)} stand here today${d.year?`, from ${d.year}`:''}${roof?`, with the roof at ${len(roof)}`:''}.</p>`;
    h+=`<p class="quiet">${zoning(d)?zoning(d)+', ':''}${d.area?`lot of ${area(d.area)}, `:''}${esc(A.idname)} ${esc(d.id)}.</p>`;
    $('one').innerHTML=h;if(d.vs?.length)sayDay();if(d.sl)range(false)
  }else{
    const sum=L.filter(d=>d.s<2&&shown(d)),al=sum.reduce((a,d)=>a+d.allow,0),bu=sum.reduce((a,d)=>a+(d.built||0),0);
    $('all').innerHTML=(sum.length?`<h2>${num(sum.length)} lots together</h2>`+bars([['Allowed',al,big(al),'allow'],['Built today',bu,big(bu),'today']])+`<p class="quiet">Together ${num(sum.filter(d=>(d.built||0)>d.allow).length)} of these lots already hold more than the coded rules allow. Older rules, merged lots and bonuses can explain that.</p>`:'')
      +(A.picks?.length?`<h2>start with</h2><div class="picks">${A.picks.map(i=>L.find(d=>d.id===i)).filter(Boolean).map(d=>`<button type="button" data-i="${d.id}">${esc(d.name)}</button>`).join('')}</div>`:'')}
  const tall=v=>metric&&conv(v,1)%1>.04?conv(v,1).toFixed(1)+' m':len(v),ft=tall(storey());
  $('care').innerHTML=`<h2>read with care</h2>${list([...(A.care?[A.care]:[]),...(d?(d.info||[]).map(say):[]),
    ...(d||mode==='today'?[]:[A.shaped&&!on('plain')?'These are not buildings. Each one is a shape the coded rules allow on that lot by itself, with all its floor area.':'These are not buildings. They are the volume the coded rules allow on each lot by itself.','The map joins small steps so that it stays light. Open a lot for the exact shape.']),
    ...((d?alt:A.shaped&&mode==="allow"&&!on("plain"))?['The law does not choose a shape. A search picked this one for its daylight score, and it leans to slender buildings: that choice is ours.',`The search keeps at least five floors at full width. Above them it goes no narrower than ${len(SLIM.side)}, no smaller than ${area(SLIM.plate)} a floor and no taller than ${SLIM.ratio} times its width, unless the lot or the law leaves less. Those limits are ours too.`]:[]),
    `${A.ground?`The ground floor is taken as ${tall(A.ground)} high and every floor above as ${ft}`:`Every floor is taken as ${ft} high`}${(d?alt:A.shaped&&mode==='allow'&&!on('plain'))?'':', filled to the envelope from the ground up. The last floor is drawn whole, even when the allowance covers only part of it'}.`,'No bonuses, air rights, landmark limits or lot mergers are included.',A.models?'The ground is drawn flat. Today’s buildings are the city’s official 3D model, surveyed in 2014. Newer buildings, and a few it lacks, are drawn as plain blocks up to the main roof.':'The ground is drawn flat, and today’s buildings are plain extrusions to the main roof height.'])}<p class="quiet">${esc(A.source)}</p>`;
}
const keep={lot:true,map:false};

/* ---------- daylight: the charts of 81-27, and the search for a better score ---------- */
let eye=0, form='allow';   // the open viewpoint, and the shape on its chart: allow, today or best
const pct=v=>v===null||v===undefined?'':v.toFixed(1)+'%';
const stack=d=>clip(d.sl,0,d.cap).map(s=>[s[0],s[1],0,s[2]]);
const ownOf=d=>B?B.buildings.filter(b=>b.on.includes(d.id)&&b.h>0):[];
const moved=(d,ps)=>ps.map(q=>q.map(g=>g.map(c=>[c[0]-d.at[0],c[1]-d.at[1]])));
const what=d=>form==='best'&&!d.best||form==='today'&&!ownOf(d).length?'allow':form;
function massOf(d,f){
  if(f==='best')return d.best.sl;if(f==='allow')return stack(d);
  const own=ownOf(d);if(!own.some(b=>b.tri))return own.map(b=>[0,b.h,0,moved(d,b.p)]);
  const tri=[];for(const b of own)bsolid(b,-d.at[0],-d.at[1],tri);return{tri}}
const scoreOf=(d,f)=>{const e=d.ev??={};if(f==='best')return evaluate(d.best.sl,d.vs);return e[f+(f==='today'&&B?B.step:0)]??=evaluate(massOf(d,f),d.vs)};
// The edges of a shape for the chart: corners, and an outline wherever the plate changes.
function edgesOf(d,f){
  const p=[];if(f==='today')for(const b of ownOf(d))blines(b,-d.at[0],-d.at[1],p);
  else{const l=[];for(const s of massOf(d,f)){const a=areaOf(s[3]),k=l[l.length-1];if(k&&k[3]-a<k[3]*.012)k[1]=s[1];else l.push([s[0],s[1],s[3],a])}lines(l,0,0,(a,b)=>[a,b],true,p)}
  const o=[];for(let i=0;i<p.length;i+=6)o.push([[p[i],p[i+1],p[i+2]],[p[i+3],p[i+4],p[i+5]]]);return o}
const LOOK=v=>{const a=(Math.atan2(v.d[1],v.d[0])*180/Math.PI+A.turn+720)%360;return['east','north','west','south'][Math.round(a/90)%4]};
const facing=v=>v.both?`facing the lot, ${LOOK({d:v.s})}`:`looking ${LOOK(v)}`;
const PAT='<pattern id="hz" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)"><rect width="6" height="6" fill="#f0f0f0"/><path d="M0 0V6" stroke="#0a0a0a" stroke-width="1.1"/></pattern>';
// The chart as drawn in the thesis: feet along the street across, the tangent of the elevation up, cut at 84 degrees.
function drawChart(d,i,f,full){
  const v=d.vs[i],c=scoreOf(d,f).views[i],W=400,H=440,x0=44,x1=385,y0=390,y1=full?58:12,L0=v.both?v.lo*5:0,L1=v.hi*5,X=x=>x0+(x-L0)/(L1-L0)*(x1-x0),Y=z=>y0-z/up(v.half,TOP)*(y0-y1),n=q=>Math.round(q*10)/10,G=g=>Y(up(v.half,g));
  let g='';for(const a of[0,10,20,30,40,50,60,70,72,74,76,78,80,82,84])g+=`<path d="M${x0} ${n(G(a))}H${x1}" stroke="${a===70?'#8a93b0':'#d8d8d8'}" stroke-width="${a===70?1.4:.7}"/>`+(a===10?'':`<text x="${x0-6}" y="${n(G(a)+3.5)}" text-anchor="end">${a}°</text>`);
  const unit=metric?10:25,step=metric?10/FT:25,wide=L1-L0>260?2:1;for(let k=Math.ceil(L0/step-.01);k*step<=L1+.1;k++)g+=`<path d="M${n(X(k*step))} ${y1}V${y0}" stroke="#d8d8d8" stroke-width=".7"/>`+(k%(metric?2*wide:wide)?'':`<text x="${n(X(k*step))}" y="${y0+15}" text-anchor="middle">${Math.abs(k)*unit}</text>`);
  let cells='',rim='';const on=(x,j)=>x>=v.lo&&x<v.hi&&j>=0&&j<TOP-70&&c.hit[(x-v.lo)*20+j];
  for(let x=v.lo;x<v.hi;x++)for(let j=0;j<TOP-70;j++)if(on(x,j)){const a=n(X(x*5)),b=n(X(x*5+5)),p=n(G(70+j)),q=n(G(71+j));cells+=`M${a} ${p}H${b}V${q}H${a}Z`;
    if(!on(x-1,j))rim+=`M${a} ${p}V${q}`;if(!on(x+1,j))rim+=`M${b} ${p}V${q}`;if(!on(x,j+1)&&j<TOP-71)rim+=`M${a} ${q}H${b}`}
  const sil=trace(v,edgesOf(d,f)).map(s=>`M${n(X(s[0]))} ${n(Y(s[1]))}L${n(X(s[2]))} ${n(Y(s[3]))}`).join('');
  let cur='';if(v.curve)for(let k=0;k<=TOP-72;k++)cur+=`${k?'L':'M'}${n(X(v.curve[k]))} ${n(G(72+k))}`;
  const say=`Daylight evaluation chart, view ${i+1}, ${v.n||'street'}, ${facing(v)}`;
  return `<svg class="chart" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(say)}" font-size="10.5" fill="#0a0a0a"><defs>${PAT}<clipPath id="cz"><rect x="${x0}" y="${y1}" width="${x1-x0}" height="${y0-y1}"/></clipPath></defs>${full?`<rect width="${W}" height="${H}" fill="#fff"/><text x="${x0}" y="22" font-size="14" font-weight="500">${esc(d.name)}, ${FORM[f].toLowerCase()}</text><text x="${x0}" y="40">View ${i+1}: ${esc(v.n)}, ${facing(v)}${c.score===null?'':`. Score ${pct(c.score)}`}</text>`:''}${g}
<g clip-path="url(#cz)"><path d="${cells}" fill="url(#hz)"/><path d="${rim}" stroke="#8a8a8a" stroke-width=".8" fill="none"/><path d="${sil}" stroke="#0a0a0a" stroke-width=".8" fill="none" stroke-linecap="round"/><path d="${cur}" stroke="#fff" stroke-width="5" fill="none"/><path d="${cur}" stroke="${PINK}" stroke-width="2.4" fill="none"/>${(v.side===2?[v.edge,v.end]:v.edge>0||v.both?[v.edge]:[]).map(e=>`<path d="M${n(X(e))} ${y0}V${y1}" stroke="#0a0a0a" stroke-width="1.2" stroke-dasharray="5 3.5"/>`).join('')}${v.both?`<path d="M${n(X(0))} ${y0}V${y1}" stroke="#8a93b0" stroke-width="1"/>`:''}</g><rect x="${x0}" y="${y1}" width="${x1-x0}" height="${y0-y1}" fill="none" stroke="#0a0a0a"/>
<text x="${(x0+x1)/2}" y="${y0+34}" text-anchor="middle" font-size="11.5">Distance from the viewpoint along the street (${metric?'m':'ft'})</text><text transform="translate(11 ${(y0+y1)/2}) rotate(-90)" text-anchor="middle" font-size="11.5">Elevation above the street plane</text></svg>`}
const FORM={best:'Slender shape',allow:'Plain fill',today:'Standing today'};
const KEYS=`<div class="keys"><span><svg viewBox="0 0 26 12"><defs>${PAT.replace('"hz"','"hk"')}</defs><rect width="26" height="12" fill="url(#hk)" stroke="#8a8a8a"/></svg>Blocked subsquares, 81-274(a)(3)</span><span><svg viewBox="0 0 26 12"><path d="M0 6H26" stroke="#0a0a0a"/></svg>Building silhouette</span><span><svg viewBox="0 0 26 12"><path d="M0 6H26" stroke="${PINK}" stroke-width="2.4"/></svg>Daylight profile curve, 81-274(a)(4)</span><span><svg viewBox="0 0 26 12"><path d="M0 6H26" stroke="#8a93b0" stroke-width="1.6"/></svg>70° threshold</span><span><svg viewBox="0 0 26 12"><path d="M0 6H26" stroke="#0a0a0a" stroke-width="1.4" stroke-dasharray="5 3.5"/></svg>Daylight boundary, 81-273(f)</span></div>`;
function sayDay(){
  const d=cur,f=what(d),i=eye=Math.min(eye,d.vs.length-1),v=d.vs[i],E=scoreOf(d,f),c=E.views[i],p=c.parts,own=ownOf(d).length>0,sc=k=>scoreOf(d,k).score,best=d.best&&sc('best')||0,room=!d.full&&!d.slim,fronts=[...new Set(d.vs.map(w=>w.front))],first=k=>d.vs.find(w=>w.front===k);
  const forms=[...(d.best?['best']:[]),'allow',...(own?['today']:[])],tab=(k,v,on,t)=>`<button type="button" data-${k}="${v}" aria-pressed="${on}">${t}</button>`,sign=x=>x<0?'\u2212'+Math.abs(x).toFixed(2):x.toFixed(2);
  const twice=d.vs.filter(w=>!w.side).map(w=>w.n),street=w=>esc(w.n||'Street')+(twice.filter(n=>n===w.n).length>1?`, front ${d.vs.filter(q=>!q.side&&q.n===w.n).indexOf(first(w.front))+1}`:'');
  $('daybox').innerHTML=`<h2>daylight score</h2>${bars([['Slender shape',best,pct(best),'found'],['Plain fill',sc('allow'),pct(sc('allow')),'allow'],['Standing today',own?sc('today'):0,own?pct(sc('today')):'','today']],Math.max(100,sc('allow')||0,own&&sc('today')||0))}
<p>${d.mid?`The daylight route of the Special Midtown District asks for ${PASS}% overall and ${EACH}% on every street.`:`The daylight route, with its ${PASS}% pass mark, is only open inside the Special Midtown District. This lot is outside it, so the score is a comparison and not a test.`}</p>
<h2>daylight evaluation chart</h2><div class="tabs" role="group" aria-label="Shape on the chart">${forms.map(k=>tab('f',k,k===f,FORM[k])).join('')}</div>
${fronts.map(k=>`<div class="tabs" role="group" aria-label="${street(first(k))}"><span style="align-self:center;padding:0 8px;color:var(--muted);font-size:.9rem">${street(first(k))}</span>${d.vs.map((w,q)=>w.front===k?tab('e',q,q===i,`view ${q+1}, ${LOOK(w.both?{d:w.s}:w)}`):'').join('')}</div>`).join('')}
${drawChart(d,i,f)}${KEYS}
<p>View ${i+1} stands on the centreline of ${street(v)}, ${v.side===2?'half-way between the other two viewpoints, and covers the middle of the front':`${len(VANTAGE)} from the far edge of the lot, and ${v.both?'takes in the whole front':`looks ${LOOK(v)}`}`}.${v.f>VANTAGE?` This front is longer than ${len(VANTAGE)}, so article 81-275 applies: ${v.f>2*VANTAGE?'three viewpoints':'each chart opens both ways'}.`:''}</p>
<table class="sum"><tr><td>Daylight squares available</td><td>${sign(p.available)}</td></tr><tr><td>Blocked above 70°</td><td>${sign(p.blocked)}</td></tr><tr><td>Past the profile curve</td><td>${sign(p.profile)}</td></tr><tr><td>Open below 70°</td><td>+${sign(p.credit)}</td></tr><tr><td>Score of this view</td><td>${pct(c.score)}</td></tr></table>
<p>${fronts.map(k=>`${street(first(k))}: ${pct(E.fronts[k])}`).join('. ')}. Overall ${pct(E.score)}${d.mid?E.passes?', a pass':', not a pass':''}.</p>
<div class="acts"><button type="button" id="save">Save this chart</button>${room?`<button type="button" id="hunt">${best?'Search again':'Search for a slender shape'}</button>`:''}</div><p id="gen" class="quiet" role="status"></p>
${best?`<p>${d.best.cap>d.cap*1.01||best>sc('allow')+.05?`The slender shape holds the same floor area as the plain fill and scores ${pct(best)} instead of ${pct(sc('allow'))}. It is ${len(d.best.cap)} high instead of ${len(d.cap)}.`:'The rules leave no room here for a shape that does better than the plain fill.'}</p>`:''}
<p class="quiet">Scored after 81-27, one lot at a time, with the method and tables of the thesis Scoring the Sky. Surface reflectivity (81-276) is left out, and so is the rule that gives no credit below 70° on streets with required street walls (81-43).</p>`;
  for(const b of $('daybox').querySelectorAll('.tabs button'))b.onclick=()=>{const k=b.dataset.f?'f':'e',val=b.dataset[k];if(k==='f'){form=val;const next=val==='best'?d.best:null;if(val!=='today'&&next!==alt){alt=next;$('l-plain').checked=!next;range(true);panel()}}else eye=+val;
    sayDay();build();if(k==="e")look(view);$('daybox').querySelector(`[data-${k}="${val}"]`).focus({preventScroll:true})};
  $('save').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([drawChart(d,i,f,true).replace('class="chart" ','font-family="Sohne, Helvetica, Arial, sans-serif" ')],{type:'image/svg+xml'}));a.download=`${d.name}-${f}-view-${i+1}.svg`.toLowerCase().replace(/[^a-z0-9.]+/g,'-');a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)};
  if(room)$('hunt').onclick=seek}
// The slender shape is kept as its genes, and built here from the legal plates.
const shaper=d=>{const b=stack(d),f=d.floor||A.floor;return maker({legal:d.sl,lot:d.lot,streets:d.st,floor:f,target:floorArea(b,f),lotArea:d.area,cap:d.cap})};
const pose=()=>{alt=!on('plain')&&cur?.best||null;form=alt?'best':'allow'};
function seek(){
  const d=cur,me=++hunt,it=search(shaper(d),m=>rank(evaluate(m,d.vs)));$('l-plain').checked=false;
  $('hunt').textContent='Stop';$('hunt').onclick=()=>{hunt++;finish()};
  const finish=()=>{if(cur!==d)return;if(d.best)form='best';range(true);panel();build();look(view);$('hunt').focus({preventScroll:true})};
  const still=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const step=()=>{if(me!==hunt||cur!==d)return;const n=it.next();if(n.done){finish();return}
    const {gen,of,best}=n.value;
    if(best.m){d.best={sl:best.m.mass,cap:best.m.cap};alt=d.best;form='best'}
    $('gen').textContent=still?'searching\u2026':`generation ${gen} of ${of}${best.m?`, ${pct(scoreOf(d,'best').score)}`:''}`;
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
    try{const j=(await file(A.id,'d'+d.f))[d.id];d.sl=j.sl.map(s=>[s[0],s[1],s[2],polys(s[3])]);d.st=j.st;d.vs=vantages(j.ey||[]);d.law=j.law||d.law}
    catch(e){if(me===asked)$('note').textContent='Couldn\u2019t load this lot. Check your connection and try again.';return}
    if(me!==asked)return}
  $('note').hidden=true;cur=d;hunt++;eye=0;if(d?.g&&!d.best){const m=shaper(d)(d.g);if(m)d.best={sl:m.mass,cap:m.cap}}pose();choose(null);$('q').value='';$('found').innerHTML='';
  O.touches.ONE=cur?THREE.TOUCH.ROTATE:THREE.TOUCH.PAN;O.touches.TWO=cur?THREE.TOUCH.DOLLY_PAN:THREE.TOUCH.DOLLY_ROTATE;O.screenSpacePanning=!!cur;
  el.setAttribute('aria-label',cur?`3D model of ${cur.name}. Drag or use the arrow keys to turn it, plus and minus to zoom.`:`3D map of ${num(L.length)} lots in ${A.name}. Use the search box to open one with the keyboard.`);
  $('hint').hidden=!!cur;
  document.title=`${cur?cur.name+', ':''}${A.name.toLowerCase()} envelopes – kempff/seleme`;
  cut=1e4;panel();if(cur?.sl)range(true);build();look('Axo');if(push){document.querySelector('aside').scrollTop=0;if(cur)$('back').focus({preventScroll:true});scrollTo(0,0)}}
async function open(id,lot){
  A=AREAS.find(a=>a.id===id)||AREAS[0];B=null;cur=null;metric=A.unit==='m';$('l-m').checked=false;$('unit').textContent=A.unit==='m'?'Feet instead of metres':'Metres instead of feet';
  $('area').value=A.id;$('q').placeholder=$('q').ariaLabel=A.find||'Find an address';$('hunting').hidden=!A.models;$('name').textContent=A.name.toLowerCase()+' envelopes';
  L=await file(A.id,'lots');
  if(!L.ready){for(const d of L){d.lot=polys(d.lot);d.v=d.v?.map(s=>[s[0],s[1],polys(s[2])]);d.b=d.b?.map(s=>[s[0],s[1],polys(s[2])]);d.full=d.info?.some(i=>i[0]==='envelope');d.slim=d.info?.some(i=>i[0]==='slim');d.key=' '+plain(d.name)+' '+d.id}L.ready=true}
  A.counts.forEach((n,i)=>{$('n'+i).textContent=num(n);$('g'+i).className='sign '+SIGN[i];$('g'+i).style.setProperty('--rule',[PINK,CYAN,INK][i])});
  $('intro').textContent=`What stands today and what zoning allows on ${num(L.length)} lots in ${A.name}, ${A.city}${A.span?', '+A.span:''}.`;
  await go(lot);
  const me=A;file(A.id,'buildings').then(j=>{if(!j.ready){j.buildings=j.buildings.map(([h,on,p])=>{p=polys(p);return{h,on,p,c:p[0]?p[0][0][0]:[1e9,1e9]}});j.lots=j.lots.map(polys).filter(p=>p.length);j.ready=true}
    if(A!==me)return;B=j;B.step??=1;const fresh=()=>{panel();build();if(cur&&cam===ortho&&ortho.zoom===1)look(view)};fresh();
    if(A.models&&B.step===1)load(`${A.id}/models.json`).then(m=>{m.forEach((q,i)=>{if(q&&j.buildings[i])model(j.buildings[i],q)});j.step=2;if(B===j)fresh()}).catch(e=>console.error(e))}).catch(()=>{$('note').textContent='Couldn\u2019t load today\u2019s buildings. Reload to try again.';$('note').hidden=false})}
const route=()=>{const [a,l]=location.hash.slice(1).split('/');return A&&(a===A.id||!a)?go(l):open(a,l)};
addEventListener('popstate',route);
$('back').onclick=()=>go(null,true);
const setMode=m=>{mode=m;for(const b of $('mode').children)b.setAttribute('aria-pressed',b.dataset.m===m)};
$('mode').addEventListener('click',e=>{const m=e.target.closest('button')?.dataset.m;if(!m||m===mode)return;setMode(m);choose(null);panel();build()});
$('area').addEventListener('change',e=>{history.pushState(null,'','#'+e.target.value);route()});
const refresh=()=>{metric=on('m')!==(A.unit==='m');keep[cur?'lot':'map']=on('ex');if(cur?.sl)range(false);panel();build()};
$('l-plain').addEventListener('change',()=>{if(cur)pose();if(cur?.sl)range(true);panel();build();if(cur)look(view)});
for(const i of['far','ex','nb','ray','m','s0','s1','s2'])$('l-'+i).addEventListener('change',refresh);
$('l-env').addEventListener('change',()=>{refresh();look('Axo')});
$('cut').addEventListener('input',e=>{cut=+e.target.value;sayCut();build()});

/* ---------- pointer: heights on a lot, names on the map ---------- */
const ray=new THREE.Raycaster(),m2=new THREE.Vector2();
const aim=e=>{const b=el.getBoundingClientRect();m2.set((e.clientX-b.left)/b.width*2-1,1-(e.clientY-b.top)/b.height*2);ray.setFromCamera(m2,cam)};
const under=e=>{aim(e);let best=null;for(const h of hits){if(!h.m)continue;const x=ray.intersectObject(h.m)[0];if(x&&(!best||x.distance<best.x.distance))best={x,h}}
  if(!best)return null;const i=best.x.faceIndex*9;return best.h.own.find(o=>i>=o[0]&&i<o[1])[2]};
const line=d=>d.s===2?'not calculated':`${mode==='today'||cur?'':len(!on('plain')&&d.hb||d.cap)+', '}${area(d.allow)} allowed`;
function choose(d){pick=d;$('card').hidden=!d;if(d){$('card').innerHTML=`<button type="button">${key(d.s,tone(d))}<span><b>${esc(d.name)}</b><br>${line(d)}</span><svg class="arrow" aria-hidden="true" focusable="false"><use href="#arrow"/></svg></button>`;$('card').firstChild.onclick=()=>go(d.id,true)}ring3(d)}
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
  .catch(e=>{console.error(e);if($('wait'))$('wait').textContent='Couldn\u2019t load the lots. Check your connection and reload.'});
