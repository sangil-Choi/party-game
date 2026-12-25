// 체험 서버: 가상 참가자 7명으로 원하는 장면을 골라 봅니다. 처음에는 Round 3(오프라인 게임)에서 시작합니다.
// 저장은 이 프로그램의 메모리에만 해요. 운영 저장소 주소가 환경 변수에 있어도 먼저 지워서 절대 연결하지 않습니다.
for (const k of ['KV_REST_API_URL', 'KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN']) delete process.env[k];
process.env.MASTER_CODE = '0000';
const { createServer } = await import('node:http');
const { readFile } = await import('node:fs/promises');
const db = await import('./lib/store.js');
if (db.hasRedis) throw new Error('운영 저장소에 연결될 수 있어서 멈췄어요');
const { act, load, parse, steps, quizQ } = await import('./lib/game.js');
const { MQ, BQ, MW } = await import('./lib/content.js');
const { TIMER_MS } = await import('./public/content.js');
const { SPOTS } = await import('./public/art.js');
const { handle } = await import('./server.mjs');

const PORT = Number(process.env.PORT || 47600), M = { master: true };
// 닉네임, 이름, 아이콘, 선물, 어필, 올해의 나(진실, 진실, 거짓말), 질문 답, 밸런스, 이유, 새해 소망
const CAST = [
  ['진행왕', '체험일', 'gift', '', '열어 보면 압니다', ['게임 세 개를 서른 시간씩 했다', '혼자 고깃집에서 3인분을 먹었다', '한강에서 연예인과 사진을 찍었다'], '두 번 가고 끝난 필라테스', 0, '검색 기록은 웃고 넘기면 되니까', '새해에는 정시 퇴근'],
  ['루돌프', '체험이', 'mug', '머그컵 세트', '겨울엔 무조건 따뜻한 거', ['하프 마라톤을 완주했다', '휴대폰을 두 번 잃어버렸다', '스카이다이빙을 했다'], '엘리베이터에서 혼자 노래 부르다 걸려서', 0, '10억이면 평생 치킨이 몇 마리야', '운동 끊지 않고 하기'],
  ['눈사람', '체험삼', 'candle', '향초', '방 냄새 바로 바뀜', ['반려 식물을 셋 떠나보냈다', '일본에 두 번 갔다', '요리 대회에서 상을 탔다'], '배고플 때 말 걸기', 1, '계획표 보면 숨이 막혀서', '식물 하나라도 살리기'],
  ['호빵맨', '체험사', 'wine', '와인 한 병', '오늘 바로 따도 됨', ['회사를 옮겼다', '새벽 배송을 백 번 넘게 시켰다', '차를 새로 샀다'], '편의점 신상 리뷰', 0, '보조 배터리 들고 다니면 그만', '이직한 회사 오래 다니기'],
  ['귤도둑', '체험오', 'gift', '', '무게는 꽤 나갑니다', ['귤 한 상자를 이틀 만에 먹었다', '운전면허를 땄다', '제주도에서 한 달을 살았다'], '재수는 하지 마라', 1, '가글이라도 하면 되잖아', '장롱면허 탈출'],
  ['코코아', '체험육', 'mug', '핫초코 세트', '마시멜로까지 들어 있음', ['앞머리를 직접 자르다 망했다', '뮤지컬을 다섯 번 봤다', '번지 점프를 했다'], '집 계약하러 뛰어가기', 1, '영화는 말은 안 하니까', '앞머리 기르기'],
  ['트리요정', '체험칠', 'gift', '비밀 상자', '웃음 보장', ['집에서 넘어져 깁스를 했다', '친구 결혼식 사회를 봤다', '복권 3등에 당첨됐다'], '5분이면 도착해', 0, '바퀴벌레는 상상도 하기 싫어서', '다치지 않기'],
];

