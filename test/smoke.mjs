// 서버 규칙 점검: 메모리 저장소로 8명이 입장해서 마지막 트리 공개까지 진행합니다.
import assert from 'node:assert/strict';
import { act, load, view, steps, quizQ } from '../lib/game.js';
import { NQ, MQ } from '../lib/content.js';
import * as db from '../lib/store.js';

const M = { master: true }, U = { master: false };
const call = (body, who = U) => act(body, who);
await act({ a: 'reset' }, M);
await db.setnx('nb', 'secret1');
await assert.rejects(call({ a: 'join', name: 'x', real: 'y', nb: 'wrong' }), /뉴비 링크/);

const people = [];
for (let i = 0; i < 8; i++) {
  const nb = i === 7;
  const { pid, tok } = await call({ a: 'join', name: '닉' + i, real: '이름' + i, nb: nb ? 'secret1' : undefined });
  people.push({ pid, tok, nb });
  await call({ a: 'profile', pid, tok, set: { gift: '선물' + i, desc: '설명', icon: i === 3 ? 'rich' : 'mug', tl: ['가', '나', '다'], tlLie: 2, na: NQ.map((_, k) => '답' + k), ma: '서울', done: true } });
}
// 남의 토큰으로는 못 바꿈
await assert.rejects(call({ a: 'profile', pid: people[0].pid, tok: 'x', set: { name: 'hack' } }), /다시 입장/);
// 마스터 없이 진행 못 함
await assert.rejects(call({ a: 'go', to: 1 }), /마스터/);

let g = await load();
const mqs = people.filter((p) => !p.nb).map((p) => g.players[p.pid].mq);
assert.equal(new Set(mqs).size, MQ.length, '멤버 질문 7개가 하나씩 배정');
assert.deepEqual(mqs, MQ.map((_, i) => i), '입장 순서대로 1번 질문부터 배정');
const nbId = people[7].pid;
assert.equal(view(g, { pid: people[0].pid }).me.nq, null, '멤버에게는 뉴비 질문을 안 보냄');
assert.equal(view(g, { pid: nbId }).me.nq.length, NQ.length);
assert.equal(view(g, { pid: people[0].pid, master: true }).nbCode, 'secret1');
assert.equal(view(g, { pid: nbId }).newbie, nbId);

// 오답 보기 직접 고치기
await act({ a: 'opts', key: 'n0', d: ['ISTJ', 'ESTP', 'ENTJ'] }, M);

const as = (p, v) => call({ a: 'ans', pid: p.pid, tok: p.tok, v });
let S = steps(await load());
assert.ok(S.length > 60);
await assert.rejects(act({ a: 'go', to: 1 }, M), /준비/);
for (let idx = 0; idx < S.length; idx++) {
  g = await load();
  const st = S[g.room.step];
  if (st.k === 'ready') for (const p of people) await call({ a: 'ready', pid: p.pid, tok: p.tok });
  if (st.k === 'intro') {
    for (let k = 0; k < 8; k++) {
      const v = view(await load(), { pid: people[0].pid });
      for (const p of people) if (p.pid !== v.cur.presenter) await call({ a: 'tlv', pid: p.pid, tok: p.tok, v: 1 });
      await act({ a: 'tlopen' }, M);
      const v2 = view(await load(), { pid: people[0].pid });
      assert.equal(v2.cur.open, true); assert.equal(v2.cur.tl[v2.cur.lie], '다', '거짓말 칸이 섞인 뒤에도 맞게 표시'); assert.equal(v2.cur.counts.reduce((a, b) => a + b), 7);
      await act({ a: 'deck', d: 1 }, M);
    }
  }
  if (st.k === 'qa') {
    const Q = quizQ(g, st.src, st.i);
    assert.equal(Q.opts.length, 4); assert.ok(Q.from);
    if (st.src === 'q') { assert.equal(Q.from, nbId); assert.equal(Q.opts[Q.a], '답' + st.i); }
    if (st.src === 'q' && st.i === 0) assert.deepEqual(Q.d, ['ISTJ', 'ESTP', 'ENTJ']);
    assert.equal(view(g, { pid: people[0].pid }).cur.from, Q.from, '문제 주인공이 화면에 전달됨');
    for (const [k, p] of people.entries()) {
      if (p.pid === Q.from) await assert.rejects(as(p, 0), /내 문제/);
      else await as(p, k < 4 || p.nb ? Q.a : (Q.a + 1) % 4);
    }
  }
  if (st.k === 'mv') {
    const maf = g.room.maf[st.i]; assert.equal(maf.length, 2);
    const v0 = view(g, { pid: maf[0] }), other = people.find((p) => !maf.includes(p.pid));
    assert.notEqual(v0.cur.word, view(g, { pid: other.pid }).cur.word);
    for (const p of people) await as(p, p.pid === maf[0] ? other.pid : maf[0]);
    await assert.rejects(as(people[0], people[0].pid), /지목/);
  }
  if (st.k === 'ba') for (const p of people) await as(p, 0);
  if (st.k === 'gift') {
    for (let k = 0; k < 8; k++) {
      const v = view(await load(), {});
      const picker = people.find((p) => p.pid === v.cur.picker);
      const left = v.ids.filter((id) => !v.picks[id]);
      const choice = left.find((id) => id !== picker.pid) || left[0];
      await call({ a: 'pick', pid: picker.pid, tok: picker.tok, g: choice });
    }
    assert.equal(Object.keys((await load()).picks).length, 8);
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
// R1: 멤버 0~3은 뉴비 문제 7개 + 내 문제를 뺀 멤버 문제 6개 = 13점, 뉴비는 멤버 문제 7개 x 2점 = 14점
assert.deepEqual(people.slice(0, 4).map((p) => sc[p.pid][0]), [13, 13, 13, 13]);
assert.equal(sc[nbId][0], 14);
// R2: 판마다 마피아 maf[0]은 7표(들킴, 0점), maf[1]은 0표 → +2점
const total2 = Object.values(sc).reduce((a, s) => a + s[1], 0);
assert.ok(total2 > 0);
// R3: 모두 0을 골라서 주인공 말고 7명이 매 문제 +1점 → 8문제 x 7 = 56점
assert.equal(Object.values(sc).reduce((a, s) => a + s[2], 0), 56);
assert.equal(v.review.length, 14);
console.log('통과: 단계', v.steps.length, '· 점수', Object.values(sc).map((s) => s.join('/')).join(' '));
