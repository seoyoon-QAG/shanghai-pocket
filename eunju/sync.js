/* 상하이 포켓 · 은주 에디션 – 함께 쓰기(동기화).
   기존 가족 앱의 공용 서버(키별 버전 저장소)를 그대로 쓴다. 서버 코드는 바꾸지 않는다.
   방(room)은 초대 토큰으로 구분되며, 토큰 원문은 서버에 저장되지 않는다. 이 파일에 토큰은 없다. */
(function (root) {
  'use strict';
  const API = 'https://shanghai-pocket-family-sync.seoyoon-gravity.chatgpt.site/api/';
  const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const clone = x => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  /* 서버가 허용하는 키 접두어 안에서 은주 앱 데이터를 표현한다.
     tripDays/meta  여행 정보 · custom/<id> 장소 · order 장소 순서 · visited/<id> 다녀옴 · favs/<id> 즐겨찾기 */
  function flatten(trip, shared) {
    const out = { 'tripDays/meta': { title: trip.title, travelers: trip.travelers, start: trip.start, days: trip.days } };
    for (const p of trip.places) {
      const v = {};
      for (const [k, val] of Object.entries(p)) if (val !== undefined && val !== null && val !== '') v[k] = val;
      out['custom/' + p.id] = v;
    }
    out.order = trip.places.map(p => p.id);
    for (const id of Object.keys(shared.visited || {})) if (shared.visited[id]) out['visited/' + id] = 1;
    for (const id of Object.keys(shared.fav || {})) if (shared.fav[id]) out['favs/' + id] = 1;
    return out;
  }
  function inflate(records, sanitizeTrip) {
    const meta = records['tripDays/meta']?.value || {};
    const order = Array.isArray(records.order?.value) ? records.order.value : [];
    const rank = new Map(order.map((id, i) => [id, i]));
    const places = [], visited = {}, fav = {};
    for (const [key, r] of Object.entries(records)) {
      if (r == null || r.value == null) continue;
      const slash = key.indexOf('/'), name = slash < 0 ? key : key.slice(0, slash), id = slash < 0 ? '' : key.slice(slash + 1);
      if (name === 'custom' && id && typeof r.value === 'object') places.push({ ...r.value, id });
      else if (name === 'visited' && id && r.value) visited[id] = 1;
      else if (name === 'favs' && id && r.value) fav[id] = 1;
    }
    places.sort((a, b) => (rank.has(a.id) ? rank.get(a.id) : 1e9) - (rank.has(b.id) ? rank.get(b.id) : 1e9) || String(a.id).localeCompare(String(b.id)));
    const trip = sanitizeTrip({ ...meta, places });
    return { trip, visited, fav };
  }
  function readToken(value) {
    const v = String(value || '').trim();
    if (TOKEN_RE.test(v)) return v;
    const m = v.match(/#join=([A-Za-z0-9_-]{43})(?![A-Za-z0-9_-])/);
    return m ? m[1] : '';
  }

  /* 동기화 엔진. 브라우저와 Node 테스트에서 같은 코드를 쓴다. */
  function createSync(opts) {
    const { getState, applyState, sanitizeTrip, storage, storageKey, onStatus = () => {}, isEditing = () => false, fetchImpl, api = API, now = () => Date.now() } = opts;
    let config = { token: '', remote: {}, pending: {}, strikes: {} };
    let lastFlat = {}, busy = false, timer = null, failed = '', deferred = false, lastOk = 0;
    try { const s = JSON.parse(storage.getItem(storageKey) || 'null'); if (s && TOKEN_RE.test(s.token)) config = { token: s.token, remote: s.remote || {}, pending: s.pending || {}, strikes: s.strikes || {} }; } catch { /* 처음 */ }

    function save() { try { storage.setItem(storageKey, JSON.stringify(config)); } catch { failed = '기기 저장 공간이 부족해요.'; } }
    const pendingCount = () => Object.keys(config.pending).length;
    function status() {
      const s = { connected: !!config.token, busy, failed, pending: pendingCount(), lastOk };
      onStatus(s); return s;
    }
    function current() { const s = getState(); return flatten(s.trip, s); }
    function schedule(ms) { clearTimeout(timer); timer = setTimeout(() => { timer = null; sync(); }, ms); }

    /* 화면에서 무엇이든 저장할 때마다 호출: 바뀐 키만 전송 대기에 넣는다 */
    function record() {
      const flat = current();
      if (config.token) {
        for (const key of new Set([...Object.keys(lastFlat), ...Object.keys(flat)])) {
          const value = own(flat, key) ? flat[key] : null, old = own(lastFlat, key) ? lastFlat[key] : null;
          if (!eq(value, old)) { const prior = config.pending[key]; config.pending[key] = { value: clone(value), baseVersion: prior ? prior.baseVersion : (config.remote[key]?.version || 0) }; }
        }
        save(); schedule(650);
      }
      lastFlat = clone(flat); status();
    }
    function applyRemote() {
      if (!config.token) return;
      if (isEditing()) { deferred = true; return; }
      deferred = false;
      const records = clone(config.remote);
      for (const [key, p] of Object.entries(config.pending)) records[key] = { value: p.value, version: config.remote[key]?.version || 0 };
      const next = inflate(records, sanitizeTrip);
      applyState(next);
      lastFlat = clone(flatten(next.trip, next));
    }
    async function request(path, { method = 'GET', data, token = config.token } = {}) {
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      const t = setTimeout(() => controller && controller.abort(), 15000);
      try {
        const headers = {}; if (token) headers.Authorization = 'Bearer ' + token; if (data !== undefined) headers['Content-Type'] = 'application/json';
        const r = await (fetchImpl || fetch)(api + path, { method, headers, body: data !== undefined ? JSON.stringify(data) : undefined, cache: 'no-store', signal: controller?.signal });
        const json = (r.headers.get('Content-Type') || '').includes('application/json') ? await r.json() : null;
        if (!r.ok && r.status !== 409) throw Error(r.status === 401 ? '초대 링크가 올바르지 않아요. 링크를 다시 받아 주세요.' : r.status === 429 ? '요청이 많아요. 잠시 후 다시 연결해요.' : r.status === 413 ? '저장 한도를 넘었어요.' : '서버에 연결하지 못했어요.');
        return { status: r.status, data: json };
      } finally { clearTimeout(t); }
    }
    async function sync() {
      if (!config.token || busy) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) { failed = '오프라인'; status(); return; }
      busy = true; status();
      const token = config.token;
      const sent = Object.entries(config.pending).slice(0, 100).map(([key, p]) => ({ key, value: clone(p.value), baseVersion: p.baseVersion }));
      let again = false;
      try {
        const { data } = await request(sent.length ? 'sync' : 'family', sent.length ? { method: 'POST', data: { operations: sent } } : {});
        if (token !== config.token) return;
        const remote = Object.fromEntries(data.entries.map(r => [r.key, { value: r.value, version: r.version }]));
        for (const op of sent) {
          const p = config.pending[op.key], r = remote[op.key];
          if (!p) continue;
          if (eq(r ? r.value : null, op.value)) {
            if (eq(p.value, op.value)) delete config.pending[op.key]; else p.baseVersion = r ? r.version : 0;
            delete config.strikes[op.key];
          } else {
            // 같은 항목을 동시에 고친 경우: 나중에 저장한 내 변경을 반영한다. 세 번 연속 밀리면 상대 변경을 따른다.
            config.strikes[op.key] = (config.strikes[op.key] || 0) + 1;
            if (config.strikes[op.key] >= 3) { delete config.pending[op.key]; delete config.strikes[op.key]; }
            else { p.baseVersion = r ? r.version : 0; again = true; }
          }
        }
        const changed = !eq(config.remote, remote);
        config.remote = remote; failed = ''; lastOk = now(); save();
        if (changed || sent.length) applyRemote();
        if (pendingCount()) again = true;
      } catch (e) {
        failed = (typeof navigator !== 'undefined' && navigator.onLine === false) ? '오프라인' : (e.name === 'AbortError' ? '응답이 늦어요' : e.message);
      } finally {
        busy = false; status();
        if (again && !failed) schedule(150);
      }
    }
    async function create() {
      if (config.token) return config.token;
      const entries = Object.entries(current()).map(([key, value]) => ({ key, value }));
      busy = true; status();
      try {
        const { data } = await request('families', { method: 'POST', token: '', data: { entries } });
        config = { token: data.token, remote: Object.fromEntries(data.entries.map(r => [r.key, { value: r.value, version: r.version }])), pending: {}, strikes: {} };
        failed = ''; lastOk = now(); save(); applyRemote();
        return config.token;
      } finally { busy = false; status(); }
    }
    async function join(value) {
      const token = readToken(value);
      if (!token) throw Error('받은 초대 링크 전체를 붙여넣어 주세요.');
      if (token === config.token) { await sync(); return false; }
      busy = true; status();
      try {
        const { data } = await request('family', { token });
        config = { token, remote: Object.fromEntries(data.entries.map(r => [r.key, { value: r.value, version: r.version }])), pending: {}, strikes: {} };
        failed = ''; lastOk = now(); save(); applyRemote();
        return true;
      } finally { busy = false; status(); }
    }
    function leave() { config = { token: '', remote: {}, pending: {}, strikes: {} }; failed = ''; save(); status(); }
    function start() {
      lastFlat = clone(current());
      if (config.token) { applyRemote(); sync(); }
      status();
    }
    return {
      record, sync, create, join, leave, start, status,
      resume() { if (deferred) applyRemote(); },
      get token() { return config.token; },
      get pending() { return pendingCount(); },
      inviteURL(base) { return config.token ? base + '#join=' + config.token : ''; },
    };
  }

  const api = { API, flatten, inflate, readToken, createSync, TOKEN_RE };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.PocketSync = api;
})(typeof self !== 'undefined' ? self : this);
