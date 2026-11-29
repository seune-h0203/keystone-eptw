import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {KTX2Loader} from 'three/addons/loaders/KTX2Loader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';

const $ = selector => document.querySelector(selector);
const canvas = $('#plantCanvas');
const scene = new THREE.Scene();
scene.background = new THREE.Color('#0a1c2a');
scene.fog = new THREE.FogExp2('#0a1c2a', .006);
const camera = new THREE.PerspectiveCamera(39,1,.1,500);
const renderer = new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.6));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.6;
scene.add(new THREE.HemisphereLight('#9fc4e0','#101a26',1.7));
const key = new THREE.DirectionalLight('#ffeacf',3.4); key.position.set(-35,75,45); scene.add(key);
const fill = new THREE.DirectionalLight('#4f86a8',1.5); fill.position.set(30,35,-20); scene.add(fill);
const pad = new THREE.Mesh(new THREE.PlaneGeometry(200,200),new THREE.MeshStandardMaterial({color:'#122d3b',roughness:1}));
pad.rotation.x=-Math.PI/2;pad.position.y=-.38;scene.add(pad);
const grid = new THREE.GridHelper(140,28,'#457d8e','#31586b');
grid.position.y=-.35;grid.material.transparent=true;grid.material.opacity=.28;scene.add(grid);
const pins = new THREE.Group();scene.add(pins);
const riskMaterial = new THREE.MeshBasicMaterial({color:'#ff8c74',transparent:true,opacity:.94,depthTest:false});
for (const position of [[-9,26,4],[-1,22,5],[1,11,-6]]) {
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.1,.08,8,40),riskMaterial.clone());
  ring.rotation.x=Math.PI/2;ring.position.set(...position);ring.renderOrder=10;pins.add(ring);
  const line = new THREE.Mesh(new THREE.CylinderGeometry(.025,.025,2.6,8),riskMaterial.clone());
  line.position.set(position[0],position[1]-1.7,position[2]);pins.add(line);
}
const parts = {
  column_a:{code:'T-201',category:'PROCESS / DISTILLATION',name:'주 증류탑',subtitle:'열작업 구역과 연결된 주 공정 설비',zone:'A동 2F · R203'},
  column_b:{code:'T-202',category:'PROCESS / DISTILLATION',name:'보조 증류탑',subtitle:'공정 압력 및 온도 감시 설비',zone:'A동 2F · R202'},
  pipe_rack:{code:'P-301',category:'PROCESS / PIPELINE',name:'배관 랙',subtitle:'허가 구역과 가스 센서가 연결된 설비',zone:'A동 2F · R203'},
  rack_pipes:{code:'P-301',category:'PROCESS / PIPELINE',name:'배관 라인',subtitle:'가스 기준 초과가 감지된 설비',zone:'A동 2F · R203'},
  heat_exchangers:{code:'E-401',category:'PROCESS / HEAT EXCHANGE',name:'열교환기',subtitle:'점검 작업이 진행 중인 설비',zone:'A동 1F · R101'},
  pumps:{code:'P-101',category:'PROCESS / PUMP',name:'펌프 구역',subtitle:'공정 유체 이송 설비',zone:'A동 1F · R102'},
  air_coolers:{code:'A-501',category:'PROCESS / COOLING',name:'공랭 설비',subtitle:'공정 냉각 설비',zone:'A동 RF · R301'},
  flare_stack:{code:'F-601',category:'PROCESS / FLARE',name:'플레어 스택',subtitle:'공정 배출 및 화염 감시 설비',zone:'외부 · F601'}
};
const scenarios = {
  complex:{count:'03',type:'시간 · 위치 · 가스',gas:'17 <small>ppm</small>',gasState:'허가 기준 초과',zone:'R203 → R202',zoneState:'허가 구역 이탈',time:'+70 <small>min</small>',timeState:'허가 시간 초과',action:'작업 일시 중지',decision:'허가 범위를 벗어난 시간·위치·가스 조건이 동시에 확인됐습니다. 작업을 중지하고 현장 상태를 재확인하세요.',alarm:'허가 10 ppm / 측정 17 ppm'},
  gas:{count:'01',type:'가스',gas:'17 <small>ppm</small>',gasState:'허가 기준 초과',zone:'R203',zoneState:'허가 구역 내',time:'0 <small>min</small>',timeState:'허가 시간 내',action:'환기 후 재측정',decision:'가스 농도가 허가 기준 10 ppm을 넘었습니다. 작업을 일시 중지하고 환기 후 재측정하세요.',alarm:'허가 10 ppm / 측정 17 ppm'},
  location:{count:'01',type:'위치',gas:'7 <small>ppm</small>',gasState:'정상 범위',zone:'R203 → R202',zoneState:'허가 구역 이탈',time:'0 <small>min</small>',timeState:'허가 시간 내',action:'작업자 위치 확인',decision:'작업자 1명이 허가 구역 R203 밖으로 이동했습니다. 위치를 확인하고 허가 범위를 검토하세요.',alarm:'작업자 1명 / 허가 구역 이탈'},
  normal:{count:'00',type:'정상',gas:'7 <small>ppm</small>',gasState:'정상 범위',zone:'R203',zoneState:'허가 구역 내',time:'0 <small>min</small>',timeState:'허가 시간 내',action:'작업 계속',decision:'예시 데이터 기준으로 시간·위치·가스 조건이 모두 허가 범위 내에 있습니다.',alarm:'모든 허가 조건 정상'}
};
let scenario = 'complex';
let selected = 'pipe_rack';
const meshes=[], originals=new Map();
let model, mode='solid';
const gltfLoader=new GLTFLoader();
gltfLoader.setMeshoptDecoder(MeshoptDecoder);
const ktx2=new KTX2Loader().setTranscoderPath('https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/basis/');
ktx2.detectSupport(renderer);gltfLoader.setKTX2Loader(ktx2);
gltfLoader.load('./refinery-unit.glb',result=>{
  model=result.scene;
  model.traverse(object=>{
    if(!object.isMesh)return;
    // darken GLB materials to match plant3d dark tone
    if(object.material){
      const mats=Array.isArray(object.material)?object.material:[object.material];
      const cloned=mats.map(m=>{
        const c=m.clone();
        if(c.color)c.color.multiplyScalar(0.52);
        if(c.emissive)c.emissive.multiplyScalar(0.35);
        return c;
      });
      object.material=Array.isArray(object.material)?cloned:cloned[0];
    }
    let owner=object;
    while(owner&&!parts[owner.name])owner=owner.parent;
    object.userData.part=owner?.name||object.name;
    meshes.push(object);originals.set(object,object.material);
  });
  scene.add(model);
  $('#loading').classList.add('hidden');
  render();
},undefined,error=>{
  console.error('3D model loading failed',error);
  $('#loading').textContent='3D 모델을 불러오지 못했습니다. 새로고침해 주세요.';
});
let azimuth=.52,elevation=.46,distance=83,start,lastFrame=0,inView=true;
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
const raycaster=new THREE.Raycaster(),pointer=new THREE.Vector2();
function resize(){const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
function render(time=0){
  requestAnimationFrame(render);
  if(!model||!inView||time-lastFrame<24)return;
  lastFrame=time;
  if(!start&&!reducedMotion)azimuth+=.00008;
  camera.position.set(Math.sin(azimuth)*Math.cos(elevation)*distance,17+Math.sin(elevation)*distance,Math.cos(azimuth)*Math.cos(elevation)*distance);
  camera.lookAt(0,17,0);
  pins.children.forEach((pin,index)=>{if(pin.geometry.type==='TorusGeometry')pin.scale.setScalar(1+Math.sin(time*.002+index)*.08);});
  renderer.render(scene,camera);
}
function select(part){
  if(!parts[part])return;
  selected=part;
  const value=parts[part];
  $('#asset-code').textContent=value.code;
  $('#asset-category').textContent=value.category;
  $('#asset-name').textContent=value.name;
  $('#asset-subtitle').textContent=value.subtitle;
  $('#inspector-zone').textContent=value.zone;
}
function setScenario(next){
  scenario=next;
  const value=scenarios[next];
  document.querySelectorAll('.scenario').forEach(button=>button.classList.toggle('active',button.dataset.scenario===next));
  $('#mismatch-count').textContent=value.count;$('#mismatch-type').textContent=value.type;
  $('#strip-gas').innerHTML=value.gas;$('#strip-gas-state').textContent=value.gasState;
  $('#strip-zone').textContent=value.zone;$('#strip-zone-state').textContent=value.zoneState;
  $('#strip-time').innerHTML=value.time;$('#strip-time-state').textContent=value.timeState;
  $('#strip-action').textContent=value.action;$('#decision-copy').textContent=value.decision;
  $('#inspector-gas').textContent=next==='location'||next==='normal'?'7 ppm':'17 ppm';
  const alarm=$('#alarm-tag');
  alarm.classList.toggle('normal',next==='normal');
  alarm.querySelector('b').textContent=next==='normal'?'R203 · ALL CLEAR':next==='location'?'R202 · ZONE ALERT':'R203 · GAS DETECTION';
  alarm.querySelector('small').textContent=value.alarm;
  pins.visible=next!=='normal'&&mode!=='wire';
  document.querySelectorAll('.data-strip em').forEach(item=>{item.style.color=item.textContent.includes('정상')||item.textContent.includes('허가 구역 내')||item.textContent.includes('허가 시간 내')?'#81d8b8':'';});
}
function setMode(next){
  mode=next;
  document.querySelectorAll('.mode').forEach(button=>{const active=button.dataset.mode===next;button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));});
  meshes.forEach(mesh=>{
    const original=originals.get(mesh);
    if(next==='solid'){mesh.material=original;return;}
    const copy=original.clone();
    if(next==='wire'){copy.wireframe=true;copy.color.set('#9fe4ed');copy.transparent=true;copy.opacity=.78;}
    if(next==='risk'){copy.color.set('#6b91a0');copy.emissive?.set('#133f4d');copy.transparent=true;copy.opacity=.83;}
    mesh.material=copy;
  });
  pins.visible=next!=='wire'&&scenario!=='normal';
}
canvas.addEventListener('pointerdown',event=>{start={x:event.clientX,y:event.clientY,azimuth,elevation};canvas.setPointerCapture(event.pointerId);});
canvas.addEventListener('pointermove',event=>{if(!start)return;azimuth=start.azimuth-(event.clientX-start.x)*.005;elevation=THREE.MathUtils.clamp(start.elevation+(event.clientY-start.y)*.003,.08,1.2);});
canvas.addEventListener('pointerup',event=>{
  if(!start)return;const moved=Math.hypot(event.clientX-start.x,event.clientY-start.y);start=null;
  if(moved>5)return;
  const rect=canvas.getBoundingClientRect();pointer.set((event.clientX-rect.left)/rect.width*2-1,-(event.clientY-rect.top)/rect.height*2+1);
  raycaster.setFromCamera(pointer,camera);
  const hit=raycaster.intersectObjects(meshes,false)[0];
  if(hit)select(hit.object.userData.part);
});
canvas.addEventListener('wheel',event=>{event.preventDefault();distance=THREE.MathUtils.clamp(distance+event.deltaY*.065,52,145);},{passive:false});
document.querySelectorAll('.scenario').forEach(button=>button.addEventListener('click',()=>setScenario(button.dataset.scenario)));
document.querySelectorAll('.mode').forEach(button=>button.addEventListener('click',()=>setMode(button.dataset.mode)));
document.querySelectorAll('[data-asset]').forEach(button=>button.addEventListener('click',()=>select(button.dataset.asset)));
$('#reset').addEventListener('click',()=>{azimuth=.52;elevation=.46;distance=83;});
new ResizeObserver(resize).observe(canvas);
new IntersectionObserver(entries=>{inView=entries[0].isIntersecting;}).observe(canvas);
resize();setScenario('complex');select('pipe_rack');

