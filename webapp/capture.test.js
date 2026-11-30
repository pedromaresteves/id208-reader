// Capture-to-store regression test: real watch bytes in, stored record out.
// Guards the snake/camel key mismatch that once dropped distance_m silently.
// Plain node, no deps:   node webapp/capture.test.js
'use strict';
const assert = require('assert');
const { load } = require('./test-harness');

const { IDO, puts } = load();
const B = {
  handleV3: IDO.transport.handleV3,
  saveCaptured: IDO.sync.saveCaptured,
  resetCaptures: IDO.sync.resetCaptures,
  dayDiff: globalThis.dayDiff,
  upsertDay: IDO.sync.upsertDay,
  syncNow: IDO.sync.syncNow,
  setLive: IDO.sync.setLive,
  buildV3Start04: IDO.codec.buildV3Start04,
  buildV3Stop04: IDO.codec.buildV3Stop04,
  buildDrinkWater: IDO.codec.buildDrinkWater,
  buildWashHands: IDO.codec.buildWashHands,
  pullToday: IDO.sync.pullToday,
  pageDayHistory: IDO.sync.pageDayHistory,
  todayStr: globalThis.todayStr,
  _setSeq: IDO.codec.setSeq,
  _stub: function (w, wf, wt) {
    IDO.transport.wr = w;
    IDO.transport.waitFor = wf;
    IDO.transport.wait = wt;
  },
};

// Byte-identical builder guard (must match src/ido/decoder.py build_v3_start_04;
// vectors also pinned in tests/test_decoder.py):
//   build_v3_start_04(0x08, 0x72, 996, byte14=0x00) -> 33DAADDAAD01100004007200000800E4038874
//   build_v3_start_04(0x08, 0x73)                   -> 33DAADDAAD011000040073000008010000CC17
B._setSeq(0x72);
assert.strictEqual(
  Buffer.from(B.buildV3Start04(0x08, 996, 0x00)).toString('hex').toUpperCase(),
  '33DAADDAAD01100004007200000800E4038874',
  'JS buildV3Start04 b14 override must be byte-identical with decoder.py',
);
B._setSeq(0x73);
assert.strictEqual(
  Buffer.from(B.buildV3Start04(0x08, 0)).toString('hex').toUpperCase(),
  '33DAADDAAD011000040073000008010000CC17',
  'JS buildV3Start04 default b14 must be byte-identical with decoder.py',
);
console.log('capture.test.js: buildV3Start04 byte14 vectors match decoder.py');

// Drink-water reminder vectors (TOOBUR A200 reference): same bytes in
// decoder.py build_drink_water / tests/test_decoder.py.
assert.strictEqual(
  Buffer.from(B.buildDrinkWater(true)).toString('hex').toUpperCase(),
  '036001090012003F1E00010000000000',
  'JS drink-water ON must match the reference vector',
);
assert.strictEqual(
  Buffer.from(B.buildDrinkWater(false)).toString('hex').toUpperCase(),
  '036000090012003E1E00010000000000',
  'JS drink-water OFF must match the reference vector',
);
console.log('capture.test.js: drink-water vectors match decoder.py');

// Wash-hands vectors (VeryFit capture on ID208, confirmed 2026-11-09).
assert.strictEqual(
  Buffer.from(B.buildWashHands(true)).toString('hex').toUpperCase(),
  '035501090012003E3C00',
  'JS wash-hands ON must match the capture vector',
);
assert.strictEqual(
  Buffer.from(B.buildWashHands(false)).toString('hex').toUpperCase(),
  '035500090012003E3C00',
  'JS wash-hands OFF must match the capture vector',
);
console.log('capture.test.js: wash-hands vectors match decoder.py');

// Real v3 sport reply, 2026-10-03: 10065 steps / 7641 m / 631 kcal (watch-verified).
const CHUNKS = [
  '33DAADDAAD01F90204006100000801000046002400BC0200000000EA070A0300000F5127000086070000D91D00001E0000004600770200000A0000000000001600000B00070030000000000003000000160000000000020000001500000700000500000018000000000008000000190000000000020000001500006100000B0058001E00001700000D000B00200000160000080016001B0000B400000E0091002100005E00001A0048002D0000B900000F008C00',
  '332000000000000100000014000000000000000000130000000000000000001300000000000000000013000000000000000000130000000000000000001300000000000000000011000000000000000000130000000000000000001300000000000000000013000000000000000000130000000000010000001400000000000000000011000000000001000000140000000000000000001300000000000000000013000000000001000000140000000000000000',
  '330013000000000001000000140000000000000000001100000000000100000014000000000000000000130000000000010000001400000000000000000013000000000000000000130000000000020000001300000A01000C00CB001F0000560303170083022A0000AC03072100BC023400009B04081D007103300000B3010115003F012800003D040624002F03370000EF03051D00F402300000A000000B0071001C00006A00000A0055001D00007501001000',
  '3315012300005801001200FF00250000F900000D00C200200000A9010012007301250000890100270037013A0000E100001500A800260000DC00001200A8002500000B00000A0006001D00002F01000C00F0001F00000C0000080006001B0000000000060000001900003D0000070021001A00002000000600150017000014000007001E001A00000C0000040004001700001801000F00DD0022000000000021000000340000BD0000120089002500005E00000B',
  '33004F001E000063000009004A001A000000000002000000050000210000070019001700001C0000020015000700',
];

