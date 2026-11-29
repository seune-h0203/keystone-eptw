import * as THREE from './vendor/three.module.min.js';

const loadingOverlay = document.querySelector('#loading');
const loadingText = loadingOverlay?.querySelector('b');
const loadingFailSafe = setTimeout(() => loadingOverlay?.classList.add('hidden'), 8000);
window.addEventListener('error', (event) => {
  clearTimeout(loadingFailSafe);
  if (loadingText) loadingText.textContent = `3D 실행 오류: ${event.message}`;
  if (loadingOverlay) {
    loadingOverlay.classList.remove('hidden');
    loadingOverlay.style.background = '#071827ee';
  }
});

const canvas = document.querySelector('#scene');
const viewport = document.querySelector('#viewport');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.16;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8fc1df);
scene.fog = new THREE.FogExp2(0x9bc3d7, 0.00135);
const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 1800);

const hemi = new THREE.HemisphereLight(0xdff3ff, 0x304052, 2.05);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1d8, 4.1);
sun.position.set(-180, 320, -210); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048); sun.shadow.camera.left=-350;sun.shadow.camera.right=350;sun.shadow.camera.top=300;sun.shadow.camera.bottom=-300;sun.shadow.camera.far=900;sun.shadow.bias=-0.00018;
scene.add(sun);
scene.add(new THREE.AmbientLight(0x7896ad, .72));

const MAT = {
  concrete:new THREE.MeshStandardMaterial({color:0x747d82,roughness:.92}), road:new THREE.MeshStandardMaterial({color:0x343b40,roughness:.96}),
  tank:new THREE.MeshStandardMaterial({color:0xd9dedb,roughness:.58,metalness:.27}), tankTop:new THREE.MeshStandardMaterial({color:0xe6e4dc,roughness:.68,metalness:.15}),
  steel:new THREE.MeshStandardMaterial({color:0x7d9199,roughness:.47,metalness:.62}), darkSteel:new THREE.MeshStandardMaterial({color:0x42545d,roughness:.52,metalness:.64}),
  pipe:new THREE.MeshStandardMaterial({color:0xa9b9bd,roughness:.34,metalness:.72}), pipeBlue:new THREE.MeshStandardMaterial({color:0x3b7185,roughness:.38,metalness:.54}), pipeOrange:new THREE.MeshStandardMaterial({color:0xd17832,roughness:.4,metalness:.45}),
  building:new THREE.MeshStandardMaterial({color:0xbec8c9,roughness:.72}), roof:new THREE.MeshStandardMaterial({color:0x789199,roughness:.65,metalness:.25}),
  red:new THREE.MeshStandardMaterial({color:0xb74e3c,roughness:.5,metalness:.25}), green:new THREE.MeshStandardMaterial({color:0x397b70,roughness:.65}),
  water:new THREE.MeshPhysicalMaterial({color:0x176886,roughness:.24,metalness:.05,transmission:.06,clearcoat:.75,clearcoatRoughness:.2}),
  ship:new THREE.MeshStandardMaterial({color:0x29353b,roughness:.64,metalness:.22}), deck:new THREE.MeshStandardMaterial({color:0xb8c2c3,roughness:.72})
};
const zones = { tank:new THREE.Group(), process:new THREE.Group(), utility:new THREE.Group(), jetty:new THREE.Group(), site:new THREE.Group() };
Object.entries(zones).forEach(([k,g])=>{g.name=k;scene.add(g)});
const pickables=[], labels=[], equipment=[];
const geoBox = new THREE.BoxGeometry(1,1,1);
function meshBox(name, zone, x,y,z,w,h,d,mat=MAT.steel, meta={}){ const m=new THREE.Mesh(geoBox,mat);m.name=name;m.position.set(x,y+h/2,z);m.scale.set(w,h,d);m.castShadow=true;m.receiveShadow=true;m.userData={zone,...meta};zones[zone].add(m);return m; }
function register(root, name, zone, type, info, label=false){ root.name=name;root.userData={equipment:true,name,zone,type,info};equipment.push(root);root.traverse(o=>{if(o.isMesh){o.userData.root=root;pickables.push(o)}});if(label)makeLabel(root,name);return root; }
function cylBetween(parent,a,b,r,mat=MAT.pipe,segments=10){const d=new THREE.Vector3().subVectors(b,a),m=new THREE.Mesh(new THREE.CylinderGeometry(r,r,d.length(),segments),mat);m.position.copy(a).add(b).multiplyScalar(.5);m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),d.clone().normalize());m.castShadow=true;parent.add(m);return m}
function makeLabel(root,text){const el=document.createElement('div');el.className='model-label';el.textContent=text;document.querySelector('#labels').append(el);labels.push({root,el,p:new THREE.Vector3()})}

