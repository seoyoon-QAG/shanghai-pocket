/* 상하이 포켓 · 은주 에디션 – 화면 로직 */
(() => {
  'use strict';
  const C = window.PocketCore;
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const TRIP_KEY = 'shanghai-pocket-eunju-trip-v1', DEV_KEY = 'shanghai-pocket-eunju-device-v1';
  // 상하이 지하철 1~10호선 노선색 [배경, 글자]
  const DAY_COLORS = [['#E3002B', '#fff'], ['#8CC220', '#13240A'], ['#FCD600', '#2A2300'], ['#461D84', '#fff'], ['#944D9A', '#fff'], ['#D40068', '#fff'], ['#ED6F00', '#fff'], ['#0094D8', '#fff'], ['#87CAED', '#0C2A3A'], ['#C6AFD4', '#2A1A36']];
  const dayVars = d => d ? `--day:${DAY_COLORS[(d - 1) % 10][0]};--day-ink:${DAY_COLORS[(d - 1) % 10][1]}` : '';
  const CAT_ICON = { 숙소: '🛏', 맛집: '🍜', 카페: '☕', 관광: '🏛', 쇼핑: '🛍', 교통: '🚇', 기타: '📍' };
  const catIcon = c => CAT_ICON[c] || '📍';
  const DRIVER_LEAD = '师傅您好，请送我们去这里。谢谢！';
  const ua = navigator.userAgent;
  const isIOS = /iP(hone|ad|od)/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isKakao = /KAKAOTALK/i.test(ua);
  const isStandalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

  /* ── 저장 ── */
  function readJSON(key) { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } }
  let trip = C.sanitizeTrip(readJSON(TRIP_KEY) || C.defaultTrip());
  let dev = Object.assign({ visited: {}, fav: {}, notes: {}, rate: '', bigText: false, tiles: 'en' }, readJSON(DEV_KEY) || {});
  function saveLocal() {
    try { localStorage.setItem(TRIP_KEY, JSON.stringify(trip)); localStorage.setItem(DEV_KEY, JSON.stringify(dev)); return true; }
    catch { toast('이 브라우저에 저장하지 못했어요. 준비 탭에서 백업 파일을 저장해 두세요.'); return false; }
  }
  // 화면에서 바꾼 내용 저장: 이 기기에 저장하고, 함께 쓰는 중이면 바뀐 부분만 서버로 보낸다
  function save() { const ok = saveLocal(); if (syncer) syncer.record(); return ok; }
  let syncer = null;
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  // center: 반경의 기준 장소 id (null 이면 내 위치), radius: 0 이면 거리 제한 없음
  const view = { tab: 'places', cat: '전체', q: '', sort: 'plan', onlyFav: false, hideVisited: false, onlyNoCoord: false, me: null, center: null, radius: 0, mapDay: 'all', detailId: null, editId: null, pending: null };
  const getPlace = id => trip.places.find(p => p.id === id);
  const os = isIOS ? 'ios' : /Android/i.test(ua) ? 'android' : '';

  /* ── 공통 ── */
  let toastTimer;
  function toast(msg, ms = 2600) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), ms); }
  function openDialog(id) { const d = $('#' + id); if (!d.open) d.showModal(); return d; }
  function closeDialog(id) { const d = $('#' + id); if (d.open) d.close(); }
  document.addEventListener('click', e => { const c = e.target.closest('[data-close]'); if (c) c.closest('dialog').close(); });
  $$('dialog.sheet').forEach(d => d.addEventListener('click', e => { if (e.target === d) d.close(); }));
  async function copyText(text, msg = '복사했어요.') {
    try { if (!navigator.clipboard?.writeText) throw 0; await navigator.clipboard.writeText(text); toast(msg); }
    catch { $('#copyText').value = text; openDialog('copyFallback'); $('#copyText').select(); }
  }
  function download(name, blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); }
  const fmtDist = m => m < 1000 ? `${Math.round(m / 10) * 10}m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0).replace(/\.0$/, '')}km`;
  // 거리 + 걸어서 걸리는 시간. 걸어서 25분이 넘으면 택시 거리로 안내
  const fmtTrip = m => { const w = C.walkMinutes(m); return w > 25 ? `${fmtDist(m)} · 택시 거리` : `${fmtDist(m)} · 걸어서 ${w}분`; };

  /* ── 반경 기준점 ── */
  function origin() {
    const c = view.center;
    if (c && typeof c === 'object') return c; // 지도에서 찍은 곳 {lat,lng} (GCJ-02)
    if (c) { const p = getPlace(c); if (C.hasCoord(p)) return p; view.center = null; }
    return view.me;
  }
  const originName = () => { const c = view.center; if (c && typeof c === 'object') return '지도에서 찍은 곳'; const p = c && getPlace(c); return p ? C.placeName(p) : '내 위치'; };
  const RADII = [300, 500, 1000, 2000, 5000];
  const usesDistance = () => view.sort === 'near' || view.radius > 0;

  /* ── 머리 ── */
  function renderHeader() {
    $('#tripTitle').textContent = trip.title;
    document.title = trip.title + ' · 상하이 포켓';
    const parts = [];
    if (trip.start) parts.push(`${C.dayLabel(trip.start, 1).replace(/ \(.\)/, '')} – ${C.dayLabel(trip.start, trip.days).replace(/ \(.\)/, '')}`);
    else parts.push(`${trip.days}일 여행`);
    if (trip.travelers) parts.push(trip.travelers);
    parts.push(`장소 ${trip.places.length}곳`);
    $('#tripMeta').textContent = parts.join('  |  ');
    $('#hotelBtn').classList.toggle('hidden', !hotels().length);
  }
  function hotels() { return trip.places.filter(p => p.cat === '숙소'); }
  $('#hotelBtn').onclick = () => {
    const list = hotels(); if (!list.length) return;
    const today = C.todayDay(trip.start, new Date(), trip.days);
    showPlace(list.find(p => p.day === today) || list[0]);
  };

  /* ── 탭 ── */
  function selectTab(tab) {
    view.tab = tab;
    $$('.tabs button').forEach(b => { if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    $$('.tab').forEach(s => s.classList.toggle('hidden', s.id !== 'tab-' + tab));
    if (tab === 'map') { renderMapControls(); initMap('big'); setTimeout(() => { maps.big.map.invalidateSize(); drawMap('big', true); }, 30); }
    if (tab === 'places') refreshSideMap();
    if (tab === 'plan') renderPlan();
    window.scrollTo({ top: 0 });
  }
  $$('.tabs button').forEach(b => b.onclick = () => selectTab(b.dataset.tab));
  document.addEventListener('click', e => {
    const go = e.target.closest('[data-go]');
    if (go) { selectTab('setup'); setTimeout(() => $('#' + go.dataset.go)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50); }
    const act = e.target.closest('[data-action]');
    if (act?.dataset.action === 'template') downloadTemplate();
    if (act?.dataset.action === 'add') openEdit(null);
  });

  /* ── 장소 목록 ── */
  function categories() {
    const set = new Set(C.CATEGORIES.filter(c => trip.places.some(p => p.cat === c)));
    trip.places.forEach(p => set.add(p.cat));
    return [...set];
  }
  function visiblePlaces() {
    const q = view.q.trim();
    let list = trip.places.map((p, i) => ({ p, i, hit: q ? C.matchPlace(p, q, dev.notes[p.id]) : null })).filter(({ p, hit }) =>
      (view.cat === '전체' || p.cat === view.cat) &&
      (!view.onlyFav || dev.fav[p.id]) &&
      (!view.hideVisited || !dev.visited[p.id]) &&
      (!view.onlyNoCoord || !C.hasCoord(p)) &&
      (!q || hit));
    const o = usesDistance() && origin();
    if (o) list.forEach(x => { x.d = C.hasCoord(x.p) ? C.distanceM(o, x.p) : Infinity; });
    if (o && view.radius) list = list.filter(x => x.d <= view.radius);
    if (o && view.sort === 'near') list.sort((a, b) => a.d - b.d);
    else if (view.sort === 'name') list.sort((a, b) => (a.p.ko || a.p.zh).localeCompare(b.p.ko || b.p.zh, 'ko'));
    else list.sort((a, b) => (a.p.day || 99) - (b.p.day || 99) || (a.p.order ?? 1e9) - (b.p.order ?? 1e9) || a.i - b.i);
    return list;
  }
  function stopLabel(p) {
    if (!p.day) return '';
    const n = C.dayPlaces(trip.places, p.day).findIndex(x => x.id === p.id) + 1;
    return `<span class="stop" style="${dayVars(p.day)}"><i>${p.day}</i>일차 ${n}번째</span>`;
  }
  function renderPlaces() {
    const cats = categories();
    if (view.cat !== '전체' && !cats.includes(view.cat)) view.cat = '전체';
    $('#cats').innerHTML = ['전체', ...cats].map(c => `<button type="button" class="chip" data-cat="${esc(c)}" aria-pressed="${view.cat === c}">${c === '전체' ? '전체' : catIcon(c) + ' ' + esc(c)}<b>${c === '전체' ? trip.places.length : trip.places.filter(p => p.cat === c).length}</b></button>`).join('');
    const list = visiblePlaces();
    $('#emptyPlaces').classList.toggle('hidden', trip.places.length > 0);
    $('#placeList').innerHTML = list.length ? list.map(({ p, d, hit }) => {
      const sub = [p.zh && p.ko ? esc(p.ko) : '', catIcon(p.cat) + ' ' + esc(p.cat)];
      if (p.id === view.center) sub.push('<span class="origin-tag">기준 장소</span>');
      else if (d != null && d !== Infinity) sub.push(fmtTrip(d));
      if (!C.hasCoord(p)) sub.push('<span class="warn">좌표 없음</span>');
      if (!p.zh) sub.push('<span class="warn">중국어 이름 없음</span>');
      if (dev.fav[p.id]) sub.unshift('<span class="fav-star">★</span>');
      return `<li class="place${dev.visited[p.id] ? ' visited' : ''}" style="${dayVars(p.day)}" data-id="${p.id}" tabindex="0" role="button" aria-label="${esc(C.placeName(p))} 자세히">
        <div class="place-main"><div class="place-zh${p.zh ? '' : ' ko-only'}"${p.zh ? ' lang="zh-CN"' : ''}>${esc(p.zh || p.ko || p.addr)}</div><div class="place-sub">${sub.filter(Boolean).join('<span aria-hidden="true">·</span>')}</div>${hitLine(hit)}</div>
        <div class="place-side">${stopLabel(p)}<button type="button" class="show-mini" data-show="${p.id}">보여주기</button></div></li>`;
    }).join('') : (trip.places.length ? `<li class="hint">${view.radius && origin() ? `${esc(originName())}에서 ${fmtDist(view.radius)} 안에 있는 장소가 없어요. 반경을 넓혀 보세요.` : '조건에 맞는 장소가 없어요.'}</li>` : '');
    // 검색어에는 맞는데 다른 조건 때문에 가려진 곳이 있으면 알려 준다
    const q = view.q.trim(), hidden = q ? trip.places.filter(p => C.matchPlace(p, q, dev.notes[p.id])).length - list.length : 0;
    $('#searchHidden').innerHTML = hidden > 0 ? `‘${esc(q)}’에 맞는 곳이 ${hidden}곳 더 있는데 분류·반경·체크 조건 때문에 가려졌어요. <button type="button" class="link-btn" id="clearFilters">조건 풀고 모두 보기</button>` : '';
    $('#searchHidden').classList.toggle('hidden', hidden <= 0);
    const noCoord = trip.places.filter(p => !C.hasCoord(p)).length;
    $('#noCoordWrap').classList.toggle('hidden', !noCoord && !view.onlyNoCoord);
    $('#noCoordN').textContent = noCoord;
    $('#radius').value = String(view.radius); $('#sort').value = view.sort;
    renderNearBar(list.length);
    refreshSideMap();
  }
  // 목록에 안 보이는 칸(메모·주소 등)에서 찾았으면 그 내용을 한 줄로 보여 준다
  const SHOWN = new Set(['ko', 'zh', 'cat', 'day']);
  function hitLine(hit) {
    const h = hit && hit.hits.find(x => !SHOWN.has(x.k));
    if (!h) return '';
    const t = h.text.replace(/\s+/g, ' '), i = t.toLowerCase().indexOf(h.term.toLowerCase());
    const from = i > 24 ? i - 18 : 0, part = t.slice(from, from + 60);
    return `<div class="place-hit"><b>${esc(h.label)}</b> ${from ? '…' : ''}${esc(part)}${from + 60 < t.length ? '…' : ''}</div>`;
  }
  $('#searchHidden').addEventListener('click', e => {
    if (!e.target.closest('#clearFilters')) return;
    Object.assign(view, { cat: '전체', onlyFav: false, hideVisited: false, onlyNoCoord: false, radius: 0, center: null });
    if (view.sort === 'near') view.sort = 'plan';
    ['#onlyFav', '#hideVisited', '#onlyNoCoord'].forEach(s => { $(s).checked = false; });
    renderAll();
  });
  // 반경·가까운 순을 쓸 때 기준점과 결과를 알려 주는 줄
  function renderNearBar(count) {
    const bar = $('#nearStatus');
    if (!usesDistance()) { bar.classList.add('hidden'); return; }
    if (!origin()) return; // 위치를 찾는 중이거나 실패: locate()가 쓴 문구를 그대로 둔다
    const name = esc(originName());
    const text = view.radius ? `<strong>${name}</strong>에서 ${fmtDist(view.radius)} 안 · ${count}곳` : `<strong>${name}</strong>에서 가까운 순`;
    const btns = [];
    if (view.center) btns.push('<button type="button" class="link-btn" data-near="me">내 위치 기준으로</button>');
    if (view.radius) btns.push(`<button type="button" class="link-btn" data-near="map">${typeof view.center === 'object' && view.center ? '지도에서 옮기기' : '지도로 보기'}</button>`);
    btns.push('<button type="button" class="link-btn" data-near="off">끄기</button>');
    bar.innerHTML = `<span>${text} <small>(직선거리)</small></span><span class="near-btns">${btns.join('')}</span>`;
    bar.classList.remove('hidden');
  }
  function setNear({ center = view.center, radius = view.radius, sort = view.sort } = {}) {
    view.center = center; view.radius = radius; view.sort = sort;
    if (usesDistance() && !origin()) locate(() => renderAll()); else renderAll();
  }
  $('#nearStatus').addEventListener('click', e => {
    const b = e.target.closest('[data-near]'); if (!b) return;
    if (b.dataset.near === 'me') setNear({ center: null });
    else if (b.dataset.near === 'map') { view.mapDay = 'near'; selectTab('map'); }
    else setNear({ center: null, radius: 0, sort: view.sort === 'near' ? 'plan' : view.sort });
  });
  $('#cats').onclick = e => { const b = e.target.closest('[data-cat]'); if (b) { view.cat = b.dataset.cat; renderPlaces(); } };
  $('#search').oninput = e => { view.q = e.target.value; renderPlaces(); };
  $('#onlyFav').onchange = e => { view.onlyFav = e.target.checked; renderPlaces(); };
  $('#hideVisited').onchange = e => { view.hideVisited = e.target.checked; renderPlaces(); };
  $('#onlyNoCoord').onchange = e => { view.onlyNoCoord = e.target.checked; renderPlaces(); };
  $('#sort').onchange = e => setNear({ sort: e.target.value });
  // 반경을 고르면 가까운 순으로 함께 정렬
  $('#radius').onchange = e => { const r = Number(e.target.value) || 0; setNear({ radius: r, sort: r ? 'near' : view.sort }); };
  $('#placeList').addEventListener('click', e => {
    const s = e.target.closest('[data-show]'); if (s) { e.stopPropagation(); showPlace(getPlace(s.dataset.show)); return; }
    const li = e.target.closest('.place'); if (li) openDetail(li.dataset.id);
  });
  $('#placeList').addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('place')) { e.preventDefault(); openDetail(e.target.dataset.id); } });
  $('#addPlace').onclick = () => openEdit(null);

  /* ── 내 위치 ── */
  function locate(done) {
    const st = $('#nearStatus');
    if (!navigator.geolocation) { st.textContent = '이 브라우저는 위치를 지원하지 않아요.'; st.classList.remove('hidden'); return; }
    st.textContent = '현재 위치를 찾는 중…'; st.classList.remove('hidden');
    navigator.geolocation.getCurrentPosition(pos => {
      const g = C.wgsToGcj(pos.coords.latitude, pos.coords.longitude);
      view.me = { lat: g.lat, lng: g.lng, wgs: { lat: pos.coords.latitude, lng: pos.coords.longitude } };
      done && done();
    }, err => {
      const msg = err.code === 1 ? '위치 권한이 꺼져 있어요. 아이폰은 설정 → 개인정보 보호 → 위치 서비스 → Safari에서 허용해 주세요. 장소를 눌러 ‘이 근처 장소 보기’를 쓰면 위치 없이도 볼 수 있어요.' : '위치를 찾지 못했어요. 잠시 후 다시 시도해 주세요.';
      if (!view.center) { view.radius = 0; if (view.sort === 'near') view.sort = 'plan'; renderPlaces(); }
      st.textContent = msg; st.classList.remove('hidden');
    }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
  }

  /* ── 상세 ── */
  function openDetail(id) {
    const p = getPlace(id); if (!p) return;
    view.detailId = id;
    const badges = [`<span class="badge">${catIcon(p.cat)} ${esc(p.cat)}</span>`];
    if (p.day) badges.push(`<span class="badge day" style="${dayVars(p.day)}">${p.day}일차${trip.start ? ' · ' + C.dayLabel(trip.start, p.day) : ''}</span>`);
    if (!C.hasCoord(p)) badges.push('<span class="badge warn">좌표 없음 · 이름으로 검색해요</span>');
    $('#dBadges').innerHTML = badges.join('');
    $('#dTitle').textContent = p.zh || p.ko || p.addr;
    $('#dTitle').lang = p.zh ? 'zh-CN' : 'ko';
    $('#dKo').textContent = p.zh ? p.ko : '';
    $('#dAddr').textContent = p.addr;
    // 폰에서는 고덕 앱을 바로 연다 (웹 주소는 Safari에서 웹페이지로만 열림). PC는 웹 주소
    const setLink = (el, href, text, app) => { el.href = href; el.textContent = text; if (app) { el.dataset.app = '1'; el.removeAttribute('target'); } else { delete el.dataset.app; el.target = '_blank'; } };
    const has = C.hasCoord(p);
    if (os === 'ios') {
      setLink($('#dNav'), `https://maps.apple.com/?daddr=${encodeURIComponent(p.addr || p.zh || p.ko)}&dirflg=d`, 'Apple 지도 길찾기', false);
      setLink($('#dAmap'), C.amapAppURL(p, 'nav', 'ios'), has ? '고덕 앱 길찾기' : '고덕 앱에서 찾기', true);
    } else if (os === 'android') {
      setLink($('#dNav'), C.amapAppURL(p, 'nav', 'android'), has ? '고덕 앱 길찾기' : '고덕 앱에서 찾기', true);
      setLink($('#dAmap'), C.amapAppURL(p, 'view', 'android'), has ? '고덕 앱에서 보기' : '고덕 앱에서 찾기', true);
      $('#dAmap').classList.toggle('hidden', !has);
    } else {
      setLink($('#dNav'), C.amapNavURL(p), '고덕 길찾기', false);
      setLink($('#dAmap'), C.amapMarkerURL(p), '고덕에서 보기', false);
    }
    if (os !== 'android') $('#dAmap').classList.remove('hidden');
    $('#dNear').classList.toggle('hidden', !has); $('#dFix').classList.toggle('hidden', has);
    const info = [];
    if (p.memo) info.push(['메모', p.memo]);
    if (p.hours) info.push(['영업시간', p.hours]);
    if (p.phone) info.push(['전화', p.phone]);
    if (C.hasCoord(p)) info.push(['좌표', `${p.lat}, ${p.lng}`]);
    $('#dInfo').innerHTML = info.map(([k, v]) => `<dt>${k}</dt><dd>${k === '전화' ? `<a href="tel:${esc(v.replace(/[^\d+]/g, ''))}">${esc(v)}</a>` : esc(v)}</dd>`).join('');
    const links = [`<a href="${esc(C.googleURL(p))}" target="_blank" rel="noopener">구글맵</a>`];
    if (os === 'ios' && has) links.push(`<a href="${esc(C.amapAppURL(p, 'view', 'ios'))}" data-app="1">고덕 앱에서 보기</a>`);
    if (os) links.push(`<a href="${esc(C.amapMarkerURL(p))}" target="_blank" rel="noopener">고덕 웹</a>`);
    if (os !== 'ios') links.push(`<a href="${esc(C.appleURL(p))}" target="_blank" rel="noopener">Apple 지도</a>`);
    if (p.src) links.push(`<a href="${esc(p.src)}" target="_blank" rel="noopener">출처 보기</a>`);
    $('#dLinks').innerHTML = links.join('');
    $('#dCopyName').disabled = !(p.zh || p.ko); $('#dCopyAddr').disabled = !p.addr;
    syncMine(p);
    $('#dNote').value = dev.notes[p.id] || '';
    openDialog('detail');
  }
  function syncMine(p) {
    const fav = !!dev.fav[p.id], vis = !!dev.visited[p.id];
    $('#dFav').setAttribute('aria-pressed', fav); $('#dFav').textContent = fav ? '★ 즐겨찾기' : '☆ 즐겨찾기';
    $('#dVisited').setAttribute('aria-pressed', vis); $('#dVisited').textContent = vis ? '✓ 다녀왔어요' : '다녀옴 표시';
  }
  const cur = () => getPlace(view.detailId);
  $('#dShow').onclick = () => showPlace(cur());
  $('#dCopyName').onclick = () => { const p = cur(); copyText(p.zh || p.ko, '이름을 복사했어요.'); };
  $('#dCopyAddr').onclick = () => copyText(cur().addr, '주소를 복사했어요.');
  $('#dCopyBoth').onclick = () => { const p = cur(); copyText([p.zh || p.ko, p.addr].filter(Boolean).join(' '), '복사했어요. 디디·택시앱 목적지 칸에 붙여넣으세요.'); };
  $('#dFav').onclick = () => { const p = cur(); if (dev.fav[p.id]) delete dev.fav[p.id]; else dev.fav[p.id] = 1; save(); syncMine(p); renderPlaces(); };
  $('#dVisited').onclick = () => { const p = cur(); if (dev.visited[p.id]) delete dev.visited[p.id]; else dev.visited[p.id] = 1; save(); syncMine(p); renderAll(); };
  let noteTimer; $('#dNote').oninput = e => { clearTimeout(noteTimer); const id = view.detailId, v = e.target.value.slice(0, 500); noteTimer = setTimeout(() => { if (v.trim()) dev.notes[id] = v; else delete dev.notes[id]; save(); }, 400); };
  $('#dEdit').onclick = () => { closeDialog('detail'); openEdit(view.detailId); };
  $('#dFix').onclick = () => { closeDialog('detail'); openEdit(view.detailId, { coord: true }); };
  $('#dNear').onclick = () => {
    const id = view.detailId; closeDialog('detail');
    view.cat = '전체'; view.q = ''; $('#search').value = ''; view.onlyNoCoord = false; $('#onlyNoCoord').checked = false;
    selectTab('places'); setNear({ center: id, radius: view.radius || 1000, sort: 'near' });
  };
  // 고덕 앱 열기: 앱이 없으면 아무 일도 안 일어나므로 잠시 뒤 안내
  let appTimer;
  document.addEventListener('click', e => {
    if (!e.target.closest('a[data-app]')) return;
    clearTimeout(appTimer);
    appTimer = setTimeout(() => { if (!document.hidden) toast(`고덕 앱이 안 열렸다면 아래 ‘고덕 웹’을 누르세요. 앱은 ${os === 'ios' ? 'App Store' : '앱 스토어'}에서 ‘高德地图’를 검색해 설치해요.`, 6000); }, 2500);
  });
  const cancelApp = () => clearTimeout(appTimer);
  document.addEventListener('visibilitychange', cancelApp); window.addEventListener('pagehide', cancelApp); window.addEventListener('blur', cancelApp);
  $('#dDelete').onclick = () => {
    const p = cur(); if (!confirm(`‘${C.placeName(p)}’을(를) 목록에서 지울까요?`)) return;
    trip.places = trip.places.filter(x => x.id !== p.id); delete dev.visited[p.id]; delete dev.fav[p.id]; delete dev.notes[p.id];
    save(); closeDialog('detail'); renderAll(); toast('지웠어요.');
  };

  /* ── 크게 보기 ── */
  let wakeLock = null, showCopy = '';
  function openShow({ lead = '', main = '', sub = '', pinyin = '', ko = '', copy = '' }) {
    $('#sLead').textContent = lead; $('#sLead').hidden = !lead;
    $('#sMain').textContent = main;
    $('#sSub').textContent = sub; $('#sSub').hidden = !sub;
    $('#sPinyin').textContent = pinyin; $('#sPinyin').hidden = !pinyin;
    $('#sKo').textContent = ko; $('#sKo').hidden = !ko;
    showCopy = copy || [main, sub].filter(Boolean).join('\n');
    openDialog('show');
    if ('wakeLock' in navigator) navigator.wakeLock.request('screen').then(l => { wakeLock = l; }).catch(() => {});
  }
  $('#show').addEventListener('close', () => { wakeLock?.release().catch(() => {}); wakeLock = null; });
  $('#sCopy').onclick = () => copyText(showCopy, '복사했어요.');
  function showPlace(p) {
    if (!p) return;
    const mainZh = !!p.zh;
    openShow({ lead: DRIVER_LEAD, main: p.zh || p.ko || p.addr, sub: p.addr, ko: [p.ko, p.zh ? '' : '중국어 이름이 없어 한국어로 보여요. 정보 고치기에서 중국어 이름을 넣어 주세요.'].filter(Boolean).join(' · '), copy: [p.zh || p.ko, p.addr].filter(Boolean).join('\n') });
    $('#sMain').lang = mainZh ? 'zh-CN' : 'ko';
  }

  /* ── 편집 ── */
  function dayOptions(sel) { return `<option value="">미정</option>` + Array.from({ length: trip.days }, (_, i) => `<option value="${i + 1}"${sel === i + 1 ? ' selected' : ''}>${i + 1}일차${trip.start ? ' · ' + C.dayLabel(trip.start, i + 1) : ''}</option>`).join(''); }
  // 좌표 도우미: 지금 적힌 이름·주소로 구글맵 검색을 연다
  function updateFind() {
    const f = $('#editForm'), v = k => f.elements[k].value.trim();
    // 중국어 이름(지점명 포함)만으로 찾는 게 가장 잘 맞고, 긴 주소를 붙이면 결과가 안 나오는 일이 많다
    const q = v('zh') || v('addr') || (v('ko') ? v('ko') + ' 上海' : '');
    $('#eFind').href = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q || '上海');
    $('#eFind').classList.toggle('hidden', !q);
  }
  ['ko', 'zh', 'addr'].forEach(k => $('#editForm').elements[k].addEventListener('input', updateFind));
  function openEdit(id, { coord = false } = {}) {
    view.editId = id;
    const p = id ? getPlace(id) : { cat: view.cat !== '전체' ? view.cat : '' };
    const f = $('#editForm');
    f.reset();
    $('#catList').innerHTML = [...new Set([...C.CATEGORIES, ...categories()])].map(c => `<option value="${esc(c)}">`).join('');
    f.elements.day.innerHTML = dayOptions(p.day);
    for (const k of ['ko', 'zh', 'addr', 'cat', 'hours', 'phone', 'memo', 'link', 'src']) f.elements[k].value = p[k] || '';
    f.elements.lat.value = p.lat ?? ''; f.elements.lng.value = p.lng ?? '';
    updateFind();
    $('#eTitle').textContent = coord ? '좌표 채우기' : id ? '정보 고치기' : '장소 추가';
    $('#quickInfo').textContent = coord
      ? (matchMedia('(pointer: fine)').matches
        ? '① ‘구글맵에서 찾기’로 연 창에서 맞는 장소를 누르고 ② 주소창 링크를 복사해 ③ 이 칸에 붙여넣은 뒤 저장하세요.'
        : '① ‘구글맵에서 찾기’로 장소를 열고 ② 공유 → 복사(또는 지도를 길게 눌러 나온 좌표 숫자 복사) ③ ‘복사한 내용 붙여넣기’ 후 저장하세요.')
      : '붙여넣으면 이름·주소·좌표를 알아서 나눠 채워요.';
    openDialog('edit');
    // 폰에서는 바로 키보드가 뜨지 않게 새 장소일 때도 포커스를 옮기지 않는다
    if (id || matchMedia('(pointer: fine)').matches) setTimeout(() => (id && !coord ? f.elements.ko : f.elements.quick).focus(), 50);
  }
  function fillFromShare(text) {
    const f = $('#editForm'), info = $('#quickInfo'), s = C.parseShareText(text);
    const put = (k, v) => { if (v && !f.elements[k].value.trim()) f.elements[k].value = v; };
    put('ko', s.ko); put('zh', s.zh); put('addr', s.addr);
    // 좌표가 든 링크는 기존(검색) 링크를 바꿔 넣는다
    if (s.link && (s.lat != null || !f.elements.link.value.trim())) f.elements.link.value = s.link;
    if (s.lat != null) { f.elements.lat.value = s.lat; f.elements.lng.value = s.lng; }
    const got = [s.zh || s.ko ? '이름' : '', s.addr ? '주소' : '', s.lat != null ? '좌표' : ''].filter(Boolean);
    const notes = [];
    if (s.lat == null) notes.push(s.short ? '짧은 공유 링크라 좌표는 없어요. 좌표 없이도 저장되고, 고덕은 이름으로 검색해서 열어요.' : '좌표는 없어요. 좌표 없이도 저장돼요.');
    else if (s.precision === 'view') notes.push('지도 화면 중심 좌표라 조금 다를 수 있어요.');
    if (s.addr && !C.isChineseText(s.addr)) notes.push('주소가 중국어가 아니에요. 고덕에서 중국어 주소를 복사해 넣으면 기사님께 보여주기 좋아요.');
    if (!got.length) info.textContent = s.short ? '짧은 링크에는 이름·좌표가 없어요. 지도 앱에서 공유 → ‘복사’로 이름까지 함께 복사하거나, 이름을 직접 적어 주세요.' : '알아볼 수 있는 내용이 없어요. 이름을 직접 적어 주세요.';
    else info.textContent = `${got.join('·')}를 채웠어요. ${notes.join(' ')}`;
  }
  $('#editForm').elements.quick.addEventListener('input', e => { if (e.target.value.trim()) fillFromShare(e.target.value); });
  $('#quickPaste').onclick = async () => {
    try {
      const t = await navigator.clipboard.readText();
      if (!t.trim()) { toast('복사한 내용이 없어요.'); return; }
      $('#editForm').elements.quick.value = t; fillFromShare(t);
    } catch { toast('붙여넣기 권한이 없어요. 위 칸을 길게 눌러 ‘붙여넣기’를 골라 주세요.'); $('#editForm').elements.quick.focus(); }
  };
  $('#editForm').addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target, v = k => f.elements[k].value.trim();
    if (!v('ko') && !v('zh') && !v('addr')) { toast(v('link') ? '링크에 이름이 없어요. 한국어 이름이나 중국어 이름을 한 칸 적어 주세요.' : '이름이나 주소를 하나 이상 넣어 주세요.'); f.elements.ko.focus(); return; }
    const latS = v('lat'), lngS = v('lng');
    let lat = null, lng = null;
    if (latS || lngS) {
      const c = C.parseCoordText(`${latS},${lngS}`);
      if (!c || !latS || !lngS) { toast('위도와 경도를 숫자로 둘 다 넣어 주세요.'); return; }
      ({ lat, lng } = c);
      if (!C.inChina(lat, lng)) { if (!confirm('중국 밖 좌표예요. 그래도 저장할까요?')) return; }
    }
    const data = C.sanitizePlace({ id: view.editId || '', ko: v('ko'), zh: v('zh'), addr: v('addr'), cat: v('cat'), day: v('day'), hours: v('hours'), phone: v('phone'), memo: f.elements.memo.value, link: v('link'), src: v('src'), lat, lng });
    if (view.editId) {
      const i = trip.places.findIndex(p => p.id === view.editId), old = trip.places[i];
      if (old.day !== data.day) delete data.order; else if (old.order) data.order = old.order;
      trip.places[i] = data;
    } else { delete data.id; C.assignIds([data], new Set(trip.places.map(p => p.id))); trip.places.push(data); }
    if (data.day && data.order == null) data.order = Math.max(0, ...C.dayPlaces(trip.places, data.day).map(p => p.order || 0)) + 1;
    save(); closeDialog('edit'); renderAll(); toast(view.editId ? '고쳤어요.' : '추가했어요.');
  });

  /* ── 일정 ── */
  function renderPlan() {
    const today = C.todayDay(trip.start, new Date(), trip.days);
    const blocks = [];
    for (let d = 1; d <= trip.days; d++) blocks.push(lineHTML(d, C.dayPlaces(trip.places, d), today === d));
    const rest = trip.places.filter(p => !p.day);
    if (rest.length) blocks.push(lineHTML(0, rest, false));
    $('#dayLines').innerHTML = blocks.join('') || '<p class="hint">장소를 먼저 가져오세요.</p>';
  }
  function lineHTML(d, list, isToday) {
    const onMap = list.filter(C.hasCoord).length;
    const head = d ? `<span class="roundel">${d}</span><div><div class="line-title">${d}일차</div><div class="line-date">${trip.start ? C.dayLabel(trip.start, d) + ' · ' : ''}${list.length}곳</div></div>${isToday ? '<span class="today">오늘</span>' : ''}${onMap ? `<button type="button" class="line-map" data-mapday="${d}">지도에서 동선</button>` : ''}`
      : `<span class="roundel">?</span><div><div class="line-title">아직 일차를 정하지 않은 곳</div><div class="line-date">장소를 눌러 ‘정보 고치기’에서 일차를 고르세요 · ${list.length}곳</div></div>`;
    const gaps = d ? C.legs(list) : [];
    const st = list.map((p, i) => `<li class="station${dev.visited[p.id] ? ' visited' : ''}"><span class="dot">${d ? i + 1 : ''}</span>
      <div class="st-main" data-id="${p.id}" role="button" tabindex="0">${gaps[i] != null ? `<div class="st-leg">앞 장소에서 ${fmtTrip(gaps[i])}</div>` : ''}<div class="st-zh"${p.zh ? ' lang="zh-CN"' : ''}>${esc(p.zh || p.ko || p.addr)}</div><div class="st-ko">${esc([p.zh ? p.ko : '', catIcon(p.cat) + ' ' + p.cat].filter(Boolean).join(' · '))}</div></div>
      ${d ? `<div class="st-move"><button type="button" data-move="-1" data-id="${p.id}" aria-label="위로" ${i === 0 ? 'disabled' : ''}>▲</button><button type="button" data-move="1" data-id="${p.id}" aria-label="아래로" ${i === list.length - 1 ? 'disabled' : ''}>▼</button></div>` : '<span></span>'}</li>`).join('');
    return `<section class="line${d ? '' : ' unassigned'}" style="${dayVars(d)}">
      <div class="line-head">${head}</div>${list.length ? `<ol class="stations">${st}</ol>` : '<p class="line-empty">아직 장소가 없어요.</p>'}</section>`;
  }
  $('#dayLines').addEventListener('click', e => {
    const md = e.target.closest('[data-mapday]'); if (md) { view.mapDay = md.dataset.mapday; selectTab('map'); return; }
    const m = e.target.closest('[data-move]');
    if (m) {
      const p = getPlace(m.dataset.id), list = C.dayPlaces(trip.places, p.day).map(x => x.id), i = list.indexOf(p.id), j = i + Number(m.dataset.move);
      if (j < 0 || j >= list.length) return;
      [list[i], list[j]] = [list[j], list[i]]; C.renumberDay(trip.places, p.day, list); save(); renderPlan(); renderPlaces(); return;
    }
    const s = e.target.closest('.st-main'); if (s) openDetail(s.dataset.id);
  });
  $('#dayLines').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList.contains('st-main')) openDetail(e.target.dataset.id); });

  /* ── 지도 ── */
  const maps = {};
  // Esri 영문 지도는 상하이에서 13단계까지만 그림이 있어(그 위로는 'Map data not yet available') 고덕 영문 지도를 기본으로 씀
  const AMAP = lang => ({ url: `https://webrd0{s}.is.autonavi.com/appmaptile?lang=${lang}&size=1&scale=1&style=8&x={x}&y={y}&z={z}`, opt: { subdomains: '1234', maxNativeZoom: 18, maxZoom: 19, attribution: '&copy; 高德地图' }, wgs: false });
  const TILES = { en: AMAP('en'), amap: AMAP('zh_cn') };
  if (!TILES[dev.tiles]) dev.tiles = 'en';
  const tileWgs = () => TILES[dev.tiles].wgs;
  const toMap = p => { if (!tileWgs()) return [p.lat, p.lng]; const w = C.gcjToWgs(p.lat, p.lng); return [w.lat, w.lng]; };
  const meLL = () => tileWgs() ? [view.me.wgs.lat, view.me.wgs.lng] : [view.me.lat, view.me.lng];
  function initMap(key) {
    if (maps[key] || typeof L === 'undefined') return maps[key];
    const el = $(key === 'big' ? '#bigMap' : '#sideMap');
    const map = L.map(el, { zoomControl: true, attributionControl: true }).setView([31.2304, 121.4737], 12);
    map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
    const m = { map, tiles: null, layer: L.layerGroup().addTo(map), me: null, fitted: '' };
    maps[key] = m; setTiles(m);
    if (key === 'big') {
      let hadPopup = false;
      map.on('preclick', () => { hadPopup = !!el.querySelector('.leaflet-popup'); });
      map.on('click', e => { if (view.mapDay === 'near' && !hadPopup) moveCenter(e.latlng); });
    }
    map.on('popupopen', e => { const b = e.popup.getElement().querySelector('[data-pop]'); if (b) b.onclick = () => openDetail(b.dataset.pop); });
    return m;
  }
  function setTiles(m) { if (m.tiles) m.map.removeLayer(m.tiles); const t = TILES[dev.tiles] || TILES.en; m.tiles = L.tileLayer(t.url, t.opt).addTo(m.map); }
  function nearList() {
    const o = origin(); if (!o || !view.radius) return [];
    return trip.places.filter(p => C.hasCoord(p) && C.distanceM(o, p) <= view.radius);
  }
  function mapPlaces(key) {
    if (key === 'side') return visiblePlaces().map(x => x.p);
    const d = view.mapDay;
    if (d === 'near') return nearList();
    return trip.places.filter(p => d === 'all' || (d === 'none' ? !p.day : p.day === Number(d)));
  }
  const isDay = d => d !== 'all' && d !== 'none' && d !== 'near';
  function drawMap(key, fit) {
    const m = maps[key]; if (!m) return;
    m.layer.clearLayers();
    const list = mapPlaces(key).filter(C.hasCoord), pts = [];
    for (const p of list) {
      const ll = toMap(p); pts.push(ll);
      const n = p.day ? C.dayPlaces(trip.places, p.day).findIndex(x => x.id === p.id) + 1 : '';
      const cls = 'pin' + (p.cat === '숙소' ? ' hotel' : '') + (dev.visited[p.id] ? ' visited' : '') + (p.id === view.center && (key === 'side' || view.mapDay === 'near') ? ' origin' : '');
      const icon = L.divIcon({ className: '', html: `<div class="${cls}" style="${dayVars(p.day)}">${p.cat === '숙소' ? '🛏' : n}</div>`, iconSize: [28, 28], iconAnchor: [14, 14] });
      L.marker(ll, { icon, title: C.placeName(p) }).bindPopup(`<div class="pop-zh"${p.zh ? ' lang="zh-CN"' : ''}>${esc(p.zh || p.ko)}</div><div>${esc(p.zh ? p.ko : '')}</div><button type="button" class="pop-btn" data-pop="${p.id}">자세히</button>`).addTo(m.layer);
    }
    let bounds = pts.length ? L.latLngBounds(pts) : null;
    // 반경 원
    const o = origin();
    if (o && view.radius && (key === 'side' ? usesDistance() : view.mapDay === 'near')) {
      const c = L.circle(toMap(o), { radius: view.radius, color: '#0D4F52', weight: 1.5, fillColor: '#0D4F52', fillOpacity: .07, interactive: false }).addTo(m.layer);
      bounds = bounds ? bounds.extend(c.getBounds()) : c.getBounds();
      if (typeof view.center === 'object' && view.center) {
        const mk = L.marker(toMap(o), { draggable: key === 'big', keyboard: false, title: '반경 기준 (끌어서 옮기기)', icon: L.divIcon({ className: '', html: '<div class="center-pin"></div>', iconSize: [30, 30], iconAnchor: [15, 15] }) }).addTo(m.layer);
        mk.on('dragend', () => moveCenter(mk.getLatLng()));
      }
    }
    // 일차 동선: 흰 테두리 + 노선색 실선
    if (key === 'big' && isDay(view.mapDay)) {
      const route = C.dayPlaces(trip.places, Number(view.mapDay)).filter(C.hasCoord).map(toMap);
      if (route.length > 1) {
        L.polyline(route, { color: '#fff', weight: 5.5, opacity: .85, lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(m.layer);
        L.polyline(route, { color: DAY_COLORS[(Number(view.mapDay) - 1) % 10][0], weight: 3, opacity: .95, lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(m.layer);
      }
    }
    if (view.me) { L.marker(meLL(), { icon: L.divIcon({ className: '', html: '<div class="me-dot"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }), interactive: false }).addTo(m.layer); }
    if (key === 'big') renderRouteInfo();
    // 반경 보기에서는 기준점을 옮겨도 화면이 튀지 않게, 반경을 바꿀 때만 다시 맞춘다
    const sig = key === 'big' && view.mapDay === 'near' ? 'near' + view.radius : (bounds ? bounds.toBBoxString() : '') + view.radius;
    if ((fit || sig !== m.fitted) && bounds) { m.map.fitBounds(bounds.pad(0.12), { maxZoom: 17 }); m.fitted = sig; }
  }
  const fromMap = ll => { if (!tileWgs()) return { lat: +ll.lat.toFixed(6), lng: +ll.lng.toFixed(6) }; const g = C.wgsToGcj(ll.lat, ll.lng); return { lat: +g.lat.toFixed(6), lng: +g.lng.toFixed(6) }; };
  function moveCenter(ll) { view.center = fromMap(ll); if (view.sort !== 'near') view.sort = 'near'; renderAll(); }
  // 반경 보기 켜기: 기준이 없으면 지금 지도 가운데를 기준으로
  function startNear() {
    if (!view.radius) view.radius = 1000;
    if (!origin()) view.center = maps.big ? fromMap(maps.big.map.getCenter()) : { lat: 31.2304, lng: 121.4737 };
    view.sort = 'near'; view.mapDay = 'near';
  }
  function renderRouteInfo() {
    const d = view.mapDay, el = $('#routeInfo');
    let text = '';
    if (isDay(d)) {
      const list = C.dayPlaces(trip.places, Number(d)), on = list.filter(C.hasCoord).length;
      const total = C.legs(list.filter(C.hasCoord)).reduce((a, b) => a + (b || 0), 0);
      text = !list.length ? `${d}일차에 넣은 장소가 없어요.` : `${d}일차 ${list.length}곳` + (on > 1 ? ` · 순서대로 이으면 약 ${fmtDist(total)} (직선거리)` : '') + (on < list.length ? ` · 좌표 없는 ${list.length - on}곳은 지도에 안 나와요` : '');
    } else if (d === 'near') text = `${originName()}에서 ${fmtDist(view.radius)} 안 · ${nearList().length}곳`;
    else {
      const list = mapPlaces('big'), on = list.filter(C.hasCoord).length;
      if (on < list.length) text = `${list.length}곳 중 ${on}곳이 지도에 있어요. 좌표 없는 곳은 장소를 눌러 ‘좌표 채우기’로 넣을 수 있어요.`;
    }
    $('#mapRadius').classList.toggle('hidden', d !== 'near');
    $('#mapRadius .chips').innerHTML = RADII.map(r => `<button type="button" class="chip" data-r="${r}" aria-pressed="${view.radius === r}">${fmtDist(r)}</button>`).join('') + '<button type="button" class="chip" data-r="0">끄기</button>';
    el.textContent = text; el.classList.toggle('hidden', !text);
  }
  function refreshSideMap() {
    if (!matchMedia('(min-width: 1000px)').matches || view.tab !== 'places') return;
    initMap('side'); setTimeout(() => { maps.side.map.invalidateSize(); drawMap('side'); }, 30);
  }
  matchMedia('(min-width: 1000px)').addEventListener('change', refreshSideMap);
  function renderMapControls() {
    const chips = [['all', '모든 장소', '']];
    for (let d = 1; d <= trip.days; d++) chips.push([String(d), `${d}일차`, dayVars(d)]);
    if (trip.places.some(p => !p.day)) chips.push(['none', '일차 미정', '']);
    chips.push(['near', view.radius && origin() ? `◎ 반경 ${fmtDist(view.radius)}` : '◎ 반경 보기', '']);
    if (!chips.some(c => c[0] === String(view.mapDay))) view.mapDay = 'all';
    $('#mapDays').innerHTML = chips.map(([v, label, st]) => `<button type="button" class="chip${st ? ' day-chip' : ''}" data-md="${v}" style="${st}" aria-pressed="${String(view.mapDay) === v}">${st ? '<i class="swatch" aria-hidden="true"></i>' : ''}${label}</button>`).join('');
    $('#tiles').value = dev.tiles;
  }
  $('#mapDays').onclick = e => {
    const b = e.target.closest('[data-md]'); if (!b) return;
    if (b.dataset.md === 'near') { startNear(); renderAll(); drawMap('big', true); return; }
    view.mapDay = b.dataset.md; renderMapControls(); drawMap('big', true);
  };
  $('#mapRadius').onclick = e => {
    const b = e.target.closest('[data-r]'); if (!b) return;
    const r = Number(b.dataset.r);
    if (!r) { view.radius = 0; view.center = null; if (view.sort === 'near') view.sort = 'plan'; view.mapDay = 'all'; renderAll(); drawMap('big', true); return; }
    view.radius = r; renderAll();
  };
  $('#tiles').onchange = e => { dev.tiles = e.target.value; save(); for (const k in maps) { setTiles(maps[k]); drawMap(k, true); } };
  $('#locate').onclick = () => locate(() => { drawMap('big'); if (maps.big) maps.big.map.setView(meLL(), 16); });

  /* ── 회화 ── */
  const PHRASES = [
    ['택시', [
      ['이 주소로 가 주세요', '师傅，请去这个地址。', 'Shīfu, qǐng qù zhège dìzhǐ.'],
      ['여기서 세워 주세요', '请在这里停车。', 'Qǐng zài zhèlǐ tíngchē.'],
      ['트렁크 좀 열어 주세요', '请开一下后备箱。', 'Qǐng kāi yíxià hòubèixiāng.'],
      ['천천히 가 주세요', '请开慢一点。', 'Qǐng kāi màn yìdiǎn.'],
    ]],
    ['식당', [
      ['맵지 않게 해 주세요', '不要辣，谢谢。', 'Bú yào là, xièxie.'],
      ['고수 빼 주세요', '不要香菜。', 'Bú yào xiāngcài.'],
      ['맵지 않게, 고수도 빼 주세요', '不要辣，也不要香菜。', 'Bú yào là, yě bú yào xiāngcài.'],
      ['이거 하나 주세요', '这个，来一份。', 'Zhège, lái yí fèn.'],
      ['추천 메뉴가 뭐예요?', '有什么推荐的菜？', 'Yǒu shénme tuījiàn de cài?'],
      ['사진 메뉴판 있나요?', '有带图片的菜单吗？', 'Yǒu dài túpiàn de càidān ma?'],
      ['계산할게요', '买单。', 'Mǎidān.'],
      ['포장해 주세요', '请帮我打包。', 'Qǐng bāng wǒ dǎbāo.'],
      ['땅콩 알레르기가 있어요', '我对花生过敏。', 'Wǒ duì huāshēng guòmǐn.'],
    ]],
    ['쇼핑·결제', [
      ['얼마예요?', '多少钱？', 'Duōshao qián?'],
      ['조금 깎아 주실 수 있나요?', '可以便宜一点吗？', 'Kěyǐ piányi yìdiǎn ma?'],
      ['알리페이 되나요?', '可以用支付宝吗？', 'Kěyǐ yòng Zhīfùbǎo ma?'],
      ['카드 되나요?', '可以刷卡吗？', 'Kěyǐ shuākǎ ma?'],
      ['그냥 구경할게요', '我只是看看。', 'Wǒ zhǐshì kànkan.'],
      ['영수증 주세요', '请给我小票。', 'Qǐng gěi wǒ xiǎopiào.'],
    ]],
    ['도움 요청', [
      ['화장실 어디예요?', '洗手间在哪里？', 'Xǐshǒujiān zài nǎlǐ?'],
      ['중국어를 못해요', '我不会说中文。', 'Wǒ bú huì shuō Zhōngwén.'],
      ['길을 잃었어요', '我迷路了。', 'Wǒ mílù le.'],
      ['도와주세요', '请帮帮我。', 'Qǐng bāngbang wǒ.'],
      ['가장 가까운 지하철역이 어디예요?', '最近的地铁站在哪里？', 'Zuìjìn de dìtiězhàn zài nǎlǐ?'],
      ['근처에 약국 있나요?', '附近有药店吗？', 'Fùjìn yǒu yàodiàn ma?'],
      ['병원에 가야 해요', '我需要去医院。', 'Wǒ xūyào qù yīyuàn.'],
      ['여기에 적어 주세요', '请写在这里。', 'Qǐng xiě zài zhèlǐ.'],
    ]],
    ['숙소', [
      ['체크인할게요', '我要办理入住。', 'Wǒ yào bànlǐ rùzhù.'],
      ['짐 맡길 수 있나요?', '可以寄存行李吗？', 'Kěyǐ jìcún xíngli ma?'],
      ['체크아웃할게요', '我要退房。', 'Wǒ yào tuìfáng.'],
      ['택시 좀 불러 주세요', '请帮我叫一辆出租车。', 'Qǐng bāng wǒ jiào yí liàng chūzūchē.'],
    ]],
  ];
  function renderTalk() {
    $('#phrases').innerHTML = PHRASES.map(([g, list], gi) => `<div class="phrase-group"><h3>${g}</h3><div class="phrase-grid">${list.map(([ko, zh, py], i) => `<button type="button" class="phrase" data-ph="${gi}-${i}"><span class="ph-ko">${esc(ko)}</span><span class="ph-zh" lang="zh-CN">${esc(zh)}</span><span class="ph-py">${esc(py)}</span></button>`).join('')}</div></div>`).join('');
  }
  $('#phrases').onclick = e => { const b = e.target.closest('[data-ph]'); if (!b) return; const [g, i] = b.dataset.ph.split('-').map(Number); const [ko, zh, py] = PHRASES[g][1][i]; openShow({ main: zh, pinyin: py, ko, copy: zh }); };
  function calc(from) {
    const r = Number($('#rate').value);
    if (!(r > 0)) { if (from) toast('환율을 먼저 넣어 주세요.'); return; }
    if (from === 'krw') { const k = Number($('#krw').value); $('#cny').value = $('#krw').value === '' ? '' : Math.round(k / r * 100) / 100; }
    else { const c = Number($('#cny').value); $('#krw').value = $('#cny').value === '' ? '' : Math.round(c * r); }
  }
  $('#cny').oninput = () => calc('cny'); $('#krw').oninput = () => calc('krw');
  $('#rate').oninput = e => { dev.rate = e.target.value; save(); calc(); };

  /* ── 엑셀 읽기 ── */
  let xlsxLoading = null;
  function loadXLSX() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    return xlsxLoading ||= new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'vendor/xlsx.full.min.js'; s.onload = () => res(window.XLSX); s.onerror = () => { xlsxLoading = null; rej(new Error('엑셀 도구를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.')); }; document.head.append(s); });
  }
  function decodeText(buf) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
    catch { return new TextDecoder('euc-kr').decode(buf); } // 한글 엑셀의 ‘CSV(쉼표로 분리)’ 저장 형식
  }
  async function handleFile(file) {
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) { toast('파일이 너무 커요. 15MB 이하로 올려 주세요.'); return; }
    try {
      toast('파일을 읽는 중…');
      const X = await loadXLSX(), buf = await file.arrayBuffer();
      const isText = /\.(csv|tsv|txt)$/i.test(file.name);
      const wb = isText ? X.read(decodeText(buf), { type: 'string', cellDates: true, raw: false }) : X.read(buf, { type: 'array', cellDates: true });
      const name = wb.SheetNames.find(n => /장소|목록|리스트|list/i.test(n) && !/예시|사용법/.test(n)) || wb.SheetNames.find(n => !/예시|사용법|설명/.test(n)) || wb.SheetNames[0];
      const ws = wb.Sheets[name];
      if (!ws || !ws['!ref']) { toast('시트가 비어 있어요.'); return; }
      const range = X.utils.decode_range(ws['!ref']), rows = [];
      for (let r = range.s.r; r <= Math.min(range.e.r, range.s.r + 2000); r++) {
        const row = [];
        for (let c = range.s.c; c <= Math.min(range.e.c, range.s.c + 40); c++) {
          const cell = ws[X.utils.encode_cell({ r, c })];
          if (!cell) { row.push(''); continue; }
          const v = cell.t === 'd' ? cell.v : cell.t === 'n' ? cell.v : (cell.w ?? cell.v ?? '');
          row.push(cell.l && cell.l.Target ? { v, h: cell.l.Target } : v);
        }
        rows.push(row);
      }
      reviewImport(C.rowsToPlaces(rows, { tripStart: trip.start }), { source: file.name + (wb.SheetNames.length > 1 ? ` · ‘${name}’ 시트` : '') });
    } catch (err) { console.error(err); toast(err.message || '파일을 읽지 못했어요.'); }
    finally { $('#fileInput').value = ''; }
  }
  $('#fileInput').onchange = e => handleFile(e.target.files[0]);
  $('#pasteImport').onclick = () => {
    const t = $('#pasteBox').value; if (!t.trim()) { toast('붙여넣은 내용이 없어요.'); return; }
    if (/#(d|join)=/.test(t)) { handleIncoming(t); return; }
    reviewImport(C.rowsToPlaces(C.textToRows(t), { tripStart: trip.start }), { source: '붙여넣은 내용' });
  };
  let dragDepth = 0;
  window.addEventListener('dragenter', e => { if (e.dataTransfer?.types?.includes('Files')) { dragDepth++; selectTab('setup'); $('#dropZone').hidden = false; } });
  window.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('#dropZone').hidden = true; } });
  window.addEventListener('dragover', e => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); });
  window.addEventListener('drop', e => { if (!e.dataTransfer?.files?.length) return; e.preventDefault(); dragDepth = 0; $('#dropZone').hidden = true; handleFile(e.dataTransfer.files[0]); });

  const ISSUE_TEXT = {
    'no-coord': ['좌표가 없어요', '지도에는 안 나오지만, 고덕은 중국어 이름으로 검색해서 열어요.'],
    'short-link': ['짧은 구글 링크라 좌표를 못 읽었어요', 'PC에서 링크를 열고 주소창의 긴 링크로 바꿔 주세요.'],
    'search-link': ['구글맵 검색 링크라 좌표가 없어요', '이름으로 검색만 하는 링크예요. 기사님 화면·복사·길찾기는 그대로 되고, 지도에만 안 나와요. 가져온 뒤 장소를 눌러 ‘좌표 채우기’로 넣을 수 있어요.'],
    'view-coord': ['지도 화면 중심 좌표예요', '장소를 눌러 연 링크가 아니라 위치가 조금 다를 수 있어요.'],
    'outside': ['중국 밖 좌표예요', '위도·경도 순서를 확인해 주세요.'],
    'no-zh': ['중국어 이름이 없어요', '기사님 화면에 한국어가 나와요.'],
    'no-addr': ['중국어 주소가 없어요', '이름만으로 찾아가야 해요.'],
  };
  function reviewImport(result, { source, sharedTrip } = {}) {
    if (!result.places.length) { toast('읽을 장소를 찾지 못했어요. 첫 줄에 ‘한국어 이름’, ‘중국어 이름’ 같은 머리글이 있는지 확인해 주세요.'); return; }
    view.pending = { result, sharedTrip };
    const ps = result.places, coord = ps.filter(C.hasCoord).length, zh = ps.filter(p => p.zh).length, days = ps.filter(p => p.day).length;
    $('#rTitle').textContent = sharedTrip ? `‘${sharedTrip.title}’ 목록을 받았어요` : '가져오기 확인';
    $('#rSummary').innerHTML = [
      `<div class="r-stat"><b>${ps.length}</b>곳</div>`,
      `<div class="r-stat${coord < ps.length ? ' warn' : ''}"><b>${coord}</b>곳 좌표 있음</div>`,
      `<div class="r-stat${zh < ps.length ? ' warn' : ''}"><b>${zh}</b>곳 중국어 이름</div>`,
      `<div class="r-stat"><b>${days}</b>곳 일차 지정</div>`,
    ].join('') + (source ? `<p class="hint" style="grid-column:1/-1">${esc(source)}${result.headerFound === false ? ' · 머리글을 못 찾아 양식 순서대로 읽었어요' : ''}</p>` : '');
    const groups = {};
    for (const it of result.issues) for (const c of it.codes) (groups[c] ||= []).push(it);
    $('#rIssues').innerHTML = Object.entries(groups).filter(([c]) => c !== 'no-addr' || groups[c].length < ps.length).map(([c, list]) => `<p><strong>${ISSUE_TEXT[c][0]} (${list.length})</strong> ${ISSUE_TEXT[c][1]}</p><ul>${list.slice(0, 12).map(i => `<li>${i.row ? i.row + '행 ' : ''}${esc(i.name)}</li>`).join('')}${list.length > 12 ? `<li>외 ${list.length - 12}곳</li>` : ''}</ul>`).join('');
    const hasCurrent = trip.places.length > 0;
    $('.r-mode').classList.toggle('hidden', !hasCurrent);
    $$('.r-mode input').forEach(i => { i.checked = i.value === (sharedTrip ? 'replace' : 'merge'); });
    openDialog('review');
  }
  $('#rApply').onclick = () => {
    const { result, sharedTrip } = view.pending || {}; if (!result) return;
    const mode = trip.places.length ? ($('.r-mode input:checked')?.value || 'merge') : 'replace';
    const merged = C.mergePlaces(trip.places, result.places, mode);
    const stats = merged.stats; delete merged.stats;
    trip.places = merged;
    if (sharedTrip && (mode === 'replace' || !trip.start)) Object.assign(trip, { title: sharedTrip.title, travelers: sharedTrip.travelers, start: sharedTrip.start, days: sharedTrip.days });
    if (result.tripStart && !trip.start) trip.start = result.tripStart;
    trip = C.sanitizeTrip(trip);
    // 사라진 장소의 기기 기록 정리는 하지 않는다: 다시 가져오면 체크가 살아나도록 둔다
    save(); closeDialog('review'); view.pending = null; renderAll(); selectTab('places');
    toast(mode === 'replace' ? `${trip.places.length}곳으로 목록을 만들었어요.` : `${stats.added}곳 추가, ${stats.updated}곳 갱신했어요.`);
  };

  /* ── 엑셀 양식 · 내보내기 ── */
  const EXAMPLES = [
    ['예원', '豫园', '上海市黄浦区福佑路168号', '', '', '관광', 1, 1, '아침 일찍 가면 한산해요', '', '', ''],
    ['와이탄', '外滩', '上海市黄浦区中山东一路', '', '', '관광', 1, 2, '야경', '', '', ''],
    ['(구글맵 링크만 넣어도 돼요)', '', '', '', 'https://www.google.com/maps/place/…/data=…!3d31.2272!4d121.4921', '맛집', 2, '', '이름·좌표는 링크에서 자동으로 읽어요', '', '', ''],
  ];
  const HOWTO = [
    ['상하이 포켓 엑셀 양식 사용법'], [''],
    ['1. ‘장소 목록’ 시트에 한 줄에 한 곳씩 적으세요. 머리글(첫 줄)은 지우지 마세요.'],
    ['2. 중국어 이름·주소는 구글맵, 고덕, 블로그에서 복사해 붙여넣으세요. 기사님께 보여줄 때 이 칸을 써요.'],
    ['3. 좌표는 PC 구글맵에서 장소를 오른쪽 클릭하면 나오는 "31.23, 121.47" 숫자를 붙여넣거나, 주소창 링크를 ‘구글맵 링크’ 칸에 넣으면 자동으로 읽어요.'],
    ['4. 폰에서 만든 maps.app.goo.gl 짧은 링크에는 좌표가 없어요. PC에서 열어 주소창의 긴 링크를 넣어 주세요.'],
    ['5. ‘일차’는 1, 2, 3처럼 숫자로 적거나 날짜(2027-01-10)를 적어도 돼요. ‘순서’는 그날 방문 순서예요.'],
    ['6. ‘분류’는 숙소·맛집·카페·관광·쇼핑·교통 중에서 고르면 아이콘이 붙어요. 숙소로 적은 곳은 ‘숙소로 가기’ 버튼에 쓰여요.'],
    ['7. 다 적으면 앱의 준비 탭 → 엑셀·CSV 파일 올리기.'],
  ];
  const COL_WIDTHS = [16, 16, 34, 22, 40, 8, 6, 6, 30, 14, 14, 30].map(wch => ({ wch }));
  async function downloadTemplate() {
    try {
      const X = await loadXLSX(), wb = X.utils.book_new();
      const main = X.utils.aoa_to_sheet([C.TEMPLATE_HEADERS]); main['!cols'] = COL_WIDTHS;
      const ex = X.utils.aoa_to_sheet([C.TEMPLATE_HEADERS, ...EXAMPLES]); ex['!cols'] = COL_WIDTHS;
      const how = X.utils.aoa_to_sheet(HOWTO); how['!cols'] = [{ wch: 110 }];
      X.utils.book_append_sheet(wb, main, '장소 목록'); X.utils.book_append_sheet(wb, ex, '작성 예시'); X.utils.book_append_sheet(wb, how, '사용법');
      X.writeFile(wb, '상하이_장소_양식.xlsx');
    } catch (err) { toast(err.message || '양식을 만들지 못했어요.'); }
  }
  $('#exportXlsx').onclick = async () => {
    if (!trip.places.length) { toast('내보낼 장소가 없어요.'); return; }
    const X = await loadXLSX().catch(e => { toast(e.message); });
    if (!X) return;
    const rows = trip.places.map(p => [p.ko, p.zh, p.addr, C.hasCoord(p) ? `${p.lat}, ${p.lng}` : '', p.link, p.cat, p.day || '', p.order || '', p.memo, p.hours, p.phone, p.src]);
    const ws = X.utils.aoa_to_sheet([C.TEMPLATE_HEADERS, ...rows]); ws['!cols'] = COL_WIDTHS;
    const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, '장소 목록');
    X.writeFile(wb, `상하이_장소_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };
  $('#exportJson').onclick = () => download(`상하이포켓_백업_${new Date().toISOString().slice(0, 10)}.json`, new Blob([JSON.stringify({ app: 'shanghai-pocket-eunju', v: 1, savedAt: new Date().toISOString(), trip, device: dev }, null, 1)], { type: 'application/json' }));
  $('#jsonInput').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (data.app !== 'shanghai-pocket-eunju' || !data.trip) throw new Error('이 앱의 백업 파일이 아니에요.');
      if (trip.places.length && !confirm('지금 목록을 백업 파일 내용으로 바꿀까요?')) return;
      trip = C.sanitizeTrip(data.trip);
      const d = data.device || {};
      for (const k of ['visited', 'fav', 'notes']) if (d[k] && typeof d[k] === 'object') dev[k] = Object.assign({}, dev[k], d[k]);
      save(); renderAll(); toast('백업을 불러왔어요.');
    } catch (err) { toast(err.message || '백업 파일을 읽지 못했어요.'); }
  };
  $('#resetAll').onclick = () => {
    if (syncer.token) { toast('함께 쓰는 중에는 모두 지울 수 없어요. 먼저 ‘이 기기 연결 해제’를 눌러 주세요.'); return; }
    if (!confirm('이 기기에 저장된 목록·체크·메모를 모두 지울까요? 되돌릴 수 없어요.')) return;
    trip = C.defaultTrip(); dev = { visited: {}, fav: {}, notes: {}, rate: dev.rate, bigText: dev.bigText, tiles: dev.tiles };
    save(); renderAll(); toast('모두 지웠어요.');
  };

  /* ── 여행 정보 ── */
  function fillTripForm() { const f = $('#tripForm'); f.elements.title.value = trip.title; f.elements.travelers.value = trip.travelers; f.elements.start.value = trip.start; f.elements.days.value = trip.days; }
  $('#tripForm').onsubmit = e => {
    e.preventDefault(); const f = e.target;
    const days = Number(f.elements.days.value), maxUsed = Math.max(0, ...trip.places.map(p => p.day || 0));
    if (days < maxUsed && !confirm(`${maxUsed}일차까지 장소가 있어요. ${days}일로 줄이면 ${days + 1}일차부터는 ‘미정’이 돼요. 계속할까요?`)) return;
    if (days < maxUsed) trip.places.forEach(p => { if (p.day > days) { delete p.day; delete p.order; } });
    trip = C.sanitizeTrip({ ...trip, title: f.elements.title.value, travelers: f.elements.travelers.value, start: f.elements.start.value, days });
    save(); renderAll(); toast('여행 정보를 저장했어요.');
  };

  /* ── 공유 링크 ── */
  function appURL() { return location.origin + location.pathname; }
  async function shareURL() { return appURL() + '#d=' + await C.encodeShare(trip); }
  $('#shareLink').onclick = async () => {
    if (syncer.token) { sendInvite(); return; }
    if (!trip.places.length) { toast('보낼 장소가 없어요.'); return; }
    const url = await shareURL();
    $('#shareInfo').textContent = `링크 길이 ${url.length.toLocaleString()}자 · 카카오톡에 그대로 붙여넣어 보내세요.${url.length > 7000 ? ' 링크가 길어서 일부 메신저에서 잘릴 수 있어요. 그럴 땐 백업 파일을 보내 주세요.' : ''}`;
    if (navigator.share && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ title: trip.title, text: `${trip.title} 장소 목록`, url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    copyText(url, '공유 링크를 복사했어요. 카카오톡에 붙여넣어 보내세요.');
  };
  $('#shareQR').onclick = () => showQR();
  async function showQR() {
    const invite = !!syncer.token;
    if (!invite && !trip.places.length) { toast('보낼 장소가 없어요.'); return; }
    const url = invite ? syncer.inviteURL(appURL()) : await shareURL();
    $('#qTitle').textContent = invite ? '초대 QR · 폰 카메라로 찍으세요' : '폰 카메라로 찍으세요';
    try {
      const qr = qrcode(0, 'L'); qr.addData(url, 'Byte'); qr.make();
      $('#qBox').innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
      $('#qInfo').textContent = (invite ? '찍은 폰이 같은 목록을 함께 쓰게 돼요. ' : '') + '아이폰은 기본 카메라 앱으로 비추면 링크가 떠요. 열 때는 Safari를 쓰세요.';
    } catch {
      $('#qBox').innerHTML = '<p>목록이 길어서 QR 하나에 담기지 않아요.</p>';
      $('#qInfo').textContent = '‘공유 링크 복사’로 카카오톡에 보내 주세요.';
    }
    openDialog('qr');
  }
  async function importShare(code) {
    try {
      const shared = await C.decodeShare(code);
      reviewImport({ places: shared.places, issues: [], tripStart: shared.start }, { sharedTrip: shared, source: '공유 링크' });
    } catch (err) { toast(err.message || '공유 링크를 열지 못했어요.'); }
  }
  // 받은 링크: 초대 링크(#join=)면 함께 쓰기에 참여, 공유 링크(#d=)면 목록 가져오기
  function handleIncoming(text) {
    const token = S.readToken(text);
    if (token) { joinRoom(token); return true; }
    const m = String(text || '').match(/#d=([\w-]+)/);
    if (m) { importShare(m[1]); return true; }
    toast('받은 링크 전체를 붙여넣어 주세요.'); return false;
  }
  $('#linkImport').onclick = () => handleIncoming($('#linkBox').value);
  $('#clipImport').onclick = async () => {
    try { const t = await navigator.clipboard.readText(); if (!/#(d|join)=/.test(t)) { toast('복사한 내용에 받은 링크가 없어요.'); return; } handleIncoming(t); }
    catch { toast('붙여넣기 권한이 없어요. 아래 칸에 길게 눌러 붙여넣어 주세요.'); selectTab('setup'); $('#linkBox').focus(); }
  };

  /* ── 함께 쓰기 (동기화) ── */
  const S = window.PocketSync;
  const SYNC_KEY = 'shanghai-pocket-eunju-sync-v1', BEFORE_KEY = 'shanghai-pocket-eunju-before-join-v1';
  function isEditing() {
    const a = document.activeElement;
    return $('#edit').open || $('#review').open || !!(a && (a.closest('#tripForm') || a.id === 'dNote'));
  }
  function afterRemote() {
    saveLocal(); renderAll();
    if ($('#detail').open) { if (getPlace(view.detailId)) openDetail(view.detailId); else closeDialog('detail'); }
  }
  function syncText(s) {
    if (!s.connected) return '';
    if (s.failed) return s.failed === '오프라인' ? `오프라인 · 연결되면 자동으로 보내요${s.pending ? ` (${s.pending}건 대기)` : ''}` : `연결 대기 · ${s.failed}`;
    if (s.busy) return '동기화 중…';
    if (s.pending) return `보낼 내용 ${s.pending}건`;
    return '함께 쓰는 중 · 5초마다 새 내용 확인';
  }
  function renderSync(s) {
    const text = syncText(s);
    $('#syncPill').textContent = s.connected ? (s.failed ? '● 연결 대기' : s.busy || s.pending ? '● 동기화 중' : '● 함께 쓰는 중') : '';
    $('#syncPill').classList.toggle('hidden', !s.connected);
    $('#syncPill').classList.toggle('off', !!s.failed);
    $('#syncStatus').textContent = s.connected ? text : '지금은 이 기기에만 저장돼요.';
    $('#syncOff').classList.toggle('hidden', s.connected);
    $('#syncOn').classList.toggle('hidden', !s.connected);
    $('#syncCreate').disabled = s.busy;
    $('#shareTitle').textContent = s.connected ? '다른 폰 초대하기' : '폰으로 보내기';
    $('#shareDesc').textContent = s.connected ? '함께 쓰는 중이에요. 초대 링크나 QR을 받은 폰도 같은 목록을 보고 고칠 수 있어요.' : '지금 목록을 링크 하나로 만들어요. 카카오톡으로 보내고 폰에서 열면 그대로 들어가요. 각자 체크한 ‘다녀옴’과 내 메모는 지워지지 않아요.';
    $('#shareLink').textContent = s.connected ? '초대 링크 보내기' : '공유 링크 복사';
  }
  syncer = S.createSync({
    getState: () => ({ trip, visited: dev.visited, fav: dev.fav }),
    applyState: s => { trip = s.trip; dev.visited = s.visited; dev.fav = s.fav; afterRemote(); },
    sanitizeTrip: C.sanitizeTrip, storage: localStorage, storageKey: SYNC_KEY, onStatus: renderSync, isEditing,
  });
  async function sendInvite() {
    const url = syncer.inviteURL(appURL());
    if (navigator.share && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ title: trip.title, text: `${trip.title} · 함께 쓰기 초대`, url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    copyText(url, '초대 링크를 복사했어요. 카카오톡으로 보내 주세요.');
  }
  $('#syncCreate').onclick = async () => {
    if (!trip.places.length && !confirm('목록이 비어 있어요. 그래도 함께 쓰기를 시작할까요?')) return;
    try { await syncer.create(); toast('함께 쓰기를 시작했어요. 초대 링크를 보내 주세요.'); sendInvite(); }
    catch (err) { toast(err.message || '시작하지 못했어요.'); }
  };
  $('#syncInvite').onclick = () => sendInvite();
  $('#syncQR').onclick = () => showQR();
  $('#syncNow').onclick = () => syncer.sync();
  $('#syncLeave').onclick = () => {
    if (syncer.pending && !confirm(`아직 못 보낸 내용이 ${syncer.pending}건 있어요. 그래도 연결을 해제할까요?`)) return;
    if (!confirm('이 기기의 함께 쓰기 연결을 해제할까요? 지금 목록은 이 기기에 그대로 남고, 다른 폰에는 영향이 없어요.')) return;
    syncer.leave(); toast('연결을 해제했어요.');
  };
  async function joinRoom(token) {
    if (token === syncer.token) { toast('이미 함께 쓰는 목록이에요.'); syncer.sync(); return; }
    if (syncer.pending && !confirm('지금 함께 쓰는 목록에 아직 못 보낸 내용이 있어요. 새 목록으로 바꿀까요?')) return;
    if (trip.places.length && !syncer.token && !confirm('받은 초대 목록으로 바꿀까요? 이 기기의 지금 목록은 따로 보관해 둬요.')) return;
    try {
      if (!syncer.token) try { localStorage.setItem(BEFORE_KEY, JSON.stringify({ trip, dev })); } catch { /* 공간 부족 */ }
      await syncer.join(token);
      selectTab('places'); toast(`‘${trip.title}’ 함께 쓰기에 참여했어요.`);
    } catch (err) { toast(err.message || '참여하지 못했어요.'); }
  }
  document.addEventListener('focusout', () => setTimeout(() => syncer.resume(), 150));
  ['edit', 'review'].forEach(id => $('#' + id).addEventListener('close', () => setTimeout(() => syncer.resume(), 150)));
  window.addEventListener('online', () => syncer.sync());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncer.sync(); });
  setInterval(() => { if (!document.hidden) syncer.sync(); }, 5000);

  /* ── 아이폰·카카오톡 안내 ── */
  function renderBanner() {
    const b = $('#banner'); let html = '';
    if (isKakao) {
      html = `<strong>카카오톡 안에서 열렸어요.</strong> 여기서 불러온 목록은 카카오톡을 닫으면 찾기 어려워요. ${isIOS ? 'Safari' : '크롬'}로 열어 주세요.<div class="row"><a class="btn primary" href="kakaotalk://web/openExternal?url=${encodeURIComponent(location.href)}">${isIOS ? 'Safari' : '기본 브라우저'}로 열기</a></div>`;
    } else if (isIOS && !isStandalone && !dev.hideIosTip) {
      html = `<strong>아이폰 홈 화면에 추가해 두세요.</strong> 아래쪽 공유 버튼 <span aria-label="공유 아이콘">⬆︎</span> → ‘홈 화면에 추가’. Safari에서만 쓰면 7일 넘게 안 열었을 때 목록이 지워질 수 있어요.<div class="row"><button class="btn ghost" type="button" id="iosTipDone">알겠어요</button></div>`;
    } else if (isIOS && isStandalone && !trip.places.length) {
      html = `<strong>홈 화면 앱은 Safari와 저장 공간이 따로예요.</strong> 카카오톡에서 받은 초대 링크를 길게 눌러 복사한 뒤 아래 버튼을 누르세요. 한 번만 하면 돼요.<div class="row"><button class="btn primary" type="button" data-clip>복사한 링크 불러오기</button></div>`;
    }
    b.innerHTML = html; b.classList.toggle('hidden', !html);
    $('#iosTipDone')?.addEventListener('click', () => { dev.hideIosTip = true; save(); renderBanner(); });
    b.querySelector('[data-clip]')?.addEventListener('click', () => $('#clipImport').click());
  }

  /* ── 기타 설정 ── */
  $('#bigText').onchange = e => { dev.bigText = e.target.checked; document.documentElement.classList.toggle('big', dev.bigText); save(); };
  $('#bookmarklet').href = C.BOOKMARKLET;
  $('#bookmarklet').addEventListener('click', e => { e.preventDefault(); toast('이 버튼은 누르지 말고 북마크바로 끌어다 놓으세요.'); });

  function renderAll() { renderHeader(); renderPlaces(); renderPlan(); renderMapControls(); fillTripForm(); renderBanner(); if (maps.big && view.tab === 'map') drawMap('big'); }

  /* ── 시작 ── */
  document.documentElement.classList.toggle('big', !!dev.bigText);
  $('#bigText').checked = !!dev.bigText;
  $('#rate').value = dev.rate || '';
  renderTalk(); renderAll(); syncer.start();
  // 카카오톡 인앱 브라우저에서는 주소를 남겨 둬야 ‘Safari로 열기’로 같은 링크가 넘어간다
  if (/^#(d|join)=/.test(location.hash)) { const incoming = location.hash; if (!isKakao) history.replaceState(null, '', location.pathname + location.search); handleIncoming(incoming); }
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
