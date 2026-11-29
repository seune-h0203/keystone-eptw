import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const canvas = document.querySelector('#heroTwin');
const hero = document.querySelector('.hero');
if (canvas && hero) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#091b29');
  scene.fog = new THREE.FogExp2('#091b29', 0.009);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 300);
  const renderer = new THREE.WebGLRenderer({canvas, antialias:true, powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.6));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.5;
  scene.add(new THREE.HemisphereLight('#d2e9fa', '#18374d', 3));
  const sun = new THREE.DirectionalLight('#fff1d8', 4);
  sun.position.set(-25, 70, 30); scene.add(sun);
  const rim = new THREE.DirectionalLight('#72d8ea', 2);
  rim.position.set(30, 35, -25); scene.add(rim);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(180,180),new THREE.MeshStandardMaterial({color:'#112b3b',roughness:1}));
  ground.rotation.x = -Math.PI/2; ground.position.y = -.35; scene.add(ground);
  const grid = new THREE.GridHelper(140,28,'#3d7a8f','#254559');
  grid.position.y = -.32; grid.material.transparent = true; grid.material.opacity = .24; scene.add(grid);
  const labels = {
    column_a:['T-201 · 주 증류탑','온도 정상 · 작업 허가 연결'],
    column_b:['T-202 · 보조 증류탑','압력 정상 · 작업 허가 연결'],
    pipe_rack:['P-301 · 배관 랙','구역 이탈 감지'],
    rack_pipes:['P-301 · 배관 라인','가스 센서 17 ppm · 기준 초과'],
    heat_exchangers:['E-401 · 열교환기','점검 중 · PTW-0001'],
    pumps:['P-101 · 펌프 구역','설비 상태 정상'],
    air_coolers:['A-501 · 공랭 설비','설비 상태 정상'],
    flare_stack:['F-601 · 플레어 스택','화염 감시 정상']
  };
  const meshes = [];
  const originals = new Map();
  let model;
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const ktx2 = new KTX2Loader().setTranscoderPath('https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/basis/');
  ktx2.detectSupport(renderer);
  loader.setKTX2Loader(ktx2);
  loader.load('./refinery-unit.glb', gltf => {
    model = gltf.scene;
    model.traverse(part => {
      if (!part.isMesh) return;
      let owner = part;
      while (owner && !labels[owner.name]) owner = owner.parent;
      part.userData.part = owner?.name || part.name;
      meshes.push(part);
      originals.set(part, part.material);
    });
    scene.add(model);
    hero.classList.add('webgl-ready');
    render();
  }, undefined, error => { console.error('Refinery model failed to load',error); hero.classList.add('webgl-failed'); });
  let azimuth = .55, elevation = .38, distance = 98, start, inView = true, lastFrame = 0;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2();
  function resize() {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width,height,false); camera.aspect = width/height; camera.updateProjectionMatrix();
  }
  function render(time=0) {
    requestAnimationFrame(render);
    if (!model || !inView || time-lastFrame<25) return;
    lastFrame=time;
    if (!start && !reducedMotion) azimuth += .00013;
    camera.position.set(Math.sin(azimuth)*Math.cos(elevation)*distance,18+Math.sin(elevation)*distance,Math.cos(azimuth)*Math.cos(elevation)*distance);
    camera.lookAt(0,18,0); renderer.render(scene,camera);
  }
  function setMode(mode) {
    document.querySelectorAll('[data-hero-mode]').forEach(button => {
      const active = button.dataset.heroMode === mode;
      button.classList.toggle('selected',active); button.setAttribute('aria-pressed',String(active));
    });
    meshes.forEach(mesh => {
      const original=originals.get(mesh);
      if (mode==='solid') {mesh.material=original;return;}
      const copy=original.clone();
      if (mode==='wire') {copy.wireframe=true;copy.color.set('#9fe4ee');copy.transparent=true;copy.opacity=.75;}
      if (mode==='sensors') {copy.color.set('#3b6977');copy.emissive?.set('#123746');copy.transparent=true;copy.opacity=.78;}
      mesh.material=copy;
    });
  }
  function select(event) {
    const bounds=canvas.getBoundingClientRect();
    pointer.set((event.clientX-bounds.left)/bounds.width*2-1,-(event.clientY-bounds.top)/bounds.height*2+1);
    raycaster.setFromCamera(pointer,camera);
    const hit=raycaster.intersectObjects(meshes,false)[0];
    if (!hit) return;
    const part=hit.object.userData.part;
    const [label,state]=labels[part]||[part.replaceAll('_',' ').toUpperCase(),'가상 설비 모델'];
    document.querySelector('#hero-asset-label').textContent=label;
    document.querySelector('#hero-asset-state').textContent=state;
  }
  canvas.addEventListener('pointerdown',event => {start={x:event.clientX,y:event.clientY,azimuth,elevation};canvas.setPointerCapture(event.pointerId);});
  canvas.addEventListener('pointermove',event => {
    if (!start) return;
    azimuth=start.azimuth-(event.clientX-start.x)*.005;
    elevation=THREE.MathUtils.clamp(start.elevation+(event.clientY-start.y)*.003,.08,1.15);
  });
  canvas.addEventListener('pointerup',event => {
    if (!start) return;
    const moved=Math.hypot(event.clientX-start.x,event.clientY-start.y);start=null;
    if (moved<5) select(event);
  });
  canvas.addEventListener('wheel',event => {event.preventDefault();distance=THREE.MathUtils.clamp(distance+event.deltaY*.07,64,155);},{passive:false});
  document.querySelectorAll('[data-hero-mode]').forEach(button => button.addEventListener('click',()=>setMode(button.dataset.heroMode)));
  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(entries=>{inView=entries[0].isIntersecting;}).observe(hero);
  resize();
}