// ---------- 가상 진행 ----------
// 화면 세 개: 마스터, 루돌프(퀴즈 주인공·시민), 코코아(맞히는 사람·마피아). 나머지는 알아서 답해요
const who = [], SHOWN = [0, 1, 5], BOTS = [2, 3, 4, 6], MAF = [5, 1, 3];
const say = (i, v) => act({ a: 'ans', ...who[i], v }, {}).catch(() => {});
const stepOf = (g) => steps(g)[g.room.step];
const raw = async () => parse(await db.all()); // 시간이 끝나도 정답 화면으로 넘기지 않고 저장된 그대로 읽기
async function reply(list) {
  const g = await load(), s = stepOf(g), n = g.room.step;
  if (s.k === 'qa') { // 사람마다 맞히는 비율을 다르게
    const Q = quizQ(g, s.i, s.b);
    for (const i of list) if (who[i].pid !== Q.from && !g.ans[s.key]?.[who[i].pid]) {
      const v = (i * 5 + n * 3) % 10 < [5, 8, 4, 6, 3, 7, 2][i] ? Q.a : (Q.a + 1) % Q.opts.length;
      await db.set(`a:${s.key}:${who[i].pid}`, JSON.stringify({ v, t: 1200 + ((i * 7 + n * 3) % 11) * 430 })); // 고르는 데 걸린 시간도 제각각
    }
  }
  if (s.k === 'mv') { // 1판과 3판은 마피아가 들키고, 2판은 안 들킴
    const maf = g.room.maf[s.i][0], alt = who.find((p, i) => p.pid !== maf && i !== 1).pid;
    for (const i of list) { const p = who[i].pid; if (!g.ans[s.key]?.[p]) await say(i, p === maf ? (alt === p ? who[2].pid : alt) : (s.i === 1 ? i !== 1 : i === 2) && p !== alt ? alt : maf); }
  }
}
async function go(to) {
  await act({ a: 'go', to, force: true }, M);
  const g = await load(), s = steps(g)[to];
  if (s.k === 'mw') { g.room.maf[s.i] = [who[MAF[s.i]].pid]; g.room.words[s.i] = MW[s.i]; await db.set('room', JSON.stringify(g.room)); }
}
// 처음부터 끝까지 한 번 진행하면서, 단계마다 '막 들어온 때'와 '모두 답한 때'를 사진처럼 저장해 둠
const snap = { in: [], out: [] };
const shot = async () => structuredClone(await db.all());
const put = async (x) => { await db.wipe(); for (const [k, v] of Object.entries(x)) await db.set(k, v); };
for (const [i, [name, real, icon, gift, desc, tl, ma, ba, br]] of CAST.entries()) {
  const p = await act({ a: 'join', name, real }, {}); who.push({ pid: p.pid, tok: p.tok });
  await act({ a: 'profile', ...who[i], set: { icon, gift, desc, tl, tlLie: 2, ma, mo: MQ[i].me, ba, bo: BQ[i][ba], br, done: true } }, {});
}
await act({ a: 'nomaf', id: who[0].pid, on: true }, M);
// 진행왕(내가 누를 화면)만 빼고 트리에 오너먼트를 달아 둠
for (const [i, p] of who.entries()) if (i) await act({ a: 'orn', ...p, t: i * 2, w: CAST[i][9], l: '', x: SPOTS[i][0], y: SPOTS[i][1] }, {});
for (const i of BOTS) await act({ a: 'ready', ...who[i] }, {});
const S = steps(await load());
for (let n = 0; n < S.length; n++) {
  if (n) await go(n);
  snap.in[n] = await shot();
  await reply([0, 1, 2, 3, 4, 5, 6]);
  if (S[n].k === 'mr' && S[n].i !== 1) await act({ a: 'guess', ok: S[n].i === 0 }, M);
  if (S[n].k === 'off') for (const [i, v] of [[4, 6], [2, 4], [1, 1], [0, 1]]) await act({ a: 'off', set: { [who[i].pid]: v } }, M);
  if (S[n].k === 'gift') for (let k = 0; k < 7; k++) { const g = await load(), v = who.find((p) => !g.picks[p.pid]); const left = who.filter((p) => !g.picks[p.pid]); for (const c of [v, ...left]) try { await act({ a: 'pickfor', g: c.pid }, M); break; } catch {} }
  snap.out[n] = await shot();
}
const at = (k, i, b) => S.findIndex((s) => s.k === k && (i == null || s.i === i) && (b == null || s.b === b));

