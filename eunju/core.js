/* 상하이 포켓 (은주 에디션) – 화면과 무관한 순수 로직. 브라우저와 Node 테스트에서 함께 사용한다. */
(function (root) {
  'use strict';

  /* ── 좌표계 ──────────────────────────────────────────────
     이 앱은 모든 좌표를 GCJ-02(고덕·구글 중국 일반지도 기준)로 저장한다.
     구글맵의 중국 일반지도(위성 아님)와 고덕은 GCJ-02 이므로 변환 없이 그대로 쓴다.
     GPS(내 위치)는 WGS-84 이므로 그때만 변환한다. */
  const A = 6378245.0, EE = 0.00669342162296594323, PI = Math.PI;
  function outOfChina(lat, lng) { return lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271; }
  function tLat(x, y) {
    let r = -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
    r += (20 * Math.sin(6 * x * PI) + 20 * Math.sin(2 * x * PI)) * 2 / 3;
    r += (20 * Math.sin(y * PI) + 40 * Math.sin(y / 3 * PI)) * 2 / 3;
    r += (160 * Math.sin(y / 12 * PI) + 320 * Math.sin(y * PI / 30)) * 2 / 3;
    return r;
  }
  function tLng(x, y) {
    let r = 300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
    r += (20 * Math.sin(6 * x * PI) + 20 * Math.sin(2 * x * PI)) * 2 / 3;
    r += (20 * Math.sin(x * PI) + 40 * Math.sin(x / 3 * PI)) * 2 / 3;
    r += (150 * Math.sin(x / 12 * PI) + 300 * Math.sin(x / 30 * PI)) * 2 / 3;
    return r;
  }
  function wgsToGcj(lat, lng) {
    if (outOfChina(lat, lng)) return { lat, lng };
    let dLat = tLat(lng - 105, lat - 35), dLng = tLng(lng - 105, lat - 35);
    const rad = lat / 180 * PI; let m = Math.sin(rad); m = 1 - EE * m * m; const s = Math.sqrt(m);
    dLat = (dLat * 180) / ((A * (1 - EE)) / (m * s) * PI);
    dLng = (dLng * 180) / (A / s * Math.cos(rad) * PI);
    return { lat: lat + dLat, lng: lng + dLng };
  }
  function gcjToWgs(lat, lng) {
    if (outOfChina(lat, lng)) return { lat, lng };
    let w = { lat, lng };
    for (let i = 0; i < 6; i++) { const g = wgsToGcj(w.lat, w.lng); w = { lat: w.lat - (g.lat - lat), lng: w.lng - (g.lng - lng) }; }
    return w;
  }
  function distanceM(a, b) {
    const R = 6371000, r = x => x * PI / 180, dLat = r(b.lat - a.lat), dLng = r(b.lng - a.lng);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  const validLatLng = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
  const inChina = (lat, lng) => validLatLng(lat, lng) && lat >= 18 && lat <= 54 && lng >= 73 && lng <= 135;
  const hasCoord = p => !!p && validLatLng(p.lat, p.lng);
  const round6 = n => Math.round(n * 1e6) / 1e6;

  /* ── 좌표 문자열 해석: "31.2304, 121.4737", "31°13'49.4\"N 121°28'25.3\"E", 경도·위도 역순도 허용 ── */
  function parseCoordText(input) {
    if (input == null) return null;
    const s = String(input).replace(/[，、；;]/g, ',').replace(/ /g, ' ').trim();
    if (!s) return null;
    const dms = [...s.matchAll(/(\d{1,3}(?:\.\d+)?)\s*[°º˚]\s*(?:(\d{1,2}(?:\.\d+)?)\s*['′’]\s*)?(?:(\d{1,2}(?:\.\d+)?)\s*(?:["″”]|'')\s*)?([NSEW북남동서])/gi)];
    if (dms.length >= 2) {
      let lat = null, lng = null;
      for (const m of dms.slice(0, 2)) {
        const v = Number(m[1]) + (Number(m[2]) || 0) / 60 + (Number(m[3]) || 0) / 3600, d = m[4].toUpperCase();
        if (d === 'N' || d === '북') lat = v; else if (d === 'S' || d === '남') lat = -v; else if (d === 'E' || d === '동') lng = v; else lng = -v;
      }
      if (validLatLng(lat, lng)) return { lat: round6(lat), lng: round6(lng) };
    }
    const m = s.match(/(-?\d{1,3}(?:\.\d+)?)\s*(?:,|\s)\s*(-?\d{1,3}(?:\.\d+)?)/);
    if (!m) return null;
    let a = Number(m[1]), b = Number(m[2]);
    // 중국 범위로 위도/경도 순서를 판단 (고덕은 "경도,위도" 순서를 자주 쓴다)
    if (!inChina(a, b) && inChina(b, a)) [a, b] = [b, a];
    else if (Math.abs(a) > 90 && Math.abs(b) <= 90) [a, b] = [b, a];
    return validLatLng(a, b) ? { lat: round6(a), lng: round6(b) } : null;
  }

  /* ── 지도 링크 해석 ── */
  const SHORT_HOSTS = /^(maps\.app\.goo\.gl|goo\.gl|g\.co|surl\.amap\.com|amap\.com\/s|j\.map\.baidu\.com|dpurl\.cn|xhslink\.com)$/i;
  function safeDecode(s) { try { return decodeURIComponent(s); } catch { return s; } }
  function toURL(raw) {
    let s = String(raw || '').trim();
    if (!s) return null;
    const found = s.match(/https?:\/\/[^\s"'<>]+/i);
    if (found) s = found[0];
    else if (/^(www\.|maps\.|goo\.gl|uri\.amap|ditu\.)/i.test(s)) s = 'https://' + s.split(/\s/)[0];
    else return null;
    try { const u = new URL(s); return /^https?:$/.test(u.protocol) ? u : null; } catch { return null; }
  }
  function looksLikeCoordName(s) { return /^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/.test(s.trim()); }
  function parseMapLink(raw) {
    const u = toURL(raw);
    if (!u) return null;
    const host = u.hostname.toLowerCase(), full = safeDecode(u.href);
    const out = { url: u.href, kind: 'other', lat: null, lng: null, name: '', precision: '' };
    if (SHORT_HOSTS.test(host) || (host === 'goo.gl' && u.pathname.startsWith('/maps'))) { out.kind = 'short'; return out; }
    const set = (c, precision) => { if (c && validLatLng(c.lat, c.lng)) { out.lat = round6(c.lat); out.lng = round6(c.lng); out.precision = precision; return true; } return false; };
    if (/(^|\.)google\.[a-z.]+$/.test(host) || /^maps\.google\./.test(host) || /(^|\.)google\.cn$/.test(host)) {
      out.kind = 'google';
      const pins = [...full.matchAll(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/g)];
      if (pins.length) set({ lat: Number(pins.at(-1)[1]), lng: Number(pins.at(-1)[2]) }, 'pin');
      if (out.lat == null) for (const k of ['q', 'query', 'll', 'destination', 'daddr', 'center', 'sll']) { const v = u.searchParams.get(k); if (v && set(parseCoordText(v), 'pin')) break; }
      if (out.lat == null) { const at = full.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/); if (at) set({ lat: Number(at[1]), lng: Number(at[2]) }, 'view'); }
      const place = u.pathname.match(/\/maps\/place\/([^/]+)/);
      if (place) { const n = safeDecode(place[1].replace(/\+/g, ' ')).trim(); if (n && !looksLikeCoordName(n)) out.name = n; }
      if (!out.name) { const q = u.searchParams.get('q') || u.searchParams.get('query'); if (q && !parseCoordText(q)) out.name = q.trim(); }
      // maps/search/?api=1&query=이름 처럼 검색만 시키는 링크: 좌표가 없다
      if (out.lat == null && (/\/maps\/search/.test(u.pathname) || u.searchParams.has('q') || u.searchParams.has('query'))) out.search = true;
      return out;
    }
    if (/(^|\.)(amap|gaode|autonavi)\.com$/.test(host)) {
      out.kind = 'amap';
      for (const k of ['position', 'to', 'lnglat', 'p', 'q', 'center']) {
        const v = u.searchParams.get(k); if (!v) continue;
        const parts = v.split(',');
        if (k === 'q') { if (set(parseCoordText(parts.slice(0, 2).join(',')), 'pin')) break; continue; }
        const lng = Number(parts[0]), lat = Number(parts[1]);
        if (set({ lat, lng }, 'pin')) { if (k === 'to' && parts[2]) out.name = parts.slice(2).join(',').trim(); break; }
      }
      out.name = out.name || (u.searchParams.get('name') || u.searchParams.get('keyword') || '').trim();
      return out;
    }
    if (/(^|\.)maps\.apple\.com$/.test(host) || /(^|\.)maps\.apple$/.test(host)) {
      out.kind = 'apple';
      for (const k of ['coordinate', 'll', 'sll', 'q']) { const v = u.searchParams.get(k); if (v && set(parseCoordText(v), 'pin')) break; }
      const q = u.searchParams.get('name') || u.searchParams.get('q'); if (q && !parseCoordText(q)) out.name = q.trim();
      const addr = u.searchParams.get('address'); if (addr) out.address = addr.trim();
      return out;
    }
    return out;
  }

  /* ── 폰 지도 앱의 ‘공유’ 내용 해석 ──
     구글맵: "장소명\n주소\nhttps://maps.app.goo.gl/…"  고덕: "【高德地图】豫园\n地址：上海市…\nhttps://surl.amap.com/…"
     Apple 지도: "https://maps.apple.com/place?…&name=…&address=…&coordinate=…"  좌표만 복사한 경우도 처리 */
  const ADDR_HINT = /地址|주소|address|[省市区县路街道巷弄号]|\d+号|区|Rd\b|Road|St\b|Street|District|China|中国|중국|구\s|로\s?\d|길\s?\d/i;
  function parseShareText(input) {
    const text = String(input || '').replace(/\r\n?/g, '\n').trim();
    const out = { ko: '', zh: '', addr: '', link: '', lat: null, lng: null, kind: '', short: false, precision: '' };
    if (!text) return out;
    const url = (text.match(/https?:\/\/[^\s"'<>]+/i) || [])[0] || '';
    if (url) {
      const info = parseMapLink(url);
      if (info) {
        out.link = info.url; out.kind = info.kind; out.short = info.kind === 'short';
        if (info.lat != null) { out.lat = info.lat; out.lng = info.lng; out.precision = info.precision; }
        if (info.name) { if (isChineseText(info.name)) out.zh = info.name; else out.ko = info.name; }
        if (info.address) out.addr = info.address;
      }
    }
    const rest = text.replace(/https?:\/\/[^\s"'<>]+/gi, '\n');
    if (out.lat == null) { const c = parseCoordText(rest.replace(/\n/g, ' ')); if (c && /\d+\.\d{3,}/.test(rest)) { out.lat = c.lat; out.lng = c.lng; out.precision = 'pin'; } }
    const lines = rest.split('\n')
      .map(l => l.replace(/^[【\[](高德地图|高德|Amap|AMAP|Google ?Maps?|구글 ?지도)[】\]]\s*/i, '').replace(/(复制|打开|点击|Open|탭하여).*(高德|Amap|앱|app).*$/i, '').trim())
      .filter(l => l && !/^-?\d{1,3}\.\d+\s*[,，\s]\s*-?\d{1,3}\.\d+$/.test(l) && !/^(via|from|공유|分享)\b/i.test(l));
    for (const raw of lines) {
      const labeled = raw.match(/^(地址|주소|address)\s*[:：]\s*(.+)$/i);
      if (labeled) { if (!out.addr) out.addr = labeled[2].trim(); continue; }
      const nameLabeled = raw.match(/^(名称|이름|name)\s*[:：]\s*(.+)$/i);
      const line = nameLabeled ? nameLabeled[2].trim() : raw;
      if (!out.zh && !out.ko) { if (isChineseText(line)) out.zh = line.slice(0, 120); else out.ko = line.slice(0, 120); continue; }
      if (!out.addr) { out.addr = line.slice(0, 300); continue; }
      if (!out.zh && isChineseText(line)) out.zh = line.slice(0, 120);
    }
    // 한 줄에 "이름 주소"가 섞인 구글 공유문(안드로이드)은 쉼표 앞을 이름으로 본다
    if (out.ko && !out.addr && /[,，]/.test(out.ko) && ADDR_HINT.test(out.ko)) { const i = out.ko.search(/[,，]/); out.addr = out.ko.slice(i + 1).trim(); out.ko = out.ko.slice(0, i).trim(); }
    return out;
  }

  /* ── 텍스트 도우미 ── */
  const HAN = /[㐀-鿿豈-﫿]/, HANGUL = /[가-힣ㄱ-ㆎ]/;
  const isChineseText = s => !!s && HAN.test(s) && !HANGUL.test(s);
  const clean = (v, max = 300) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/\s+\n/g, '\n').trim().slice(0, max);
  function safeLink(v) {
    const u = toURL(v);
    return u ? u.href.slice(0, 2000) : '';
  }
  function hash(str) {
    let h1 = 0x811c9dc5, h2 = 0x1b873593;
    for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619); h2 = Math.imul(h2 ^ c, 2246822507); }
    return ((h1 >>> 0).toString(36) + (h2 >>> 0).toString(36)).slice(0, 10);
  }
  const normKey = s => String(s || '').toLowerCase().replace(/[\s()（）\[\]·.,，、\-_/]/g, '');
  function placeKey(p) { return normKey(p.zh || p.ko || p.link) + '|' + normKey(p.addr); }

  /* ── 엑셀/표 → 장소 ── */
  const FIELDS = ['ko', 'zh', 'addr', 'coord', 'lat', 'lng', 'link', 'cat', 'day', 'order', 'memo', 'hours', 'phone', 'src'];
  const HEADER_RULES = [
    ['src', /출처|sns|후기|인스타|유튜브|youtube|instagram|source|참고링크/],
    ['addr', /주소|address|地址/],
    ['lat', /^위도|latitude|^lat$/],
    ['lng', /^경도|longitude|^lng$|^lon$|^long$/],
    ['coord', /좌표|위경도|coord|gps/],
    ['link', /링크|url|link|구글|google|지도|map|amap|고덕/],
    ['zh', /중국어|중문|간체|chinese|현지|中文|名称/],
    ['ko', /이름|장소|상호|가게|name|명칭|한국어|식당|매장/],
    ['cat', /분류|카테고리|종류|유형|구분|category|type|태그/],
    ['day', /일차|day|날짜|일정|방문일|date/],
    ['order', /순서|order|번호|^no$|^#$/],
    ['memo', /메모|비고|설명|note|memo|참고|팁|내용/],
    ['hours', /영업|운영|hours|시간|open/],
    ['phone', /전화|phone|tel|연락처/],
  ];
  function headerField(text) {
    const h = normKey(text);
    if (!h) return null;
    for (const [field, re] of HEADER_RULES) if (re.test(h)) return field;
    return null;
  }
  function detectHeader(rows) {
    for (let r = 0; r < Math.min(rows.length, 15); r++) {
      const map = {}; let hits = 0;
      (rows[r] || []).forEach((cell, c) => { const f = headerField(cellText(cell)); if (f && map[f] == null) { map[f] = c; hits++; } });
      if (hits >= 2 && (map.ko != null || map.zh != null || map.link != null || map.addr != null)) return { row: r, map };
    }
    return null;
  }
  const TEMPLATE_HEADERS = ['한국어 이름', '중국어 이름', '중국어 주소', '좌표 (위도, 경도)', '구글맵 링크', '분류', '일차', '순서', '메모', '영업시간', '전화', '출처 링크'];
  const TEMPLATE_FIELDS = ['ko', 'zh', 'addr', 'coord', 'link', 'cat', 'day', 'order', 'memo', 'hours', 'phone', 'src'];

  function cellValue(cell) { return cell && typeof cell === 'object' && !(cell instanceof Date) ? cell.v : cell; }
  function cellLink(cell) { return cell && typeof cell === 'object' && !(cell instanceof Date) ? (cell.h || '') : ''; }
  function cellText(cell) {
    const v = cellValue(cell);
    if (v == null) return '';
    if (v instanceof Date) return isNaN(v) ? '' : v.toISOString().slice(0, 10);
    return String(v).trim();
  }
  const isoDate = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  function parseDayCell(cell) {
    const v = cellValue(cell);
    if (v instanceof Date && !isNaN(v)) return { date: isoDate(v) };
    const s = cellText(cell);
    if (!s) return {};
    const dm = s.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/);
    if (dm) return { date: `${dm[1]}-${dm[2].padStart(2, '0')}-${dm[3].padStart(2, '0')}` };
    const md = s.match(/^(\d{1,2})\s*[월/.]\s*(\d{1,2})\s*일?$/);
    if (md) return { monthDay: [Number(md[1]), Number(md[2])] };
    const n = s.match(/(\d{1,2})/);
    if (n) { const d = Number(n[1]); if (d >= 1 && d <= 30) return { day: d }; }
    return {};
  }
  const MAX_DAYS = 30;

  function rowsToPlaces(rows, opts = {}) {
    rows = (rows || []).filter(r => Array.isArray(r));
    const head = detectHeader(rows);
    const map = head ? head.map : Object.fromEntries(TEMPLATE_FIELDS.map((f, i) => [f, i]));
    const start = head ? head.row + 1 : 0;
    const places = [], issues = [], dates = [];
    const get = (row, f) => (map[f] == null ? undefined : row[map[f]]);
    for (let r = start; r < rows.length; r++) {
      const row = rows[r];
      const text = f => clean(cellText(get(row, f)), f === 'memo' ? 1000 : 300);
      const p = { ko: text('ko'), zh: text('zh'), addr: text('addr'), cat: text('cat').slice(0, 20), memo: text('memo'), hours: text('hours').slice(0, 120), phone: text('phone').slice(0, 40), lat: null, lng: null, link: '', src: '' };
      // 링크: 셀 값이 URL이거나, 셀에 하이퍼링크가 걸린 경우 모두 인정
      const linkCell = get(row, 'link');
      p.link = safeLink(cellLink(linkCell)) || safeLink(cellText(linkCell));
      p.src = safeLink(cellLink(get(row, 'src'))) || safeLink(cellText(get(row, 'src')));
      if (!p.link) for (const c of row) { const h = cellLink(c) || cellText(c); const info = /^https?:/i.test(h) ? parseMapLink(h) : null; if (info && info.kind !== 'other' && h !== p.src) { p.link = info.url; break; } }
      if (!p.ko && !p.zh && !p.addr && !p.link && !text('coord') && !text('lat')) continue; // 빈 줄
      const rowNo = r + 1, label = () => p.ko || p.zh || p.addr || `${rowNo}행`;
      if (p.ko && !p.zh && isChineseText(p.ko)) { p.zh = p.ko; p.ko = ''; }
      // 좌표 우선순위: 위도/경도 칸 → 좌표 칸 → 링크
      const latV = Number(String(cellText(get(row, 'lat'))).replace(/[^\d.\-]/g, '')), lngV = Number(String(cellText(get(row, 'lng'))).replace(/[^\d.\-]/g, ''));
      let coord = null, from = '';
      if (text('lat') && text('lng')) { const c = parseCoordText(latV + ',' + lngV); if (c) { coord = c; from = 'cell'; } }
      if (!coord && text('coord')) {
        const c = parseCoordText(text('coord'));
        if (c) { coord = c; from = 'cell'; }
        else { const li = parseMapLink(text('coord')); if (li) { if (!p.link) p.link = li.url; } }
      }
      if (!coord && !p.link) { const c = parseCoordText(cellText(linkCell)); if (c) { coord = c; from = 'cell'; } }
      const linkInfo = p.link ? parseMapLink(p.link) : null;
      if (!coord && linkInfo && linkInfo.lat != null) { coord = { lat: linkInfo.lat, lng: linkInfo.lng }; from = linkInfo.precision === 'view' ? 'view' : 'link'; }
      if (linkInfo && linkInfo.name) { if (!p.zh && isChineseText(linkInfo.name)) p.zh = clean(linkInfo.name); else if (!p.ko && !p.zh) p.ko = clean(linkInfo.name); }
      if (coord) { p.lat = coord.lat; p.lng = coord.lng; }
      if (opts.coordSystem === 'wgs' && coord) { const g = wgsToGcj(p.lat, p.lng); p.lat = round6(g.lat); p.lng = round6(g.lng); }
      const d = parseDayCell(get(row, 'day'));
      if (d.day) p.day = Math.min(d.day, MAX_DAYS);
      if (d.date) { p._date = d.date; dates.push(d.date); }
      if (d.monthDay) p._monthDay = d.monthDay;
      const ord = Number(cellText(get(row, 'order')));
      if (Number.isFinite(ord) && ord > 0) p.order = ord;
      if (!p.ko && !p.zh) { if (p.addr) p.ko = ''; }
      const rowIssues = [];
      if (!hasCoord(p)) rowIssues.push(linkInfo && linkInfo.kind === 'short' ? 'short-link' : linkInfo && linkInfo.search ? 'search-link' : 'no-coord');
      else if (from === 'view') rowIssues.push('view-coord');
      if (hasCoord(p) && !inChina(p.lat, p.lng)) rowIssues.push('outside');
      if (!p.zh) rowIssues.push('no-zh');
      if (!p.addr) rowIssues.push('no-addr');
      places.push(p);
      if (rowIssues.length) issues.push({ row: rowNo, name: label(), codes: rowIssues });
    }
    // 날짜 칸을 일차로 바꾸기
    let tripStart = opts.tripStart || '';
    if (dates.length || places.some(p => p._monthDay)) {
      if (!tripStart && dates.length) tripStart = dates.slice().sort()[0];
      const year = tripStart ? Number(tripStart.slice(0, 4)) : new Date().getFullYear();
      const startMs = tripStart ? Date.UTC(+tripStart.slice(0, 4), +tripStart.slice(5, 7) - 1, +tripStart.slice(8, 10)) : null;
      for (const p of places) {
        let iso = p._date;
        if (!iso && p._monthDay) iso = `${year}-${String(p._monthDay[0]).padStart(2, '0')}-${String(p._monthDay[1]).padStart(2, '0')}`;
        if (iso && startMs != null) {
          const diff = Math.round((Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) - startMs) / 864e5) + 1;
          if (diff >= 1 && diff <= MAX_DAYS) p.day = diff;
        }
        delete p._date; delete p._monthDay;
      }
    }
    assignIds(places);
    return { places, issues, headerFound: !!head, tripStart, columns: Object.keys(map).filter(k => map[k] != null) };
  }

  function assignIds(places, taken = new Set()) {
    for (const p of places) {
      if (p.id && !taken.has(p.id)) { taken.add(p.id); continue; }
      const base = 'p' + hash(placeKey(p));
      let id = base, n = 2;
      while (taken.has(id)) id = base + '-' + n++;
      p.id = id; taken.add(id);
    }
    return places;
  }

  /* 탭/줄바꿈 텍스트(엑셀에서 복사해 붙여넣기, 링크 여러 줄) → 표 */
  function textToRows(text) {
    const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n').filter(l => l.trim());
    if (!lines.length) return [];
    if (lines.some(l => l.includes('\t'))) return lines.map(l => l.split('\t'));
    // 링크나 좌표만 한 줄씩 붙여넣은 경우
    return [['한국어 이름', '구글맵 링크', '좌표'], ...lines.map(l => { const t = l.trim(); return /https?:\/\//i.test(t) ? [t.replace(/https?:\/\/\S+/i, '').trim(), t.match(/https?:\/\/\S+/i)[0], ''] : ['', '', t]; })];
  }

  /* ── 여행 데이터 정리 ── */
  const CATEGORIES = ['숙소', '맛집', '카페', '관광', '쇼핑', '교통', '기타'];
  function normalizeCategory(c) {
    const s = clean(c, 20);
    if (!s) return '기타';
    const map = [[/숙소|호텔|hotel|민박|에어비앤비/i, '숙소'], [/맛집|식당|음식|레스토랑|먹|밥|훠궈|딤섬|food|restaurant/i, '맛집'], [/카페|커피|디저트|베이커리|빵|차|cafe|coffee|tea/i, '카페'], [/관광|명소|구경|볼거리|전망|공원|박물관|사원|야경|sight|tour/i, '관광'], [/쇼핑|시장|마트|백화점|쇼핑몰|shop|mall/i, '쇼핑'], [/교통|역|공항|터미널|지하철|기차|station|airport/i, '교통']];
    for (const [re, v] of map) if (re.test(s)) return v;
    return CATEGORIES.includes(s) ? s : s;
  }
  function sanitizePlace(raw) {
    const p = {
      id: /^[\w-]{1,40}$/.test(String(raw.id || '')) ? String(raw.id) : '', ko: clean(raw.ko, 120), zh: clean(raw.zh, 120), addr: clean(raw.addr, 300),
      cat: normalizeCategory(raw.cat), memo: clean(raw.memo, 1000), hours: clean(raw.hours, 120), phone: clean(raw.phone, 40),
      link: safeLink(raw.link), src: safeLink(raw.src), lat: null, lng: null,
    };
    const lat = Number(raw.lat), lng = Number(raw.lng);
    if (raw.lat != null && raw.lat !== '' && validLatLng(lat, lng)) { p.lat = round6(lat); p.lng = round6(lng); }
    const day = Number(raw.day); if (Number.isInteger(day) && day >= 1 && day <= MAX_DAYS) p.day = day;
    const order = Number(raw.order); if (Number.isFinite(order) && order > 0) p.order = order;
    return p;
  }
  function defaultTrip() { return { v: 1, title: '은주와 어머니의 상하이', travelers: '은주 · 어머니', start: '', days: 4, places: [] }; }
  function sanitizeTrip(raw) {
    const t = defaultTrip();
    if (!raw || typeof raw !== 'object') return t;
    t.title = clean(raw.title, 60) || t.title;
    t.travelers = clean(raw.travelers, 80);
    t.start = /^\d{4}-\d{2}-\d{2}$/.test(raw.start || '') ? raw.start : '';
    const d = Number(raw.days); t.days = Number.isInteger(d) && d >= 1 && d <= MAX_DAYS ? d : 4;
    t.places = assignIds((Array.isArray(raw.places) ? raw.places : []).slice(0, 500).map(sanitizePlace));
    const maxDay = Math.max(0, ...t.places.map(p => p.day || 0));
    if (maxDay > t.days) t.days = maxDay;
    return t;
  }

  /* 가져오기: replace = 새 목록으로 교체, merge = 같은 장소는 갱신하고 새 장소는 추가 */
  function mergePlaces(current, incoming, mode) {
    const inc = incoming.map(sanitizePlace);
    if (mode === 'replace') return assignIds(inc);
    const byKey = new Map(current.map(p => [placeKey(p), p])), byId = new Map(current.map(p => [p.id, p]));
    const result = current.map(p => ({ ...p }));
    const idx = new Map(result.map((p, i) => [p.id, i]));
    let added = 0, updated = 0;
    for (const p of inc) {
      const hit = byId.get(p.id) || byKey.get(placeKey(p));
      if (hit) {
        const merged = { ...hit };
        for (const [k, v] of Object.entries(p)) if (k !== 'id' && v !== '' && v != null) merged[k] = v;
        result[idx.get(hit.id)] = merged; updated++;
      } else { result.push(p); added++; }
    }
    assignIds(result);
    result.stats = { added, updated };
    return result;
  }

  /* ── 일정 ── */
  function dayDate(start, day) {
    if (!start) return null;
    const d = new Date(Date.UTC(+start.slice(0, 4), +start.slice(5, 7) - 1, +start.slice(8, 10) + day - 1));
    return d;
  }
  const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
  function dayLabel(start, day) {
    const d = dayDate(start, day);
    return d ? `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 (${WEEK[d.getUTCDay()]})` : '';
  }
  function todayDay(start, now = new Date(), days = MAX_DAYS) {
    if (!start) return 0;
    const t = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    const s = Date.UTC(+start.slice(0, 4), +start.slice(5, 7) - 1, +start.slice(8, 10));
    const d = Math.round((t - s) / 864e5) + 1;
    return d >= 1 && d <= days ? d : 0;
  }
  function dayPlaces(places, day) {
    return places.map((p, i) => ({ p, i })).filter(x => (x.p.day || 0) === day)
      .sort((a, b) => (a.p.order ?? 1e9) - (b.p.order ?? 1e9) || a.i - b.i).map(x => x.p);
  }
  function renumberDay(places, day, orderedIds) {
    orderedIds.forEach((id, i) => { const p = places.find(x => x.id === id); if (p) { p.day = day; p.order = i + 1; } });
    return places;
  }

  /* ── 검색: 저장된 모든 칸, 띄어쓰기·표기 차이 무시 ── */
  const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  // 중국 지명·음식 한글 표기가 사람마다 달라서(샤오롱/샤오룽, 쭝/중, 쟈/자) 비슷한 모음·된소리를 같게 본다
  const L_MAP = [0, 0, 2, 3, 3, 5, 6, 7, 7, 9, 9, 11, 12, 12, 14, 15, 16, 17, 18];
  const V_MAP = [0, 5, 0, 5, 4, 5, 4, 5, 8, 9, 15, 15, 8, 8, 14, 15, 16, 8, 18, 19, 20];
  function searchKey(s) {
    return String(s ?? '').normalize('NFC').replace(/[！-～]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).toLowerCase()
      .replace(/[\s　·・,，.。;；:：!！?？'"“”‘’()（）\[\]【】{}\/\\-_~|]+/g, '');
  }
  function looseKey(s) {
    let o = '';
    for (const ch of searchKey(s)) {
      const c = ch.charCodeAt(0) - 0xAC00;
      if (c >= 0 && c < 11172) { const L = c / 588 | 0, V = (c % 588) / 28 | 0, T = c % 28; o += String.fromCharCode(0xAC00 + L_MAP[L] * 588 + V_MAP[V] * 28 + T); }
      else o += ch;
    }
    return o;
  }
  function choKey(s) { let o = ''; for (const ch of searchKey(s)) { const c = ch.charCodeAt(0) - 0xAC00; o += c >= 0 && c < 11172 ? CHO[c / 588 | 0] : ch; } return o; }
  const SEARCH_FIELDS = [['ko', '한국어 이름'], ['zh', '중국어 이름'], ['cat', '분류'], ['memo', '메모'], ['note', '내 메모'], ['addr', '주소'], ['hours', '영업시간'], ['phone', '전화']];
  /* 검색어를 띄어쓰기로 나눠 모든 낱말이 어느 칸에든 있으면 일치. 초성(ㅅㄹㅂ)만 쳐도 찾는다.
     반환: null(불일치) 또는 { hits: [{k, label, text}] } */
  function matchPlace(p, query, note) {
    const terms = String(query || '').trim().split(/\s+/).filter(Boolean);
    if (!terms.length) return { hits: [] };
    const vals = SEARCH_FIELDS.map(([k, label]) => ({ k, label, text: String((k === 'note' ? note : p[k]) ?? '') }));
    if (p.day) vals.push({ k: 'day', label: '일차', text: `${p.day}일차` });
    vals.forEach(v => { v.loose = looseKey(v.text); v.cho = choKey(v.text); });
    const hits = [];
    for (const t of terms) {
      const cho = /^[ㄱ-ㅎ]+$/.test(t), lt = cho ? t : looseKey(t);
      if (!lt) continue;
      const f = vals.find(v => (cho ? v.cho : v.loose).includes(lt));
      if (!f) return null;
      hits.push({ k: f.k, label: f.label, text: f.text, term: t });
    }
    return { hits };
  }

  /* ── 외부 지도 링크 ── */
  const enc = encodeURIComponent;
  const placeName = p => p.zh || p.ko || p.addr || '목적지';
  function amapSearchURL(p) { return `https://uri.amap.com/search?keyword=${enc(p.zh || p.addr || p.ko)}&city=${enc('上海')}&src=shanghai-pocket&callnative=1`; }
  function amapMarkerURL(p) { return hasCoord(p) ? `https://uri.amap.com/marker?position=${p.lng},${p.lat}&name=${enc(placeName(p))}&src=shanghai-pocket&coordinate=gaode&callnative=1` : amapSearchURL(p); }
  function amapNavURL(p, mode = 'car') { return hasCoord(p) ? `https://uri.amap.com/navigation?to=${p.lng},${p.lat},${enc(placeName(p))}&mode=${mode}&policy=1&src=shanghai-pocket&coordinate=gaode&callnative=1` : amapSearchURL(p); }
  function googleURL(p) {
    const own = parseMapLink(p.link);
    if (own && own.kind === 'google') return own.url;
    return 'https://www.google.com/maps/search/?api=1&query=' + enc(hasCoord(p) ? `${p.lat},${p.lng}` : [p.zh || p.ko, p.addr].filter(Boolean).join(' '));
  }
  function appleURL(p) { return `https://maps.apple.com/?q=${enc(placeName(p))}` + (p.addr ? `&address=${enc(p.addr)}` : '') + (hasCoord(p) ? `&sll=${p.lat},${p.lng}` : ''); }
  /* 고덕 앱을 바로 여는 주소 (uri.amap.com 웹 주소는 Safari에서 웹페이지로만 열린다)
     action: 'nav' 길찾기 | 'view' 지도에서 보기, os: 'ios' | 'android'. dev=0 은 GCJ-02 좌표라는 뜻 */
  function amapAppURL(p, action, os) {
    const src = 'sourceApplication=shanghai-pocket', name = enc(placeName(p));
    const keyword = enc(p.zh || p.addr || p.ko);
    if (!hasCoord(p)) return os === 'ios' ? `iosamap://poi?${src}&name=${keyword}` : `androidamap://poi?${src}&keywords=${keyword}&dev=0`;
    if (action === 'nav') return os === 'ios'
      ? `iosamap://path?${src}&dlat=${p.lat}&dlon=${p.lng}&dname=${name}&dev=0&t=0`
      : `amapuri://route/plan/?${src}&dlat=${p.lat}&dlon=${p.lng}&dname=${name}&dev=0&t=0`;
    return `${os === 'ios' ? 'iosamap' : 'androidamap'}://viewMap?${src}&poiname=${name}&lat=${p.lat}&lon=${p.lng}&dev=0`;
  }
  // 걸어서 걸리는 시간(분): 직선거리에 골목 우회 1.3배, 분당 75m
  const walkMinutes = m => Math.max(1, Math.round(m * 1.3 / 75));
  // 같은 일차 안에서 앞 장소와의 직선거리 (좌표가 없으면 null)
  function legs(list) { return list.map((p, i) => (i && hasCoord(p) && hasCoord(list[i - 1]) ? distanceM(list[i - 1], p) : null)); }

  /* ── 공유 링크 (#d=...) ── */
  const SHARE_KEYS = ['ko', 'zh', 'addr', 'lat', 'lng', 'cat', 'day', 'order', 'memo', 'link', 'hours', 'phone', 'src'];
  function packTrip(trip) {
    const rows = trip.places.map(p => {
      const a = SHARE_KEYS.map(k => (p[k] == null ? '' : p[k]));
      while (a.length && (a[a.length - 1] === '' || a[a.length - 1] == null)) a.pop();
      return a;
    });
    return { v: 1, t: trip.title, w: trip.travelers, s: trip.start, n: trip.days, p: rows };
  }
  function unpackTrip(o) {
    if (!o || o.v !== 1 || !Array.isArray(o.p)) throw new Error('공유 데이터 형식이 올바르지 않아요.');
    return sanitizeTrip({ title: o.t, travelers: o.w, start: o.s, days: o.n, places: o.p.map(a => Object.fromEntries(SHARE_KEYS.map((k, i) => [k, a[i] === '' ? undefined : a[i]]))) });
  }
  function b64urlFromBytes(bytes) {
    let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return (typeof btoa === 'function' ? btoa(bin) : Buffer.from(bin, 'binary').toString('base64')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function bytesFromB64url(s) {
    const b = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
    const bin = typeof atob === 'function' ? atob(b) : Buffer.from(b, 'base64').toString('binary');
    const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out;
  }
  async function streamBytes(bytes, stream) {
    const res = new Response(new Blob([bytes]).stream().pipeThrough(stream));
    return new Uint8Array(await res.arrayBuffer());
  }
  async function encodeShare(trip) {
    const bytes = new TextEncoder().encode(JSON.stringify(packTrip(trip)));
    if (typeof CompressionStream === 'function') {
      try { return 'z' + b64urlFromBytes(await streamBytes(bytes, new CompressionStream('deflate-raw'))); } catch { /* 아래로 */ }
    }
    return 'j' + b64urlFromBytes(bytes);
  }
  async function decodeShare(code) {
    const s = String(code || '').trim();
    const kind = s[0], body = s.slice(1);
    let bytes = bytesFromB64url(body);
    if (kind === 'z') {
      if (typeof DecompressionStream !== 'function') throw new Error('이 브라우저는 압축된 공유 링크를 열 수 없어요. 최신 브라우저로 열어 주세요.');
      bytes = await streamBytes(bytes, new DecompressionStream('deflate-raw'));
    } else if (kind !== 'j') throw new Error('공유 링크가 올바르지 않아요.');
    return unpackTrip(JSON.parse(new TextDecoder().decode(bytes)));
  }

  /* ── PC용 북마클릿: 구글맵에서 장소를 연 상태로 누르면 엑셀 한 줄을 복사 ── */
  const BOOKMARKLET = "javascript:(()=>{try{var u=location.href,d=decodeURIComponent(u),m=null,r=/!3d(-?\\d+\\.\\d+)!4d(-?\\d+\\.\\d+)/g,x;while(x=r.exec(d))m=x;if(!m)m=d.match(/@(-?\\d+\\.\\d+),(-?\\d+\\.\\d+)/);if(!/google\\./.test(location.host)||!m){alert('구글맵에서 장소를 먼저 눌러 열어 주세요.');return;}var h=document.querySelector('h1.DUwDvf')||document.querySelector('h1'),n=h?h.innerText.trim():'',b=document.querySelector('button[data-item-id=\"address\"]'),a=b?(b.getAttribute('aria-label')||b.innerText).replace(/^[^:：]*[:：]\\s*/,'').trim():'',hg=/[\\uac00-\\ud7a3]/.test(n),ko=hg?n:'',zh=hg?'':n,row=[ko,zh,a,m[1]+', '+m[2],u].join('\\t');var done=function(){alert('복사했어요: '+(n||'장소')+'\\n엑셀의 빈 줄 첫 칸(한국어 이름)에 붙여넣으세요.');};if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(row).then(done,function(){prompt('Ctrl+C로 복사하세요',row);});else prompt('Ctrl+C로 복사하세요',row);}catch(e){alert('복사하지 못했어요: '+e.message);}})()";

  const api = {
    wgsToGcj, gcjToWgs, distanceM, validLatLng, inChina, hasCoord, parseCoordText, parseMapLink, parseShareText, isChineseText,
    rowsToPlaces, textToRows, headerField, assignIds, mergePlaces, sanitizeTrip, sanitizePlace, defaultTrip, normalizeCategory,
    CATEGORIES, TEMPLATE_HEADERS, TEMPLATE_FIELDS, MAX_DAYS, dayLabel, dayDate, todayDay, dayPlaces, renumberDay,
    matchPlace, searchKey, amapSearchURL, amapMarkerURL, amapNavURL, amapAppURL, walkMinutes, legs, googleURL, appleURL, placeName, encodeShare, decodeShare, packTrip, unpackTrip,
    safeLink, BOOKMARKLET,
  };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.PocketCore = api;
})(typeof self !== 'undefined' ? self : this);
