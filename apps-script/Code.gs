/**
 * 크롬북 키보드 교실 — 구글 시트 연결 스크립트
 * script.google.com 에서 새 프로젝트를 만들어 이 내용을 통째로 붙여 넣고
 * [배포 → 새 배포 → 웹 앱]으로 한 번만 배포하세요.
 * 기록을 모을 구글 시트는 선생님 화면(teacher.html)의 [⚙️ 시트 연결]에서 ID로 지정합니다.
 * (자세한 방법: 설정안내.md)
 *
 * 시트 탭 (연결하면 자동으로 생깁니다)
 *  - 명단: 학급 | 번호 | 이름    ← 선생님이 채웁니다 (예: 2반 | 3 | 김하늘)
 *  - 기록: 학생 연습 결과가 한 줄씩 쌓입니다 (자동)
 *
 * 시트 ID와 관리자 암호는 스크립트 속성(프로젝트 설정 → 스크립트 속성)에 저장됩니다.
 *  - SHEET_ID: 연결된 시트 ID   - ADMIN_KEY: 선생님(관리자) 암호
 */

const PROPS = PropertiesService.getScriptProperties();

let ss__ = null;
function sheetId_() { return PROPS.getProperty('SHEET_ID') || ''; }
function ss_() {
  if (!ss__) {
    const id = sheetId_();
    ss__ = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
    if (!ss__) throw new Error('no-sheet');
  }
  return ss__;
}
function connected_() { try { return !!ss_(); } catch (e) { return false; } }

// 선생님(관리자) 암호: 스크립트 속성 ADMIN_KEY
// (예전 방식처럼 시트 '설정' 탭 B2에 암호가 있으면 그것도 받아 줍니다.)
function teacherKeys_() {
  const keys = [];
  const k = PROPS.getProperty('ADMIN_KEY');
  if (k && k.length >= 4) keys.push(k);
  if (connected_()) {
    const sh = ss_().getSheetByName('설정');
    const v = sh ? String(sh.getRange('B2').getValue()).trim() : '';
    if (v.length >= 4) keys.push(v);
  }
  return keys;
}
function keyOk_(key) { const ks = teacherKeys_(); return ks.length > 0 && ks.indexOf(String(key || '')) >= 0; }

/** 선생님 화면에서 시트 ID를 넣으면 연결하고, 관리자 암호도 정합니다. */
function connect_(p) {
  const hasKey = !!PROPS.getProperty('ADMIN_KEY');
  const newKey = String(p.newKey || '').trim();
  if (hasKey) {
    if (!keyOk_(p.key)) return { error: 'key' };
  } else if (newKey.length < 4) {
    return { error: 'newkey' };                    // 처음에는 새 암호(4자 이상)가 꼭 있어야 합니다
  }
  const m = String(p.id || '').match(/[-\w]{25,}/); // 시트 주소를 통째로 붙여 넣어도 ID만 골라냅니다
  if (p.id && !m) return { error: 'id' };
  if (m) {
    let ss;
    try { ss = SpreadsheetApp.openById(m[0]); } catch (e) { return { error: 'access' }; }
    PROPS.setProperty('SHEET_ID', m[0]);
    ss__ = ss;
    setup();
  }
  if (newKey) {
    if (newKey.length < 4) return { error: 'newkey' };
    PROPS.setProperty('ADMIN_KEY', newKey);
  }
  return connected_() ? { ok: true, sheet: ss_().getName(), url: ss_().getUrl() } : { ok: true, sheet: '' };
}

const ROSTER_HEADERS = ['학급', '번호', '이름'];
const RECORD_HEADERS = ['시간', '학급', '번호', '이름', '활동', '단계', '단계 이름', '별', '정확도(%)', '걸린 시간(초)', '점수', '분당 타수'];
const ACTIVITIES = ['practice', 'words', 'balloon', 'mole', 'train'];

function sheet_(name, headers) {
  const ss = ss_();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.appendRow(headers);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#e8eefc');
  }
  return sh;
}