// ---------- 장면 ----------
const quiz = (b, t) => [
  { g: '퀴즈', t: t + ' · 맞히는 중', n: at('qa', 1, b), bots: [2, 6] },
  { g: '퀴즈', t: t + ' · 하나 고름', n: at('qa', 1, b), bots: [2, 6], picks: [0, 5] },
  { g: '퀴즈', t: t + ' · 제출하고 대기', n: at('qa', 1, b), bots: [0, 2, 4, 5] },
  { g: '퀴즈', t: t + (b === 1 ? ' · 정답과 이유' : ' · 정답 공개'), n: at('qr', 1, b), pop: true },
];
const SCENES = [
  { g: '시작', t: '게임 시작 준비', n: 0 }, { g: '시작', t: '선물 소개', n: at('intro') },
  { g: '퀴즈', t: 'Round 1 규칙', n: at('rules') }, ...quiz(2, '올해의 나'), ...quiz(0, '질문'), ...quiz(1, '밸런스'),
  { g: '퀴즈', t: '시간 끝난 순간', n: at('qa', 1, 0), bots: [2, 6, 0], picks: [5], over: true }, { g: '퀴즈', t: 'Round 1 결과', n: at('score') },
  { g: '마피아', t: 'Round 2 규칙', n: S.findIndex((s) => s.k === 'rules' && s.r === 2) },
  { g: '마피아', t: '단어 확인', n: at('mw', 0), flip: true }, { g: '마피아', t: '지목하는 중', n: at('mv', 0), bots: [2, 6] },
  { g: '마피아', t: '지목하고 대기', n: at('mv', 0), bots: [0, 1, 2, 4, 5] }, { g: '마피아', t: '들킨 마피아의 마지막 기회', n: at('mr', 0) },
  { g: '마피아', t: '결과 · 들켰지만 단어 맞힘', n: at('mr', 0), out: true }, { g: '마피아', t: '결과 · 안 들킴', n: at('mr', 1) },
  { g: '마피아', t: 'Round 2 결과', n: S.findIndex((s) => s.k === 'score' && s.r === 2) },
  { g: '마무리', t: '오프라인 게임', n: at('off') }, { g: '마무리', t: '최종 순위', n: at('final') },
  { g: '마무리', t: '선물 고르기', n: at('gift') }, { g: '마무리', t: '트리 공개', n: at('tree') },
];
const START = SCENES.findIndex((s) => s.t === '오프라인 게임');
let now = START, hold = true, left = 0; // hold: 제한 시간을 멈춤. left: 멈췄을 때 남아 있는 시간
async function scene(k) {
  const s = SCENES[k]; if (!s) return;
  await put((s.out ? snap.out : snap.in)[s.n]);
  now = k; await enter(0.7);
  if (s.bots) await reply(s.bots);
  if (s.picks) { await reply(s.picks); const key = S[s.n].key, A = (await raw()).ans[key]; for (const i of s.picks) await db.set(`a:${key}:${who[i].pid}`, JSON.stringify({ ...A[who[i].pid], d: 1 })); }
  if (s.over) { left = 0; hold = true; }
}
// 새 문제에 들어올 때: 멈춤이면 시간이 남은 채로 멈춰 있고, 아니면 처음부터 흐름
async function setEnd(rest) { const g = await raw(), s = stepOf(g); if (s.k !== 'qa') return; g.room.tEnd[s.key] = Date.now() + rest; await db.set('room', JSON.stringify(g.room)); }
async function enter(part) { const s = stepOf(await raw()); if (s.k !== 'qa') return; left = TIMER_MS * (hold ? part : 1); await setEnd(left); }
await scene(START);

// 지금 단계에서 이 사람이 맡은 역할
async function info() {
  const g = await load(), s = stepOf(g), Q = s.k === 'qa' || s.k === 'qr' ? quizQ(g, s.i, s.b) : null, maf = s.k[0] === 'm' ? g.room.maf[s.i] || [] : null;
  return { scene: now, step: s.t, hold, quiz: s.k === 'qa', roles: SHOWN.map((i) => (Q ? (Q.from === who[i].pid ? '문제의 주인공' : '맞히는 사람') : maf ? (maf.includes(who[i].pid) ? '마피아' : '시민') : '')) };
}