(async () => {
  B.resetCaptures();
  CHUNKS.forEach((hex) => B.handleV3(new Uint8Array(Buffer.from(hex, 'hex'))));
  await B.saveCaptured('test');
  const rows = puts.filter((p) => p.type === 'steps');
  assert.strictEqual(rows.length, 1, 'one steps record, got ' + rows.length);
  const r = rows[0].payload;
  assert.strictEqual(r.steps, 10065, 'steps decoded');
  assert.ok('distance_m' in r, 'distance_m key present (was dropped by key mismatch)');
  assert.strictEqual(r.distance_m, 7641, 'distance decoded');
  assert.strictEqual(r.kcal, 631, 'display kcal decoded');
  assert.strictEqual(r.date, '2026-10-03', 'sport header date stamped, got ' + r.date);
  assert.strictEqual(rows[0].date, '2026-10-03', 'store key uses header date, got ' + rows[0].date);
  const stamp = puts.filter((p) => p.type === 'meta');
  assert.ok(stamp.length >= 1, 'last-sync stamp written, got ' + stamp.length);
  assert.strictEqual(stamp[stamp.length - 1].date, 'last-sync', 'stamp key');
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(stamp[stamp.length - 1].payload.day), 'stamp day is YYYY-MM-DD');
  console.log('capture.test.js: all assertions passed');

  // Multi-day sport: two day-offset replies land under distinct header
  // dates (never collapsed onto the phone's today).
  function sportFrame(day, steps, dist, kcal, seq) {
    const head = Buffer.alloc(28, 0);
    head.writeUInt16LE(2026, 1); head[3] = 10; head[4] = day;
    head.writeUInt32LE(steps, 8);
    head.writeUInt32LE(999, 12);
    head.writeUInt32LE(dist, 16);
    head.writeUInt32LE(30, 20);
    head.writeUInt16LE(kcal, 26);
    const pay = Buffer.concat([
      Buffer.from([0x00, 0x08, 0x00, 0x00, 0x00, 0x05, 0x00, 28, 0x00, 0, 0x00, 0x00, 0x00, 0x00]),
      head,
    ]);
    const buf = Buffer.concat([Buffer.from([0xDA, 0xAD, 0xDA, 0xAD, 0x01, 0, 0, 0x04, 0x00, seq, 0x00]), pay]);
    buf.writeUInt16LE(buf.length, 5);
    return new Uint8Array(Buffer.concat([Buffer.from([0x33]), buf]));
  }
  B.resetCaptures();
  B.handleV3(sportFrame(12, 8000, 6100, 450, 0x71));
  B.handleV3(sportFrame(11, 5000, 3800, 300, 0x72));
  const mdBefore = puts.length;
  await B.saveCaptured('multiday');
  const mdRows = puts.slice(mdBefore).filter((p) => p.type === 'steps');
  assert.strictEqual(mdRows.length, 2, 'two step days saved, got ' + mdRows.length);
  assert.deepStrictEqual(mdRows.map((p) => p.date).sort(), ['2026-10-11', '2026-10-12']);
  assert.strictEqual(mdRows.filter((p) => p.payload.steps === 8000)[0].payload.kcal, 450);
  console.log('capture.test.js: multiday sport passed');

  // Incremental-sync helpers: day gaps and per-date upsert.
  assert.strictEqual(B.dayDiff('2026-10-10', '2026-10-13'), 3);
  assert.strictEqual(B.dayDiff('2026-10-13', '2026-10-13'), 0);
  const ul = [{ date: '2026-10-12', steps: 1 }];
  B.upsertDay(ul, { date: '2026-10-11', steps: 2 });
  B.upsertDay(ul, { date: '2026-10-12', steps: 9 });
  assert.strictEqual(ul.length, 2, 'upsert adds, second call replaces');
  assert.strictEqual(ul.filter((e) => e.date === '2026-10-12')[0].steps, 9);
  console.log('capture.test.js: sync helpers passed');

  // Workout log line renders distance with 2 decimals (was "1.469km").
  // Synthetic type-04 frame: 1469 m at header [25:29], pace 749 s at [40:42].
  const wHead = Buffer.alloc(100, 0);
  wHead.writeUInt32LE(1101, 17);
  wHead.writeUInt32LE(85, 21);
  wHead.writeUInt32LE(1469, 25);
  wHead[29] = 93; wHead[30] = 121; wHead[31] = 74;
  wHead.writeUInt16LE(749, 40);
  wHead.writeUInt16LE(2026, 1); wHead[3] = 10; wHead[4] = 8; // header date, not phone date
  const wPay = Buffer.concat([
    Buffer.from([0x00, 0x04, 0x00, 0x00, 0x00, 0x01, 0x00, 100, 0x00, 8, 0x00, 0x00, 0x00, 0x00]),
    wHead,
    Buffer.from([70, 80, 90, 100, 0, 0, 0, 0]),
  ]);
  const wBuf = Buffer.concat([Buffer.from([0xDA, 0xAD, 0xDA, 0xAD, 0x01, 0, 0, 0x04, 0x00, 0x61, 0x00]), wPay]);
  wBuf.writeUInt16LE(wBuf.length, 5);
  B.resetCaptures();
  B.handleV3(new Uint8Array(Buffer.concat([Buffer.from([0x33]), wBuf])));
  const decoded = global.document.getElementById('decoded').innerHTML;
  assert.ok(decoded.includes('1.47km'), 'workout log shows 2-decimal km, got: ' + decoded);
  assert.ok(!decoded.includes('1.469km'), 'no 3-decimal km left in: ' + decoded);
  console.log('capture.test.js: workout log format passed');

  // Header-date stamp: re-pulls overwrite the same keys instead of
  // duplicating historic workouts under each sync day.
  const putsBeforeDate = puts.length;
  await B.saveCaptured('datestamp');
  const dated = puts.slice(putsBeforeDate).filter((p) => p.type === 'workout');
  assert.strictEqual(dated.length, 1, 'one workout saved, got ' + dated.length);
  assert.strictEqual(dated[0].payload.date, '2026-10-08', 'header date stamped, got ' + dated[0].payload.date);
  assert.strictEqual(dated[0].date, '2026-10-08 0', 'store key uses header date, got ' + dated[0].date);
  // HR samples start at data[0]; the bogus 4-byte skip used to drop them.
  assert.deepStrictEqual(
    dated[0].payload.samples,
    [70, 80, 90, 100],
    'HR samples start at data[0], got ' + dated[0].payload.samples,
  );
  console.log('capture.test.js: date stamp passed');

  // Phantom guard: a real empty-history type-04 reply (2026-10-11 pull:
  // items=0, 100 zero bytes) must capture NOTHING — it used to save one
  // all-zeros workout per sync day under "<date> 0".
  const EMPTY04 =
    '33DAADDAAD017D0004006100000400000000006400000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000';
  B.resetCaptures();
  B.handleV3(new Uint8Array(Buffer.from(EMPTY04, 'hex')));
  const putsBefore = puts.length;
  await B.saveCaptured('phantom');
  const phantomRows = puts.slice(putsBefore).filter((p) => p.type === 'workout');
  assert.strictEqual(phantomRows.length, 0, 'empty-history reply saves no workout, got ' + phantomRows.length);
  console.log('capture.test.js: phantom guard passed');

  // Zero-lap swim: items=0 but a real 34-byte header (2026-11-06 fake pool
  // swim, 609 s, 25 m pool). It must be saved, while the all-zero marker is
  // still ignored.
  const swHead = Buffer.from(
    'EA070B0613232701010000000000000000610200000000051900FFFF000000000000', 'hex');
  const swPay = Buffer.concat([
    Buffer.from([0x00, 0x06, 0x00, 0x00, 0x00, 0x00, 0x00, 34, 0x00, 0, 0, 0, 0, 0x00]),
    swHead,
  ]);
  const swBuf = Buffer.concat([
    Buffer.from([0xDA, 0xAD, 0xDA, 0xAD, 0x01, 0, 0, 0x04, 0x00, 0x75, 0x00]),
    swPay,
  ]);
  swBuf.writeUInt16LE(swBuf.length, 5);
  B.resetCaptures();
  B.handleV3(new Uint8Array(Buffer.concat([Buffer.from([0x33]), swBuf])));
  const swBefore = puts.length;
  await B.saveCaptured('swim-zero-lap');
  const swRows = puts.slice(swBefore).filter((p) => p.type === 'workout');
  assert.strictEqual(swRows.length, 1, 'zero-lap swim saved, got ' + swRows.length);
  assert.strictEqual(swRows[0].payload.kind, 'swim');
  assert.strictEqual(swRows[0].payload.durationsS, 609);
  assert.strictEqual(swRows[0].payload.laps, 0);
  assert.strictEqual(swRows[0].payload.startS, 19 * 3600 + 35 * 60 + 39);
  console.log('capture.test.js: zero-lap swim summary passed');

  // Same phantom family for sleep: a zeroed dataType-07 frame (items=0)
  // used to store a "0-00-00" zero-night on every empty pull.
  const sPay = Buffer.concat([
    Buffer.from([0x00, 0x07, 0x00, 0x00, 0x00, 0x00, 0x00, 16, 0x00, 0, 0x00, 0x00, 0x00, 0x00]),
    Buffer.alloc(16, 0),
  ]);
  const sBuf = Buffer.concat([Buffer.from([0xDA, 0xAD, 0xDA, 0xAD, 0x01, 0, 0, 0x04, 0x00, 0x61, 0x00]), sPay]);
  sBuf.writeUInt16LE(sBuf.length, 5);
  B.resetCaptures();
  B.handleV3(new Uint8Array(Buffer.concat([Buffer.from([0x33]), sBuf])));
  const putsBeforeSleep = puts.length;
  await B.saveCaptured('phantom-sleep');
  const sleepRows = puts.slice(putsBeforeSleep).filter((p) => p.type === 'sleep');
  assert.strictEqual(sleepRows.length, 0, 'empty sleep reply saves no night, got ' + sleepRows.length);
  console.log('capture.test.js: sleep phantom guard passed');

  // Garbage sleep header guard: items>0 but a zeroed fall-asleep date must
  // not be stored as a '0-00-00' night — same rule family as the zero-lap
  // swim. Mirror of sleep_summary_has_record in decoder.py (vector pinned in
  // tests/test_decoder.py).
  function sleepPayload(header, items) {
    return Buffer.concat([
      Buffer.from([0x00, 0x07, 0x00, 0x00, 0x00, items, 0x00, 16, 0x00, 0, 0x00, 0x00, 0x00, 0x00]),
      header,
    ]);
  }
  function sleepFrame(header, items, seq) {
    const buf = Buffer.concat([
      Buffer.from([0xDA, 0xAD, 0xDA, 0xAD, 0x01, 0, 0, 0x04, 0x00, seq, 0x00]),
      sleepPayload(header, items),
    ]);
    buf.writeUInt16LE(buf.length, 5);
    return new Uint8Array(Buffer.concat([Buffer.from([0x33]), buf]));
  }
  const garbageNight = Buffer.alloc(16, 0);
  garbageNight.writeUInt16LE(426, 14); // plausible totals, zeroed date
  B.resetCaptures();
  B.handleV3(sleepFrame(garbageNight, 19, 0x62));
  let putsBeforeGarbage = puts.length;
  await B.saveCaptured('garbage-sleep');
  let garbageRows = puts.slice(putsBeforeGarbage).filter((p) => p.type === 'sleep');
  assert.strictEqual(garbageRows.length, 0,
    'garbage-dated sleep header saves no night, got ' + garbageRows.length);
  // Positive control: same shape with a plausible date is stored.
  const realNight = Buffer.from(garbageNight);
  realNight.writeUInt16LE(2026, 2); realNight[4] = 11; realNight[5] = 21;
  realNight[6] = 23; realNight[7] = 31;
  realNight.writeUInt16LE(2026, 8); realNight[10] = 11; realNight[11] = 22;
  realNight[12] = 6; realNight[13] = 37;
  B.resetCaptures();
  B.handleV3(sleepFrame(realNight, 19, 0x63));
  putsBeforeGarbage = puts.length;
  await B.saveCaptured('real-sleep');
  garbageRows = puts.slice(putsBeforeGarbage).filter((p) => p.type === 'sleep');
  assert.strictEqual(garbageRows.length, 1, 'plausible-dated sleep header is stored');
  assert.strictEqual(garbageRows[0].date, '2026-11-21');
  assert.strictEqual(garbageRows[0].payload.total_min, 426);
  console.log('capture.test.js: garbage sleep date guard passed (ignored, real night kept)');

  // Cursor paging (live 2026-11-05, ID208 Plus FW v1.01.17): completed-day
  // history is a PERSISTENT cursor, oldest first. Each round is
  // START(b14=0) + matching STOP(b14=0); today comes from a separate b14=1
  // pull and is NOT part of that stream. saveOffset is ignored.

  // STOP builder: byte14 must be settable and match the START that opened
  // the session (same vectors pinned in tests/test_decoder.py).
  B._setSeq(0x74);
  assert.strictEqual(
    Buffer.from(B.buildV3Stop04(0x08, 0)).toString('hex').toUpperCase(),
    '33DAADDAAD011000040074000108000000E993',
    'JS buildV3Stop04 b14=0 must be byte-identical with decoder.py',
  );
  B._setSeq(0x75);
  assert.strictEqual(
    Buffer.from(B.buildV3Stop04(0x08)).toString('hex').toUpperCase(),
    '33DAADDAAD011000040075000108010000B81C',
    'JS buildV3Stop04 default b14 must be byte-identical with decoder.py',
  );

  function sportDayFrame(month, day, steps, items, seq) {
    const head = Buffer.alloc(36, 0);
    head.writeUInt16LE(2026, 1); head[3] = month; head[4] = day;
    head.writeUInt32LE(steps, 8);
    head.writeUInt32LE(999, 12);
    head.writeUInt32LE(6000, 16);
    head.writeUInt32LE(30, 20);
    head.writeUInt16LE(400, 26);
    const dataSize = items * 10;
    const pay = Buffer.concat([
      Buffer.from([0x00, 0x08, 0x00, 0x00, 0x00, items & 0xFF, (items >> 8) & 0xFF, 36, 0x00,
        dataSize & 0xFF, (dataSize >> 8) & 0xFF, (dataSize >> 16) & 0xFF, (dataSize >> 24) & 0xFF, 0x00]),
      head,
      Buffer.alloc(dataSize, 0),
    ]);
    const buf = Buffer.concat([Buffer.from([0xDA, 0xAD, 0xDA, 0xAD, 0x01, 0, 0, 0x04, 0x00, seq & 0xFF, (seq >> 8) & 0xFF]), pay]);
    buf.writeUInt16LE(buf.length, 5);
    return new Uint8Array(Buffer.concat([Buffer.from([0x33]), buf]));
  }
  function emptySportFrame(seq) {
    const pay = Buffer.concat([
      Buffer.from([0x00, 0x08, 0x00, 0x00, 0x00, 0x00, 0x00, 36, 0x00, 0, 0, 0, 0, 0]),
      Buffer.alloc(36, 0),
    ]);
    const buf = Buffer.concat([Buffer.from([0xDA, 0xAD, 0xDA, 0xAD, 0x01, 0, 0, 0x04, 0x00, seq & 0xFF, (seq >> 8) & 0xFF]), pay]);
    buf.writeUInt16LE(buf.length, 5);
    return new Uint8Array(Buffer.concat([Buffer.from([0x33]), buf]));
  }
  function emptyHrFrame(seq) {
    const pay = Buffer.concat([
      Buffer.from([0x00, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 31, 0x00, 0, 0, 0, 0, 0]),
      Buffer.alloc(31, 0),
    ]);
    const buf = Buffer.concat([Buffer.from([0xDA, 0xAD, 0xDA, 0xAD, 0x01, 0, 0, 0x04, 0x00, seq & 0xFF, (seq >> 8) & 0xFF]), pay]);
    buf.writeUInt16LE(buf.length, 5);
    return new Uint8Array(Buffer.concat([Buffer.from([0x33]), buf]));
  }

  let seqC = 0x80;
  // Completed days the mock watch will serve, oldest first, then empty.
  const histQueue = [
    sportDayFrame(10, 31, 27193, 96, seqC++),
    sportDayFrame(11, 1, 38043, 96, seqC++),
  ];
  const txLog = []; // all 0x04 TX frames: {cmd, type, oper, off, b14, char}
  B._stub(
    function (ch, name, bytes) { // wr: serve today (b14=1) or pop the next completed day
      if (!(bytes && bytes.length >= 17 && bytes[0] === 0x33)) return Promise.resolve();
      const cmd = bytes[8] | (bytes[9] << 8);
      if (cmd !== 0x04) return Promise.resolve();
      const oper = bytes[12], type = bytes[13], b14 = bytes[14], off = bytes[15] | (bytes[16] << 8);
      txLog.push({ cmd, type, oper, off, b14, char: name });
      if (type !== 0x08 || oper !== 0x00) return Promise.resolve();
      let frame;
      if (b14 === 1) frame = sportDayFrame(11, 5, 95, 31, seqC++);
      else frame = histQueue.length ? histQueue.shift() : emptySportFrame(seqC++);
      setTimeout(() => B.handleV3(frame), 0);
      return Promise.resolve();
    },
    function () { return new Promise((res) => setTimeout(res, 30)); }, // waitFor
    function () { return new Promise((res) => setTimeout(res, 1)); } // wait
  );
  B.resetCaptures();
  const putsBeforePaging = puts.length;
  await B.syncNow({ days: 7 });
  const paged = puts.slice(putsBeforePaging).filter((p) => p.type === 'steps');
  assert.deepStrictEqual(
    paged.map((p) => p.date).sort(),
    ['2026-10-31', '2026-11-01', '2026-11-05'],
    'cursor sync saves today (b14=1) + both completed days (b14=0), got ' + JSON.stringify(paged.map((p) => p.date)),
  );
  assert.strictEqual(paged.filter((p) => p.date === '2026-10-31')[0].payload.steps, 27193, 'completed day 10-31 decoded');
  assert.strictEqual(paged.filter((p) => p.date === '2026-11-01')[0].payload.steps, 38043, 'completed day 11-01 decoded');
  assert.strictEqual(paged.filter((p) => p.date === '2026-11-05')[0].payload.steps, 95, 'today decoded');

  const histStarts = txLog.filter((t) => t.type === 0x08 && t.oper === 0x00 && t.b14 === 0x00);
  const histStops = txLog.filter((t) => t.type === 0x08 && t.oper === 0x01 && t.b14 === 0x00);
  const todayStarts = txLog.filter((t) => t.type === 0x08 && t.oper === 0x00 && t.b14 === 0x01);
  const todayStops = txLog.filter((t) => t.type === 0x08 && t.oper === 0x01 && t.b14 === 0x01);
  assert.ok(histStarts.length >= 3, 'completed-day paging sent >=3 START(b14=0), got ' + histStarts.length);
  assert.strictEqual(histStops.length, histStarts.length, 'every history START got a matching STOP(b14=0)');
  assert.strictEqual(todayStarts.length, 1, 'one today START(b14=1), got ' + todayStarts.length);
  assert.strictEqual(todayStops.length, 1, 'one today STOP(b14=1), got ' + todayStops.length);
  assert.ok(txLog.every((t) => t.char === '0x0AF6'), 'all day-data 0x04 traffic stays on 0x0AF6');
  console.log('capture.test.js: cursor day paging passed (today + 10-31 + 11-01, STOP b14 matches START)');

  // P1: one sync path drains the WHOLE completed-day queue. The old 7-day
  // path stopped after 7 and left the rest for the full-sync button; syncNow
  // ignores the hint and pages to items=0 (60-round safety cap).
  let seqD = 0x100;
  const nineDays = [];
  for (let i = 0; i < 9; i++) {
    nineDays.push(sportDayFrame(10, i + 1, 1000 + i, 96, seqD++));
  }
  const txAll = [];
  B._stub(
    function (ch, name, bytes) { // wr: serve today (b14=1) or pop the next completed day
      const cmd = bytes && bytes.length >= 10 && bytes[0] === 0x33
        ? (bytes[8] | (bytes[9] << 8))
        : -1;
      txAll.push({ cmd, name });
      if (cmd !== 0x04) return Promise.resolve();
      const oper = bytes[12], type = bytes[13], b14 = bytes[14];
      if (type !== 0x08 || oper !== 0x00) return Promise.resolve();
      let frame;
      if (b14 === 1) frame = sportDayFrame(11, 5, 95, 31, seqD++);
      else frame = nineDays.length ? nineDays.shift() : emptySportFrame(seqD++);
      setTimeout(() => B.handleV3(frame), 0);
      return Promise.resolve();
    },
    function () { return new Promise((res) => setTimeout(res, 30)); },
    function () { return new Promise((res) => setTimeout(res, 1)); }
  );
  B.resetCaptures();
  const putsBeforeNine = puts.length;
  await B.syncNow({ days: 7 });
  const savedNine = puts.slice(putsBeforeNine).filter((p) => p.type === 'steps');
  assert.strictEqual(savedNine.length, 10, '9 queued days + today saved, got ' + savedNine.length);
  assert.deepStrictEqual(
    savedNine.map((p) => p.date).sort(),
    ['2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04', '2026-10-05',
      '2026-10-06', '2026-10-07', '2026-10-08', '2026-10-09', '2026-11-05'],
    'every queued completed day survives the old 7-day window',
  );
  const firstCmd4 = txAll.findIndex((t) => t.cmd === 4);
  const firstCmd5 = txAll.findIndex((t) => t.cmd === 5);
  assert.ok(
    firstCmd5 === -1 || firstCmd5 > firstCmd4,
    'sync no longer starts with the 0x05 sizes step (first 0x05 at ' + firstCmd5 +
      ', first 0x04 at ' + firstCmd4 + ')',
  );
  console.log('capture.test.js: syncNow drains 9 queued days, no 0x05 sizes step');

  // Empty-history markers for sport (08) and HR (03) must be ignored too.
  // The zeroed sport header falls back to the phone date, so without the guard
  // the items=0 frame overwrote today's real record with zeros; HR stored a
  // "0-0-0" day (seen live 2026-11-05).
  B.resetCaptures();
  B.handleV3(sportDayFrame(11, 5, 95, 31, seqC++));
  B.handleV3(emptySportFrame(seqC++));
  B.handleV3(emptyHrFrame(seqC++));
  const putsBeforeEmpty = puts.length;
  await B.saveCaptured('empty-markers');
  const emptySteps = puts.slice(putsBeforeEmpty).filter((p) => p.type === 'steps');
  assert.strictEqual(emptySteps.length, 1, 'empty sport marker saves no extra step day');
  assert.strictEqual(emptySteps[0].payload.steps, 95, 'today steps survive the empty marker');
  const emptyHr = puts.slice(putsBeforeEmpty).filter((p) => p.type === 'hr');
  assert.strictEqual(emptyHr.length, 0, 'empty HR marker saves no 0-0-0 day');
  console.log('capture.test.js: empty sport/HR markers ignored');

  // Live 02A0 can be fresher than the type-08 daily summary. Sync should
  // request it both early and just before saving, then merge it into today's
  // sport record without losing sport-only calorie/activity fields.
  function sportForDate(date, steps, seq) {
    const parts = date.split('-').map(Number);
    const head = Buffer.alloc(36, 0);
    head.writeUInt16LE(parts[0], 1); head[3] = parts[1]; head[4] = parts[2];
    head.writeUInt32LE(steps, 8);
    head.writeUInt32LE(999, 12);
    head.writeUInt32LE(3100, 16);
    head.writeUInt32LE(42, 20);
    head.writeUInt16LE(321, 26);
    const pay = Buffer.concat([
      Buffer.from([0x00, 0x08, 0x00, 0x00, 0x00, 1, 0, 36, 0, 0, 0, 0, 0, 0]),
      head,
    ]);
    const buf = Buffer.concat([
      Buffer.from([0xDA, 0xAD, 0xDA, 0xAD, 0x01, 0, 0, 0x04, 0x00, seq & 0xFF, (seq >> 8) & 0xFF]),
      pay,
    ]);
    buf.writeUInt16LE(buf.length, 5);
    return new Uint8Array(Buffer.concat([Buffer.from([0x33]), buf]));
  }
  function emptyHealthFrame(type, seq) {
    const pay = Buffer.from([0x00, type, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0, 0, 0, 0, 0]);
    const buf = Buffer.concat([
      Buffer.from([0xDA, 0xAD, 0xDA, 0xAD, 0x01, 0, 0, 0x04, 0x00, seq & 0xFF, (seq >> 8) & 0xFF]),
      pay,
    ]);
    buf.writeUInt16LE(buf.length, 5);
    return new Uint8Array(Buffer.concat([Buffer.from([0x33]), buf]));
  }
  function yesterdayStr() {
    const date = new Date();
    date.setDate(date.getDate() - 1);
    return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') +
      '-' + String(date.getDate()).padStart(2, '0');
  }
  async function runLiveMerge(finalLiveSteps) {
    B.resetCaptures();
    let liveReads = 0;
    let historySent = false;
    let seq = 0x180;
    B._stub(
      function (ch, name, bytes) {
        if (bytes[0] === 0x02 && bytes[1] === 0xA0) {
          liveReads++;
          const value = liveReads === 1 ? 2191 : finalLiveSteps;
          if (value !== null && value !== undefined) {
            B.setLive({ steps: value, distanceM: value + 2000, ts: new Date().toISOString() });
          }
          return Promise.resolve();
        }
        if (!(bytes && bytes.length >= 17 && bytes[0] === 0x33)) return Promise.resolve();
        const cmd = bytes[8] | (bytes[9] << 8);
        if (cmd !== 0x04 || bytes[12] !== 0x00) return Promise.resolve();
        const type = bytes[13], b14 = bytes[14];
        let frame;
        if (type === 0x08 && b14 === 1) frame = sportForDate(B.todayStr(), 2113, seq++);
        else if (type === 0x08 && !historySent) {
          historySent = true;
          frame = sportForDate(yesterdayStr(), 5000, seq++);
        } else frame = emptyHealthFrame(type, seq++);
        B.handleV3(frame);
        return Promise.resolve();
      },
      function () { return Promise.resolve(); },
      function () { return Promise.resolve(); },
    );
    const start = puts.length;
    await B.syncNow({});
    return {
      liveReads,
      steps: puts.slice(start).filter((p) => p.type === 'steps'),
    };
  }

  const latestSync = await runLiveMerge(2218);
  const latestToday = latestSync.steps.find((r) => r.date === B.todayStr());
  assert.strictEqual(latestSync.liveReads, 2, 'sync requests a final live snapshot');
  assert.ok(latestToday, 'today sport row was saved');
  assert.strictEqual(latestToday.payload.steps, 2218, 'final live steps win over stale sport summary');
  assert.strictEqual(latestToday.payload.distance_m, 4218, 'final live distance is used');
  assert.strictEqual(latestToday.payload.kcal, 321, 'sport display calories survive the merge');
  assert.strictEqual(latestToday.payload.active_min, 42, 'sport active minutes survive the merge');
  const latestYesterday = latestSync.steps.find((r) => r.date === yesterdayStr());
  assert.strictEqual(latestYesterday.payload.steps, 5000, 'completed-day sport history stays unchanged');
  console.log('capture.test.js: final live snapshot merged into today sport row');

  const fallbackSync = await runLiveMerge(null);
  const fallbackToday = fallbackSync.steps.find((r) => r.date === B.todayStr());
  assert.strictEqual(fallbackSync.liveReads, 2, 'sync still attempts final live snapshot');
  assert.strictEqual(fallbackToday.payload.steps, 2191, 'failed final read retains the earlier live snapshot');
  console.log('capture.test.js: earlier live snapshot retained when final read is missing');

  // A mid-sync BLE failure must not lose records already consumed on the
  // watch: syncNow saves what was captured under a 'partial' tag before
  // rethrowing for the UI.
  {
    let seqP = 0x300;
    let servedNight = false;
    B._stub(
      function (ch, name, bytes) {
        const cmd = bytes && bytes.length >= 10 && bytes[0] === 0x33
          ? (bytes[8] | (bytes[9] << 8)) : -1;
        if (cmd !== 0x04) return Promise.resolve();
        const oper = bytes[12], type = bytes[13];
        if (type === 0x03 && oper === 0x00) {
          return Promise.reject(new Error('GATT write failed (simulated)'));
        }
        if (type === 0x07 && oper === 0x00) {
          const frame = servedNight
            ? sleepFrame(Buffer.alloc(16, 0), 0, seqP++) // items=0: empty marker
            : sleepFrame(realNight, 19, seqP++);
          servedNight = true;
          setTimeout(() => B.handleV3(frame), 0);
        }
        return Promise.resolve();
      },
      function () { return new Promise((res) => setTimeout(res, 5)); },
      function () { return new Promise((res) => setTimeout(res, 1)); }
    );
    B.resetCaptures();
    const putsBeforeAbort = puts.length;
    await assert.rejects(() => B.syncNow({}), /GATT write failed/);
    const abortedSleep = puts.slice(putsBeforeAbort).filter((p) => p.type === 'sleep');
    assert.strictEqual(abortedSleep.length, 1,
      'aborted sync still saved the consumed night, got ' + abortedSleep.length);
    assert.strictEqual(abortedSleep[0].date, '2026-11-21');
    const partialStamp = puts.slice(putsBeforeAbort).find(
      (p) => p.date === 'last-sync' && /^partial /.test(p.payload.tag));
    assert.ok(partialStamp, 'partial save stamps a "partial" last-sync tag');
    console.log('capture.test.js: mid-sync failure saves partial data before rethrowing');
  }

  // Daily sync pages at most 8 count-data rounds per type; when the cap is
  // hit while records keep coming, the app must say so (unserved records
  // should stay fresh on the watch for the next sync).
  {
    let seqC = 0x400;
    let served = 0;
    B._stub(
      function (ch, name, bytes) {
        const cmd = bytes && bytes.length >= 10 && bytes[0] === 0x33
          ? (bytes[8] | (bytes[9] << 8)) : -1;
        if (cmd !== 0x04) return Promise.resolve();
        const oper = bytes[12], type = bytes[13];
        if (type === 0x07 && oper === 0x00) {
          let frame;
          if (served < 12) {
            const night = Buffer.from(realNight);
            night[5] = 1 + served; // distinct nights: 2026-11-01 ..
            frame = sleepFrame(night, 19, seqC++);
            served++;
          } else {
            frame = sleepFrame(Buffer.alloc(16, 0), 0, seqC++);
          }
          setTimeout(() => B.handleV3(frame), 0);
        }
        return Promise.resolve();
      },
      function () { return new Promise((res) => setTimeout(res, 5)); },
      function () { return new Promise((res) => setTimeout(res, 1)); }
    );
    B.resetCaptures();
    const logBefore = document.getElementById('log').textContent.length;
    const putsBeforeCap = puts.length;
    await B.syncNow({});
    const cappedSleep = puts.slice(putsBeforeCap).filter((p) => p.type === 'sleep');
    assert.strictEqual(cappedSleep.length, 8,
      'daily sync saves the 8 served nights, got ' + cappedSleep.length);
    const capLog = document.getElementById('log').textContent.slice(logBefore);
    assert.ok(/more sleep records may remain/.test(capLog),
      'round-cap truncation is warned about in the log');
    console.log('capture.test.js: round-cap warning fires when paging is truncated');
  }
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