// Terrain, quay and roads.
meshBox('SITE-BASE','site',5,-3,15,330,6,205,MAT.concrete);
const water=new THREE.Mesh(new THREE.PlaneGeometry(260,520,1,1),MAT.water);water.rotation.x=-Math.PI/2;water.position.set(-225,-5,10);water.receiveShadow=true;scene.add(water);
meshBox('SEA-WALL','site',-157,1,15,6,12,205,new THREE.MeshStandardMaterial({color:0x5a6264,roughness:1}));
for(const [x,z,w,d] of [[0,-78,320,10],[0,92,320,10],[-140,8,10,170],[0,8,10,170],[135,8,9,170]])meshBox('ROAD','site',x,.5,z,w,1,d,MAT.road);
for(let i=-130;i<=130;i+=18)meshBox('ROAD-MARK','site',i,1.1,-78,8,.05,.35,new THREE.MeshBasicMaterial({color:0xd8c556}));

// Tank farms: five dominant foreground tanks and a dense rear field.
function tank(name,x,z,r,h,major=false){const g=new THREE.Group();g.position.set(x,3,z);zones.tank.add(g);const shell=new THREE.Mesh(new THREE.CylinderGeometry(r,r,h,48,1,false),MAT.tank);shell.position.y=h/2;shell.castShadow=major; shell.receiveShadow=true;g.add(shell);const roof=new THREE.Mesh(new THREE.CylinderGeometry(.7,r*1.01,2.2,48),MAT.tankTop);roof.position.y=h+1.1;roof.castShadow=true;g.add(roof);const rim=new THREE.Mesh(new THREE.TorusGeometry(r*1.015,.32,8,48),MAT.darkSteel);rim.rotation.x=Math.PI/2;rim.position.y=h+.2;g.add(rim);for(let k=1;k<4;k++){const ring=new THREE.Mesh(new THREE.TorusGeometry(r+.08,.10,6,48),MAT.steel);ring.rotation.x=Math.PI/2;ring.position.y=h*k/4;g.add(ring)}const railR=r*.72;const rail=new THREE.Mesh(new THREE.TorusGeometry(railR,.11,5,40),MAT.darkSteel);rail.rotation.x=Math.PI/2;rail.position.y=h+2.5;g.add(rail);for(let i=0;i<12;i++){const a=i*Math.PI*2/12;meshLocalBox(g,Math.cos(a)*railR,h+2,Math.sin(a)*railR,.14,1.7,.14,MAT.darkSteel)}const lx=r+.6;for(let y=1;y<h;y+=1.8)meshLocalBox(g,lx,y,0,1.1,.11,.12,MAT.darkSteel);meshLocalBox(g,lx-.5,h/2,0,.12,h,.12,MAT.darkSteel);meshLocalBox(g,lx+.5,h/2,0,.12,h,.12,MAT.darkSteel);return register(g,name,'tank','원통형 저장탱크',`직경 ${(r*2).toFixed(0)} m · 높이 ${h.toFixed(0)} m · 고정식 지붕`,major)}
function meshLocalBox(parent,x,y,z,w,h,d,mat){const m=new THREE.Mesh(geoBox,mat);m.position.set(x,y,z);m.scale.set(w,h,d);m.castShadow=true;parent.add(m);return m}
[
 ['TK-101',-112,-26,17,29],['TK-102',-73,-20,19,32],['TK-103',-32,-19,17,28],['TK-104',-91,22,18,30],['TK-105',-47,25,16,27]
].forEach(v=>tank(...v,true));
let tid=106;for(const row of [{z:57,n:7},{z:82,n:8}])for(let i=0;i<row.n;i++){const r=6.5+(i%3)*.8;tank(`TK-${tid++}`,-135+i*19,row.z+(i%2)*2,r,12+(i%4),false)}
for(let i=0;i<4;i++)tank(`TK-${tid++}`,-133+i*20,39,6.2,11,false);

