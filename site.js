/* ═══ e-MAP tabs ═══════════════════════════════════════ */
(function () {
  var tabs = document.querySelectorAll('.emap-tab');
  var frame = document.getElementById('irFrame');
  var viewer = document.querySelector('.emap-viewer');
  if (!tabs.length || !frame) return;
  tabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
      var key = tab.dataset.emap;
      tabs.forEach(function (t) {
        t.classList.toggle('selected', t === tab);
        t.setAttribute('aria-selected', t === tab);
        t.setAttribute('aria-pressed', t === tab);
      });
      viewer.dataset.view = key;
      frame.contentWindow.postMessage({ source: 'keystone-host', mode: key }, location.origin);
    });
  });
})();

/* ═══ IR panel — live readings posted by the thermal CAD iframe ═══ */
(function () {
  var frame = document.getElementById('irFrame');
  var list = document.getElementById('irpList');
  if (!frame || !list) return;
  var rows = {};
  var $ = function (id) { return document.getElementById(id); };
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      if (!entries[0].isIntersecting) return;
      io.disconnect();
      var view = document.querySelector('.emap-viewer');
      frame.contentWindow.postMessage({ source: 'keystone-host', mode: (view && view.dataset.view) || 'split' }, location.origin);
    }, { threshold: 0.45 });
    io.observe(frame);
  }
  window.addEventListener('message', function (e) {
    if (e.origin !== location.origin || e.source !== frame.contentWindow) return;
    var d = e.data;
    if (!d || d.source !== 'keystone-thermal' || !Array.isArray(d.spots)) return;
    var spots = d.spots.slice().sort(function (a, b) {
      return (b.anomaly - a.anomaly) || (b.temp - a.temp);
    });
    spots.forEach(function (s) {
      var li = rows[s.id];
      if (!li) {
        li = document.createElement('li');
        li.innerHTML = '<span class="irp-id"></span><span class="irp-name"></span><span class="irp-bar"><i></i></span><b class="irp-t"></b>';
        li.querySelector('.irp-id').textContent = s.id;
        li.querySelector('.irp-name').textContent = s.name;
        rows[s.id] = li;
      }
      li.className = 'lv-' + s.level + (s.anomaly ? ' is-anomaly' : '');
      li.querySelector('.irp-bar i').style.width = Math.min(100, (s.temp - 20) / 280 * 100) + '%';
      li.querySelector('.irp-t').textContent = s.temp.toFixed(1) + '°';
      list.appendChild(li);
    });
    $('irpCount').textContent = spots.length + '개 측정점 · 0.9초 갱신';
    $('irpMax').innerHTML = d.max.temp.toFixed(1) + '<em>°C</em>';
    $('irpMaxId').textContent = d.max.id + ' ' + d.max.name;
    var crit = spots.filter(function (s) { return s.anomaly && s.level === 'crit'; })[0];
    var box = $('irpAlarm');
    if (crit) {
      box.hidden = false;
      $('irpAlarmT').textContent = crit.id + ' ' + crit.name + ' 과열 ' + crit.temp.toFixed(1) + '°C';
      $('irpAlarmD').textContent = '임계 150°C 초과. 같은 구역 화기작업과 열원 거리가 가까워 점화 위험이 커집니다.';
    } else {
      box.hidden = true;
    }
  });
})();

/* ═══ Overview bar live dot ════════════════════════════ */
(function () {
  var live = document.querySelector('.overview-live i');
  if (!live) return;
  live.style.display = 'inline-block';
  live.style.width = '8px';
  live.style.height = '8px';
  live.style.borderRadius = '50%';
  live.style.background = 'var(--g-teal, #38A98E)';
  live.style.marginRight = '6px';
  live.style.verticalAlign = 'middle';
  live.style.animation = 'gm-pulse-teal 2s ease-in-out infinite';
})();

const clock = document.querySelector('#live-clock');
const tickClock = () => {
  if (!clock) return;
  clock.textContent = new Intl.DateTimeFormat('ko-KR', {
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
  }).format(new Date());
};
tickClock();
setInterval(tickClock, 1000);