/** 시트를 연결하면 '명단'과 '기록' 탭을 만들어 줍니다. (편집기에서 직접 실행해도 됩니다) */
function setup() {
  const r = sheet_('명단', ROSTER_HEADERS);
  if (r.getLastRow() < 2) r.getRange(2, 1, 3, 3).setValues([['2반', 1, '김하늘'], ['2반', 2, '이바다'], ['2반', 3, '박구름']]);
  sheet_('기록', RECORD_HEADERS);
  const blank = ss_().getSheetByName('시트1') || ss_().getSheetByName('Sheet1');
  if (blank && blank.getLastRow() === 0 && ss_().getSheets().length > 1) ss_().deleteSheet(blank);
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
// 시트 수식으로 읽히지 않도록, 글자 길이도 제한
function clean_(v, max) {
  let s = String(v == null ? '' : v).replace(/^'+/, '').slice(0, max || 40);
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return s;
}
// 학급(예: 1-5)은 항상 글자로 저장 (시트가 날짜로 바꾸지 않도록)
function text_(v, max) {
  const s = clean_(v, max);
  return s && s[0] !== "'" ? "'" + s : s;
}
// 이미 날짜로 바뀐 학급은 '1-5' 모양으로 되돌려 읽기
function cls_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, ss_().getSpreadsheetTimeZone(), 'M-d');
  return String(v).replace(/^'+/, '');
}
function num_(v, lo, hi) {
  const n = Number(v);
  if (!isFinite(n)) return '';
  return Math.max(lo, Math.min(hi, Math.round(n)));
}

/** 학생 화면 → 연습 결과 한 줄 저장 */
function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const d = JSON.parse(e.postData.contents);
    if (ACTIVITIES.indexOf(d.activity) < 0) return json_({ ok: false });
    sheet_('기록', RECORD_HEADERS).appendRow([
      new Date(),
      text_(d.cls, 20),
      num_(d.num, 0, 999),
      clean_(d.name, 20),
      d.activity,
      num_(d.stage, 0, 20),
      clean_(d.stageName, 40),
      num_(d.stars, 0, 3),
      num_(d.acc, 0, 100),
      num_(d.sec, 0, 36000),
      num_(d.score, 0, 100000),
      num_(d.cpm, 0, 3000),
    ]);
    return json_({ ok: true });
  } catch (err) {
    return json_({ ok: false });
  } finally {
    lock.releaseLock();
  }
}

/** ?action=roster → 명단 (학생 화면)
 *  ?action=mine&cls=&num=&name= → 그 학생의 기록 (학생 '내 기록' 화면)
 *  ?action=records&key=암호 → 모든 기록 (선생님 화면) */
function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.action === 'status') {
    // 비밀 정보 없이 연결 상태만 알려 줍니다
    return json_({ connected: connected_(), sheet: connected_() ? ss_().getName() : '', hasKey: !!PROPS.getProperty('ADMIN_KEY') || teacherKeys_().length > 0 });
  }
  if (p.action === 'connect') {
    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try { return json_(connect_(p)); } finally { lock.releaseLock(); }
  }
  if (!connected_()) return json_({ error: 'nosheet', roster: [], records: [] });
  if (p.action === 'roster') {
    const rows = sheet_('명단', ROSTER_HEADERS).getDataRange().getValues().slice(1)
      .filter(function (r) { return r[0] !== '' && r[1] !== '' && r[2] !== ''; })
      .map(function (r) { return { cls: cls_(r[0]), num: r[1], name: String(r[2]) }; });
    return json_({ roster: rows });
  }
  if (p.action === 'mine') {
    // 학생 한 명의 기록만 (다른 기기에서 연습한 별·점수도 '내 기록'에 보이도록)
    const cls = cls_(p.cls || ''), num = Number(p.num), name = String(p.name || '').trim();
    if (!name || !isFinite(num)) return json_({ records: [] });
    const mine = sheet_('기록', RECORD_HEADERS).getDataRange().getValues().slice(1)
      .filter(function (r) { return Number(r[2]) === num && String(r[3]).trim() === name && cls_(r[1]) === cls; })
      .map(function (r) {
        return { time: r[0] instanceof Date ? r[0].toISOString() : r[0], activity: r[4], stage: r[5], stars: r[7], acc: r[8], score: r[10] };
      });
    return json_({ records: mine });
  }
  if (p.action === 'records') {
    if (!keyOk_(p.key)) return json_({ error: 'key' });
    const rows = sheet_('기록', RECORD_HEADERS).getDataRange().getValues().slice(1).map(function (r) {
      return { time: r[0] instanceof Date ? r[0].toISOString() : r[0], cls: cls_(r[1]), num: r[2], name: r[3], activity: r[4], stage: r[5],
               stageName: r[6], stars: r[7], acc: r[8], sec: r[9], score: r[10], cpm: r[11] };
    });
    const roster = sheet_('명단', ROSTER_HEADERS).getDataRange().getValues().slice(1)
      .filter(function (r) { return r[0] !== '' && r[1] !== '' && r[2] !== ''; })
      .map(function (r) { return { cls: cls_(r[0]), num: r[1], name: String(r[2]) }; });
    return json_({ records: rows, roster: roster });
  }
  return json_({ ok: true, hello: '크롬북 키보드 교실', sheet: ss_().getName() });
}