// Pipe-rack builder with structural columns, transverse beams and three real pipes.
function pipeRack(name,x,z,len,axis='x',level=15){const g=new THREE.Group();g.position.set(x,3,z);zones.process.add(g);const along=axis==='x'?new THREE.Vector3(len,0,0):new THREE.Vector3(0,0,len);const steps=Math.floor(len/12);for(let i=0;i<=steps;i++){const t=-len/2+i*(len/steps);for(const side of [-2.6,2.6]){const px=axis==='x'?t:side,pz=axis==='x'?side:t;meshLocalBox(g,px,level/2,pz,.35,level,.35,MAT.darkSteel)}const px=axis==='x'?t:0,pz=axis==='x'?0:t;meshLocalBox(g,px,level,pz,axis==='x'?.45:6,.38,axis==='x'?6:.45,MAT.darkSteel)}for(let p=0;p<4;p++){const offset=-1.8+p*1.2,a=axis==='x'?new THREE.Vector3(-len/2,level+.8,offset):new THREE.Vector3(offset,level+.8,-len/2),b=a.clone().add(along);cylBetween(g,a,b,.22,p===3?MAT.pipeOrange:p===0?MAT.pipeBlue:MAT.pipe,10)}return register(g,name,'process','고가 배관 랙',`${len} m · 4열 공정 배관`,false)}
pipeRack('PR-01',5,50,260,'x',13);pipeRack('PR-02',5,-57,270,'x',13);pipeRack('PR-03',6,0,155,'z',16);pipeRack('PR-04',126,6,166,'z',15);

function tower(name,x,z,r,h,zone='process',label=false){const g=new THREE.Group();g.position.set(x,3,z);zones[zone].add(g);const body=new THREE.Mesh(new THREE.CylinderGeometry(r,r*.86,h,24),MAT.steel);body.position.y=h/2;body.castShadow=true;g.add(body);for(let y=7;y<h;y+=9){const ring=new THREE.Mesh(new THREE.TorusGeometry(r+.45,.18,6,24),MAT.darkSteel);ring.rotation.x=Math.PI/2;ring.position.y=y;g.add(ring);const platform=new THREE.Mesh(new THREE.CylinderGeometry(r+1.7,r+1.7,.35,20),MAT.darkSteel);platform.position.y=y;g.add(platform)}const cap=new THREE.Mesh(new THREE.SphereGeometry(r,20,10,0,Math.PI*2,0,Math.PI/2),MAT.steel);cap.position.y=h;g.add(cap);cylBetween(g,new THREE.Vector3(r,5,0),new THREE.Vector3(r,h-2,0),.16,MAT.pipeOrange,8);return register(g,name,zone,'수직 공정 용기',`높이 ${h} m · 직경 ${(r*2).toFixed(1)} m`,label)}
[['V-201',27,41,3.8,48],['V-202',54,42,3.2,39],['V-203',84,41,4.2,55],['V-204',112,38,3.1,44],['V-205',34,4,3,34],['V-206',72,3,3.6,46],['V-207',105,2,2.8,38],['V-208',24,-34,2.6,31],['V-209',52,-35,3.1,40],['V-210',85,-36,2.8,35],['V-211',114,-34,3.5,45]].forEach((v,i)=>tower(...v,'process',i<4));