// ---------- 화면 ----------
// 화면마다 포트를 달리해서, 한 브라우저에서도 서로 다른 사람으로 들어가 있게 해요
const VIEWS = [{ i: 0, master: true, t: '마스터 · 진행왕' }, { i: 1, t: '참가자 · 루돌프' }, { i: 5, t: '참가자 · 코코아' }];
const page = () => `<!DOCTYPE html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>파티 체험 화면</title>
<style>*{box-sizing:border-box}body{margin:0;height:100vh;display:flex;flex-direction:column;background:#1a1a20;color:#f6f1e7;font-family:Pretendard,"Malgun Gothic",sans-serif}
header{padding:10px 16px 12px}.row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.row+.row{margin-top:8px}h1{font-size:18px;margin:0 8px 0 0}#st{font-size:14px;color:#b9b5ab;flex:1;min-width:160px}
button{background:#2b2b34;color:#f6f1e7;border:0;border-radius:99px;padding:8px 14px;font:inherit;font-size:14px;font-weight:600;cursor:pointer}button:hover{background:#3a3a46}button.on{background:#e8c15a;color:#121216}button:focus-visible{outline:2px solid #fff;outline-offset:2px}
#sc button{background:none;box-shadow:inset 0 0 0 1px #4a4a57}#sc button.on{background:#f6f1e7;box-shadow:none}
main{flex:1;min-height:0;display:flex;gap:16px;padding:0 16px 12px;overflow-x:auto;justify-content:safe center}section{flex:none;display:flex;flex-direction:column}h2{font-size:14px;margin:0 0 6px;display:flex;gap:8px;align-items:center}h2 a{color:#e8c15a;font-weight:400;margin-left:auto}h2 i{font-style:normal;background:#e8c15a;color:#121216;border-radius:99px;padding:1px 9px;font-size:13px}h2 i:empty{display:none}
iframe{width:390px;flex:1;min-height:480px;border:1px solid #3a3a44;border-radius:20px;background:#0b0b0e;display:block}</style>
<header><div class="row"><h1>파티 체험 화면</h1><span id="gr" class="row"></span><span id="st"></span><button id="ho"></button><button id="re">시간 처음부터</button><button id="r">이 장면 다시</button></div><div class="row" id="sc"></div></header>
<main>${VIEWS.map((v, k) => `<section><h2>${v.t}<i></i><a href="http://localhost:${PORT + k}/app" target="_blank">새 창으로 크게</a></h2><iframe title="${v.t}"></iframe></section>`).join('')}</main>
<script>
const SC=${JSON.stringify(SCENES.map(({ g, t, flip, pop, n }) => ({ g, t, flip, pop: pop && S[n].key })))},$=(s)=>document.querySelector(s),fr=[...document.querySelectorAll('iframe')];
let I=null,G='';
const post=(u)=>fetch(u,{method:'POST'}).then((r)=>r.json());
const frames=()=>fr.forEach((f,k)=>{f.src='http://localhost:'+(${PORT}+k)+'/app?v='+Date.now()+(SC[I.scene].flip?'&flip':'')+(SC[I.scene].pop?'&pop='+SC[I.scene].pop:'')});
function draw(){
  const b=(t,on,d)=>'<button class="'+(on?'on':'')+'" aria-pressed="'+on+'" '+d+'>'+t+'</button>';
  $('#gr').innerHTML=[...new Set(SC.map((s)=>s.g))].map((g)=>b(g,g===G,'data-g="'+g+'"')).join('');
  $('#sc').innerHTML=SC.map((s,k)=>s.g===G?b(s.t,k===I.scene,'data-s="'+k+'"'):'').join('');
}
function show(d){I=d;$('#st').textContent='지금: '+d.step;$('#ho').textContent=d.hold?'시간 멈춤':'시간 흐르는 중';$('#ho').className=d.hold?'on':'';$('#ho').hidden=$('#re').hidden=!d.quiz;document.querySelectorAll('h2 i').forEach((e,k)=>{e.textContent=d.roles[k]})}
async function pick(k){show(await post('/demo?scene='+k));G=SC[I.scene].g;draw();frames()}
document.onclick=(e)=>{const t=e.target.closest('button');if(!t)return;if(t.dataset.g){G=t.dataset.g;draw()}else if(t.dataset.s)pick(t.dataset.s);else if(t.id==='r')pick(I.scene);else post('/demo?'+(t.id==='ho'?'hold='+(I.hold?0:1):'restart=1')).then(show)};
post('/demo').then((d)=>{show(d);G=SC[d.scene].g;draw();frames()});
setInterval(()=>post('/demo').then(show).catch(()=>{$('#st').textContent='체험 서버가 꺼져 있어요'}),1500);
</script></html>`;
// 요청을 하나씩 차례로 처리(장면을 바꾸는 중에 다른 요청이 끼어들지 않게)
let line = Promise.resolve();
const turn = (fn) => { const p = line.then(async () => { if (hold) await setEnd(left); return fn(); }); // 멈춤이면 남은 시간이 그대로이게 매번 마감을 다시 맞춤
  line = p.catch(() => {}); return p; };
