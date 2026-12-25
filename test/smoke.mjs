// 서버 규칙 점검: 메모리 저장소로 7명이 입장해서 마지막 트리 공개까지 진행합니다.
import assert from 'node:assert/strict';
import { act, load, parse, view, steps, quizQ, caught } from '../lib/game.js';
import { MQ, BQ, MW } from '../lib/content.js';

const M = { master: true }, U = { master: false };
const call = (body, who = U) => act(body, who);
await act({ a: 'reset' }, M);

const people = [];
for (let i = 0; i < 7; i++) {
  const { pid, tok } = await call({ a: 'join', name: '닉' + i, real: '이름' + i });
  people.push({ pid, tok });
  await call({ a: 'profile', pid, tok, set: { gift: '선물' + i, desc: '설명', icon: i === 3 ? 'rich' : 'mug', tl: ['가', '나', '다'], tlLie: 2, ma: '답' + i, ba: i % 2, bo: BQ[i][i % 2], done: true } });
}
// 남의 토큰으로는 못 바꿈
await assert.rejects(call({ a: 'profile', pid: people[0].pid, tok: 'x', set: { name: 'hack' } }), /다시 입장/);
// 예전 밸런스 문제에 답한 사람: 그대로인 문제는 답 유지, 없어진 문제는 답을 지우고 다시 고르게 함
const old = (bq) => parse({ 'p:x': JSON.stringify({ id: 'x', bq, ba: 1, done: true }) }).players.x;
for (const [bq, q] of [[0, '평생 양치 안 하기'], [3, '10억 받고 백수']]) { const p = old(bq); assert.equal(BQ[p.bq][0], q); assert.equal(p.ba, 1); assert.equal(p.done, true); }
for (const bq of [1, 2, 4, 5, 6, 7]) { const p = old(bq); assert.ok(BQ[p.bq]); assert.equal(p.ba, null); assert.equal(p.done, false); }
assert.equal(new Set([0, 1, 2, 3, 4, 5, 6].map((bq) => old(bq).bq)).size, 7, '옮긴 뒤에도 문제가 안 겹침');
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

const as = (p, v) => call({ a: 'ans', pid: p.pid, tok: p.tok, v });
let S = steps(await load());
assert.equal(S.filter((s) => s.k === 'qa').length, 14, '한 사람에 두 문제');
assert.equal(S.filter((s) => s.k === 'ready').length, 1, '준비 완료는 한 번');
assert.deepEqual(S.filter((s) => s.k === 'rules').map((s) => s.r), [1, 2]);
assert.equal(new Set(people.map((p) => g.players[p.pid].bq)).size, 7, '밸런스 질문도 겹치지 않게 배정');
assert.equal(view(g, { pid: people[0].pid }).players[people[1].pid].ba, undefined, '남의 밸런스 답은 안 보냄');
assert.equal(S.filter((s) => s.k === 'mv').length, 2);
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
    for (let k = 0; k < 7; k++) {
      const v = view(await load(), { pid: people[0].pid }), who = v.cur.presenter, lie = v.cur.tl.indexOf('다');
      // 0번과 6번은 거짓말을 맞히고, 나머지는 틀림. 발표자는 못 고름
      for (const [n, p] of people.entries()) {
        const vote = call({ a: 'tlv', pid: p.pid, tok: p.tok, v: n === 0 || n === 6 ? lie : (lie + 1) % 3 });
        if (p.pid === who) await assert.rejects(vote, /고를 수 없/); else await vote;
      }
      assert.equal(v.cur.opened, k); assert.equal(v.cur.lie, undefined, '공개 전에는 거짓말 칸을 안 보냄');
      const before = (await load()), b = view(before, {}).scores;
      await act({ a: 'tlopen' }, M);
      const s2 = view(await load(), {}).scores;
      for (const [n, p] of people.entries()) assert.equal(s2[p.pid][0] - b[p.pid][0], (n === 0 || n === 6) && p.pid !== who ? 1 : 0, '공개하면 맞힌 사람만 +1점');
      const v2 = view(await load(), { pid: people[0].pid });
      assert.equal(v2.cur.open, true); assert.equal(v2.cur.tl[v2.cur.lie], '다', '거짓말 칸이 섞인 뒤에도 맞게 표시'); assert.equal(v2.cur.counts.reduce((a, b) => a + b), 6);
      await act({ a: 'deck', d: 1 }, M);
    }
  }
  if (st.k === 'qa') {
    const Q = quizQ(g, st.i, st.b);
    assert.equal(Q.from, people[st.i].pid);
    if (st.b) { assert.equal(Q.opts.length, 2); assert.equal(Q.a, st.i % 2); await assert.rejects(as(people[(st.i + 1) % 7], 2), /잘못된/); }
    else { assert.equal(Q.opts.length, 4); assert.equal(Q.opts[Q.a], '답' + st.i); }
    if (st.i === 0 && !st.b) assert.deepEqual(Q.d, ['ISTJ', 'ESTP', 'ENTJ']);
    assert.equal(view(g, { pid: people[0].pid }).cur.from, Q.from, '문제 주인공이 화면에 전달됨');
    for (const [k, p] of people.entries()) {
      if (p.pid === Q.from) await assert.rejects(as(p, 0), /내 문제/);
      else await as(p, k < 4 ? Q.a : (Q.a + 1) % Q.opts.length);
    }
  }
  if (st.k === 'mw') {
    const w = g.room.words[st.i]; drawn.push(w);
    assert.ok(MW.some((x) => x.includes(w[0]) && x.includes(w[1]) && w[0] !== w[1]), '제시어 후보에서 뽑힘');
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
    // 1판: 모두 마피아를 지목. 2판: 한 명만 마피아를 지목하고 나머지는 그 사람을 지목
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
  if (st.k === 'gift') {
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
// R1: 0~3번은 내 문제를 뺀 12개를 모두 맞혀 12점, 4~6번은 모두 틀려 0점. 0번과 6번은 거짓말 6개를 맞혀 +6점
assert.deepEqual(people.map((p) => sc[p.pid][0]), [18, 12, 12, 12, 0, 0, 6]);
// R2: 1판은 맞힌 6명 +1점과 단어를 맞힌 마피아 +1점, 2판은 맞힌 1명 +1점과 안 들킨 마피아 +2점 → 10점
const total2 = Object.values(sc).reduce((a, s) => a + s[1], 0);
assert.equal(total2, 10);
assert.equal(new Set(drawn.flat()).size, 4, '두 판의 제시어가 겹치지 않음');
assert.equal(v.review.length, 7);
console.log('통과: 단계', v.steps.length, '· 점수', Object.values(sc).map((s) => s.join('/')).join(' '));
