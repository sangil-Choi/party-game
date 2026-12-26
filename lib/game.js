// 게임 규칙과 상태. 점수는 저장하지 않고 답안에서 매번 계산합니다.
import { randomBytes } from 'node:crypto';
import { MQ, MQ_VER, MQ_OLD, MQ_KEEP, BQ, BQ_VER, BQ_OLD, BQ_KEEP, MW, MAFIA_ROUNDS } from './content.js';
import { TIMER_MS, GRACE_MS } from '../public/content.js';
import * as db from './store.js';

const J = (s) => { try { return JSON.parse(s); } catch { return null; } };
const fail = (status, message) => Object.assign(new Error(message), { status });
const str = (v, max) => String(v ?? '').trim().slice(0, max);

// 마스터 비밀번호: Vercel 환경 변수 MASTER_CODE. 로컬(Redis 없음)에서는 0000.
export const masterCode = () => process.env.MASTER_CODE || (db.hasRedis ? null : '0000');
export const masterOk = (code) => { const m = masterCode(); return Boolean(m) && String(code || '') === m; };

function rnd(key) {
  let h = 1779033703 ^ key.length;
  for (const ch of key) { h = Math.imul(h ^ ch.charCodeAt(0), 3432918353); h = (h << 13) | (h >>> 19); }
  return () => { h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; };
}
function shuffle(arr, seed) {
  const a = arr.slice(), r = rnd(seed);
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

const emptyRoom = () => ({ step: 0, tEnd: {}, deck: 0, maf: {}, words: {}, guess: {}, roster: null, treeOpen: false });

// 문제 목록이 바뀌기 전에 입장한 사람: 새 번호로 옮기고, 없어진 문제의 답은 지워서 다시 답하게 해요
function moveMq(p) {
  if (p.mq == null || p.mv === MQ_VER) return p;
  if (!MQ_KEEP.includes(p.mq)) { p.ma = ''; p.done = false; }
  p.mq = MQ_OLD[p.mq] ?? 0; p.mv = MQ_VER;
  return p;
}
function moveBq(p) {
  if (p.bq == null || p.bv === BQ_VER) return p;
  if (!BQ_KEEP.includes(p.bq)) { p.ba = null; p.br = ''; p.done = false; }
  p.bq = BQ_OLD[p.bq] ?? 0; p.bv = BQ_VER;
  return p;
}

export function parse(raw) {
  const g = { room: { ...emptyRoom(), ...(J(raw.room) || {}) }, players: {}, ans: {}, ready: {}, orn: {}, picks: {}, opts: {}, nomaf: {}, off: {} };
  for (const [k, v] of Object.entries(raw)) {
    const [t, a, b] = k.split(':');
    if (t === 'p') { const p = J(v); if (p) g.players[a] = moveBq(moveMq(p)); }
    else if (t === 'a') (g.ans[a] ??= {})[b] = J(v);
    else if (t === 'r') (g.ready[a] ??= {})[b] = 1;
    else if (t === 'o') g.orn[a] = J(v);
    else if (t === 'k') g.picks[a] = v;
    else if (t === 'x') g.opts[a] = J(v);
    else if (t === 'z') g.nomaf[a] = 1;
    else if (t === 's') g.off[a] = Number(v) || 0;
  }
  return g;
}
// 제한 시간이 끝난 문제는 정답 화면으로 읽어요. 저장된 단계를 바꾸는 게 아니라 읽을 때마다 시각으로 정해서,
// 마스터 폰이 꺼져 있어도 넘어가고, 여러 기기가 동시에 봐도 두 단계씩 건너뛰지 않아요.
const over = (g, s) => s?.k === 'qa' && Date.now() > (g.room.tEnd?.[s.key] ?? Infinity) + GRACE_MS;
export async function load() {
  const g = parse(await db.all());
  if (over(g, steps(g)[g.room.step])) g.room.step++;
  return g;
}

// 참가자 목록: 게임이 시작되면 그때 입장을 마친 사람으로 고정
export const ids = (g) => (g.room.roster || Object.values(g.players).filter((p) => p.done).sort((a, b) => a.at - b.at).map((p) => p.id)).filter((id) => g.players[id]);

export function steps(g) {
  const S = [
    { k: 'ready', key: 'r0', r: 0, t: '오프닝 준비' },
    { k: 'intro', key: 'intro', r: 0, t: '선물 소개' },
    { k: 'rules', key: 'u1', r: 1, t: 'Round 1 규칙' },
  ];
  // 한 사람에 세 문제(올해의 나, 질문, 밸런스)를 연달아 내요. 문제의 주인공만 빼고 모두 맞혀요.
  const Q = ids(g).flatMap((_, i) => [{ key: 't' + i, i, b: 2 }, { key: 'n' + i, i, b: 0 }, { key: 'b' + i, i, b: 1 }]);
  Q.forEach((q, j) => S.push({ k: 'qa', ...q, r: 1, t: `퀴즈 ${j + 1}/${Q.length}` }, { k: 'qr', ...q, r: 1, t: `퀴즈 ${j + 1}/${Q.length} · 정답` }));
  S.push({ k: 'score', key: 's1', r: 1, t: 'Round 1 결과' }, { k: 'rules', key: 'u2', r: 2, t: 'Round 2 규칙' });
  for (let i = 0; i < MAFIA_ROUNDS; i++) {
    const n = `마피아 ${i + 1}/${MAFIA_ROUNDS}`;
    S.push({ k: 'mw', key: 'g' + i, i, r: 2, t: `${n} · 단어 확인과 설명` }, { k: 'mv', key: 'g' + i, i, r: 2, t: `${n} · 지목` }, { k: 'mr', key: 'g' + i, i, r: 2, t: `${n} · 공개` });
  }
  S.push({ k: 'score', key: 's2', r: 2, t: 'Round 2 결과' },
    // 앱 밖에서 하는 게임. 점수는 마스터가 직접 입력해요
    { k: 'off', key: 'off', r: 3, t: '오프라인 게임' },
    { k: 'final', key: 'final', r: 4, t: '최종 순위' }, { k: 'gift', key: 'gift', r: 4, t: '선물 고르기' }, { k: 'tree', key: 'tree', r: 4, t: '트리 공개' });
  return S;
}

// 보기 4개 = 제출된 정답 + 오답 3개(마스터가 넣은 것, 없으면 후보 목록에서)
const norm = (s) => String(s).replace(/\s/g, '').toLowerCase();
function build(q, answer, pool, override, seed) {
  const ans = answer || '(답 없음)';
  let d = (override?.d || []).map((s) => str(s, 60)).filter((s) => s && norm(s) !== norm(ans));
  const cand = shuffle(pool.filter((x) => norm(x) !== norm(ans) && !d.some((y) => norm(y) === norm(x))), seed + 'p');
  while (d.length < 3 && cand.length) d.push(cand.shift());
  d = d.slice(0, 3);
  const opts = shuffle([ans, ...d], seed + 'o');
  return { q, opts, a: opts.indexOf(ans), answer: ans, d };
}
// 닉네임 뒤의 이(가), 을(를)을 받침에 맞춰요. 한글로 안 끝나는 닉네임은 그대로 둬요
function named(q, name) {
  const c = name.charCodeAt(name.length - 1) - 0xac00, han = c >= 0 && c < 11172, end = c % 28 > 0;
  return q.replace(/\{f\}(이\(가\)|을\(를\))?/, (_, j) => name + (!j || !han ? j || '' : j[0] === '이' ? (end ? '이' : '가') : end ? '을' : '를'));
}
// b가 1이면 밸런스 문제(보기는 둘 그대로, 정답은 입장 때 고른 쪽), 2면 올해의 나(세 문장을 섞고, 정답은 거짓말)
export function quizQ(g, i, b) {
  if (b === 2) {
    const from = ids(g)[i], p = g.players[from], perm = shuffle([0, 1, 2], 'tl' + from);
    return { q: `${p?.name || '?'}의 올해, 셋 중 거짓말은?`, opts: perm.map((k) => p?.tl?.[k] || '(안 적었어요)'), a: perm.indexOf(p?.tlLie ?? 2), from };
  }
  if (b) {
    const from = ids(g)[i], p = g.players[from], opts = BQ[p?.bq ?? 0];
    return { q: `둘 중 하나만 고른다면, ${p?.name || '?'}의 선택은?`, opts, a: p?.ba ?? -1, from, why: p?.ba != null ? p.br || '' : '' };
  }
  const f = ids(g)[i], p = g.players[f], Q = MQ[p?.mq ?? 0];
  return { ...build(named(Q.q, p?.name || '?'), str(p?.ma, 40), Q.pool, g.opts['m' + f], 'm' + f), key: 'm' + f, from: f };
}

// 마피아가 표를 가장 많이 받으면(동점 포함) 들킨 것
export function caught(A, m) {
  const n = {};
  for (const x of Object.values(A)) if (x?.v) n[x.v] = (n[x.v] || 0) + 1;
  return Boolean(n[m]) && n[m] === Math.max(...Object.values(n));
}

// 들킨 마피아가 시민 단어를 맞혔는지 아직 안 정해진 상태. 이때는 시민 단어를 아무에게도 안 보냄
const guessing = (g, s) => s.k === 'mr' && g.room.guess?.[s.i] == null && (g.room.maf?.[s.i] || []).some((m) => caught(g.ans[s.key] || {}, m));

export function scores(g) {
  const sc = {};
  const add = (id, r, n) => { if (g.players[id]) (sc[id] ??= [0, 0, 0])[r - 1] += n; };
  steps(g).slice(0, g.room.step + 1).forEach((s) => {
    const A = g.ans[s.key] || {};
    if (s.k === 'qr') { const { a, from } = quizQ(g, s.i, s.b); for (const [id, x] of Object.entries(A)) if (id !== from && x?.v === a) add(id, 1, 1); }
    if (s.k === 'off') for (const [id, n] of Object.entries(g.off)) add(id, 3, n);
    if (s.k === 'mr') {
      const maf = g.room.maf?.[s.i] || [];
      for (const [id, x] of Object.entries(A)) if (maf.includes(x?.v)) add(id, 2, 1);
      for (const m of maf) add(m, 2, !caught(A, m) ? 2 : g.room.guess?.[s.i] ? 1 : 0);
    }
  });
  for (const id of ids(g)) sc[id] ??= [0, 0, 0];
  return sc;
}
const total = (sc, id) => (sc[id] || [0, 0, 0]).reduce((a, b) => a + b, 0);
export const rank = (g, sc) => ids(g).slice().sort((a, b) => total(sc, b) - total(sc, a) || (sc[b]?.[1] || 0) - (sc[a]?.[1] || 0) || g.players[a].at - g.players[b].at);

function curOf(g, s, pid) {
  const A = g.ans[s.key] || {}, I = ids(g), c = {};
  const my = pid ? A[pid]?.v : undefined;
  switch (s.k) {
    case 'ready': c.ready = I.filter((id) => g.ready[s.key]?.[id]); break;
    case 'intro': c.deck = g.room.deck || 0; break;
    case 'qa': {
      const Q = quizQ(g, s.i, s.b);
      Object.assign(c, { q: Q.q, opts: Q.opts, from: Q.from, tEnd: g.room.tEnd?.[s.key], ms: TIMER_MS, my, sent: Boolean(pid && A[pid] && !A[pid].d), answered: Object.values(A).filter((x) => !x?.d).length, total: I.filter((id) => id !== Q.from).length });
      break;
    }
    case 'qr': {
      const Q = quizQ(g, s.i, s.b);
      Object.assign(c, { q: Q.q, opts: Q.opts, from: Q.from, a: Q.a, my });
      if (Q.why) c.why = Q.why; // 고른 이유는 정답을 공개할 때만 보냄
      c.counts = Q.opts.map((_, j) => Object.values(A).filter((x) => x?.v === j).length);
      c.fast = Object.entries(A).filter(([, x]) => x?.v === Q.a).sort((x, y) => x[1].t - y[1].t).map(([id, x]) => [id, x.t]);
      break;
    }
    case 'mw': case 'mv': case 'mr': {
      const gi = s.i, maf = g.room.maf?.[gi] || [];
      if (pid && I.includes(pid)) c.word = g.room.words?.[gi]?.[maf.includes(pid) ? 1 : 0];
      Object.assign(c, { my, voted: Object.keys(A).length });
      if (s.k === 'mr') { c.maf = maf; c.caught = maf.some((m) => caught(A, m)); c.guessing = guessing(g, s); c.guess = g.room.guess?.[gi]; if (!c.guessing) c.words = g.room.words?.[gi]; c.votes = Object.fromEntries(I.map((id) => [id, Object.values(A).filter((x) => x?.v === id).length])); }
      break;
    }
    case 'off': c.entered = I.filter((id) => id in g.off); break;
    case 'gift': {
      const order = rank(g, scores(g)), taken = Object.values(g.picks);
      c.order = order; c.picker = order.find((id) => !taken.includes(id)) || null;
      break;
    }
  }
  return c;
}

export function view(g, { pid, master }) {
  const list = steps(g), step = Math.min(g.room.step, list.length - 1), sc = scores(g), me = pid ? g.players[pid] : null;
  const pub = (p) => ({ id: p.id, name: p.name, real: p.real, icon: p.icon, gift: p.gift, desc: p.desc, done: Boolean(p.done) });
  const out = {
    now: Date.now(), master: Boolean(master), masterReady: Boolean(masterCode()), step,
    steps: list.map(({ k, key, i, r, t }) => ({ k, key, i, r, t })),
    ids: ids(g), started: Boolean(g.room.roster),
    players: Object.fromEntries(Object.values(g.players).map((p) => [p.id, pub(p)])),
    me: me ? { ...pub(me), tl: me.tl, tlLie: me.tlLie, ma: me.ma, mq: me.mq, mqText: me.mq != null ? MQ[me.mq].me : null, ba: me.ba ?? null, br: me.br || '', bqOpts: me.bq != null ? BQ[me.bq] : null } : null,
    scores: sc, rank: rank(g, sc), treeOpen: Boolean(g.room.treeOpen), picks: g.picks,
    orn: Object.entries(g.orn).filter(([id, o]) => o && g.players[id]).map(([id, o]) => ({ id, t: o.t, x: o.x, y: o.y, ...(g.room.treeOpen || id === pid ? { w: o.w, l: o.l } : {}) })),
    cur: curOf(g, list[step], pid),
  };
  // 마피아 공개: 누가 맞혔는지 이름 옆에 표시. 저장된 이름은 그대로 두고 응답에만 붙임(열려 있는 화면도 새로고침 없이 보임)
  if (list[step].k === 'mr') for (const [id, x] of Object.entries(g.ans[list[step].key] || {})) if (out.cur.maf.includes(x?.v) && out.players[id]) out.players[id].real += ' · 마피아 맞힘 ✓';
  if (master) { out.review = review(g); out.nomaf = Object.keys(g.nomaf); }
  return out;
}

// 마스터 검수용: 제출된 정답과 오답 보기
export function review(g) {
  return ids(g).map((_, i) => { const Q = quizQ(g, i); return { key: Q.key, label: Q.q, answer: Q.answer, d: Q.d, custom: Boolean(g.opts[Q.key]) }; });
}

const PROFILE = {
  name: (v) => str(v, 12), real: (v) => str(v, 10), icon: (v) => (/^[a-z]{1,12}$/.test(v) ? v : 'gift'),
  gift: (v) => str(v, 20), desc: (v) => str(v, 60), ma: (v) => str(v, 40), ba: (v) => (v === 0 || v === 1 ? v : null), br: (v) => str(v, 40), done: (v) => Boolean(v),
  tl: (v) => [0, 1, 2].map((i) => str(v?.[i], 40)), tlLie: (v) => Math.min(2, Math.max(0, Number(v) | 0)),
};
// 입장 순서대로 1번부터 차례로, 가장 적게 쓰인 질문을 배정. key: 'mq'(질문) | 'bq'(밸런스)
function assign(g, selfId, key, list) {
  const used = list.map(() => 0);
  for (const p of Object.values(g.players)) if (p.id !== selfId && p[key] != null) used[p[key]]++;
  return used.indexOf(Math.min(...used));
}

export async function act(body, { master }) {
  const g = await load(), a = body.a, now = Date.now(), I = ids(g), list = steps(g), s = list[Math.min(g.room.step, list.length - 1)];
  const saveRoom = () => db.set('room', JSON.stringify(g.room));

  if (a === 'join') {
    const name = str(body.name, 12), real = str(body.real, 10);
    if (!name || !real) throw fail(400, '닉네임과 이름을 적어 주세요');
    const id = randomBytes(5).toString('hex'), tok = randomBytes(12).toString('hex');
    const p = { id, tok, name, real, icon: 'gift', gift: '', desc: '', tl: ['', '', ''], tlLie: 2, ma: '', mq: assign(g, id, 'mq', MQ), mv: MQ_VER, bq: assign(g, id, 'bq', BQ), bv: BQ_VER, ba: null, br: '', at: now, done: false };
    await db.set('p:' + id, JSON.stringify(p));
    return { pid: id, tok };
  }

  if (['go', 'guess', 'nomaf', 'deck', 'pickfor', 'opts', 'off', 'reset', 'kick'].includes(a)) {
    if (!master) throw fail(403, '마스터 비밀번호가 필요해요');
    if (a === 'go') {
      let to = Math.max(0, Math.min(list.length - 1, Number(body.to) | 0));
      if (to < g.room.step && over(g, list[to])) to--; // '이전'으로 시간이 끝난 문제에 가면 곧바로 다시 넘어오니, 그 앞 화면으로
      if (to > g.room.step && s.k === 'ready' && !body.force && I.some((id) => !g.ready[s.key]?.[id])) throw fail(409, '아직 준비 안 한 사람이 있어요');
      if (to > g.room.step && guessing(g, s)) throw fail(409, '마피아가 시민 단어를 맞혔는지 먼저 눌러 주세요');
      if (!g.room.roster && to > 0) g.room.roster = I;
      g.room.step = to;
      const n = list[to];
      if (n.k === 'qa') g.room.tEnd[n.key] ??= now + TIMER_MS;
      if (n.k[0] === 'm' && !g.room.maf[n.i]) {
        const pool = I.filter((id) => !g.nomaf[id]);
        // 제시어는 판 순서대로. [시민, 마피아] 순서만 판이 시작될 때 한 번 섞어 저장
        g.room.words[n.i] = shuffle(MW[n.i % MW.length], 'side' + n.i + now);
        g.room.maf[n.i] = shuffle(pool.length ? pool : I, 'maf' + n.i + now).slice(0, 1);
      }
      if (n.k === 'tree') g.room.treeOpen = true;
      await saveRoom();
    }
    if (a === 'guess') {
      if (s.k !== 'mr' || !(g.room.maf[s.i] || []).some((m) => caught(g.ans[s.key] || {}, m))) throw fail(409, '지금은 단어를 맞히는 단계가 아니에요');
      g.room.guess[s.i] = body.ok ? 1 : 0; await saveRoom();
    }
    // 마피아로 뽑지 않을 사람(제시어를 아는 진행자 등)
    if (a === 'nomaf') {
      const id = str(body.id, 10); if (!g.players[id]) throw fail(400, '없는 참가자예요');
      if (body.on) await db.set('z:' + id, '1'); else await db.del('z:' + id);
    }
    if (a === 'deck') { const n = Math.max(1, I.length); g.room.deck = (((g.room.deck || 0) + (Number(body.d) || 1)) % n + n) % n; await saveRoom(); }
    if (a === 'pickfor') {
      const c = curOf(g, s, null);
      if (s.k !== 'gift' || !c.picker) throw fail(409, '지금은 선물 고르기 차례가 아니에요');
      if (!I.includes(body.g) || g.picks[body.g]) throw fail(409, '이미 선택된 선물이에요');
      await db.setnx('k:' + body.g, c.picker);
    }
    if (a === 'opts') {
      const key = str(body.key, 20);
      if (!/^m[0-9a-f]{10}$/.test(key)) throw fail(400, '잘못된 문제예요');
      const d = (body.d || []).map((x) => str(x, 60)).filter(Boolean).slice(0, 3);
      if (d.length) await db.set('x:' + key, JSON.stringify({ d })); else await db.del('x:' + key);
    }
    // 오프라인 게임 점수: 더하기가 아니라 최종 값을 받아서, 같은 요청이 두 번 와도 점수가 안 꼬여요
    if (a === 'off') {
      const set = Object.entries(body.set || {});
      for (const [id, n] of set) { if (!I.includes(id)) throw fail(400, '없는 참가자예요'); if (!Number.isInteger(n) || n < 0 || n > 999) throw fail(400, '점수는 0부터 999까지 적어 주세요'); }
      await Promise.all(set.map(([id, n]) => db.set('s:' + id, String(n))));
    }
    if (a === 'reset') await db.wipe();
    if (a === 'kick') { const id = str(body.id, 10); await db.del('p:' + id, 'o:' + id, 'z:' + id, 's:' + id, 'x:m' + id); }
    return {};
  }

  const p = g.players[body.pid];
  if (!p || p.tok !== body.tok) throw fail(401, '다시 입장해 주세요');
  const inGame = I.includes(p.id);

  if (a === 'profile') {
    for (const [k, fn] of Object.entries(PROFILE)) if (k in (body.set || {})) p[k] = fn(body.set[k]);
    if (!p.name || !p.real) throw fail(400, '닉네임과 이름을 적어 주세요');
    if (p.mq == null) { p.mq = assign(g, p.id, 'mq', MQ); p.mv = MQ_VER; }
    if (p.bq == null) { p.bq = assign(g, p.id, 'bq', BQ); p.bv = BQ_VER; }
    // 화면에 보이던 질문과 고른 글자까지 맞는지 봐요. 열어 둔 예전 화면의 답이 다른 문제에 붙지 않게
    if (body.set?.ma && body.set.mo !== MQ[p.mq].me) throw fail(409, '퀴즈 질문이 바뀌었어요. 새로고침한 뒤 다시 적어 주세요');
    if (body.set?.ba != null && body.set.bo !== BQ[p.bq][p.ba]) throw fail(409, '밸런스 문제가 바뀌었어요. 새로고침한 뒤 다시 골라 주세요');
    await db.set('p:' + p.id, JSON.stringify(p));
    return {};
  }
  if (a === 'ready') {
    if (s.k !== 'ready' || !inGame) throw fail(409, '지금은 준비 단계가 아니에요');
    if (g.ready[s.key]?.[p.id]) await db.del(`r:${s.key}:${p.id}`); else await db.set(`r:${s.key}:${p.id}`, '1');
    return {};
  }
  if (a === 'ans') {
    if (!inGame) throw fail(409, '이번 게임에는 참여하지 않았어요');
    let v = body.v;
    if (s.k === 'qa') {
      const Q = quizQ(g, s.i, s.b);
      if (p.id === Q.from) throw fail(409, '내 문제예요. 구경해 주세요');
      const end = g.room.tEnd?.[s.key] || 0;
      v = Number(v) | 0; if (v < 0 || v >= Q.opts.length) throw fail(400, '잘못된 선택이에요');
      // d: 고르기만 하고 아직 제출은 안 한 답. 제출 전에 시간이 끝나도 고른 답은 그대로 인정해요
      const old = g.ans[s.key]?.[p.id];
      if (old && !old.d) { if (old.v === v) return {}; throw fail(409, '이미 제출했어요'); }
      await db.set(`a:${s.key}:${p.id}`, JSON.stringify({ v, t: Math.max(0, now - (end - TIMER_MS)), ...(body.d ? { d: 1 } : {}) }));
    } else if (s.k === 'mv') {
      if (!I.includes(v) || v === p.id) throw fail(400, '지목할 수 없는 사람이에요');
      await db.set(`a:${s.key}:${p.id}`, JSON.stringify({ v }));
    } else throw fail(409, '지금은 답하는 단계가 아니에요');
    return {};
  }
  if (a === 'orn') {
    const t = Number(body.t) | 0, w = str(body.w, 80), l = str(body.l, 80);
    if (t < 0 || t > 19) throw fail(400, '오너먼트를 골라 주세요');
    if (!w) throw fail(400, '새해 소망을 적어 주세요');
    if (Object.entries(g.orn).some(([id, o]) => id !== p.id && o?.t === t && g.players[id])) throw fail(409, '이미 누가 고른 오너먼트예요');
    const old = g.orn[p.id];
    const x = old ? old.x : Math.min(290, Math.max(10, Number(body.x) || 150)), y = old ? old.y : Math.min(340, Math.max(30, Number(body.y) || 200));
    await db.set('o:' + p.id, JSON.stringify({ t, w, l, x, y }));
    return {};
  }
  if (a === 'ornmove') {
    const o = g.orn[p.id]; if (!o) throw fail(409, '먼저 오너먼트를 달아 주세요');
    o.x = Math.min(290, Math.max(10, Math.round(Number(body.x) || o.x))); o.y = Math.min(340, Math.max(30, Math.round(Number(body.y) || o.y)));
    await db.set('o:' + p.id, JSON.stringify(o));
    return {};
  }
  if (a === 'pick') {
    const c = curOf(g, s, p.id), gid = str(body.g, 10);
    if (s.k !== 'gift' || c.picker !== p.id) throw fail(409, '아직 내 차례가 아니에요');
    const left = I.filter((id) => !g.picks[id]);
    if (!left.includes(gid)) throw fail(409, '이미 선택된 선물이에요');
    if (gid === p.id && left.length > 1) throw fail(409, '내 선물은 고를 수 없어요');
    if (!(await db.setnx('k:' + gid, p.id))) throw fail(409, '방금 다른 사람이 골랐어요');
    return {};
  }
  throw fail(400, '알 수 없는 요청이에요');
}
