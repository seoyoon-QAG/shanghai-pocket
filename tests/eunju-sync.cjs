/* 은주 에디션 동기화: family-server/route.ts와 같은 규칙의 가짜 서버로 두 기기를 시험한다. */
const assert = require('node:assert/strict');
const C = require('../eunju/core.js');
const S = require('../eunju/sync.js');

// ── route.ts 규칙을 옮긴 메모리 서버 ──
function validKey(k) { return typeof k === 'string' && k.length < 250 && /^(overrides|custom|deleted|favs|visited|plans|checklist|order|photos|checks|ratings|members|sources|tripDays|tripOrder|tripStart)(\/[^\u0000-\u001f]{1,180})*$/.test(k) && !k.split('/').some(p => ['__proto__', 'constructor', 'prototype'].includes(p)); }
function makeServer() {
  const rooms = new Map(); let n = 0; const log = [];
  const snap = room => [...room.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, r]) => ({ key, value: JSON.parse(r.value), version: r.version }));
  const res = (status, data) => ({ ok: status < 300, status, headers: { get: () => 'application/json' }, json: async () => data });
  async function fetchImpl(url, { method, headers = {}, body }) {
    const path = url.replace(S.API, ''); log.push(method + ' ' + path);
    const data = body ? JSON.parse(body) : null;
    if (path === 'families' && method === 'POST') {
      const token = ('t' + (++n)).padEnd(43, 'x'); const room = new Map();
      for (const r of data.entries) { if (!validKey(r.key)) return res(400, { error: 'key' }); const v = JSON.stringify(r.value); if (v.length > 30000) return res(400, { error: 'value' }); room.set(r.key, { value: v, version: 1 }); }
      rooms.set(token, room); return res(201, { token, entries: snap(room) });
    }
    const room = rooms.get((headers.Authorization || '').replace('Bearer ', ''));
    if (!room) return res(401, { error: 'family_required' });
    if (path === 'family') return res(200, { entries: snap(room) });
    if (path === 'sync') {
      if (data.operations.length > 100) return res(400, { error: 'operations' });
      for (const o of data.operations) { if (!validKey(o.key)) return res(400, { error: 'operation' }); }
      for (const o of data.operations) {
        const v = JSON.stringify(o.value), cur = room.get(o.key);
        if (o.baseVersion === 0) { if (!cur) room.set(o.key, { value: v, version: 1 }); }
        else if (cur && cur.version === o.baseVersion) room.set(o.key, { value: v, version: cur.version + 1 });
      }
      const conflicts = data.operations.filter(o => JSON.stringify(JSON.parse(room.get(o.key)?.value ?? 'null')) !== JSON.stringify(o.value));
      return res(conflicts.length ? 409 : 200, { entries: snap(room), conflicts });
    }
    return res(404, {});
  }
  return { fetchImpl, rooms, log };
}
function memStorage() { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; }

// ── 기기 하나를 흉내 낸다 (app.js가 하는 일과 같은 연결) ──
function device(server, name) {
  const d = { name, trip: C.defaultTrip(), visited: {}, fav: {}, applied: 0, editing: false };
  d.sync = S.createSync({
    getState: () => d, applyState: s => { d.trip = s.trip; d.visited = s.visited; d.fav = s.fav; d.applied++; },
    sanitizeTrip: C.sanitizeTrip, storage: memStorage(), storageKey: 'k', fetchImpl: server.fetchImpl, isEditing: () => d.editing,
  });
  d.sync.start();
  d.change = fn => { fn(d); d.sync.record(); };
  return d;
}
const tick = ms => new Promise(r => setTimeout(r, ms));
async function settle(...devs) { for (let i = 0; i < 8; i++) { await tick(700); for (const d of devs) await d.sync.sync(); } }

