// 서버 규칙 점검: 메모리 저장소로 7명이 입장해서 마지막 트리 공개까지 진행합니다.
import assert from 'node:assert/strict';
import { act, load, parse, view, steps, quizQ, caught } from '../lib/game.js';
import { MQ, BQ } from '../lib/content.js';

const M = { master: true }, U = { master: false };
const call = (body, who = U) => act(body, who);
await act({ a: 'reset' }, M);

const people = [];
for (let i = 0; i < 7; i++) {
  const { pid, tok } = await call({ a: 'join', name: '닉' + i, real: '이름' + i });
  people.push({ pid, tok });
  await call({ a: 'profile', pid, tok, set: { gift: '선물' + i, desc: '설명', icon: i === 3 ? 'rich' : 'mug', tl: ['가', '나', '다'], tlLie: 2, ma: '답' + i, mo: MQ[i].me, ba: i % 2, bo: BQ[i][i % 2], ...(i === 5 ? {} : { br: '비밀이유' + i }), done: true } });
}
// 남의 토큰으로는 못 바꿈
await assert.rejects(call({ a: 'profile', pid: people[0].pid, tok: 'x', set: { name: 'hack' } }), /다시 입장/);
// 예전 밸런스 문제에 답한 사람: 그대로인 문제는 답 유지, 없어진 문제는 답을 지우고 다시 고르게 함
const old = (bq) => parse({ 'p:x': JSON.stringify({ id: 'x', bq, ba: 1, done: true }) }).players.x;
for (const [bq, q] of [[0, '평생 양치 안 하기'], [3, '10억 받고 백수']]) { const p = old(bq); assert.equal(BQ[p.bq][0], q); assert.equal(p.ba, 1); assert.equal(p.done, true); }
for (const bq of [1, 2, 4, 5, 6, 7]) { const p = old(bq); assert.ok(BQ[p.bq]); assert.equal(p.ba, null); assert.equal(p.done, false); }
assert.equal(new Set([0, 1, 2, 3, 4, 5, 6].map((bq) => old(bq).bq)).size, 7, '옮긴 뒤에도 문제가 안 겹침');
// 퀴즈 질문도 같은 방식: 복권 질문만 답 유지
const oldM = (mq) => parse({ 'p:x': JSON.stringify({ id: 'x', mq, ma: '옛답', done: true }) }).players.x;
{ const p = oldM(2); assert.match(MQ[p.mq].me, /복권/); assert.equal(p.ma, '옛답'); assert.equal(p.done, true); }
for (const mq of [0, 1, 3, 4, 5, 6]) { const p = oldM(mq); assert.equal(p.ma, ''); assert.equal(p.done, false); }
assert.equal(new Set([0, 1, 2, 3, 4, 5, 6].map((mq) => oldM(mq).mq)).size, 7);
for (const Q of MQ) { assert.equal(new Set(Q.pool).size, 10); assert.ok(Q.q.includes('{f}') && !Q.me.includes('{f}') && Q.pool.every((x) => x.length <= 40)); }
// 닉네임 받침에 맞춰 이/가, 을/를
const asks = (name, mq) => quizQ({ room: { roster: ['x'] }, players: { x: { id: 'x', name, mq, ma: '답' } }, opts: {} }, 0, 0).q;
assert.equal(asks('산타', 3), '산타가 유튜버가 된다면, 채널 주제는?'); assert.equal(asks('쏘동남편', 3), '쏘동남편이 유튜버가 된다면, 채널 주제는?');
assert.equal(asks('산타', 2), '산타를 화나게 하는 가장 쉬운 방법은?'); assert.equal(asks('쏘동남편', 2), '쏘동남편을 화나게 하는 가장 쉬운 방법은?');
assert.equal(asks('Jake', 6), 'Jake이(가) 가장 자주 하는 거짓말은?'); assert.equal(asks('산타', 0), '산타의 올해 가장 돈 아까웠던 소비는?');
await assert.rejects(call({ a: 'profile', pid: people[0].pid, tok: people[0].tok, set: { ma: '늦은 답' } }), /바뀌었어요/);
// 열어 둔 예전 화면에서 온 답은 거절
await assert.rejects(call({ a: 'profile', pid: people[0].pid, tok: people[0].tok, set: { ba: 0 } }), /바뀌었어요/);
await assert.rejects(call({ a: 'profile', pid: people[0].pid, tok: people[0].tok, set: { ba: 0, bo: '평생 여름' } }), /바뀌었어요/);
assert.equal(BQ.length, 7);
// 마스터 없이 진행 못 함
await assert.rejects(call({ a: 'go', to: 1 }), /마스터/);