const opsFrame = document.getElementById('opsFrame');
const mapChips = [...document.querySelectorAll('[data-map-mode]')];
const commandMap = document.querySelector('.command-map');
const selectMapMode = button => {
  mapChips.forEach(item => {
    const active = item === button;
    item.classList.toggle('selected', active);
    item.setAttribute('aria-pressed', String(active));
  });
  opsFrame?.contentWindow?.postMessage({ source: 'keystone-host', mode: button.dataset.mapMode }, location.origin);
};
let tourTimer = null;
const stopTour = () => { clearInterval(tourTimer); tourTimer = null; commandMap?.classList.remove('touring'); };
mapChips.forEach(button => button.addEventListener('click', () => { stopTour(); selectMapMode(button); }));

/* demo tour: cycle the CAD views while the map is on screen, until the user takes over */
if (commandMap && opsFrame && 'IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  let toured = false;
  new IntersectionObserver(entries => {
    const visible = entries[0].isIntersecting;
    if (visible && !toured) {
      toured = true;
      commandMap.classList.add('touring');
      let i = 0;
      tourTimer = setInterval(() => {
        i += 1;
        if (i >= mapChips.length) { stopTour(); selectMapMode(mapChips[0]); return; }
        selectMapMode(mapChips[i]);
      }, 6000);
    } else if (!visible && tourTimer) {
      stopTour();
    }
  }, { threshold: 0.55 }).observe(commandMap);
  commandMap.addEventListener('pointerdown', stopTour);
}

const steps = {
  compare: {
    title: '허가 조건과 현장 값 대조',
    description: '감압증류탑 V-203 배관용접 작업의 허가 조건을 현장 기록과 비교합니다.',
    headers: ['조건','허가 기준','현장 데이터'],
    rows: [['작업 시간','09:00–17:00','18:10 작업 중'],['작업 구역','CDU-2 V-203','작업자 1명 V-202 이동'],['H2S 측정','10 ppm 이하','17 ppm 측정']],
    link: './console.html?view=permits',
    label: '작업허가 목록 열기'
  },
  detect: {
    title: '가스 기준 초과 · 위험',
    description: '측정값이 이 허가서의 가스 기준보다 70% 높습니다. 시뮬레이션에는 초과율과 SOP 권고를 함께 표시합니다.',
    headers: ['판단 항목','근거','결과'],
    rows: [['가스 농도','17 ppm / 10 ppm','기준의 170%'],['심각도','시연 룰의 위험 구간','위험'],['SOP 권고','현장 확인과 환기 후 재측정','담당자 검토']],
    link: './console.html?scenario=gas',
    label: '가스 상승 시나리오 실행'
  },
  action: {
    title: '이벤트를 확인하고 조치 기록',
    description: '담당자가 증거를 검토한 뒤 확인, 정상으로 확인, 작업 중지 기록, 재허가 요청 중 적절한 조치를 선택합니다.',
    headers: ['이벤트','근거','예시 상태'],
    rows: [['시간 초과','허가 종료 후 70분 작업','확인 대기'],['구역 이탈','작업자가 V-202로 이동','위치 확인'],['H2S 기준 초과','기준보다 7 ppm 높음','현장 조치 검토']],
    link: './console.html?scenario=complex',
    label: '복합 상황에서 조치 체험'
  },
  draft: {
    title: '변경 근거가 담긴 재허가 초안',
    description: '이벤트 상세에서 재허가 요청을 선택하면 허가 조건, 현장 기록, 판단 근거를 모아 인쇄 가능한 초안을 생성합니다.',
    headers: ['초안 항목','기존 허가','검토할 변경 사항'],
    rows: [['작업 구역','CDU-2 V-203','CDU-2 V-202 확인'],['근거','허가된 작업 구역','작업자 위치 기록'],['문서 상태','기존 허가 유지','담당자 검토용 초안']],
    link: './console.html?scenario=area',
    label: '구역 이탈로 재허가 작성하기'
  }
};
const stepButtons = [...document.querySelectorAll('.flow-steps button')];
const panel = document.querySelector('#flow-panel');
const detail = document.querySelector('#flow-detail');
function showStep(button, focus = false) {
  const step = steps[button.dataset.step];
  stepButtons.forEach(item => {
    item.setAttribute('aria-selected', item === button);
    item.tabIndex = item === button ? 0 : -1;
  });
  panel.setAttribute('aria-labelledby', button.id);
  detail.innerHTML = `
    <h3>${step.title}</h3><p>${step.description}</p>
    <table class="flow-table"><thead><tr>${step.headers.map(header => `<th scope="col">${header}</th>`).join('')}</tr></thead>
      <tbody>${step.rows.map(row => `<tr>${row.map(value => `<td>${value}</td>`).join('')}</tr>`).join('')}</tbody></table>
    <a class="flow-link" href="${step.link}">${step.label}</a>
  `;
  if (focus) button.focus();
}
stepButtons.forEach((button, index) => {
  button.addEventListener('click', () => showStep(button));
  button.addEventListener('keydown', event => {
    const length = stepButtons.length;
    const next = {
      ArrowDown: (index + 1) % length,
      ArrowRight: (index + 1) % length,
      ArrowUp: (index + length - 1) % length,
      ArrowLeft: (index + length - 1) % length,
      Home: 0,
      End: length - 1
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    showStep(stepButtons[next], true);
  });
});
showStep(stepButtons[0]);

const menu = document.querySelector('.menu');
const navigation = document.querySelector('#site-nav');
function showMenu(open) {
  menu.setAttribute('aria-expanded', open);
  menu.setAttribute('aria-label', open ? '메뉴 닫기' : '메뉴 열기');
  navigation.classList.toggle('open', open);
}
menu.addEventListener('click', () => showMenu(menu.getAttribute('aria-expanded') !== 'true'));
navigation.querySelectorAll('a').forEach(link => link.addEventListener('click', () => showMenu(false)));
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
    showMenu(false);
    menu.focus();
  }
});