function processModule(name,x,z,w=22,d=16,levels=3){const g=new THREE.Group();g.position.set(x,3,z);zones.process.add(g);for(let lv=0;lv<=levels;lv++){const y=lv*7;meshLocalBox(g,0,y,-d/2,w,.4,.4,MAT.darkSteel);meshLocalBox(g,0,y,d/2,w,.4,.4,MAT.darkSteel);meshLocalBox(g,-w/2,y,0,.4,.4,d,MAT.darkSteel);meshLocalBox(g,w/2,y,0,.4,.4,d,MAT.darkSteel)}for(const sx of [-w/2,w/2])for(const sz of [-d/2,d/2])meshLocalBox(g,sx,levels*3.5,sz,.45,levels*7,.45,MAT.darkSteel);for(let lv=1;lv<=levels;lv++){const y=lv*7+.9;cylBetween(g,new THREE.Vector3(-w*.42,y,-d*.28),new THREE.Vector3(w*.42,y,-d*.28),.28,lv%2?MAT.pipeBlue:MAT.pipeOrange);cylBetween(g,new THREE.Vector3(-w*.42,y,d*.12),new THREE.Vector3(w*.42,y,d*.12),.23,MAT.pipe)}for(let i=0;i<3;i++){const vessel=new THREE.Mesh(new THREE.CylinderGeometry(1.5,1.5,5.5,16),MAT.steel);vessel.position.set(-w*.28+i*w*.28,3,-d*.12+i%2*4);vessel.castShadow=true;g.add(vessel)}return register(g,name,'process','다층 공정 모듈',`${levels}개 작업 레벨 · 배관 및 펌프 스키드`,false)}
let pid=301;for(let r=0;r<3;r++)for(let c=0;c<4;c++)processModule(`P-${pid++}`,28+c*29,-58+r*23,21,15,2+(c+r)%2);

// Stack, flare and dense low-level piping.
function stack(name,x,z,h){const g=new THREE.Group();g.position.set(x,3,z);zones.process.add(g);const s=new THREE.Mesh(new THREE.CylinderGeometry(1.7,2.6,h,20),MAT.red);s.position.y=h/2;s.castShadow=true;g.add(s);for(let y=10;y<h;y+=12){const ring=new THREE.Mesh(new THREE.TorusGeometry(2.15,.13,6,20),MAT.steel);ring.rotation.x=Math.PI/2;ring.position.y=y;g.add(ring)}return register(g,name,'process','배출 굴뚝',`높이 ${h} m`,true)}stack('STACK-01',125,56,72);stack('STACK-02',118,-65,58);

function building(name,x,z,w,d,h,zone='utility'){const g=new THREE.Group();g.position.set(x,3,z);zones[zone].add(g);const body=meshLocalBox(g,0,h/2,0,w,h,d,MAT.building);body.castShadow=true;meshLocalBox(g,0,h+.7,0,w+1,1.4,d+1,MAT.roof);for(let i=-w/2+4;i<w/2;i+=7)meshLocalBox(g,i,h*.55,d/2+.04,3,2.8,.08,new THREE.MeshStandardMaterial({color:0x365f70,metalness:.35,roughness:.32}));return register(g,name,zone,'산업용 건축물',`${w} × ${d} m · 높이 ${h} m`,false)}
building('WAREHOUSE-01',35,83,52,22,14);building('CONTROL-ROOM',92,82,34,20,12);building('MAINTENANCE',124,82,24,25,15);building('SUBSTATION',102,-80,31,18,10);