const readBody = async (req) => { let raw = ''; for await (const c of req) raw += c; try { return JSON.parse(raw || '{}'); } catch { return {}; } };
VIEWS.forEach((v, k) => createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost'), path = url.pathname, q = url.searchParams;
  const send = (type, b) => { res.writeHead(200, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(b); };
  try {
    if (k === 0 && path === '/') return send('text/html', page());
    if (k === 0 && path === '/demo' && req.method === 'POST') return send('application/json', JSON.stringify(await turn(async () => {
      if (q.has('scene')) await scene(Number(q.get('scene')));
      if (q.has('hold')) { const on = q.get('hold') === '1', g = await load(); if (on && !hold) { left = Math.max(0, (g.room.tEnd[stepOf(g).key] || 0) - Date.now()); await db.set('room', JSON.stringify(g.room)); } hold = on; if (!on) await setEnd(left); }
      if (q.has('restart')) { left = TIMER_MS; await setEnd(left); }
      return info();
    })));
    if (path === '/app.js') { // 멈춤일 때는 화면의 시계도 멈추게
      const a = 'const now = () => Date.now() + skew;', src = await readFile(new URL('./public/app.js', import.meta.url), 'utf8');
      if (!src.includes(a)) throw new Error('app.js의 시계 코드를 찾지 못했어요');
      const b = 'let lastQ = null,'; if (!src.includes(b)) throw new Error('app.js의 팝업 코드를 찾지 못했어요');
      // 정답 장면을 바로 열어도 팝업이 나오게, 방금 그 문제를 보고 있던 것처럼 시작
      return send('text/javascript', src.replace(a, 'const now = () => (V?.hold == null ? Date.now() + skew : V.hold);').replace(b, "let lastQ = new URLSearchParams(location.search).get('pop'),"));
    }
    if (path === '/' || path === '/app') { // 이 포트의 사람으로 들어가 게임 탭을 연 상태로. 세 화면 소리가 겹치지 않게 음악은 꺼 둠
      const keep = { pid: who[v.i].pid, tok: who[v.i].tok, ...(v.master ? { m: '0000' } : {}) };
      const boot = `<script>{const L=localStorage,k=${JSON.stringify(keep)};if(L.getItem('pid')!==k.pid)L.clear();Object.assign(L,k);L.setItem('bgmoff','1');const t=setInterval(()=>{const b=document.querySelector('.tabs [data-v=game]');if(!b)return;clearInterval(t);b.click();if(location.search.includes('flip'))setTimeout(()=>document.querySelector('.flip')?.click(),500)},50)}</script>`;
      return send('text/html', (await readFile(new URL('./public/index.html', import.meta.url), 'utf8')).replace('<head>', () => '<head>' + boot));
    }
    if (path === '/api/state') return await turn(async () => {
      const end = res.end.bind(res);
      res.end = (b) => { // 멈춤이면 화면이 볼 시각을 고정해서 보냄(남은 시간 = left)
        const d = JSON.parse(b); if (hold && d.cur?.tEnd) { d.cur.tEnd = 1e6; d.hold = 1e6 - left; } return end(JSON.stringify(d));
      };
      await handle(req, res);
    });
    if (path === '/api/act') { const body = await readBody(req); return await turn(async () => {
      let r, code = 200; try { r = { ok: true, ...(await act(body, { master: body.m === '0000' })) }; } catch (e) { code = e.status || 500; r = { error: e.status ? e.message : '서버 오류가 났어요' }; if (!e.status) console.error(e); }
      if (code === 200 && body.a === 'go') { // 마스터가 넘기면 다른 사람들은 알아서 답함
        const g = await load(), s = stepOf(g);
        if (s.k === 'mw' && !Object.keys(g.ans[s.key] || {}).length) { g.room.maf[s.i] = [who[MAF[s.i]].pid]; g.room.words[s.i] = MW[s.i]; await db.set('room', JSON.stringify(g.room)); }
        await enter(1); await reply(BOTS);
      }
      res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(r));
    }); }
    await handle(req, res);
  } catch (e) { console.error(e); if (!res.headersSent) res.writeHead(500); res.end(); }
}).listen(PORT + k, '127.0.0.1', () => { if (!k) console.log(`체험 화면: http://localhost:${PORT} (마스터 비밀번호 0000)`); }));
