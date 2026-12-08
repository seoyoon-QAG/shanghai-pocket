const assert = require('node:assert/strict');
const C = require('../eunju/core.js');

(async () => {
  // 좌표 변환: 왕복 오차 1m 미만, 상하이 오프셋은 수백 m
  const w = { lat: 31.2304, lng: 121.4737 };
  const g = C.wgsToGcj(w.lat, w.lng), back = C.gcjToWgs(g.lat, g.lng);
  assert.ok(C.distanceM(w, back) < 1, 'roundtrip');
  const off = C.distanceM(w, g); assert.ok(off > 300 && off < 800, 'offset ' + off);

  // 좌표 문자열
  assert.deepEqual(C.parseCoordText('31.2304, 121.4737'), { lat: 31.2304, lng: 121.4737 });
  assert.deepEqual(C.parseCoordText('121.4737,31.2304'), { lat: 31.2304, lng: 121.4737 }, '고덕식 경도,위도');
  assert.deepEqual(C.parseCoordText('31.2304，121.4737'), { lat: 31.2304, lng: 121.4737 }, '전각 쉼표');
  const dms = C.parseCoordText(`31°13'49.4"N 121°28'25.3"E`);
  assert.ok(Math.abs(dms.lat - 31.230389) < 1e-5 && Math.abs(dms.lng - 121.473694) < 1e-5);
  assert.equal(C.parseCoordText('상하이'), null);
  assert.equal(C.parseCoordText(''), null);

  // 구글맵 링크
  const full = 'https://www.google.com/maps/place/%E8%B1%AB%E5%9B%AD/@31.2272,121.4890,17z/data=!3m1!4b1!4m6!3m5!1s0x35b2!8m2!3d31.227203!4d121.492094!16s%2Fm%2F02';
  const li = C.parseMapLink(full);
  assert.equal(li.kind, 'google'); assert.equal(li.lat, 31.227203); assert.equal(li.lng, 121.492094); assert.equal(li.name, '豫园'); assert.equal(li.precision, 'pin');
  const viewOnly = C.parseMapLink('https://www.google.com/maps/@31.2401,121.4905,15z');
  assert.equal(viewOnly.precision, 'view'); assert.equal(viewOnly.lat, 31.2401);
  assert.equal(C.parseMapLink('https://maps.app.goo.gl/AbCdEf123').kind, 'short');
  const q = C.parseMapLink('https://www.google.com/maps/search/?api=1&query=31.23,121.47');
  assert.equal(q.lat, 31.23);
  assert.equal(C.parseMapLink('Check https://maps.google.com/?q=31.2,121.4 here').lat, 31.2, '문장 안 링크');
  const named = C.parseMapLink('https://www.google.com/maps/place/Yu+Garden/@31.2,121.4,17z');
  assert.equal(named.name, 'Yu Garden');
  // 고덕 링크 (경도,위도)
  const am = C.parseMapLink('https://uri.amap.com/marker?position=121.492094,31.227203&name=豫园');
  assert.equal(am.kind, 'amap'); assert.equal(am.lat, 31.227203); assert.equal(am.name, '豫园');
  assert.equal(C.parseMapLink('javascript:alert(1)'), null);
  assert.equal(C.safeLink('javascript:alert(1)'), '');

  // 폰 지도 앱의 공유 내용
  const sg = C.parseShareText('Yu Garden\n218 Anren St, Huangpu, Shanghai, China, 200010\nhttps://maps.app.goo.gl/AbC123');
  assert.equal(sg.ko, 'Yu Garden'); assert.ok(sg.addr.startsWith('218 Anren')); assert.equal(sg.short, true); assert.equal(sg.lat, null);
  const sa = C.parseShareText('【高德地图】豫园\n地址：上海市黄浦区福佑路168号\nhttps://surl.amap.com/2abcd');
  assert.equal(sa.zh, '豫园'); assert.equal(sa.addr, '上海市黄浦区福佑路168号');
  const sp = C.parseShareText('https://maps.apple.com/place?address=%E4%B8%8A%E6%B5%B7%E5%B8%82&coordinate=31.227203,121.492094&name=%E8%B1%AB%E5%9B%AD');
  assert.equal(sp.zh, '豫园'); assert.equal(sp.lat, 31.227203); assert.equal(sp.addr, '上海市');
  const sd = C.parseShareText('Yu Garden, 218 Anren St, Huangpu, Shanghai, China https://maps.app.goo.gl/x');
  assert.equal(sd.ko, 'Yu Garden'); assert.ok(sd.addr.includes('Anren'));
  assert.equal(C.parseShareText('31.227203, 121.492094').lat, 31.227203);
  assert.equal(C.parseShareText('https://maps.app.goo.gl/x').ko, '');

  // 엑셀 행 해석: 머리글 변형, 하이퍼링크 셀, 날짜 칸, 중국어가 한국어 칸에 들어간 경우
  const rows = [
    ['은주 상하이 리스트'],
    [],
    ['장소명', '중국어 이름(간체)', '주소', '구글 지도', '카테고리', '방문 날짜', '방문 순서', '비고'],
    ['예원', '豫园', '上海市黄浦区福佑路168号', { v: '지도 보기', h: full }, '관광', new Date(2027, 0, 11), 2, '아침 일찍'],
    ['와이탄', '外滩', '上海市黄浦区中山东一路', '31.2397, 121.4906', '명소', new Date(2027, 0, 10), 1, ''],
    ['', '', '', '', '', '', '', ''],
    ['东方明珠', '', '上海市浦东新区世纪大道1号', 'https://maps.app.goo.gl/xyz', '전망대', '1/11', '', ''],
    ['', '', '', 'https://www.google.com/maps/place/%E6%96%B0%E5%A4%A9%E5%9C%B0/@31.22,121.47,17z/data=!3d31.2196!4d121.4751', '쇼핑', '3일차', '', ''],
  ];
  const res = C.rowsToPlaces(rows);
  assert.equal(res.headerFound, true);
  assert.equal(res.places.length, 4, '빈 줄 제외');
  const [yu, bund, pearl, xtd] = res.places;
  assert.equal(yu.zh, '豫园'); assert.equal(yu.lat, 31.227203); assert.equal(yu.link, full);
  assert.equal(res.tripStart, '2027-01-10'); assert.equal(bund.day, 1); assert.equal(yu.day, 2); assert.equal(pearl.day, 2, '1/11 → 2일차');
  assert.equal(bund.lat, 31.2397); assert.equal(bund.cat, '명소');
  assert.equal(pearl.zh, '东方明珠'); assert.equal(pearl.ko, '', '중국어가 한국어 칸에 있으면 중국어로 이동');
  assert.equal(pearl.lat, null);
  assert.equal(xtd.zh, '新天地', '링크의 장소명 사용'); assert.equal(xtd.lat, 31.2196); assert.equal(xtd.day, 3);
  assert.ok(res.issues.find(i => i.name === '东方明珠').codes.includes('short-link'));
  assert.equal(new Set(res.places.map(p => p.id)).size, 4);
  assert.equal(C.normalizeCategory('명소'), '관광'); assert.equal(C.normalizeCategory('훠궈집'), '맛집'); assert.equal(C.normalizeCategory('호텔'), '숙소');

  // 앱이 내려주는 엑셀 양식 그대로 채운 경우 (북마크 버튼이 복사하는 열 순서와 같음)
  const tpl = C.rowsToPlaces([C.TEMPLATE_HEADERS, ['', '豫园', '上海市黄浦区福佑路168号', '31.227203, 121.492094', full, '관광', '2', '1', '메모', '9:00-17:00', '021-1234', 'https://youtu.be/x']]);
  assert.deepEqual(tpl.columns.sort(), [...C.TEMPLATE_FIELDS].sort());
  const t0 = tpl.places[0];
  assert.equal(t0.zh, '豫园'); assert.equal(t0.lat, 31.227203); assert.equal(t0.day, 2); assert.equal(t0.order, 1); assert.equal(t0.hours, '9:00-17:00'); assert.equal(t0.src, 'https://youtu.be/x'); assert.equal(t0.link, full);

  // 머리글이 없는 표는 템플릿 열 순서로 읽기
  const noHead = C.rowsToPlaces([['예원', '豫园', '上海市黄浦区福佑路168号', '31.2272,121.4921']]);
  assert.equal(noHead.places[0].zh, '豫园'); assert.equal(noHead.places[0].lat, 31.2272);

  // 붙여넣기 텍스트
  const pasted = C.rowsToPlaces(C.textToRows('한국어 이름\t중국어 이름\t좌표\n예원\t豫园\t31.2272, 121.4921\n'));
  assert.equal(pasted.places[0].ko, '예원'); assert.equal(pasted.places[0].lng, 121.4921);
  const links = C.rowsToPlaces(C.textToRows(full + '\nhttps://maps.app.goo.gl/abc'));
  assert.equal(links.places.length, 2); assert.equal(links.places[0].zh, '豫园');

  // 가져오기 병합: 같은 장소는 갱신, 새 장소는 추가, id 유지
  const trip = C.sanitizeTrip({ places: res.places });
  const merged = C.mergePlaces(trip.places, [{ ...trip.places[0], memo: '새 메모' }, { ko: '신규', zh: '新的' }], 'merge');
  assert.equal(merged.length, 5); assert.equal(merged.find(p => p.id === yu.id).memo, '새 메모'); assert.equal(merged.stats.added, 1);
  assert.equal(C.mergePlaces(trip.places, [{ ko: 'a' }], 'replace').length, 1);

  // 공유 링크 왕복
  trip.title = '은주와 어머니의 상하이'; trip.start = '2027-01-10';
  const code = await C.encodeShare(trip);
  assert.equal(code[0], 'z');
  const restored = await C.decodeShare(code);
  assert.equal(restored.places.length, 4); assert.equal(restored.places[0].zh, '豫园'); assert.equal(restored.places[0].lat, 31.227203); assert.equal(restored.start, '2027-01-10');
  assert.equal(restored.places[0].id, trip.places[0].id, 'id가 같아야 기기별 방문·메모가 유지됨');
  await assert.rejects(C.decodeShare('xabc'));

  // 일정 도우미
  assert.equal(C.dayLabel('2027-01-10', 2), '1월 11일 (월)');
  assert.equal(C.todayDay('2027-01-10', new Date(2027, 0, 12)), 3);
  assert.equal(C.todayDay('2027-01-10', new Date(2027, 2, 1), 4), 0);
  assert.equal(C.dayPlaces(trip.places, 2)[0].zh, '豫园', '순서 2가 순서 없는 장소보다 앞');

  // 외부 링크
  assert.ok(C.amapNavURL(yu).includes('to=121.492094,31.227203,'));
  assert.ok(C.amapMarkerURL(pearl).startsWith('https://uri.amap.com/search?keyword='), '좌표 없으면 검색');
  assert.equal(C.googleURL(yu), full);
  // 고덕 앱 바로 열기 (dev=0: GCJ 좌표 그대로)
  assert.equal(C.amapAppURL(yu, 'nav', 'ios'), 'iosamap://path?sourceApplication=shanghai-pocket&dlat=31.227203&dlon=121.492094&dname=' + encodeURIComponent('豫园') + '&dev=0&t=0');
  assert.ok(C.amapAppURL(yu, 'nav', 'android').startsWith('amapuri://route/plan/?'));
  assert.ok(C.amapAppURL(yu, 'view', 'ios').startsWith('iosamap://viewMap?') && C.amapAppURL(yu, 'view', 'ios').includes('lat=31.227203&lon=121.492094'));
  assert.ok(C.amapAppURL(yu, 'view', 'android').startsWith('androidamap://viewMap?'));
  assert.equal(C.amapAppURL(pearl, 'nav', 'ios'), 'iosamap://poi?sourceApplication=shanghai-pocket&name=' + encodeURIComponent('东方明珠'), '좌표 없으면 이름 검색');
  assert.ok(C.amapAppURL(pearl, 'nav', 'android').startsWith('androidamap://poi?') );
  // 걸어서 걸리는 시간, 장소 사이 거리
  assert.equal(C.walkMinutes(750), 13);
  const lg = C.legs([yu, bund, pearl]);
  assert.equal(lg[0], null); assert.ok(lg[1] > 1000 && lg[1] < 2000, 'leg ' + lg[1]); assert.equal(lg[2], null, '좌표 없는 곳은 거리 없음');
  // 검색: 모든 칸, 띄어쓰기·한글 표기 차이·초성·전각 무시, 모든 낱말이 맞아야 일치
  const lai = { ko: '라이라이 샤오룽 톈진루점', zh: '莱莱小笼·乔艾(天津路店)', memo: '게살 샤오룽바오 추천. 난징동루·인민광장 근처', cat: '맛집', addr: '上海市黄浦区天津路506号', day: 2, hours: '10:00-21:00' };
  assert.equal(C.matchPlace(lai, '샤오롱바오', '').hits[0].k, 'memo', '롱/룽 표기 차이');
  assert.ok(C.matchPlace(lai, '인민 광장', ''), '띄어쓰기 차이');
  assert.equal(C.matchPlace(lai, 'ㅅㅇㄹ', '').hits[0].k, 'ko', '초성');
  assert.equal(C.matchPlace(lai, '小笼', '').hits[0].k, 'zh');
  assert.equal(C.matchPlace(lai, '창가', '2층 창가 자리').hits[0].k, 'note', '내 메모');
  assert.equal(C.matchPlace(lai, '１０：００', '').hits[0].k, 'hours', '전각');
  assert.equal(C.matchPlace(lai, '홍샤오러우', ''), null);
  assert.equal(C.matchPlace(lai, '게살 홍샤오', ''), null, '낱말 하나라도 없으면 불일치');
  // 구글맵 검색 링크는 좌표가 없다는 이유를 따로 알린다
  const srch = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent('人和馆·上海菜(静安寺店)');
  assert.equal(C.parseMapLink(srch).search, true);
  assert.equal(C.parseMapLink(full).search, undefined);
  const sr = C.rowsToPlaces([C.TEMPLATE_HEADERS, ['런허관', '人和馆', '上海市静安区愚园路142号', '', srch]]);
  assert.deepEqual(sr.issues[0].codes, ['search-link']);
  assert.ok(C.BOOKMARKLET.startsWith('javascript:'));
  new Function(C.BOOKMARKLET.slice('javascript:'.length)); // 문법 확인

  console.log('PASS: coordinate transform/parse, Google·Amap link parsing, flexible Excel headers, hyperlink cells, date→day, paste import, merge, share link roundtrip, day ordering, map URLs, bookmarklet syntax');
})().catch(e => { console.error(e); process.exit(1); });