// Jetty, loading arms and an LNG carrier with a pointed bow.
meshBox('JETTY','jetty',-196,4,-2,50,6,38,MAT.concrete);meshBox('JETTY-BRIDGE','jetty',-174,7,13,44,6,7,MAT.concrete);
const ship=new THREE.Group();ship.position.set(-224,0,-32);zones.jetty.add(ship);
const hullShape=new THREE.Shape();hullShape.moveTo(0,-64);hullShape.lineTo(15,-48);hullShape.lineTo(15,43);hullShape.lineTo(10,54);hullShape.lineTo(-10,54);hullShape.lineTo(-15,43);hullShape.lineTo(-15,-48);hullShape.closePath();const hullGeo=new THREE.ExtrudeGeometry(hullShape,{depth:10,bevelEnabled:true,bevelSize:1.4,bevelThickness:1.4,bevelSegments:2});hullGeo.rotateX(Math.PI/2);const hull=new THREE.Mesh(hullGeo,MAT.ship);hull.position.y=2;hull.castShadow=true;ship.add(hull);meshLocalBox(ship,0,9,-4,25,2,78,MAT.deck);meshLocalBox(ship,0,17,31,22,15,19,MAT.building);for(let z=-34;z<=9;z+=22){const dome=new THREE.Mesh(new THREE.SphereGeometry(9.5,28,16,0,Math.PI*2,0,Math.PI/2),MAT.tankTop);dome.scale.z=.82;dome.position.set(0,10,z);dome.castShadow=true;ship.add(dome)}register(ship,'LNG CARRIER','jetty','접안 운반선','길이 118 m · 하역 작업 위치',true);
for(let i=0;i<3;i++){const arm=new THREE.Group();arm.position.set(-190,6,-13+i*12);zones.jetty.add(arm);cylBetween(arm,new THREE.Vector3(0,0,0),new THREE.Vector3(0,18,0),.45,MAT.pipeOrange);cylBetween(arm,new THREE.Vector3(0,18,0),new THREE.Vector3(-11,27,0),.45,MAT.pipeOrange);cylBetween(arm,new THREE.Vector3(-11,27,0),new THREE.Vector3(-18,16,0),.4,MAT.pipeOrange)}

// Background industrial silhouettes and mountain chain for depth.
for(let i=0;i<14;i++){const h=15+(i%5)*8;meshBox('DISTANT-BUILDING','site',-30+i*24,5,145+(i%3)*8,15,h,10,new THREE.MeshStandardMaterial({color:0x8da2a8,roughness:.9}))}
const mountainMat=new THREE.MeshStandardMaterial({color:0x6c8491,roughness:1,flatShading:true});for(let i=0;i<9;i++){const m=new THREE.Mesh(new THREE.ConeGeometry(45+(i%3)*18,45+(i%4)*12,5),mountainMat);m.position.set(-180+i*55,16,235+(i%2)*18);m.rotation.y=i*.7;scene.add(m)}

