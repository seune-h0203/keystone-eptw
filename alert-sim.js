/* Landing page: plays the dashboard's alerts when it scrolls into view. It is a scripted simulation
   with made-up values. Without script, or with reduced motion, the finished state in the markup stays. */
(function () {
  'use strict';
  var body = document.querySelector('.operations .command-body');
  if (!body || !('IntersectionObserver' in window) || !Element.prototype.animate) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  var map = body.querySelector('.command-map'), panel = body.querySelector('.incident-panel');
  var items = [].slice.call(panel.querySelectorAll('.incident-list > div'));
  var title = panel.querySelector('h3'), chip = panel.querySelector('.incident-heading b');
  var action = panel.querySelector('.incident-action'), link = panel.querySelector(':scope > a');
  var stat = body.querySelector('.rail-stat.danger'), count = stat && stat.querySelector('b');

  var feed = document.createElement('div');
  feed.className = 'sim-feed';
  feed.setAttribute('aria-hidden', 'true');
  map.appendChild(feed);

  var replay = document.createElement('button');
  replay.type = 'button';
  replay.className = 'sim-replay';
  replay.textContent = '알림 다시 보기';
  panel.appendChild(replay);

  var ALERTS = [
    { time: '18:10', head: '시간 초과', text: '허가 17:00 종료 · 70분 초과 작업 중' },
    { time: '18:11', head: '구역 이탈', text: '작업자 1명 V-203 → V-202 이동' },
    { time: '18:12', head: '가스 농도 기준 초과', text: 'H2S 17 ppm · 허가 기준 10 ppm' }
  ];
  var timers = [], playing = false;

  function later(ms, fn) { timers.push(setTimeout(fn, ms)); }

  function show(el, on) { el.classList.toggle('sim-wait', !on); }

  function enter(el, from) {
    el.animate([{ opacity: 0, transform: from }, { opacity: 1, transform: 'none' }], { duration: 360, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }

  function flash(el) {
    el.animate([{ boxShadow: '0 0 0 0 rgba(239,68,68,.75)' }, { boxShadow: '0 0 0 10px rgba(239,68,68,0)' }], { duration: 700, iterations: 2, easing: 'ease-out' });
  }

  function setCount(n) {
    panel.classList.toggle('sim-ok', n === 0);
    if (stat) stat.classList.toggle('sim-ok', n === 0);
    if (count) count.textContent = '0' + n;
    title.textContent = n ? '허가 조건 ' + n + '개 항목 이탈' : '허가 조건 이탈 없음';
    chip.textContent = n ? '검토 필요' : '감시 중';
  }

  function toast(kind, time, head, text) {
    var box = document.createElement('div');
    box.className = 'sim-toast ' + kind;
    var label = document.createElement('small'), strong = document.createElement('b'), line = document.createElement('span');
    label.textContent = (kind === 'draft' ? '재허가 초안' : '관리감독자 알림') + ' · ' + time;
    strong.textContent = head;
    line.textContent = text;
    box.appendChild(label); box.appendChild(strong); box.appendChild(line);
    feed.insertBefore(box, feed.firstChild);
    while (feed.children.length > 3) feed.removeChild(feed.lastChild);
    enter(box, 'translateX(-28px)');
    later(6500, function () {
      box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 400, fill: 'forwards' }).onfinish = function () { box.remove(); };
    });
  }

  function reset() {
    timers.forEach(clearTimeout);
    timers = [];
    playing = false;
    feed.textContent = '';
    items.forEach(function (el) { show(el, false); });
    show(action, false); show(link, false); show(replay, false);
    setCount(0);
  }

  function play() {
    reset();
    playing = true;
    items.forEach(function (el, i) {
      later(900 + i * 1700, function () {
        show(el, true); enter(el, 'translateX(24px)'); flash(el);
        setCount(i + 1);
        if (stat) flash(stat);
        if (count) count.animate([{ transform: 'scale(1.35)' }, { transform: 'none' }], { duration: 360 });
        toast('alert', ALERTS[i].time, ALERTS[i].head, ALERTS[i].text);
      });
    });
    var after = 900 + items.length * 1700;
    later(after, function () {
      show(action, true); enter(action, 'translateY(12px)');
      toast('draft', '18:12', '초안 자동 작성', '재허가 여부는 책임자가 결정합니다');
    });
    later(after + 700, function () {
      show(link, true); show(replay, true);
      enter(link, 'translateY(12px)'); enter(replay, 'translateY(8px)');
      link.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.035)' }, { transform: 'scale(1)' }], { duration: 650, delay: 380, iterations: 2 });
    });
  }

  replay.addEventListener('click', play);
  reset();
  /* starts once the dashboard is well inside the screen, and rewinds after it has left completely */
  new IntersectionObserver(function (entries) {
    if (entries[entries.length - 1].isIntersecting && !playing) play();
  }, { rootMargin: '0px 0px -40% 0px' }).observe(body);
  new IntersectionObserver(function (entries) {
    if (!entries[entries.length - 1].isIntersecting && playing) reset();
  }).observe(body);
})();
