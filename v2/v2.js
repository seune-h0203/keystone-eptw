(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const phone = matchMedia('(max-width: 760px)');

  /* header stays with the reader after the hero's top strip scrolls away */
  const header = $('#header');
  const onScroll = () => header.classList.toggle('stuck', scrollY > 56);
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  const burger = $('.burger'), nav = $('#nav');
  const showNav = open => {
    nav.classList.toggle('open', open);
    burger.setAttribute('aria-expanded', open);
    burger.setAttribute('aria-label', open ? '메뉴 닫기' : '메뉴 열기');
  };
  burger.addEventListener('click', () => showNav(!nav.classList.contains('open')));
  nav.addEventListener('click', e => { if (e.target.closest('a')) showNav(false); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && nav.classList.contains('open')) { showNav(false); burger.focus(); } });

  /* hero video: only files listed in assets/video/manifest.json are requested; otherwise the poster stays */
  if (!reduce) {
    fetch('../assets/video/manifest.json').then(r => r.json()).then(list => {
      const has = name => (list.files || []).includes(name);
      const wanted = phone.matches
        ? [['keystone-hero-mobile.mp4', 'video/mp4']]
        : [['keystone-hero.webm', 'video/webm'], ['keystone-hero-desktop.mp4', 'video/mp4']];
      const sources = wanted.filter(([name]) => has(name));
      if (!sources.length) return;
      const video = document.createElement('video');
      video.autoplay = video.muted = video.loop = true;
      video.playsInline = true;
      video.setAttribute('muted', '');
      video.setAttribute('playsinline', '');
      video.preload = 'metadata';
      video.poster = phone.matches ? '../assets/images/keystone-hero-poster-mobile.webp' : '../assets/images/keystone-hero-poster.webp';
      for (const [name, type] of sources) {
        const s = document.createElement('source');
        s.src = '../assets/video/' + name;
        s.type = type;
        video.append(s);
      }
      $('#heroMedia').append(video);
      video.play().catch(() => {});
    }).catch(() => {});
  }

  /* product: one open item, its real screen cross-fades in */
  const items = $$('.acc-item');
  const layers = $$('#screen img');
  let front = 0;
  items.forEach(item => $('button', item).addEventListener('click', () => {
    if (item.classList.contains('open')) return;
    items.forEach(other => {
      const open = other === item;
      other.classList.toggle('open', open);
      $('button', other).setAttribute('aria-expanded', open);
    });
    const next = layers[1 - front];
    next.src = `../assets/images/product/${item.dataset.shot}.webp`;
    next.alt = item.dataset.alt;
    next.removeAttribute('aria-hidden');
    layers[front].setAttribute('aria-hidden', 'true');
    const show = () => { layers[front].classList.remove('on'); next.classList.add('on'); front = 1 - front; };
    next.decode ? next.decode().then(show, show) : show();
  }));

  /* scenarios: the chosen panel widens */
  const cases = $$('.case');
  cases.forEach(card => $('.case-pick', card).addEventListener('click', () => {
    cases.forEach(other => {
      other.classList.toggle('on', other === card);
      $('.case-pick', other).setAttribute('aria-expanded', other === card);
    });
    $('a', card).focus({ preventScroll: true });
  }));

  /* photo strip loops seamlessly over a second copy */
  const strip = $('#strip');
  if (!reduce) $$('img', strip).forEach(img => { const copy = img.cloneNode(); copy.setAttribute('aria-hidden', 'true'); strip.append(copy); });

  /* resources slider */
  const slider = $('#slider');
  const arrows = $$('[data-slide]');
  const syncArrows = () => {
    arrows[0].disabled = slider.scrollLeft < 8;
    arrows[1].disabled = slider.scrollLeft + slider.clientWidth > slider.scrollWidth - 8;
  };
  arrows.forEach(b => b.addEventListener('click', () => slider.scrollBy({ left: Number(b.dataset.slide) * ($('.res', slider).offsetWidth + 16), behavior: reduce ? 'auto' : 'smooth' })));
  slider.addEventListener('scroll', syncArrows, { passive: true });
  addEventListener('resize', syncArrows);
  syncArrows();
})();