(async () => {
  assert.equal(S.readToken('https://x/eunju/#join=' + 'a'.repeat(43)), 'a'.repeat(43));
  assert.equal(S.readToken('#d=zzz'), '');

  // flatten → inflate 왕복: 순서, 다녀옴, 즐겨찾기 유지. 모든 키가 서버 허용 형식
  const places = C.rowsToPlaces([['한국어 이름', '중국어 이름', '좌표', '일차'], ['예원', '豫园', '31.2272,121.4921', '1'], ['와이탄', '外滩', '', '1'], ['신천지', '新天地', '', '']]).places;
  const trip = C.sanitizeTrip({ title: '은주와 어머니의 상하이', start: '2027-01-10', places });
  const flat = S.flatten(trip, { visited: { [places[1].id]: 1 }, fav: { [places[2].id]: 1 } });
  for (const k of Object.keys(flat)) assert.ok(validKey(k), '서버 허용 키: ' + k);
  const back = S.inflate(Object.fromEntries(Object.entries(flat).map(([k, v]) => [k, { value: v, version: 1 }])), C.sanitizeTrip);
  assert.deepEqual(back.trip.places.map(p => p.zh), ['豫园', '外滩', '新天地']);
  assert.equal(back.trip.start, '2027-01-10'); assert.equal(back.trip.places[0].lat, 31.2272);
  assert.ok(back.visited[places[1].id]); assert.ok(back.fav[places[2].id]);

  const server = makeServer();
  const pc = device(server, 'PC'), mom = device(server, '어머니');

  // PC에서 목록을 만들고 방 생성 → 어머니 폰이 초대 링크로 참여
  pc.change(d => { d.trip = C.sanitizeTrip({ ...trip }); });
  const token = await pc.sync.create();
  assert.match(token, S.TOKEN_RE);
  await mom.sync.join('https://seoyoon-qag.github.io/shanghai-pocket/eunju/#join=' + token);
  assert.equal(mom.trip.places.length, 3); assert.equal(mom.trip.title, '은주와 어머니의 상하이');

  // 어머니가 다녀옴 표시 → PC에 반영
  mom.change(d => { d.visited[places[0].id] = 1; });
  await settle(mom, pc);
  assert.ok(pc.visited[places[0].id], '다녀옴 동기화');

  // 서로 다른 장소를 동시에 고치면 둘 다 반영
  pc.change(d => { d.trip.places[0].memo = 'PC 메모'; });
  mom.change(d => { d.trip.places[2].memo = '엄마 메모'; });
  await settle(pc, mom);
  for (const d of [pc, mom]) { assert.equal(d.trip.places[0].memo, 'PC 메모'); assert.equal(d.trip.places[2].memo, '엄마 메모'); }

  // 같은 장소를 동시에 고치면 한쪽으로 모인다 (멈추지 않음)
  pc.change(d => { d.trip.places[1].memo = 'A'; });
  mom.change(d => { d.trip.places[1].memo = 'B'; });
  await settle(pc, mom);
  assert.equal(pc.trip.places[1].memo, mom.trip.places[1].memo, '같은 값으로 수렴');
  assert.equal(pc.sync.pending + mom.sync.pending, 0, '전송 대기 없음');

  // 장소 추가·삭제·다녀옴 해제
  pc.change(d => { const p = C.sanitizePlace({ ko: '티엔즈팡', zh: '田子坊' }); C.assignIds([p], new Set(d.trip.places.map(x => x.id))); d.trip.places.push(p); });
  mom.change(d => { d.trip.places = d.trip.places.filter(p => p.zh !== '新天地'); delete d.visited[places[0].id]; });
  await settle(pc, mom);
  for (const d of [pc, mom]) {
    assert.deepEqual(d.trip.places.map(p => p.zh).sort(), ['外滩', '田子坊', '豫园'].sort(), d.name + ' 추가·삭제');
    assert.ok(!d.visited[places[0].id], d.name + ' 다녀옴 해제');
  }

  // 엑셀로 120곳을 한 번에 올려도 100개씩 나눠 전송
  const many = Array.from({ length: 120 }, (_, i) => ['장소' + i, '地点' + i]);
  const big = C.rowsToPlaces([['한국어 이름', '중국어 이름'], ...many]).places;
  pc.change(d => { d.trip.places = C.mergePlaces(d.trip.places, big, 'merge'); });
  await settle(pc, mom);
  assert.equal(mom.trip.places.length, 123, '120곳 추가 전달');
  assert.ok(server.log.filter(l => l === 'POST sync').length >= 2);

  // 입력 중에는 화면을 덮어쓰지 않았다가, 끝나면 반영
  mom.editing = true; const before = mom.applied;
  pc.change(d => { d.trip.title = '새 제목'; });
  await settle(pc, mom);
  assert.equal(mom.applied, before, '입력 중에는 반영 보류');
  mom.editing = false; mom.sync.resume();
  assert.equal(mom.trip.title, '새 제목');

  // 잘못된 초대 링크
  await assert.rejects(mom.sync.join('#join=' + 'z'.repeat(43)), /초대 링크/);

  console.log('PASS: server-compatible keys, flatten/inflate roundtrip, create & join, visited/memo sync, concurrent edits converge, add/delete, 100-op batching, deferred apply while editing, bad invite');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