/* ===== 핵심 기능: 작업허가 절차 판단 + 문서 자동입력 ===== */
(() => {
  const input = document.querySelector('#coreInput');
  const output = document.querySelector('#coreOutput');
  const chips = document.querySelector('#coreChips');
  const previewWrap = document.querySelector('#permitPreviewWrap');
  const permitDoc = document.querySelector('#permitDoc');
  if (!input || !output) return;

  const RULES = [
    {
      key: 'hot', type: '화기작업 허가', tag: 'HOT WORK',
      keywords: ['용접', '절단', '그라인딩', '연삭', '토치', '납땜', '화기', '불꽃', '가열', '브레이징', '산소절단'],
      basis: '산업안전보건기준에 관한 규칙 제241조(화재위험작업 시의 준수사항)',
      hazards: ['화재·폭발', '화상', '유해가스 발생'],
      measures: ['작업 전 가연물 제거 및 불티 비산 방지 조치', '가스 농도 측정(LEL 10% 미만 확인)', '소화기 비치 및 화재감시자 배치', '작업 종료 후 30분 이상 잔불 확인'],
      checks: ['불티방지 조치 및 소화기 비치', '위험물·가스·MSDS 격리·보관'],
      condition: '가스 농도 LEL 10% 미만, 가연물 반경 11m 이내 제거'
    },
    {
      key: 'confined', type: '밀폐공간 출입 허가', tag: 'CONFINED SPACE',
      keywords: ['밀폐', '탱크 내부', '집수조', '맨홀', '피트', '사일로', '배관 내부', '저장조', '정화조', '덕트 내부', '진입', '내부 청소'],
      basis: '산업안전보건기준에 관한 규칙 제619조~제626조(밀폐공간 작업 프로그램)',
      hazards: ['산소결핍(18% 미만)', '유해가스 중독', '질식'],
      measures: ['출입 전 산소·유해가스 농도 측정(O₂ 18~23.5%, H₂S 10ppm 이하)', '작업 중 지속 환기 및 감시인 배치', '구조용 장비(송기마스크·안전대) 비치', '출입자 명단 기록 및 출입 통제'],
      checks: ['비상조치 절차·지침 게시', '조명·통신·비상연락체계 확인'],
      condition: '산소 18~23.5%, H₂S 10ppm 이하, 가연성가스 LEL 10% 미만'
    },
    {
      key: 'height', type: '고소작업 허가', tag: 'WORK AT HEIGHT',
      keywords: ['고소', '높이', '비계', '사다리', '지붕', '옥상', '달비계', '고소작업대', '추락'],
      heightPattern: /높이\s*(\d+(?:\.\d+)?)\s*(?:m|미터)|(\d+(?:\.\d+)?)\s*(?:m|미터)\s*(?:높이|상부|위)/,
      basis: '산업안전보건기준에 관한 규칙 제42조(추락의 방지)',
      hazards: ['추락', '낙하물', '구조물 붕괴'],
      measures: ['안전대 착용 및 걸이설비 확보', '작업발판·안전난간 설치 상태 점검', '하부 출입통제 및 낙하물 방지망 설치', '강풍(10m/s 이상)·강우 시 작업 중지'],
      checks: ['위험기계 안전장치 설치·작동', '작업반경 출입통제·접근금지'],
      condition: '풍속 10m/s 미만, 작업발판·안전난간 설치 완료'
    },
    {
      key: 'electric', type: '전기작업 허가', tag: 'ELECTRICAL',
      keywords: ['전기', '차단기', '전원', '활선', '배전반', 'MCC', '케이블', '단자', '변압기', '고압', '정전', '수전', '모터 결선'],
      basis: '산업안전보건기준에 관한 규칙 제301조~제323조(전기작업 안전)',
      hazards: ['감전', '아크 화상', '오조작에 의한 재가동'],
      measures: ['전원 차단 및 잠금·표지(LOTO) 시행', '검전기로 무전압 확인 후 접지', '절연 보호구(절연장갑·절연화) 착용', '전기작업 책임자 지정 및 입회'],
      checks: ['전원·전선·퓨즈·형식승인 관리', '위험기계 안전장치 설치·작동'],
      condition: 'LOTO 시행 및 검전기 무전압 확인 완료'
    },
    {
      key: 'excavation', type: '굴착작업 허가', tag: 'EXCAVATION',
      keywords: ['굴착', '파기', '터파기', '매설', '굴삭', '트렌치', '땅', '지하 배관', '굴착기'],
      basis: '산업안전보건기준에 관한 규칙 제338조~제350조(굴착작업 등의 위험 방지)',
      hazards: ['토사 붕괴', '지하 매설물(가스·전기) 손상', '중장비 접촉'],
      measures: ['지하 매설물 도면 확인 및 시험굴착', '깊이 1.5m 이상 시 흙막이 지보공 설치', '굴착면 기울기 준수 및 상부 적재 금지', '중장비 작업반경 내 출입 통제'],
      checks: ['장비·공구 승인제품 및 정기점검', '작업반경 출입통제·접근금지'],
      condition: '지하 매설물 도면 확인, 깊이 1.5m 이상 시 흙막이 설치'
    },
    {
      key: 'lifting', type: '중량물 취급(양중) 허가', tag: 'LIFTING',
      keywords: ['크레인', '양중', '인양', '호이스트', '지게차', '중량물', '리프팅', '체인블록', '슬링', '톤', 'ton'],
      basis: '산업안전보건기준에 관한 규칙 제132조~제170조(양중기)',
      hazards: ['낙하', '전도', '협착'],
      measures: ['양중 계획서 및 하중 계산 확인', '줄걸이 용구 점검 및 신호수 배치', '인양물 하부 출입 금지', '풍속 10m/s 초과 시 작업 중지'],
      checks: ['장비·공구 승인제품 및 정기점검', '필요 자격·면허 보유 확인'],
      condition: '풍속 10m/s 이하, 양중 계획서·줄걸이 점검 완료'
    }
  ];

  /* 실제 공정 작업허가서 양식 "작업 전 확인사항" — 모든 작업 공통 필수 점검 */
  const COMMON_CHECKS = [
    '작업 위험성평가 실시',
    '작업자 보호구 착용',
    '작업자 안전교육 실시',
    '작업장 정리정돈',
    '작업중지 요청권 운영',
    '관리감독자·안전관리자 상주'
  ];

  const SAFE_WORDS = ['회의', '사무', '서류', '청소(일반)', '점검(육안)', '육안 점검', '재배치', '책상', '문서 정리', '교육'];

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function analyzeWork(text) {
    const t = text.trim();
    if (!t) return null;
    const lower = t.toLowerCase();
    const hits = [];
    RULES.forEach(rule => {
      const matched = rule.keywords.filter(k => lower.includes(k.toLowerCase()));
      let heightNote = null;
      if (rule.heightPattern) {
        const m = t.match(rule.heightPattern);
        const h = m ? parseFloat(m[1] ?? m[2]) : NaN;
        if (h >= 2) { heightNote = `${h}m`; if (!matched.length) matched.push(`높이 ${h}m`); }
      }
      if (matched.length) hits.push({ ...rule, matched: [...new Set(matched)], heightNote });
    });
    const workers = (t.match(/(\d+)\s*명/) || [])[1] || null;
    const location = (t.match(/([A-Z]동\s*\d*층?\s*[가-힣A-Za-z0-9]*실?)/) || [])[1] || null;
    return { text: t, hits, workers, location, required: hits.length > 0 };
  }

  function renderResult(result) {
    if (!result) {
      output.innerHTML = '<div class="core-placeholder">작업 내용을 입력하거나<br>예시를 선택하면 판단 결과가 표시됩니다.</div>';
      if (previewWrap) previewWrap.hidden = true;
      return;
    }
    const now = new Intl.DateTimeFormat('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());
    if (!result.required) {
      output.innerHTML = `
        <div class="core-verdict">
          <div class="core-verdict-top"><span>PERMIT DECISION</span><span>${now} 판단</span></div>
          <div class="core-verdict-badge not-required">허가 절차 불필요</div>
          <p class="core-verdict-reason">입력된 작업에서 화기·밀폐공간·고소·전기·굴착·양중에 해당하는 위험 요소가 식별되지 않았습니다. 일반 작업 절차(TBM, 작업 전 점검)로 진행할 수 있습니다.</p>
          <div class="core-types"><span class="core-types-label">확인한 기준</span>
            <div class="core-type"><span class="core-tag" style="background:#3f8a79;color:#fff">GENERAL</span><span><b>일반 작업</b><small>KOSHA 안전작업허가 지침(P-94) 기준 6개 허가 유형 모두 미해당. 작업 조건이 바뀌면 다시 판단하세요.</small></span></div>
          </div>
          <div class="core-verdict-foot">허가서 없이 작업 전 안전점검표만 작성합니다.</div>
        </div>`;
      if (previewWrap) previewWrap.hidden = true;
      return;
    }
    output.innerHTML = `
      <div class="core-verdict">
        <div class="core-verdict-top"><span>PERMIT DECISION</span><span>${now} 판단</span></div>
        <div class="core-verdict-badge required">안전작업허가 필요 · ${result.hits.length}종</div>
        <p class="core-verdict-reason">작업 설명에서 허가 대상 위험 요소 ${result.hits.length}건이 식별되었습니다. 아래 허가 유형별 조건을 충족한 뒤 허가권자 승인을 받아야 작업을 시작할 수 있습니다.</p>
        <div class="core-types"><span class="core-types-label">필요한 허가 유형</span>
          ${result.hits.map(h => `
            <div class="core-type"><span class="core-tag">${esc(h.tag)}</span><span><b>${esc(h.type)}</b><small>식별 근거: <em>${h.matched.map(esc).join(', ')}</em> · ${esc(h.basis)}</small></span></div>`).join('')}
        </div>
        <div class="core-verdict-foot">↓ 아래 허가서 초안에 자동으로 채워졌습니다.</div>
      </div>`;
    renderPermitDoc(result);
  }

  function renderPermitDoc(result) {
    if (!previewWrap || !permitDoc) return;
    const today = new Date();
    const dateStr = `${today.getFullYear()}.${String(today.getMonth() + 1).padStart(2, '0')}.${String(today.getDate()).padStart(2, '0')}`;
    const drafts = loadJSON('ptw.drafts');
    const permitNo = `PTW-${today.getFullYear()}-${String(101 + drafts.length).padStart(4, '0')}`;
    const hazards = [...new Set(result.hits.flatMap(h => h.hazards))];
    const measures = [...new Set(result.hits.flatMap(h => h.measures))];
    const title = result.text.length > 60 ? result.text.slice(0, 60) + '…' : result.text;
    pendingDraft = {
      no: permitNo, title, text: result.text, types: result.hits.map(h => h.type), tags: result.hits.map(h => h.tag),
      location: result.location, workers: result.workers ? Number(result.workers) : null,
      hazards, measures, basis: result.hits.map(h => h.basis), date: dateStr, createdAt: Date.now()
    };
    const predicted = [...new Set([...result.hits.flatMap(h => h.checks || []), ...COMMON_CHECKS])];
    const conditions = [...new Set(result.hits.map(h => h.condition).filter(Boolean))];
    const hazardPairs = result.hits.flatMap(h => h.hazards.map(hz => ({ hz, type: h.type })));
    pendingDraft.checks = predicted;
    pendingDraft.conditions = conditions;
    const approvers = [
      ['작업자', '작업 수행', '서명 대기'],
      ['작업책임자', '현장 총괄·확인', '서명 대기'],
      ['관리감독자', '작업 전 점검 확인', '서명 대기'],
      ['안전관리자', '안전조치 검토', '서명 대기'],
      ['허가 승인자', '최종 허가 승인', '승인 대기']
    ];
    permitDoc.innerHTML = `
      <div class="permit-doc-head"><h4>공정 안전작업허가서</h4><span>${esc(permitNo)} · ${dateStr}</span></div>

      <div class="permit-sec-label">1. 작업 개요</div>
      <table>
        <tr><th scope="row">작업명</th><td class="auto-filled">${esc(title)}</td></tr>
        <tr><th scope="row">작업종류</th><td class="auto-filled">${result.hits.map(h => `<span class="type-item">${esc(h.type)}</span>`).join('')}</td></tr>
        <tr><th scope="row">작업장소</th><td class="${result.location ? 'auto-filled' : 'pending-cell'}">${result.location ? esc(result.location) : '현장 담당자 입력'}</td></tr>
        <tr><th scope="row">작업인원</th><td class="${result.workers ? 'auto-filled' : 'pending-cell'}">${result.workers ? esc(result.workers) + '명' : '현장 담당자 입력'}</td></tr>
        <tr><th scope="row">작업기간</th><td class="auto-filled">${dateStr} 09:00 – 17:00 (1일, 기본값)</td></tr>
        <tr><th scope="row">작업업체</th><td class="pending-cell">현장 담당자 입력</td></tr>
      </table>

      <div class="permit-sec-label">2. 작업 전 확인사항 <small>(허가 유형 기반 자동 선별)</small></div>
      <ul class="permit-checklist">
        ${predicted.map(c => `<li><span class="chk-mark">✓</span>${esc(c)}</li>`).join('')}
      </ul>

      <div class="permit-sec-label">3. 주요 위험요인 및 안전조치</div>
      <table>
        <tr><th scope="row">위험요인</th><td class="auto-filled">${hazards.map(esc).join(' · ')}</td></tr>
        <tr><th scope="row">안전조치</th><td class="auto-filled"><ul class="measures-list">${measures.map(m => `<li>${esc(m)}</li>`).join('')}</ul></td></tr>
        <tr><th scope="row">관련 기준</th><td class="auto-filled">${result.hits.map(h => esc(h.basis)).join('<br>')}</td></tr>
      </table>

      <div class="permit-sec-label">4. 작업조건 및 비상대응</div>
      <table>
        <tr><th scope="row">허용 작업조건</th><td class="${conditions.length ? 'auto-filled' : 'pending-cell'}">${conditions.length ? conditions.map(esc).join('<br>') : '현장 담당자 입력'}</td></tr>
        <tr><th scope="row">작업 중지 기준</th><td class="auto-filled">허용 조건 이탈 시 즉시 중지 · 재측정 후 재허가</td></tr>
        <tr><th scope="row">비상연락처</th><td class="pending-cell">현장관리자 / 안전관리자 / 소방·구조</td></tr>
        <tr><th scope="row">종료 후 조치</th><td class="auto-filled">전원 차단 · 장비 원상복구 · 잔류위험 확인 · 정리정돈</td></tr>
      </table>

      <div class="permit-sec-label">5. 승인 및 서명</div>
      <table class="permit-approve">
        <tr><th>구분</th><th>책임</th><th>상태</th></tr>
        ${approvers.map(a => `<tr><td>${esc(a[0])}</td><td>${esc(a[1])}</td><td class="pending-cell">${esc(a[2])}</td></tr>`).join('')}
      </table>

      <div class="permit-doc-foot"><span>"자동" 항목은 입력에서 채워졌고, 회색 항목은 현장 담당자가 확인·서명합니다. 등록하면 e-PTW 관제의 허가 목록에 승인 대기로 올라가고 변경 이력이 남습니다.</span><button type="button" class="button button-accent" id="permitSubmit">e-PTW에 등록하고 관제 열기</button></div>`;
    previewWrap.hidden = false;
    permitDoc.querySelector('#permitSubmit').addEventListener('click', submitDraft);
  }

  let pendingDraft = null;
  function loadJSON(key) {
    try { return JSON.parse(localStorage.getItem(key)) || []; } catch { return []; }
  }
  function submitDraft() {
    if (!pendingDraft) return;
    const drafts = loadJSON('ptw.drafts');
    drafts.push(pendingDraft);
    localStorage.setItem('ptw.drafts', JSON.stringify(drafts));
    const history = loadJSON('ptw.history');
    history.push({ at: Date.now(), actor: '작업 신청자(웹)', permitNo: pendingDraft.no, action: '허가서 초안 생성',
      detail: `판단 엔진 자동입력 · ${pendingDraft.types.join(', ')} · 입력: "${pendingDraft.text.slice(0, 40)}"` });
    localStorage.setItem('ptw.history', JSON.stringify(history));
    location.href = `./console.html?view=permits&ptw=${encodeURIComponent(pendingDraft.no)}`;
  }

  /* ── Conversational chatbot ─────────────────────────── */
  const chatDemo = document.querySelector('.chat-demo');
  const chatForm = document.querySelector('#chatForm');
  const chatInput = document.querySelector('#chatInput');

  function addBubble(role, html) {
    if (!chatDemo) return null;
    const row = document.createElement('div');
    row.className = 'chat-row ' + role;
    row.innerHTML = (role === 'user'
      ? '<span class="chat-who">작업자</span>'
      : '<span class="chat-who">KEYSTONE</span>') + html;
    chatDemo.appendChild(row);
    chatDemo.scrollTop = chatDemo.scrollHeight;
    return row;
  }

  function botSummary(result) {
    if (!result || !result.required) {
      return '<p><b class="chat-tag safe">허가 불요</b> 일반 작업으로 분류</p>' +
        '<small class="chat-record"><i></i> 작업 기록 자동 저장 · 허가 유형 미해당</small>';
    }
    const types = result.hits.map(h => esc(h.type.replace(' 허가', ''))).join(' · ');
    const no = pendingDraft ? esc(pendingDraft.no) : 'PTW 발급';
    return '<p><b class="chat-tag required">허가 필요</b> ' + types + '</p>' +
      '<small class="chat-record"><i></i> ' + no + ' 자동 생성 · 아래 허가서 초안 작성됨</small>';
  }

  function sendMessage(text) {
    const t = (text || '').trim();
    if (!t) return;
    addBubble('user', '<p>' + esc(t) + '</p>');
    const thinking = addBubble('bot', '<p class="chat-thinking"><span></span><span></span><span></span></p>');
    input.value = t;
    setTimeout(function () {
      const result = analyzeWork(t);
      renderResult(result);              // fills detail + permit doc below
      if (thinking) thinking.remove();
      addBubble('bot', botSummary(result));
    }, 520);
  }

  if (chatForm && chatInput) {
    chatForm.addEventListener('submit', function (e) {
      e.preventDefault();
      const v = chatInput.value;
      chatInput.value = '';
      sendMessage(v);
    });
  }
  chips?.addEventListener('click', event => {
    const button = event.target.closest('[data-example]');
    if (!button) return;
    sendMessage(button.dataset.example);
  });
})();
