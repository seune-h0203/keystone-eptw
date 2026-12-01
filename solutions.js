(() => {
  'use strict';
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const tabs = $('#solutionTabs');
  const detail = $('#solutionDetail');
  const modules = {
    twin:['디지털 트윈','층별 3D 공간과 작업허가 상태를 한 화면에서 확인합니다.'],
    integrations:['시스템 통합','센서·CCTV·비콘·출입장치 등 현장 소스별 데이터 수신 상태를 확인합니다.'],
    safety:['스마트 안전관리','작업 전 점검과 작업자 체크인을 기록하고 위험 신고를 접수합니다.']
  };
  const sources = [
    ['CCTV','CAM-A203','카메라'],['BLE','BEACON-A2','작업자 위치'],['LIDAR','LIDAR-G01','외곽 감시'],
    ['FIRE','FIRE-A203','화재 수신반'],['BMS','BMS-A02','설비 온도'],['SCADA','PLC-R203','가스 농도'],
    ['GATE','GATE-01','출입 기록'],['GPS','GPS-014','차량 위치'],['XRAY','SENTIO-01','스캔 결과']
  ].map(([system,id,name]) => ({system,id,name,online:true,received:null}));
  const checks = ['LOTO 잠금·표지 확인','보호구 착용 확인','작업 구역과 대피로 확인'];
  const requestedModule = new URLSearchParams(location.search).get('module');
  const firstModule = Object.hasOwn(modules, requestedModule) ? requestedModule : 'twin';
  const model = {page:firstModule, alarm:null, scan:'clean', scanResult:null, scanReviewed:false,
    tracking:0, trackingLog:[], worker:'w1', checkin:false, checks:new Set(), issue:false,
    camera:'CAM-A203', videoMode:'normal'};
  const events = [];
  const checkpoints = [
    {label:'정문',x:61,y:195,speed:0},{label:'중앙 도로',x:140,y:155,speed:16},
    {label:'B동 물류 구역',x:261,y:86,speed:28},{label:'반출 게이트',x:381,y:132,speed:0}
  ];
  const left = body => '<div class="solution-surface">'+body+'</div>';
  const board = (main,side) => '<div class="solution-board">'+left(main)+left(side)+'</div>';
  const button = (action, label, style='sub-action') => '<button class="'+style+'" data-action="'+action+'">'+label+'</button>';
  const actions = (...buttons) => '<div class="solution-actions">'+buttons.join('')+'</div>';
  const viewCanvas = (label) => '<canvas id="solutionCanvas" width="440" height="245" role="img" aria-label="'+label+'"></canvas>';
  const report = (action, message) => {
    events.unshift({time:new Date(),action,message});
    if (events.length>30) events.length=30;
  };
  const sourcePing = (system) => {
    const source = sources.find(item => item.system===system);
    if (!source.online) {
      report(system,'오프라인 · 수신 실패');
      return false;
    }
    source.received = new Date();
    report(system,'샘플 메시지 수신');
    return true;
  };
  const briefStatus = (message) => '<p class="solution-result" role="status">'+message+'</p>';
  const workerOptions = () => Object.entries(state.workerPos).map(([id,worker]) =>
    '<option value="'+id+'" '+(model.worker===id?'selected':'')+'>'+worker.name+'</option>'
  ).join('');
  const table = (headers, rows) => '<table><thead><tr>'+headers.map(item=>'<th>'+item+'</th>').join('')+
    '</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(item=>'<td>'+item+'</td>').join('')+'</tr>').join('')+'</tbody></table>';

  function body() {
    switch(model.page) {
      case 'twin':
        return board(
          '<iframe class="solution-plant-iframe" src="./plant3d/index.html" title="디지털 트윈 3D 모델 — 24개 저장탱크, 공정 트레인, 부두" loading="lazy"></iframe>',
          '<h4>Coastal Terminal v2</h4><p>저장탱크 24기, 공정 트레인 2기, 부두와 접안 선박까지 재구성된 실시간 3D 모델입니다. 3D, 2D 도면, 1인칭 뷰로 전환할 수 있고, 설비를 클릭해 세부 정보를 확인합니다.</p>'+
          actions(button('twin','전체 화면으로 열기','primary-action'),button('gas','가스 상승 시나리오'))
        );
      case 'imp': {
        const alarm=model.alarm;
        return board(
          viewCanvas('LiDAR 탐지 및 열화상 시뮬레이션')+
          actions(button('lidar','외곽 침입'),button('heat','온도 상승'),button('smoke','연기 감지')),
          '<h4>방재 경보</h4>'+briefStatus(alarm ? alarm.label+' · '+(alarm.ack?'확인 완료':'확인 대기') : '현재 경보 없음')+
          (alarm ? '<p>'+alarm.location+' · '+alarm.value+'</p>'+actions(button('confirmAlarm','경보 확인'),button('clearAlarm','초기화')) : '')+
          '<p>LiDAR-G01 · BMS-A02 · FIRE-A203</p>'
        );
      }
      case 'xray':
        return board(
          viewCanvas('X-ray 샘플 스캔')+
          '<label>샘플 <select id="scanChoice"><option value="clean">일반 수하물</option><option value="tool">금속 공구</option><option value="device">전자기기</option></select></label>'+
          actions(button('scan','샘플 판독 실행','primary-action')),
          '<h4>판독 결과</h4>'+briefStatus(model.scanResult ? model.scanResult+(model.scanReviewed?' · 검토 완료':'') : '샘플을 선택하고 판독을 실행하세요.')+
          (model.scanResult&&!model.scanReviewed ? actions(button('reviewScan','검토 완료')) : '')+
          '<p>샘플에 준비된 결과를 재생하는 화면입니다.</p>'
        );
      case 'workers': {
        const worker=state.workerPos[model.worker] || Object.values(state.workerPos)[0];
        return board(
          '<label>작업자 <select id="workerChoice">'+workerOptions()+'</select></label>'+
          table(['작업자','현재 구역'],Object.values(state.workerPos).map(item=>[item.name,item.zone])),
          '<h4>'+worker.name+'</h4>'+briefStatus(worker.zone)+
          actions(button('workerTwin','3D에서 위치 보기'),button('area','구역 이탈 실행'),button('count','인원 초과 실행'))+
          '<p>카메라 샘플과 함께 작업 상태를 확인할 수 있습니다.</p>'+actions(button('goVideo','영상 관제 열기'))
        );
      }
      case 'vehicles': {
        const at=checkpoints[Math.min(Math.max(model.tracking-1,0),checkpoints.length-1)];
        return board(viewCanvas('가상 차량 운행 경로')+
          actions(button('nextVehicle',model.tracking===0?'입차 기록':model.tracking<4?'다음 구간 이동':'출차 기록','primary-action'),button('resetVehicle','초기화')),
          '<h4>납품 차량 V-014</h4>'+briefStatus(model.tracking===0?'입차 대기':model.tracking>4?'출차 완료':at.label+' · '+at.speed+' km/h')+
          '<p>데모 제한 속도 20 km/h</p>'+
          (model.trackingLog.length ? table(['구간','속도','상태'],model.trackingLog.map(entry=>[entry.label,entry.speed,entry.status])) : '')+
          actions(button('exportVehicle','운행 기록 CSV'))
        );
      }
      case 'integrations': {
        const online = sources.filter(s=>s.online).length;
        const lastSync = sources.filter(s=>s.received).map(s=>s.received).sort((a,b)=>b-a)[0];
        return '<div class="sol-summary">'+
            '<div class="sol-sum"><b class="mono">'+online+' / '+sources.length+'</b><span>연결 소스</span></div>'+
            '<div class="sol-sum"><b class="ok">LIVE</b><span>수신 상태</span></div>'+
            '<div class="sol-sum"><b class="mono">'+events.length+'</b><span>수신 알림</span></div>'+
            '<div class="sol-sum"><b class="mono">'+(lastSync?hhmmss(lastSync):'—')+'</b><span>마지막 동기화</span></div>'+
          '</div>'+
          '<div class="sol-src-grid">'+sources.map(s=>
            '<div class="sol-src '+(s.online?'on':'off')+'">'+
              '<div class="sol-src-row"><span class="sol-src-sys mono">'+esc(s.system)+'</span>'+
              '<span class="sol-badge '+(s.online?'ok':'crit')+'"><i></i>'+(s.online?'온라인':'오프라인')+'</span></div>'+
              '<b class="sol-src-name">'+esc(s.name)+'</b>'+
              '<div class="sol-src-meta"><span class="mono">'+esc(s.id)+'</span><span>'+(s.received?hhmmss(s.received)+' 수신':'대기 중')+'</span></div>'+
            '</div>'
          ).join('')+'</div>'+
          actions(button('testSources','테스트 메시지 전송','primary-action'),button('exportEvents','수신 기록 CSV'))+
          (events.length ? '<div class="sol-log"><div class="sol-log-h">최근 수신 로그</div>'+events.slice(0,5).map(e=>'<div class="sol-log-row"><span class="mono sol-log-tm">'+hhmmss(e.time)+'</span><span class="sol-log-sys mono">'+esc(e.action)+'</span><span class="sol-log-msg">'+esc(e.message)+'</span></div>').join('')+'</div>' : '');
      }
      case 'safety': {
        const pct = Math.round(model.checks.size/checks.length*100);
        return '<div class="sol-safety">'+
            '<div class="sol-safety-main">'+
              '<div class="sol-prog"><div class="sol-prog-top"><span>작업 전 점검</span><b class="mono">'+model.checks.size+' / '+checks.length+'</b></div>'+
              '<div class="sol-prog-bar"><i style="width:'+pct+'%"></i></div></div>'+
              '<p class="sol-ptw mono">PTW-2026-0001 · A동 2층 R203</p>'+
              checks.map((item,index)=>'<label class="check-row"><input type="checkbox" data-check="'+index+'" '+(model.checks.has(index)?'checked':'')+'> '+esc(item)+'</label>').join('')+
              actions(button('checkIn',model.checkin?'체크아웃':'작업 체크인','primary-action'),button('issue',model.issue?'위험 신고 해제':'위험 신고'))+
            '</div>'+
            '<div class="sol-safety-side">'+
              '<div class="sol-stat '+(model.checkin?'ok':'')+'"><span>작업 상태</span><b>'+(model.checkin?'작업 중':'작업 미시작')+'</b></div>'+
              '<div class="sol-stat '+(model.issue?'crit':'ok')+'"><span>위험 신고</span><b>'+(model.issue?'접수됨':'없음')+'</b></div>'+
              '<div class="sol-stat"><span>점검 완료율</span><b class="mono">'+pct+'%</b></div>'+
              (model.safetyNotice?briefStatus(model.safetyNotice):'')+
              actions(button('permit','작업허가 보기'))+
            '</div>'+
          '</div>';
      }
      case 'video': {
        const descriptions={normal:'정상 작업',ppe:'보호구 미착용 표시',fall:'쓰러짐 표시',still:'움직임 없음 표시'};
        return board(
          viewCanvas('가상 CCTV 및 분석 오버레이')+
          '<label>카메라 <select id="cameraChoice"><option>CAM-A203</option><option>CAM-B102</option></select></label>'+
          actions(button('videoNormal','정상'),button('videoPpe','보호구'),button('videoFall','쓰러짐'),button('videoStill','움직임 없음')),
          '<h4>분석 결과</h4>'+briefStatus(descriptions[model.videoMode])+
          '<p>시연용 분석 박스와 자세선을 표시합니다.</p>'+
          (model.videoMode==='ppe' ? actions(button('ppe','PTW 이탈 상황 체험')) : '')+
          (model.videoMode==='fall' ? actions(button('fall','PTW 이탈 상황 체험')) : '')
        );
      }
    }
  }
  function render() {
    tabs.innerHTML=Object.entries(modules).map(([key,[name]]) =>
      '<button data-module="'+key+'" aria-pressed="'+(key===model.page)+'">'+name+'</button>'
    ).join('');
    const [name,description]=modules[model.page];
    detail.innerHTML='<h3>'+name+'</h3><p>'+description+'</p>'+body();
    if ($('#scanChoice')) $('#scanChoice').value=model.scan;
    if ($('#cameraChoice')) $('#cameraChoice').value=model.camera;
    if ($('#solutionCanvas')) drawCanvas();
  }
  tabs.addEventListener('click',e => {
    const tab=e.target.closest('[data-module]');
    if (!tab) return;
    model.page=tab.dataset.module;
    render();
    tabs.querySelector('[aria-pressed=true]').focus();
  });
  const csv = (name, headers, rows) => {
    const lines=[headers,...rows].map(row=>row.map(item=>'"'+String(item).replaceAll('"','""')+'"').join(','));
    const url=URL.createObjectURL(new Blob(['\ufeff'+lines.join('\r\n')],{type:'text/csv;charset=utf-8'}));
    const link=document.createElement('a');
    link.href=url;
    link.download=name;
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
  };
  function advanceVehicle() {
    if (model.tracking>=5 || !sourcePing(model.tracking===0||model.tracking===4?'GATE':'GPS')) return;
    model.tracking++;
    const point=checkpoints[Math.min(model.tracking-1,3)];
    const status=model.tracking===5?'출차':point.speed>20?'과속':model.tracking===1?'QR 입차 시연':'정상';
    model.trackingLog.push({...point,status,time:new Date()});
    report('GPS',point.label+' · '+status);
  }
  const alarms = {
    lidar:{source:'LIDAR',label:'외곽 침입',location:'동측 펜스',value:'가상 이동점 1개'},
    heat:{source:'BMS',label:'설비 온도 상승',location:'반응기실 R203',value:'가상 열화상 82 °C'},
    smoke:{source:'FIRE',label:'연기 감지',location:'반응기실 R203',value:'가상 센서 경보'}
  };
  const changeVideo = mode => {
    if (!sourcePing('CCTV')) return;
    model.videoMode=mode;
    if (mode!=='normal') report('CCTV',model.camera+' · 샘플 경보 '+mode);
  };
  const commands = {
    twin:()=>openTwinFromMap(),
    workerTwin:()=>{
      const worker=state.workerPos[model.worker];
      if (worker) {
        const code=worker.zone.split('-').slice(0,2).join('-');
        if (FLOORS[code]) goFloor(code);
      }
      openTwinFromMap();
    },
    goVideo:()=>{model.page='video';},
    permit:()=>openPermit('p1'),
    confirmAlarm:()=>{if(model.alarm) model.alarm.ack=true;},
    clearAlarm:()=>{model.alarm=null;},
    scan:()=>{
      if (!sourcePing('XRAY')) {model.scanResult='스캐너 오프라인';return;}
      model.scanResult={clean:'검토 대상 물체 없음',tool:'금속 공구 · 샘플 점수 96%',device:'전자기기 · 샘플 점수 92%'}[model.scan];
      model.scanned=model.scan;
      model.scanReviewed=false;
    },
    reviewScan:()=>{model.scanReviewed=true;},
    nextVehicle:advanceVehicle,
    resetVehicle:()=>{model.tracking=0;model.trackingLog=[];},
    exportVehicle:()=>csv('sentinel-vehicle.csv',['시각','구역','속도 km/h','상태'],
      model.trackingLog.map(item=>[hhmmss(item.time),item.label,item.speed,item.status])),
    testSources:()=>sources.forEach(src=>sourcePing(src.system)),
    exportEvents:()=>csv('sentinel-ingest.csv',['시각','소스','메시지'],events.map(item=>[hhmmss(item.time),item.action,item.message])),
    checkIn:()=>{
      if (!model.checkin && model.checks.size!==checks.length) {
        model.safetyNotice='작업 전 점검을 모두 확인하세요.';
        return;
      }
      model.checkin=!model.checkin;
      model.safetyNotice=model.checkin?'체크인 기록 완료':'체크아웃 기록 완료';
      report('SAFETY',model.safetyNotice);
    },
    issue:()=>{
      model.issue=!model.issue;
      report('SAFETY',model.issue?'위험 신고 접수':'위험 신고 해제');
    },
    videoNormal:()=>changeVideo('normal'),videoPpe:()=>changeVideo('ppe'),
    videoFall:()=>changeVideo('fall'),videoStill:()=>changeVideo('still')
  };
  detail.addEventListener('click',e => {
    const button=e.target.closest('[data-action]');
    if (!button) return;
    const action=button.dataset.action;
    if (commands[action]) commands[action]();
    else if (alarms[action]) {
      const alarm=alarms[action];
      if (sourcePing(alarm.source)) model.alarm={...alarm,type:action,ack:false};
      else model.alarm={...alarm,label:'센서 오프라인',value:'샘플 데이터 수신 실패',type:'offline',ack:false};
    } else if (action.startsWith('source-')) {
      const src=sources.find(item=>item.system===action.slice(7));
      src.online=!src.online;
    } else runScenario(action);
    if ($('#view-solutions').classList.contains('on')) {
      render();
      detail.querySelector('[data-action="'+action+'"]')?.focus();
    }
  });
  detail.addEventListener('change',e => {
    if (e.target.id==='scanChoice') {
      model.scan=e.target.value;
      model.scanResult=null;
      model.scanned=null;
    } else if (e.target.id==='workerChoice') model.worker=e.target.value;
    else if (e.target.id==='cameraChoice') {model.camera=e.target.value;model.videoMode='normal';}
    else if (e.target.dataset.check!==undefined) {
      const index=Number(e.target.dataset.check);
      if (e.target.checked) model.checks.add(index);
      else model.checks.delete(index);
    }
    const focus=e.target.id ? '#'+e.target.id : '[data-check="'+e.target.dataset.check+'"]';
    render();
    detail.querySelector(focus)?.focus();
  });

  function drawCanvas() {
    const canvas=$('#solutionCanvas');
    const ctx=canvas.getContext('2d');
    const line=(points,color,width=1) => {
      ctx.beginPath();
      points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
      ctx.strokeStyle=color;
      ctx.lineWidth=width;
      ctx.stroke();
    };
    const dot=(x,y,r,color) => {
      ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();
    };
    const rect=(x,y,w,h,fill,stroke) => {
      if(fill){ctx.fillStyle=fill;ctx.fillRect(x,y,w,h);}
      if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=1;ctx.strokeRect(x,y,w,h);}
    };
    const label=(value,x,y,color='#d1e5ff') => {
      ctx.fillStyle=color;ctx.font='600 12px system-ui';ctx.fillText(value,x,y);
    };
    rect(0,0,440,245,'#0b192b');
    for (let x=12;x<440;x+=22) line([[x,0],[x,245]],'#20344e');
    for (let y=14;y<245;y+=22) line([[0,y],[440,y]],'#20344e');

    if (model.page==='vehicles') {
      const path=checkpoints.map(point=>[point.x,point.y]);
      rect(22,40,382,173,'#142b3c','#3a667a');
      line(path,'#3e596e',17);
      line(path.slice(0,Math.min(model.tracking,4)),'#82b8fb',4);
      checkpoints.forEach((point,index)=>{
        dot(point.x,point.y,5,index<model.tracking?'#83dbd2':'#647b91');
        label(point.label,point.x-20,point.y-14);
      });
      if (model.tracking>0&&model.tracking<5) {
        const point=checkpoints[model.tracking-1];
        rect(point.x-10,point.y-8,20,15,point.speed>20?'#f09973':'#a4c7f5','#20313f');
      }
    } else if (model.page==='video') {
      const cameraA=model.camera==='CAM-A203';
      rect(19,36,399,174,cameraA?'#223344':'#303847','#4f6172');
      for (let i=0;i<4;i++){
        rect(37+i*101,49,22,155,'#394e5d');
        rect(35+i*101,61,27,10,'#697e87');
      }
      line([[25,185],[420,185]],'#9a925d',2);
      label(model.camera+' / SAMPLE',31,55);
      const fallen=model.videoMode==='fall';
      const joints=fallen?[[188,159],[205,167],[230,170],[255,175],[277,173],[207,153],[220,181]]:[[211,91],[212,112],[213,143],[197,163],[228,168],[189,133],[237,132]];
      line(joints.slice(0,5),'#9cd9f1',3);
      line([joints[5],joints[1],joints[6]],'#9cd9f1',2);
      joints.forEach(([x,y])=>dot(x,y,3.5,'#d1f3ff'));
      if(model.videoMode!=='ppe')dot(...joints[0],7,'#efbb66');
      const marked=model.videoMode!=='normal';
      rect(fallen?165:174,fallen?141:72,fallen?128:79,fallen?50:111,null,marked?'#ff9c86':'#78d6b9');
      label(marked?'감지 항목':'작업자',fallen?168:174,fallen?135:67,marked?'#ffb3a1':'#87dfc4');
    } else if (model.page==='xray') {
      rect(68,48,300,155,'#122b44','#65a0c5');
      rect(145,35,115,16,'#1b425a','#65a0c5');
      rect(93,72,122,104,'#29566b','#669a99');
      rect(229,77,110,65,'#28475e','#57819c');
      const sample=model.scan;
      if(sample==='tool') line([[128,156],[172,101],[183,96],[200,91]],'#cead72',8);
      if(sample==='device') rect(249,91,65,34,'#80a78c','#a6d2a0');
      if(model.scanned===sample&&model.scanResult!=='스캐너 오프라인'&&sample!=='clean') {
        const [x,y,w,h]=sample==='tool'?[117,79,92,90]:[239,83,84,50];
        rect(x,y,w,h,null,'#ffd18d');
        label(sample==='tool'?'TOOL':'DEVICE',x,y-7,'#ffdbb0');
      }
    } else {
      rect(59,48,316,149,'#152d40','#4badab');
      rect(93,78,96,90,'#20394b','#496d83');
      rect(214,78,110,90,'#20394b','#496d83');
      for(let i=0;i<36;i++) dot(61+(i*83)%306,50+(i*59)%140,1.2,'#568589');
      const alarm=model.alarm;
      if(alarm&&alarm.type!=='offline'){
        const x=alarm.type==='lidar'?362:268, y=alarm.type==='lidar'?137:108;
        const gradient=ctx.createRadialGradient(x,y,2,x,y,46);
        gradient.addColorStop(0,'#ffb788b8');gradient.addColorStop(1,'#ff7f6500');
        dot(x,y,46,gradient);
        dot(x,y,5,'#ffd0a0');
        label(alarm.label,x-35,y-19,'#ffded0');
      }
      label('A동 2층 · 가상 센서',60,35);
    }
  }
  window.addEventListener('sentinel:view',e => { if(e.detail==='solutions') render(); });
  render();
})();