// Interaction and cameras.
const state={mode:'orbit',yaw:-2.25,pitch:.66,radius:430,target:new THREE.Vector3(-5,12,12),drag:false,lastX:0,lastY:0,moved:0};
function updateCamera(){if(state.mode==='top'){camera.position.set(state.target.x,430,state.target.z+.01);camera.up.set(0,0,-1);camera.lookAt(state.target)}else if(state.mode==='walk'){camera.up.set(0,1,0);camera.position.set(-150,18,-92);const look=new THREE.Vector3(Math.sin(state.yaw)*120,10,Math.cos(state.yaw)*120).add(camera.position);camera.lookAt(look)}else{camera.up.set(0,1,0);const cp=Math.cos(state.pitch);camera.position.set(state.target.x+state.radius*cp*Math.sin(state.yaw),state.target.y+state.radius*Math.sin(state.pitch),state.target.z+state.radius*cp*Math.cos(state.yaw));camera.lookAt(state.target)}}
function resetCamera(){state.mode='orbit';state.yaw=-2.25;state.pitch=.66;state.radius=430;state.target.set(-5,12,12);updateCamera()}
canvas.addEventListener('pointerdown',e=>{state.drag=true;state.lastX=e.clientX;state.lastY=e.clientY;state.moved=0;canvas.setPointerCapture(e.pointerId);canvas.classList.add('dragging')});
canvas.addEventListener('pointermove',e=>{if(!state.drag)return;const dx=e.clientX-state.lastX,dy=e.clientY-state.lastY;state.lastX=e.clientX;state.lastY=e.clientY;state.moved+=Math.abs(dx)+Math.abs(dy);if(state.mode==='walk'){state.yaw-=dx*.006}else if(e.shiftKey||state.mode==='top'){const s=state.radius*.0017;state.target.x-=dx*s;state.target.z-=dy*s}else{state.yaw-=dx*.006;state.pitch=Math.max(.13,Math.min(1.35,state.pitch+dy*.004))}updateCamera()});
canvas.addEventListener('pointerup',e=>{state.drag=false;canvas.classList.remove('dragging');if(state.moved<5)selectAt(e)});canvas.addEventListener('wheel',e=>{e.preventDefault();state.radius=Math.max(95,Math.min(680,state.radius*Math.exp(e.deltaY*.00085)));updateCamera()},{passive:false});
const raycaster=new THREE.Raycaster(),mouse=new THREE.Vector2();
function selectAt(e){const r=canvas.getBoundingClientRect();mouse.x=((e.clientX-r.left)/r.width)*2-1;mouse.y=-((e.clientY-r.top)/r.height)*2+1;raycaster.setFromCamera(mouse,camera);const hit=raycaster.intersectObjects(pickables,false)[0];if(!hit)return;const root=hit.object.userData.root;if(!root)return;document.querySelector('#equipmentCard').classList.add('on');document.querySelector('#eqName').textContent=root.userData.name;document.querySelector('#eqZone').textContent=root.userData.zone.toUpperCase();document.querySelector('#eqInfo').innerHTML=`${root.userData.type}<br>${root.userData.info}`}
document.querySelector('#closeCard').onclick=()=>document.querySelector('#equipmentCard').classList.remove('on');
document.querySelector('#zoomIn').onclick=()=>{state.radius=Math.max(95,state.radius*.82);updateCamera()};document.querySelector('#zoomOut').onclick=()=>{state.radius=Math.min(680,state.radius*1.2);updateCamera()};document.querySelector('#resetView').onclick=()=>{resetCamera();setViewButton('orbit')};
function setViewButton(mode){document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===mode));document.querySelector('#sceneTitle').textContent=`${document.querySelector('#zoneSelect').selectedOptions[0].text} · ${mode==='top'?'2D':mode==='walk'?'1인칭':'3D'}`}
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{state.mode=b.dataset.view;if(state.mode==='orbit')resetCamera();else if(state.mode==='top'){state.target.set(0,0,10);state.radius=430}else{state.yaw=1.55}updateCamera();setViewButton(state.mode)});
document.querySelector('#zoneSelect').onchange=e=>{const v=e.target.value;for(const [k,g] of Object.entries(zones))g.visible=v==='all'||k===v||k==='site';document.querySelector('#sceneCount').textContent=`${equipment.filter(q=>v==='all'||q.userData.zone===v).length}개 주요 설비`;setViewButton(state.mode)};
document.querySelector('#referenceButton').onclick=()=>document.querySelector('#referenceModal').classList.add('on');document.querySelector('#closeReference').onclick=()=>document.querySelector('#referenceModal').classList.remove('on');document.querySelector('#referenceModal').onclick=e=>{if(e.target.id==='referenceModal')e.currentTarget.classList.remove('on')};

function updateLabels(){for(const l of labels){l.root.getWorldPosition(l.p);l.p.y+=18;l.p.project(camera);const visible=l.root.visible&&l.root.parent?.visible!==false&&l.p.z<1&&Math.abs(l.p.x)<1.1&&Math.abs(l.p.y)<1.1;l.el.style.display=visible?'block':'none';if(visible){l.el.style.left=`${(l.p.x*.5+.5)*viewport.clientWidth}px`;l.el.style.top=`${(-l.p.y*.5+.5)*viewport.clientHeight}px`}}}
function resize(){const w=viewport.clientWidth,h=viewport.clientHeight;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix()}
function animate(){requestAnimationFrame(animate);if(window.__puFrame)window.__puFrame();updateLabels();if(window.__puRender)window.__puRender();else renderer.render(scene,camera)}
window.__PU={THREE,scene,camera,renderer,M:MAT,zones,equipment,labels,pickables,state,updateCamera};window.dispatchEvent(new Event('pu-ready'));resize();addEventListener('resize',resize);resetCamera();document.querySelector('#sceneCount').textContent=`${equipment.length}개 주요 설비 · ${pickables.length}개 형상`;animate();clearTimeout(loadingFailSafe);setTimeout(()=>loadingOverlay.classList.add('hidden'),550);