let g = await load();
const mqs = people.map((p) => g.players[p.pid].mq);
assert.equal(new Set(mqs).size, MQ.length, '질문 7개를 모두 사용');
assert.deepEqual(mqs, [0, 1, 2, 3, 4, 5, 6], '입장 순서대로 겹치지 않게 배정');

// 오답 보기 직접 고치기
await act({ a: 'opts', key: 'm' + people[0].pid, d: ['ISTJ', 'ESTP', 'ENTJ'] }, M);

const drawn = [];
// 마피아 제외: 마스터만 지정할 수 있고, 참가자에게는 안 보임. 7명 중 6명을 빼면 남은 한 명이 매번 마피아
await assert.rejects(call({ a: 'nomaf', id: people[0].pid, on: true }), /마스터/);
for (const p of people.slice(0, 6)) await act({ a: 'nomaf', id: p.pid, on: true }, M);
g = await load();
assert.equal(view(g, { pid: people[1].pid }).nomaf, undefined);
assert.equal(view(g, { master: true }).nomaf.length, 6);

const as = (p, v, d) => call({ a: 'ans', pid: p.pid, tok: p.tok, v, d });
let S = steps(await load());
assert.equal(S.filter((s) => s.k === 'qa').length, 21, '한 사람에 세 문제');
assert.deepEqual(S.filter((s) => s.k === 'qa').slice(0, 4).map((s) => s.key), ['t0', 'n0', 'b0', 't1'], '올해의 나, 질문, 밸런스를 연달아');
assert.equal(S.filter((s) => s.k === 'ready').length, 1, '준비 완료는 한 번');
assert.deepEqual(S.filter((s) => s.k === 'rules').map((s) => s.r), [1, 2]);
assert.equal(new Set(people.map((p) => g.players[p.pid].bq)).size, 7, '밸런스 질문도 겹치지 않게 배정');
assert.equal(view(g, { pid: people[0].pid }).players[people[1].pid].ba, undefined, '남의 밸런스 답은 안 보냄');
assert.equal(S.filter((s) => s.k === 'mv').length, 3);
assert.deepEqual(S.slice(-5).map((s) => s.k + s.r), ['score2', 'off3', 'final4', 'gift4', 'tree4'], '마피아 다음에 오프라인 게임, 그다음 최종 순위');
// 마피아 들킴 판정: 최다 득표와 동점이면 들킴, 더 많이 받은 사람이 있거나 0표면 안 들킴
const votes = (...v) => Object.fromEntries(v.map((x, i) => [i, { v: x }]));
assert.equal(caught(votes('m', 'm', 'x'), 'm'), true);
assert.equal(caught(votes('m', 'x'), 'm'), true);
assert.equal(caught(votes('m', 'x', 'x'), 'm'), false);
assert.equal(caught({}, 'm'), false);
await assert.rejects(act({ a: 'go', to: 1 }, M), /준비/);
for (let idx = 0; idx < S.length; idx++) {
  g = await load();
  const st = S[g.room.step];
  if (st.k === 'ready') for (const p of people) await call({ a: 'ready', pid: p.pid, tok: p.tok });
  if (st.k === 'intro') {
    await act({ a: 'deck', d: 1 }, M);
    const c = view(await load(), { pid: people[0].pid }).cur; assert.deepEqual(c, { deck: 1 }, '오프닝은 선물 소개만');
  }
  // 고른 이유는 밸런스 정답 화면에서만, 적은 사람 것만 보임(5번은 안 적음)
  for (const who of [{ pid: people[(st.i || 0) + 1 > 6 ? 0 : (st.i || 0) + 1].pid }, { master: true }]) {
    const v = view(g, who); if (v.me) delete v.me;
    const seen = JSON.stringify(v).match(/비밀이유\d/g) || [];
    assert.deepEqual(seen, st.k === 'qr' && st.b === 1 && st.i !== 5 ? ['비밀이유' + st.i] : [], st.t);
  }
  if (st.k === 'qa') {
    const Q = quizQ(g, st.i, st.b);
    assert.equal(Q.from, people[st.i].pid);
    const c0 = view(g, { pid: people[0].pid }).cur;
    assert.equal(c0.ms, 15000); assert.ok(Math.abs(c0.tEnd - Date.now() - c0.ms) < 2000, '제한 시간'); assert.equal(c0.a, undefined, '공개 전에는 정답을 안 보냄');
    if (st.b === 2) { assert.deepEqual(Q.opts.slice().sort(), ['가', '나', '다'].sort()); assert.equal(Q.opts[Q.a], '다', '섞인 뒤에도 거짓말이 정답'); }
    else if (st.b) { assert.equal(Q.opts.length, 2); assert.equal(Q.a, st.i % 2); await assert.rejects(as(people[(st.i + 1) % 7], 2), /잘못된/); }
    else { assert.equal(Q.opts.length, 4); assert.equal(Q.opts[Q.a], '답' + st.i); }
    if (st.i === 0 && !st.b) assert.deepEqual(Q.d, ['ISTJ', 'ESTP', 'ENTJ']);
    assert.equal(view(g, { pid: people[0].pid }).cur.from, Q.from, '문제 주인공이 화면에 전달됨');
    for (const [k, p] of people.entries()) {
      if (p.pid === Q.from) { await assert.rejects(as(p, 0), /내 문제/); continue; }
      const right = Q.a, wrong = (Q.a + 1) % Q.opts.length, mine = k < 4 ? right : wrong;
      // 고르기만 하면 바꿀 수 있고 제출한 사람 수에 안 들어감. 6번은 끝까지 제출하지 않아도 고른 답으로 채점
      await as(p, k < 4 ? wrong : right, 1); await as(p, mine, 1);
      let c = view(await load(), { pid: p.pid }).cur, n = c.answered; assert.equal(c.my, mine); assert.equal(c.sent, false);
      if (k === 6) continue;
      await as(p, mine); c = view(await load(), { pid: p.pid }).cur; assert.equal(c.sent, true); assert.equal(c.answered, n + 1);
      await as(p, mine, 1); await assert.rejects(as(p, k < 4 ? wrong : right), /이미 제출/); assert.equal(view(await load(), { pid: p.pid }).cur.my, mine, '제출한 뒤에는 안 바뀜');
    }
  }
  if (st.k === 'mw') {
    const w = g.room.words[st.i]; drawn.push(w);
    assert.deepEqual([...w].sort(), [['화장실', '노래방'], ['다이어트', '이별'], ['군대', '수학여행']][st.i].sort(), '판 순서대로 정해진 제시어');
    // 이전으로 갔다가 돌아와도 뽑힌 제시어는 그대로
    await act({ a: 'go', to: g.room.step - 1 }, M); await act({ a: 'go', to: g.room.step }, M);
    assert.deepEqual((await load()).room.words[st.i], w);
  }
  if (st.k === 'mv') {
    assert.equal(S[g.room.step - 1].k, 'mw', '설명 화면 없이 단어 확인 다음 바로 지목');
    assert.ok(view(g, { pid: people[0].pid }).cur.word, '지목 화면에서도 내 단어를 다시 볼 수 있음');
    const maf = g.room.maf[st.i]; assert.deepEqual(maf, [people[6].pid], '제외한 사람은 마피아로 안 뽑힘');
    const v0 = view(g, { pid: maf[0] }), other = people.find((p) => !maf.includes(p.pid));
    assert.notEqual(v0.cur.word, view(g, { pid: other.pid }).cur.word);
    // 1판: 모두 마피아를 지목. 2판과 3판: 한 명만 마피아를 지목하고 나머지는 그 사람을 지목
    for (const p of people) await as(p, st.i === 0 ? (p.pid === maf[0] ? other.pid : maf[0]) : (p.pid === other.pid ? maf[0] : other.pid));
    await assert.rejects(as(people[0], people[0].pid), /지목/);
  }
  if (st.k === 'mr') {
    const see = async () => view(await load(), { pid: people[0].pid }).cur;
    if (st.i === 0) {
      // 들킴: 판정 전에는 시민 단어를 숨기고 다음으로 못 넘어감
      let c = await see(); assert.equal(c.guessing, true); assert.equal(c.words, undefined);
      await assert.rejects(act({ a: 'go', to: g.room.step + 1 }, M), /먼저/);
      await assert.rejects(call({ a: 'guess', ok: true }), /마스터/);
      await act({ a: 'guess', ok: false }, M);
      assert.equal(view(await load(), {}).scores[people[6].pid][1], 0);
      await act({ a: 'guess', ok: true }, M);
      c = await see(); assert.equal(c.guessing, false); assert.equal(c.words.length, 2);
      assert.equal(view(await load(), {}).scores[people[6].pid][1], 1);
    } else {
      const c = await see(); assert.equal(c.guessing, false); assert.equal(c.words.length, 2, '안 들키면 바로 공개');
      await assert.rejects(act({ a: 'guess', ok: true }, M), /단계가 아니/);
    }
  }
  if (st.k === 'off') {
    const off = (set, who = M) => act({ a: 'off', set }, who);
    await assert.rejects(off({ [people[0].pid]: 5 }, U), /마스터/, '마스터만 점수 입력');
    for (const n of [-1, 1.5, 1000, '3', null]) await assert.rejects(off({ [people[0].pid]: n }), /0부터/);
    await assert.rejects(off({ nobody: 1 }), /없는 참가자/);
    assert.deepEqual(view(await load(), {}).cur.entered, []);
    await off({ [people[4].pid]: 30, [people[5].pid]: 7 }); await off({ [people[5].pid]: 0 }); await off({ [people[5].pid]: 0 });
    const v = view(await load(), {});
    assert.deepEqual(people.map((p) => v.scores[p.pid][2]), [0, 0, 0, 0, 30, 0, 0], '고친 값이 최종 값');
    assert.deepEqual([...v.cur.entered].sort(), [people[4].pid, people[5].pid].sort(), '0점도 입력한 것으로 봄');
    assert.equal(v.rank[0], people[4].pid, '순위에 바로 반영');
  }
  if (st.k === 'gift') {
    assert.equal(view(g, {}).cur.order[0], people[4].pid, '선물 고르는 순서에도 반영');
    for (let k = 0; k < 7; k++) {
      const v = view(await load(), {});
      const picker = people.find((p) => p.pid === v.cur.picker);
      const left = v.ids.filter((id) => !v.picks[id]);
      const choice = left.find((id) => id !== picker.pid) || left[0];
      await call({ a: 'pick', pid: picker.pid, tok: picker.tok, g: choice });
    }
    assert.equal(Object.keys((await load()).picks).length, 7);
  }
  if (idx === S.length - 1) break;
  // 타이머가 있는 단계는 시간 제한 검사 없이 진행
  await act({ a: 'go', to: g.room.step + 1 }, M);
  S = steps(await load());
}
g = await load();
const v = view(g, { pid: people[0].pid, master: true });
assert.equal(v.cur && v.steps[v.step].k, 'tree');
const sc = v.scores;
// R1: 0~3번은 내 문제를 뺀 18개를 모두 맞혀 18점, 4~6번은 모두 틀려 0점
assert.deepEqual(people.map((p) => sc[p.pid][0]), [18, 18, 18, 18, 0, 0, 0]);
// R2: 1판은 맞힌 6명 +1점과 단어를 맞힌 마피아 +1점, 2판과 3판은 맞힌 1명 +1점과 안 들킨 마피아 +2점씩 → 13점
const total2 = Object.values(sc).reduce((a, s) => a + s[1], 0);
assert.equal(total2, 13);
assert.equal(new Set(drawn.flat()).size, 6, '세 판의 제시어가 겹치지 않음');
assert.equal(v.review.length, 7);
// 시간이 끝나면 아무도 누르지 않아도 정답 공개. 동시에 여러 번 봐도 한 단계만, 다음 문제로는 마스터가 눌러야 넘어감
const { all, set } = await import('../lib/store.js');
const raw = async () => JSON.parse((await all()).room), q3 = S.findIndex((s) => s.key === 'b1' && s.k === 'qa');
const end = async (ms) => { const r = await raw(); r.tEnd[S[q3].key] = Date.now() + ms; await set('room', JSON.stringify(r)); };
await act({ a: 'go', to: q3 }, M); await end(-500); assert.equal((await load()).room.step, q3, '늦게 도착하는 답을 잠깐 기다림');
await end(-1500);
for (const x of await Promise.all(Array.from({ length: 8 }, load))) assert.equal(x.room.step, q3 + 1);
assert.equal((await raw()).step, q3, '저장된 단계는 그대로');
await assert.rejects(as(people[0], 0), /답하는 단계가 아니/);
await act({ a: 'go', to: q3 }, M); assert.equal((await load()).room.step, q3 - 1, '이전을 눌러도 다시 넘어오지 않음');
await act({ a: 'go', to: q3 + 1 }, M); await Promise.all([1, 2, 3].map(() => act({ a: 'go', to: q3 + 2 }, M))); assert.equal((await load()).room.step, q3 + 2);
console.log('통과: 단계', v.steps.length, '· 점수', Object.values(sc).map((s) => s.join('/')).join(' '));
