// 게임 규칙과 상태. 점수는 저장하지 않고 답안에서 매번 계산합니다.
import { randomBytes } from 'node:crypto';
import { NQ, MQ, BQ, MW } from './content.js';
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

const emptyRoom = () => ({ step: 0, tEnd: {}, talk: {}, deck: 0, tlOpen: {}, maf: {}, bo: null, roster: null, treeOpen: false });

export function parse(raw) {
  const g = { room: { ...emptyRoom(), ...(J(raw.room) || {}) }, players: {}, ans: {}, ready: {}, orn: {}, picks: {}, tlv: {}, opts: {} };
  for (const [k, v] of Object.entries(raw)) {
    const [t, a, b] = k.split(':');
    if (t === 'p') { const p = J(v); if (p) g.players[a] = p; }
    else if (t === 'a') (g.ans[a] ??= {})[b] = J(v);
    else if (t === 'r') (g.ready[a] ??= {})[b] = 1;
    else if (t === 'o') g.orn[a] = J(v);
    else if (t === 'k') g.picks[a] = v;
    else if (t === 't') (g.tlv[a] ??= {})[b] = Number(v);
    else if (t === 'x') g.opts[a] = J(v);
    else if (t === 'nb') g.nbCode = v;
  }
  return g;
}
export const load = async () => parse(await db.all());

// 참가자 목록: 게임이 시작되면 그때 입장을 마친 사람으로 고정
export const ids = (g) => (g.room.roster || Object.values(g.players).filter((p) => p.done).sort((a, b) => a.at - b.at).map((p) => p.id)).filter((id) => g.players[id]);
export const newbie = (g) => ids(g).find((id) => g.players[id].newbie) || null;
export const members = (g) => ids(g).filter((id) => id !== newbie(g));
const target = (g, i) => { const bo = (g.room.bo || ids(g)).filter((id) => g.players[id]); return bo.length ? bo[i % bo.length] : null; };

export function steps(g) {
  const S = [
    { k: 'ready', key: 'r0', r: 0, t: '오프닝 준비' },
    { k: 'intro', key: 'intro', r: 0, t: '선물 소개' },
    { k: 'rules', key: 'rules', r: 0, t: '게임 규칙' },
    { k: 'ready', key: 'r1', r: 1, t: 'Round 1 준비' },
  ];
  const ms = members(g);
  if (newbie(g)) {
    NQ.forEach((q, i) => S.push({ k: 'qa', key: 'q' + i, i, r: 1, t: `뉴비 맞히기 ${i + 1}/${NQ.length}` }, { k: 'qr', key: 'q' + i, i, r: 1, t: `뉴비 맞히기 ${i + 1}/${NQ.length} · 정답` }));
    ms.forEach((m, i) => S.push({ k: 'na', key: 'n' + i, i, r: 1, t: `뉴비의 도전 ${i + 1}/${ms.length}` }, { k: 'nr', key: 'n' + i, i, r: 1, t: `뉴비의 도전 ${i + 1}/${ms.length} · 정답` }));
  }
  S.push({ k: 'score', key: 's1', r: 1, t: 'Round 1 결과' }, { k: 'ready', key: 'r2', r: 2, t: 'Round 2 준비' });
  MW.forEach((w, i) => {
    const n = `마피아 ${i + 1}/${MW.length}`;
    S.push({ k: 'mw', key: 'g' + i, i, r: 2, t: `${n} · 단어 확인` }, { k: 'mt', key: 'g' + i, i, r: 2, t: `${n} · 설명` }, { k: 'mv', key: 'g' + i, i, r: 2, t: `${n} · 지목` }, { k: 'mr', key: 'g' + i, i, r: 2, t: `${n} · 공개` });
  });
  S.push({ k: 'score', key: 's2', r: 2, t: 'Round 2 결과' }, { k: 'ready', key: 'r3', r: 3, t: 'Round 3 준비' });
  BQ.forEach((q, i) => S.push({ k: 'ba', key: 'b' + i, i, r: 3, t: `밸런스 ${i + 1}/${BQ.length}` }, { k: 'br', key: 'b' + i, i, r: 3, t: `밸런스 ${i + 1}/${BQ.length} · 정답` }));
  S.push({ k: 'score', key: 's3', r: 3, t: 'Round 3 결과' }, { k: 'final', key: 'final', r: 4, t: '최종 순위' }, { k: 'gift', key: 'gift', r: 4, t: '선물 고르기' }, { k: 'tree', key: 'tree', r: 4, t: '트리 공개' });
  return S;
}

