(() => {
  'use strict';
  const canvas = $('#twinCanvas');
  const context = canvas.getContext('2d');
  const building = $('#twinBuilding');
  const floor = $('#twinFloor');
  const trim = (x, lower, upper) => Math.max(lower, Math.min(upper, x));
  const meters = pixels => pixels / 22;
  const center = [meters(410), meters(220)];
  const modes = {
    orbit: '드래그로 회전 · 스크롤로 확대/축소',
    plan: '드래그로 이동 · 스크롤로 확대/축소',
    walk: '화살표로 이동 · 드래그로 시야 회전'
  };
  const colors = {active:'#4cc6af', warn:'#f4ba77', crit:'#fa7c90', idle:'#81a9d4'};
  let mode = 'orbit';
  let selection = null;
  let hitAreas = [];
  let pointer;
  const camera = {};
  function resetCamera() {
    Object.assign(camera, {yaw:-0.33, pitch:0.86, zoom:1, panX:0, panY:0, walkX:meters(410), walkY:meters(415), heading:Math.PI, walkTilt:0});
  }
  resetCamera();
  building.innerHTML = Object.keys(BUILDINGS).map(name => '<option>'+name+'동</option>').join('');
  function pickBuilding(name, preferred) {
    building.value = name + '동';
    floor.innerHTML = BUILDINGS[name].map(code => '<option value="'+code+'">'+code.split('-')[1]+'</option>').join('');
    floor.value = preferred || (name === 'A' ? 'A-2F' : BUILDINGS[name][0]);
    pickFloor();
  }
  function pickFloor() {
    selection = null;
    resetCamera();
    renderDetails();
    draw();
  }
  function rooms() {
    return FLOORS[floor.value].zones.map(room => ({
      ...room, x:meters(room.x), y:meters(room.y), w:meters(room.w), h:meters(room.h)
    }));
  }
  function roomState(code) {
    return zoneStatus[code] || 'idle';
  }
  function pickRoom(code) {
    selection = code;
    renderDetails();
    draw();
  }
  function renderDetails() {
    const labels = {active:'작업 중', warn:'주의', crit:'위험', idle:'비활성'};
    $('#twinZones').innerHTML = rooms().map(room =>
      '<button data-zone="'+room.code+'" aria-pressed="'+(selection===room.code)+'"><span><b>'+room.name+'</b> '+room.sub+'</span><span style="color:'+colors[roomState(room.code)]+'">'+labels[roomState(room.code)]+'</span></button>'
    ).join('');
    const room = rooms().find(room => room.code === selection);
    if (!room) {
      $('#twinSelection').textContent = '도면이나 목록에서 구역을 선택하세요.';
      return;
    }
    const permit = PERMITS.find(permit => permit.zone === room.code);
    $('#twinSelection').innerHTML = '<strong>'+room.code+'</strong><span>'+room.w.toFixed(2)+' × '+room.h.toFixed(2)+' m · '+(room.w*room.h).toFixed(1)+' m²</span>'+
      (permit ? '<button class="sub-action" id="twinPermit">'+permit.no+' 허가서</button>' : '<span>등록된 작업허가 없음</span>');
    if (permit) $('#twinPermit').addEventListener('click', () => openPermit(permit.id));
  }
  $('#twinZones').addEventListener('click', e => {
    const button = e.target.closest('[data-zone]');
    if (button) pickRoom(button.dataset.zone);
  });

  function box(faces, x, y, z, width, depth, height, color, layer) {
    const base = [[x,y,z],[x+width,y,z],[x+width,y+depth,z],[x,y+depth,z]];
    const top = base.map(([px,py]) => [px,py,z+height]);
    for (let i = 0; i < 4; i++) {
      const j = (i+1)%4;
      faces.push({points:[base[i],base[j],top[j],top[i]],color,shade:i%2 ? .71 : .52,layer});
    }
    faces.push({points:top,color,shade:1,layer});
  }
  function cylinder(faces, x, y, radius, height, color) {
    const ring = Array.from({length:20}, (_, i) => [
      x+radius*Math.cos(i*Math.PI/10), y+radius*Math.sin(i*Math.PI/10), 0.18
    ]);
    const top = ring.map(([px,py,z]) => [px,py,z+height]);
    ring.forEach((point, i) => {
      const j = (i+1)%ring.length;
      faces.push({points:[point,ring[j],top[j],top[i]],color,shade:.48+.37*Math.sin(i*Math.PI/16),layer:'EQUIPMENT'});
    });
    for (let i=1; i<top.length-1; i++) {
      faces.push({points:[top[0],top[i],top[i+1]],color,shade:1,layer:'EQUIPMENT',noEdge:true});
    }
    const cap = top.map(([px,py,z]) => [x+(px-x)*.66,y+(py-y)*.66,z+.13]);
    for (let i=0; i<cap.length; i++) {
      const j=(i+1)%cap.length;
      faces.push({points:[top[i],top[j],cap[j],cap[i]],color,shade:.82,layer:'EQUIPMENT'});
    }
  }
  function elements(room, index, includeEquipment) {
    const {x,y,w,h,code} = room;
    const tone = colors[roomState(code)];
    const wall=.18, height=2.05;
    const walls = [
      [x,y,.18,w,wall,height,tone,'WALL'],
      [x,y+wall,.18,wall,h-wall,height,tone,'WALL'],
      [x+w-wall,y+wall,.18,wall,h-wall,height,tone,'WALL'],
      [x,y+h-wall,.18,w*.24,wall,1.05,tone,'WALL'],
      [x+w*.52,y+h-wall,.18,w*.48,wall,1.05,tone,'WALL']
    ];
    const tanks = includeEquipment ? [
      [x+w*.61,y+h*.43,Math.min(w,h)*.13,3.2+index*.38,'#6288a4'],
      [x+w*.31,y+h*.36,Math.min(w,h)*.085,1.55,'#7899af'],
      [x+w*.79,y+h*.68,Math.min(w,h)*.065,4.35-index*.18,'#4e718d']
    ] : [];
    const equipment = includeEquipment ? [
      [x+w*.51,y+h*.68,.18,w*.34,h*.10,1.05,'#8c8065','EQUIPMENT'],
      [x+w*.18,y+h*.60,2.12,w*.52,.18,.19,'#8aafc2','EQUIPMENT'],
      [x+w*.18,y+h*.29,2.12,.18,h*.32,.19,'#8aafc2','EQUIPMENT'],
      [x+w*.16,y+h*.25,.18,.18,.18,2.35,'#5e7f94','EQUIPMENT'],
      [x+w*.43,y+h*.25,.18,.18,.18,2.35,'#5e7f94','EQUIPMENT'],
      [x+w*.16,y+h*.25,2.38,w*.27,.18,.16,'#d19b61','EQUIPMENT'],
      [x+w*.13,y+h*.74,.18,w*.28,h*.08,.62,'#66798a','EQUIPMENT'],
      [x+w*.72,y+h*.19,.18,w*.11,h*.20,1.45,'#6f8798','EQUIPMENT']
    ] : [];
    return {walls,tanks,equipment};
  }
  function scene(includeEquipment) {
    const faces = [];
    box(faces,meters(35),meters(66),-.4,meters(750),meters(321),.43,'#203951','SLAB');
    rooms().forEach((room, index) => {
      const {x,y,w,h,code} = room;
      const {walls,tanks,equipment}=elements(room,index,includeEquipment);
      box(faces,x,y,.035,w,h,.14,code===selection ? '#507697' : '#2b4b64','FLOOR');
      [...walls,...equipment].forEach(shape => box(faces,...shape));
      tanks.forEach(shape => cylinder(faces,...shape));
    });
    return faces;
  }
  function outline(x,y,w,h) {
    return [[x,y,0],[x+w,y,0],[x+w,y+h,0],[x,y+h,0]];
  }
  function projectedPoint(point, width, height, zoom = camera.zoom) {
    const [x,y,z] = point;
    if (mode === 'plan') {
      const scale = Math.min(width/46,height/25)*zoom;
      return {x:width/2+(x-center[0])*scale+camera.panX,y:height/2+(y-center[1])*scale+camera.panY,depth:0};
    }
    const walk = mode === 'walk';
    const dx=x-(walk ? camera.walkX : center[0]);
    const dy=y-(walk ? camera.walkY : center[1]);
    const dz=z-(walk ? 1.65 : 1.1);
    const yaw=walk ? camera.heading : camera.yaw;
    const pitch=walk ? camera.walkTilt : camera.pitch;
    const lateral=dx*Math.cos(yaw)-dy*Math.sin(yaw);
    const distance=dx*Math.sin(yaw)+dy*Math.cos(yaw);
    const depth=(walk?0:55)+distance*Math.cos(pitch)-dz*Math.sin(pitch);
    const vertical=distance*Math.sin(pitch)+dz*Math.cos(pitch);
    const scale=(walk ? height*.76 : Math.min(width*1.48,height*2.6))*zoom/Math.max(depth,.2);
    return {x:width/2+lateral*scale,y:height*(walk?.52:.51)-vertical*scale,depth};
  }
  function polygon(points, fill, stroke) {
    context.beginPath();
    points.forEach((point,i) => i ? context.lineTo(point.x,point.y) : context.moveTo(point.x,point.y));
    context.closePath();
    if (fill) {context.fillStyle=fill;context.fill();}
    if (stroke) {context.strokeStyle=stroke;context.stroke();}
  }
  function line(a,b,color) {
    context.beginPath();
    context.moveTo(a.x,a.y);
    context.lineTo(b.x,b.y);
    context.strokeStyle=color;
    context.stroke();
  }
  function textAt(text, point, color, size=13) {
    context.textAlign='center';
    context.font='600 '+size+'px system-ui';
    context.fillStyle=color;
    context.fillText(text,point.x,point.y);
  }
  function drawPlan(project) {
    rooms().forEach((room,index) => {
      const {x,y,w,h,code} = room;
      const tone = colors[roomState(code)];
      const corners = outline(x,y,w,h).map(project);
      polygon(corners, code===selection ? '#203a55' : '#12243a', tone);
      hitAreas.push({code,polygon:corners});
      textAt(room.name,project([x+w/2,y+h*.21,0]),'#e1edff',15);
      const {walls,tanks,equipment} = elements(room,index,$('#twinEquipment').checked);
      walls.forEach(([x,y,z,w,h]) => polygon(outline(x,y,w,h).map(project),tone,null));
      equipment.forEach(([x,y,z,w,h]) => polygon(outline(x,y,w,h).map(project),'#28435b','#6b95ba'));
      tanks.forEach(([x,y,radius]) => {
        const pos=project([x,y,0]);
        context.beginPath();
        context.arc(pos.x,pos.y,project([x+radius,y,0]).x-pos.x,0,Math.PI*2);
        context.strokeStyle='#6b95ba';
        context.stroke();
      });
      if (!$('#twinDimensions').checked) return;
      const dim='#9fb9d7';
      const a=project([x,y-.75,0]), b=project([x+w,y-.75,0]);
      line(a,b,dim);
      [a,b].forEach(point => line({x:point.x-3,y:point.y+3},{x:point.x+3,y:point.y-3},dim));
      textAt(w.toFixed(2)+' m',{x:(a.x+b.x)/2,y:a.y-5},dim,11);
      textAt(h.toFixed(2)+' m',project([x+w/2,y+h*.87,0]),dim,11);
    });
  }
  function draw() {
    if (!floor.value || !canvas.clientWidth) return;
    const width=canvas.clientWidth, height=canvas.clientHeight;
    const ratio=Math.min(window.devicePixelRatio || 1,2);
    canvas.width=Math.round(width*ratio);
    canvas.height=Math.round(height*ratio);
    context.setTransform(ratio,0,0,ratio,0,0);
    const project = point => projectedPoint(point,width,height);
    const gradient=context.createLinearGradient(0,0,width,height);
    gradient.addColorStop(0,'#07121e');
    gradient.addColorStop(.56,'#0d2233');
    gradient.addColorStop(1,'#08131e');
    context.fillStyle=gradient;
    context.fillRect(0,0,width,height);
    const atmosphere=context.createRadialGradient(width*.58,height*.39,10,width*.58,height*.39,width*.72);
    atmosphere.addColorStop(0,'#2a617040');
    atmosphere.addColorStop(.48,'#173c5030');
    atmosphere.addColorStop(1,'#07111c00');
    context.fillStyle=atmosphere;
    context.fillRect(0,0,width,height);
    for (let n=-24; n<=64; n+=2) {
      [[[-24,n,-.5],[65,n,-.5]],[[n,-24,-.5],[n,65,-.5]]].forEach(segment => {
        const [a,b]=segment.map(project);
        if (a.depth>.25 && b.depth>.25 || mode==='plan') line(a,b,'#213b557d');
      });
    }
    hitAreas=[];
    if (mode==='plan') drawPlan(project);
    else {
      const faces=scene($('#twinEquipment').checked).map(face => {
        const points=face.points.map(project);
        return {...face,points,depth:points.reduce((sum,p)=>sum+p.depth,0)/points.length};
      }).filter(face => face.points.every(point => point.depth>.3)).sort((a,b) => {
        const rank = face => face.layer==='SLAB' ? 0 : face.layer==='FLOOR' ? 1 : 2;
        return rank(a)-rank(b) || b.depth-a.depth;
      });
      faces.forEach(face => {
        const rgb=face.color.slice(1).match(/../g).map(channel=>Math.round(parseInt(channel,16)*face.shade));
        polygon(face.points,'rgb('+rgb.join(',')+')',face.noEdge ? null : '#a1c3df42');
      });
      rooms().forEach(room => {
        const {x,y,w,h,code}=room;
        hitAreas.push({code,polygon:[[x,y,.18],[x+w,y,.18],[x+w,y+h,.18],[x,y+h,.18]].map(project)});
        const marker=project([x+w*.50,y+h*.73,2.7]);
        if (marker.depth>1) {
          const fill=code===selection ? '#a7cbf6' : '#102841';
          context.fillStyle=fill;
          context.fillRect(marker.x-27,marker.y-15,54,20);
          textAt(room.name,marker,code===selection ? '#102034' : '#f1f7ff',12);
        }
      });
    }
    if ($('#twinWorkers').checked) {
      Object.values(state.workerPos).filter(worker => worker.zone.startsWith(floor.value+'-')).forEach(worker => {
        const pos=project([meters(worker.x),meters(worker.y),mode==='plan'?0:1.65]);
        if (mode!=='plan' && pos.depth<.5) return;
        context.beginPath();
        context.arc(pos.x,pos.y,5.5,0,Math.PI*2);
        context.fillStyle=worker.deviated?'#ff7486':'#a6caff';
        context.fill();
        context.strokeStyle='#15223d';
        context.stroke();
        textAt(worker.name,{x:pos.x,y:pos.y-10},'#e7efff',11);
      });
    }
  }
  function inside(x,y,points) {
    let within=false;
    for (let i=0,j=points.length-1; i<points.length; j=i++) {
      const a=points[i], b=points[j];
      if ((a.y>y)!==(b.y>y) && x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x) within=!within;
    }
    return within;
  }
  function changeZoom(factor) {
    camera.zoom=trim(camera.zoom*factor,.52,2.75);
    draw();
  }
  function walk(direction) {
    const distance=direction==='forward' ? .9 : direction==='back' ? -.9 : 0;
    camera.heading += direction==='left' ? .18 : direction==='right' ? -.18 : 0;
    camera.walkX=trim(camera.walkX+Math.sin(camera.heading)*distance,meters(36),meters(784));
    camera.walkY=trim(camera.walkY+Math.cos(camera.heading)*distance,meters(66),meters(415));
    draw();
  }
  building.addEventListener('change', () => pickBuilding(building.value[0]));
  floor.addEventListener('change', pickFloor);
  $$('.twin-tabs button').forEach(button => button.addEventListener('click', () => {
    mode=button.dataset.mode;
    $$('.twin-tabs button').forEach(tab => tab.setAttribute('aria-pressed',tab===button));
    $('#walkControls').hidden=mode!=='walk';
    $('#twinHelp').textContent=modes[mode];
    canvas.setAttribute('aria-label',modes[mode]);
    resetCamera();
    draw();
  }));
  ['twinEquipment','twinWorkers','twinDimensions'].forEach(id => $('#'+id).addEventListener('change',draw));
  $('#twinZoomIn').addEventListener('click',() => changeZoom(1.15));
  $('#twinZoomOut').addEventListener('click',() => changeZoom(1/1.15));
  $('#twinReset').addEventListener('click',() => {resetCamera();draw();});
  $$('.walk-controls button').forEach(button => button.addEventListener('click',() => walk(button.dataset.walk)));
  canvas.addEventListener('wheel', e => {e.preventDefault();changeZoom(e.deltaY<0?1.09:1/1.09);},{passive:false});
  canvas.addEventListener('pointerdown',e => {
    if (e.button!==0) return;
    pointer={id:e.pointerId,x:e.clientX,y:e.clientY,total:0};
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', e => {
    if (!pointer || pointer.id!==e.pointerId) return;
    const dx=e.clientX-pointer.x, dy=e.clientY-pointer.y;
    pointer.x=e.clientX;
    pointer.y=e.clientY;
    pointer.total+=Math.hypot(dx,dy);
    if (mode==='orbit') {
      camera.yaw+=dx*.009;
      camera.pitch=trim(camera.pitch+dy*.007,.25,1.47);
    } else if (mode==='plan') {
      camera.panX+=dx;
      camera.panY+=dy;
    } else {
      camera.heading+=dx*.008;
      camera.walkTilt=trim(camera.walkTilt+dy*.006,-.5,.5);
    }
    draw();
  });
  canvas.addEventListener('pointerup',e => {
    if (pointer?.total<6) {
      const rect=canvas.getBoundingClientRect();
      const hit=hitAreas.find(area=>inside(e.clientX-rect.left,e.clientY-rect.top,area.polygon));
      if (hit) pickRoom(hit.code);
    }
    pointer=null;
  });
  canvas.addEventListener('pointercancel',() => {pointer=null;});
  canvas.addEventListener('keydown',e => {
    const keys={ArrowLeft:'left',ArrowRight:'right',ArrowUp:'forward',ArrowDown:'back'};
    if (e.key==='+' || e.key==='=') changeZoom(1.12);
    else if (e.key==='-') changeZoom(1/1.12);
    else if (keys[e.key]) {
      if (mode==='walk') walk(keys[e.key]);
      else if (mode==='orbit') {
        camera.yaw+=e.key==='ArrowLeft'?-.13:e.key==='ArrowRight'?.13:0;
        camera.pitch=trim(camera.pitch+(e.key==='ArrowUp'?-.12:e.key==='ArrowDown'?.12:0),.25,1.47);
        draw();
      } else {
        camera.panX+=e.key==='ArrowLeft'?-16:e.key==='ArrowRight'?16:0;
        camera.panY+=e.key==='ArrowUp'?-16:e.key==='ArrowDown'?16:0;
        draw();
      }
    } else return;
    e.preventDefault();
  });

  function downloadDxf(model) {
    const dxf=[];
    const add = (...groups) => dxf.push(...groups);
    const layers={SLAB:8,FLOOR:4,WALL:7,EQUIPMENT:5,ANNOTATION:2,DIMENSIONS:3};
    const mm = v => Math.round(v*1000);
    const vertex = ([x,y,z],i) => [10+i,mm(x),20+i,mm(-y),30+i,mm(z)];
    add(0,'SECTION',2,'HEADER',9,'$ACADVER',1,'AC1015',9,'$INSUNITS',70,4,0,'ENDSEC');
    add(0,'SECTION',2,'TABLES',0,'TABLE',2,'LAYER',70,Object.keys(layers).length);
    Object.entries(layers).forEach(([name,color])=>add(0,'LAYER',100,'AcDbSymbolTableRecord',100,'AcDbLayerTableRecord',2,name,70,0,62,color,6,'CONTINUOUS'));
    add(0,'ENDTAB',0,'ENDSEC',0,'SECTION',2,'ENTITIES');
    const addLine=(a,b,layer)=>add(0,'LINE',100,'AcDbEntity',8,layer,100,'AcDbLine',...vertex(a,0),...vertex(b,1));
    const label=(value,point,size,layer)=>add(0,'TEXT',100,'AcDbEntity',8,layer,100,'AcDbText',...vertex(point,0),40,size,1,value);
    if (model) {
      scene($('#twinEquipment').checked).forEach(face => {
        add(0,'3DFACE',100,'AcDbEntity',8,face.layer,100,'AcDbFace');
        [0,1,2,3].forEach(i=>add(...vertex(face.points[Math.min(i,face.points.length-1)],i)));
      });
    }
    rooms().forEach((room,index) => {
      const {x,y,w,h,name}=room;
      if (!model) {
        const {walls,tanks,equipment}=elements(room,index,$('#twinEquipment').checked);
        [...walls,...equipment].forEach(([x,y,z,w,h,height,color,layer]) => {
          const points=outline(x,y,w,h);
          points.forEach((point,i)=>addLine(point,points[(i+1)%points.length],layer));
        });
        tanks.forEach(([x,y,radius]) => add(
          0,'CIRCLE',100,'AcDbEntity',8,'EQUIPMENT',100,'AcDbCircle',
          ...vertex([x,y,0],0),40,mm(radius)
        ));
        if ($('#twinDimensions').checked) {
          addLine([x,y-.65,0],[x+w,y-.65,0],'DIMENSIONS');
          addLine([x-.65,y,0],[x-.65,y+h,0],'DIMENSIONS');
          label(mm(w)+' mm',[x+w*.32,y-.8,0],280,'DIMENSIONS');
          label(mm(h)+' mm',[x+.25,y+h*.90,0],280,'DIMENSIONS');
        }
      }
      label(name,[x+w*.28,y+h*.17,model?.2:0],430,'ANNOTATION');
    });
    add(0,'ENDSEC',0,'EOF','');
    const url=URL.createObjectURL(new Blob([dxf.join('\r\n')],{type:'application/dxf'}));
    const anchor=document.createElement('a');
    anchor.href=url;
    anchor.download='Sentinel-'+floor.value+(model?'-3D':'-2D')+'.dxf';
    anchor.click();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
  }
  $('#exportPlan').addEventListener('click',() => downloadDxf(false));
  $('#exportModel').addEventListener('click',() => downloadDxf(true));
  window.openTwinFromMap = () => {
    pickBuilding(state.building,state.floor);
    showView('twin');
  };
  window.addEventListener('sentinel:view', e => {if (e.detail==='twin') {renderDetails();requestAnimationFrame(draw);}});
  window.addEventListener('sentinel:update', () => {if ($('#view-twin').classList.contains('on')) {renderDetails();draw();}});
  new ResizeObserver(draw).observe(canvas.parentElement);
  pickBuilding('A','A-2F');
})();