// 보기 4개 = 제출된 정답 + 오답 3개(마스터가 넣은 것, 없으면 후보 목록에서)
const norm = (s) => String(s).replace(/\s/g, '').toLowerCase();
function build(q, answer, pool, override, seed) {
  const ans = answer || '(답 없음)';
  let d = (override?.d || []).map((s) => str(s, 40)).filter((s) => s && norm(s) !== norm(ans));
  const cand = shuffle(pool.filter((x) => norm(x) !== norm(ans) && !d.some((y) => norm(y) === norm(x))), seed + 'p');
  while (d.length < 3 && cand.length) d.push(cand.shift());
  d = d.slice(0, 3);
  const opts = shuffle([ans, ...d], seed + 'o');
  return { q, opts, a: opts.indexOf(ans), answer: ans, d };
}
export function quizQ(g, k, i) {
  if (k === 'q') {
    const p = g.players[newbie(g)], Q = NQ[i];
    return { ...build(Q.q.replace('{n}', p?.name || '뉴비'), str(p?.na?.[i], 40), Q.pool, g.opts['n' + i], 'q' + i), key: 'n' + i };
  }
  const f = members(g)[i], p = g.players[f], Q = MQ[p?.mq ?? 0];
  return { ...build(Q.q.replace('{f}', p?.name || '?'), str(p?.ma, 40), Q.pool, g.opts['m' + f], 'm' + f), key: 'm' + f, from: f };
}

export function scores(g) {
  const sc = {}, nb = newbie(g), ms = members(g);
  const add = (id, r, n) => { if (g.players[id]) (sc[id] ??= [0, 0, 0])[r - 1] += n; };
  steps(g).slice(0, g.room.step + 1).forEach((s) => {
    const A = g.ans[s.key] || {};
    if (s.k === 'qr') { const { a } = quizQ(g, 'q', s.i); for (const id of ms) if (A[id]?.v === a) add(id, 1, 1); }
    if (s.k === 'nr') { const { a } = quizQ(g, 'n', s.i); if (nb && A[nb]?.v === a) add(nb, 1, 2); }
    if (s.k === 'mr') {
      const maf = g.room.maf?.[s.i] || [];
      for (const [id, x] of Object.entries(A)) if (maf.includes(x?.v)) add(id, 2, 1);
      for (const m of maf) { const c = Object.values(A).filter((x) => x?.v === m).length; add(m, 2, c === 0 ? 2 : c <= 1 ? 1 : 0); }
    }
    if (s.k === 'br') {
      const tg = target(g, s.i), tc = A[tg]?.v;
      if (tc != null) for (const [id, x] of Object.entries(A)) if (id !== tg && x?.v === tc) add(id, 3, 1);
    }
  });
  for (const id of ids(g)) sc[id] ??= [0, 0, 0];
  return sc;
}
const total = (sc, id) => (sc[id] || [0, 0, 0]).reduce((a, b) => a + b, 0);
export const rank = (g, sc) => ids(g).slice().sort((a, b) => total(sc, b) - total(sc, a) || (sc[b]?.[2] || 0) - (sc[a]?.[2] || 0) || g.players[a].at - g.players[b].at);

function curOf(g, s, pid) {
  const A = g.ans[s.key] || {}, I = ids(g), c = {};
  const my = pid ? A[pid]?.v : undefined;
  switch (s.k) {
    case 'ready': c.ready = I.filter((id) => g.ready[s.key]?.[id]); break;
    case 'intro': {
      c.deck = g.room.deck || 0;
      const p = I.length ? I[c.deck % I.length] : null, P = g.players[p];
      if (P) {
        const V = g.tlv[p] || {};
        const perm = shuffle([0, 1, 2], 'tl' + p), raw = P.tl || ['', '', ''];
        Object.assign(c, { presenter: p, tl: perm.map((k) => raw[k]), open: Boolean(g.room.tlOpen?.[p]), my: pid ? V[pid] : undefined, voted: Object.keys(V).length });
        if (c.open) { c.lie = perm.indexOf(P.tlLie ?? 2); c.counts = [0, 1, 2].map((j) => Object.values(V).filter((x) => x === j).length); }
      }
      break;
    }
    case 'qa': case 'na': {
      const Q = quizQ(g, s.k[0], s.i);
      Object.assign(c, { q: Q.q, opts: Q.opts, from: Q.from, tEnd: g.room.tEnd?.[s.key], my, answered: Object.keys(A).length, total: s.k === 'qa' ? members(g).length : 1 });
      break;
    }
    case 'qr': case 'nr': {
      const Q = quizQ(g, s.k[0], s.i);
      Object.assign(c, { q: Q.q, opts: Q.opts, from: Q.from, a: Q.a, my });
      c.counts = [0, 1, 2, 3].map((j) => Object.values(A).filter((x) => x?.v === j).length);
      c.fast = Object.entries(A).filter(([, x]) => x?.v === Q.a).sort((x, y) => x[1].t - y[1].t).map(([id, x]) => [id, x.t]);
      if (s.k === 'nr') c.nbv = A[newbie(g)]?.v;
      break;
    }
    case 'mw': case 'mt': case 'mv': case 'mr': {
      const gi = s.i, maf = g.room.maf?.[gi] || [], n = Math.max(1, I.length), st = (gi * 3) % n;
      if (pid && I.includes(pid)) c.word = MW[gi][maf.includes(pid) ? 1 : 0];
      Object.assign(c, { order: I.slice(st).concat(I.slice(0, st)), talk: g.room.talk?.[gi] || 0, my, voted: Object.keys(A).length });
      if (s.k === 'mr') { c.maf = maf; c.words = MW[gi]; c.votes = Object.fromEntries(I.map((id) => [id, Object.values(A).filter((x) => x?.v === id).length])); }
      break;
    }
    case 'ba': case 'br': {
      const tg = target(g, s.i);
      Object.assign(c, { target: tg, q: BQ[s.i], my, answered: Object.keys(A).length });
      if (s.k === 'br') {
        c.tc = A[tg]?.v;
        c.counts = [0, 1].map((j) => Object.entries(A).filter(([id, x]) => id !== tg && x?.v === j).length);
        c.ok = c.tc == null ? [] : Object.entries(A).filter(([id, x]) => id !== tg && x?.v === c.tc).map(([id]) => id);
      }
      break;
    }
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
  const pub = (p) => ({ id: p.id, name: p.name, real: p.real, newbie: Boolean(p.newbie), icon: p.icon, gift: p.gift, desc: p.desc, done: Boolean(p.done) });
  const out = {
    now: Date.now(), master: Boolean(master), masterReady: Boolean(masterCode()), step,
    steps: list.map(({ k, key, i, r, t }) => ({ k, key, i, r, t })),
    ids: ids(g), newbie: newbie(g), started: Boolean(g.room.roster),
    players: Object.fromEntries(Object.values(g.players).map((p) => [p.id, pub(p)])),
    me: me ? { ...pub(me), tl: me.tl, tlLie: me.tlLie, na: me.na, ma: me.ma, mq: me.mq, mqText: me.mq != null ? MQ[me.mq].q : null, nq: me.newbie ? NQ.map((q) => q.q) : null } : null,
    scores: sc, rank: rank(g, sc), treeOpen: Boolean(g.room.treeOpen), picks: g.picks,
    orn: Object.entries(g.orn).filter(([id, o]) => o && g.players[id]).map(([id, o]) => ({ id, t: o.t, x: o.x, y: o.y, ...(g.room.treeOpen || id === pid ? { w: o.w, l: o.l } : {}) })),
    cur: curOf(g, list[step], pid),
  };
  if (master) { out.review = review(g); out.nbCode = g.nbCode || null; }
  return out;
}

// 마스터 검수용: 제출된 정답과 오답 보기
export function review(g) {
  const nb = newbie(g), out = [];
  if (nb) NQ.forEach((q, i) => { const Q = quizQ(g, 'q', i); out.push({ key: Q.key, label: `뉴비 · ${Q.q}`, answer: Q.answer, d: Q.d, custom: Boolean(g.opts[Q.key]) }); });
  members(g).forEach((f, i) => { const Q = quizQ(g, 'n', i); out.push({ key: Q.key, label: Q.q, answer: Q.answer, d: Q.d, custom: Boolean(g.opts[Q.key]) }); });
  return out;
}

const PROFILE = {
  name: (v) => str(v, 12), real: (v) => str(v, 10), icon: (v) => (/^[a-z]{1,12}$/.test(v) ? v : 'gift'),
  gift: (v) => str(v, 20), desc: (v) => str(v, 60), ma: (v) => str(v, 40), done: (v) => Boolean(v),
  tl: (v) => [0, 1, 2].map((i) => str(v?.[i], 40)), tlLie: (v) => Math.min(2, Math.max(0, Number(v) | 0)),
  na: (v) => NQ.map((_, i) => str(v?.[i], 40)),
};
function assignMQ(g, selfId) {
  const used = MQ.map(() => 0);
  for (const p of Object.values(g.players)) if (p.id !== selfId && !p.newbie && p.mq != null) used[p.mq]++;
  const min = Math.min(...used), free = used.map((n, i) => (n === min ? i : -1)).filter((i) => i >= 0);
  return free[Math.floor(Math.random() * free.length)];
}

export async function act(body, { master }) {
  const g = await load(), a = body.a, now = Date.now(), I = ids(g), list = steps(g), s = list[Math.min(g.room.step, list.length - 1)];
  const saveRoom = () => db.set('room', JSON.stringify(g.room));

  if (a === 'join') {
    const name = str(body.name, 12), real = str(body.real, 10);
    if (!name || !real) throw fail(400, '닉네임과 이름을 적어 주세요');
    const id = randomBytes(5).toString('hex'), tok = randomBytes(12).toString('hex'), nb = Boolean(body.nb) && body.nb === g.nbCode;
    if (body.nb && !nb) throw fail(403, '뉴비 링크가 맞지 않아요. 진행자에게 새 링크를 받아 주세요');
    const p = { id, tok, name, real, newbie: nb, icon: 'gift', gift: '', desc: '', tl: ['', '', ''], tlLie: 2, na: NQ.map(() => ''), ma: '', mq: nb ? null : assignMQ(g, id), at: now, done: false };
    await db.set('p:' + id, JSON.stringify(p));
    return { pid: id, tok };
  }

  if (['go', 'talk', 'tlopen', 'deck', 'pickfor', 'opts', 'reset', 'kick'].includes(a)) {
    if (!master) throw fail(403, '마스터 비밀번호가 필요해요');
    if (a === 'go') {
      const to = Math.max(0, Math.min(list.length - 1, Number(body.to) | 0));
      if (to > g.room.step && s.k === 'ready' && !body.force && I.some((id) => !g.ready[s.key]?.[id])) throw fail(409, '아직 준비 안 한 사람이 있어요');
      if (!g.room.roster && to > 0) g.room.roster = I;
      g.room.step = to;
      const n = list[to];
      if (n.k === 'qa' || n.k === 'na') g.room.tEnd[n.key] ??= now + TIMER_MS;
      if (n.k[0] === 'm' && !g.room.maf[n.i]) g.room.maf[n.i] = shuffle(I, 'maf' + n.i + now).slice(0, I.length >= 4 ? 2 : 1);
      if (n.k === 'ba' && !g.room.bo) g.room.bo = shuffle(I, 'bo' + now);
      if (n.k === 'tree') g.room.treeOpen = true;
      await saveRoom();
    }
    if (a === 'talk') { const i = Number(body.i) | 0; g.room.talk[i] = (g.room.talk[i] || 0) + 1; await saveRoom(); }
    if (a === 'tlopen') { const p = I[(g.room.deck || 0) % Math.max(1, I.length)]; if (p) { g.room.tlOpen[p] = 1; await saveRoom(); } }
    if (a === 'deck') { const n = Math.max(1, I.length); g.room.deck = (((g.room.deck || 0) + (Number(body.d) || 1)) % n + n) % n; await saveRoom(); }
    if (a === 'pickfor') {
      const c = curOf(g, s, null);
      if (s.k !== 'gift' || !c.picker) throw fail(409, '지금은 선물 고르기 차례가 아니에요');
      if (!I.includes(body.g) || g.picks[body.g]) throw fail(409, '이미 선택된 선물이에요');
      await db.setnx('k:' + body.g, c.picker);
    }
    if (a === 'opts') {
      const key = str(body.key, 20);
      if (!/^(n\d|m[0-9a-f]{10})$/.test(key)) throw fail(400, '잘못된 문제예요');
      const d = (body.d || []).map((x) => str(x, 40)).filter(Boolean).slice(0, 3);
      if (d.length) await db.set('x:' + key, JSON.stringify({ d })); else await db.del('x:' + key);
    }
    if (a === 'reset') await db.wipe();
    if (a === 'kick') { const id = str(body.id, 10); await db.del('p:' + id, 'o:' + id); }
    return {};
  }

  const p = g.players[body.pid];
  if (!p || p.tok !== body.tok) throw fail(401, '다시 입장해 주세요');
  const inGame = I.includes(p.id);

  if (a === 'profile') {
    for (const [k, fn] of Object.entries(PROFILE)) if (k in (body.set || {})) p[k] = fn(body.set[k]);
    if (!p.name || !p.real) throw fail(400, '닉네임과 이름을 적어 주세요');
    if (p.newbie) p.mq = null; else if (p.mq == null) p.mq = assignMQ(g, p.id);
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
    if (s.k === 'qa' || s.k === 'na') {
      if ((s.k === 'qa') === (p.id === newbie(g))) throw fail(409, s.k === 'qa' ? '내 문제예요. 구경해 주세요' : '뉴비만 답해요');
      const end = g.room.tEnd?.[s.key] || 0;
      if (now > end + GRACE_MS) throw fail(409, '시간이 끝났어요');
      v = Number(v) | 0; if (v < 0 || v > 3) throw fail(400, '잘못된 선택이에요');
      await db.set(`a:${s.key}:${p.id}`, JSON.stringify({ v, t: Math.max(0, now - (end - TIMER_MS)) }));
    } else if (s.k === 'mv') {
      if (!I.includes(v) || v === p.id) throw fail(400, '지목할 수 없는 사람이에요');
      await db.set(`a:${s.key}:${p.id}`, JSON.stringify({ v }));
    } else if (s.k === 'ba') {
      v = Number(v) ? 1 : 0;
      await db.set(`a:${s.key}:${p.id}`, JSON.stringify({ v }));
    } else throw fail(409, '지금은 답하는 단계가 아니에요');
    return {};
  }
  if (a === 'tlv') {
    const c = curOf(g, s, p.id);
    if (s.k !== 'intro' || !c.presenter || c.presenter === p.id || c.open) throw fail(409, '지금은 고를 수 없어요');
    await db.set(`t:${c.presenter}:${p.id}`, String(Math.min(2, Math.max(0, Number(body.v) | 0))));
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
