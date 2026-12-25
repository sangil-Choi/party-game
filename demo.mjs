// 체험 서버: 가상 참가자 7명이 퀴즈와 마피아를 끝내고 Round 3(오프라인 게임)에 온 상태로 시작합니다.
// 저장은 이 프로그램의 메모리에만 해요. 운영 저장소 주소가 환경 변수에 있어도 먼저 지워서 절대 연결하지 않습니다.
for (const k of ['KV_REST_API_URL', 'KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN']) delete process.env[k];
process.env.MASTER_CODE = '0000';
const { createServer } = await import('node:http');
const { readFile } = await import('node:fs/promises');
const { hasRedis } = await import('./lib/store.js');
if (hasRedis) throw new Error('운영 저장소에 연결될 수 있어서 멈췄어요');
const { act, load, steps, quizQ } = await import('./lib/game.js');
const { MQ, BQ } = await import('./lib/content.js');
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
let who = [];
async function seed() {
  await act({ a: 'reset' }, M); who = [];
  for (const [i, [name, real, icon, gift, desc, tl, ma, ba, br]] of CAST.entries()) {
    const p = await act({ a: 'join', name, real }, {}); who.push(p);
    await act({ a: 'profile', ...p, set: { icon, gift, desc, tl, tlLie: 2, ma, mo: MQ[i].me, ba, bo: BQ[i][ba], br, done: true } }, {});
  }
  await act({ a: 'nomaf', id: who[0].pid, on: true }, M);
  const n = steps(await load()).findIndex((s) => s.k === 'off');
  for (let to = 1; to <= n; to++) {
    await act({ a: 'go', to, force: true }, M);
    const g = await load(), s = steps(g)[to], say = (p, v) => act({ a: 'ans', ...p, v }, {});
    if (s.k === 'qa') { // 사람마다 맞히는 비율을 다르게
      const Q = quizQ(g, s.i, s.b);
      for (const [i, p] of who.entries()) if (p.pid !== Q.from) await say(p, (i * 5 + to * 3) % 10 < [5, 8, 4, 6, 3, 7, 2][i] ? Q.a : (Q.a + 1) % Q.opts.length);
    }
    if (s.k === 'mv') { // 1판과 3판은 마피아가 들키고, 2판은 안 들킴
      const maf = g.room.maf[s.i][0], alt = who.find((p) => p.pid !== maf && p !== who[1]).pid;
      for (const [i, p] of who.entries()) await say(p, p.pid === maf ? alt : (s.i === 1 ? i !== 1 : i === 2) && p.pid !== alt ? alt : maf);
    }
    if (s.k === 'mr') await act({ a: 'guess', ok: s.i === 0 }, M).catch(() => {}); // 안 들킨 판은 판정이 없음
  }
  // 진행왕(내가 누를 화면)만 빼고 트리에 오너먼트를 달아 둠
  for (const [i, p] of who.entries()) if (i) await act({ a: 'orn', ...p, t: i * 2, w: CAST[i][9], l: '', x: SPOTS[i][0], y: SPOTS[i][1] }, {});
}
await seed();

// 화면마다 포트를 달리해서, 한 브라우저에서도 서로 다른 사람으로 들어가 있게 해요
const VIEWS = [{ i: 0, master: true, t: '마스터 (진행왕)' }, { i: 1, t: '참가자 (루돌프)' }, { i: 5, t: '참가자 (코코아)' }];
const page = () => `<!DOCTYPE html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>파티 체험 화면</title>
<style>body{margin:0;background:#1a1a20;color:#f6f1e7;font-family:Pretendard,"Malgun Gothic",sans-serif}header{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;padding:12px 16px}h1{font-size:18px;margin:0}p{margin:0;font-size:14px;color:#b9b5ab;flex:1}button{background:#e8c15a;color:#121216;border:0;border-radius:99px;padding:10px 18px;font:inherit;font-weight:700;cursor:pointer}button:disabled{opacity:.5}main{display:flex;gap:16px;padding:0 16px 16px;overflow-x:auto;justify-content:safe center}section{flex:none}h2{font-size:14px;margin:0 0 8px;display:flex;justify-content:space-between}a{color:#e8c15a;font-weight:400}iframe{width:390px;height:calc(100vh - 110px);min-height:560px;border:1px solid #3a3a44;border-radius:20px;background:#0b0b0e;display:block}</style>
<header><h1>파티 체험 화면</h1><p>가상 참가자 7명 · 운영 사이트와 완전히 분리된 연습용이에요</p><button id="r">처음 상태로 되돌리기</button></header>
<main>${VIEWS.map((v, k) => `<section><h2>${v.t}<a href="http://localhost:${PORT + k}/app" target="_blank">새 창으로 크게</a></h2><iframe src="http://localhost:${PORT + k}/app" title="${v.t}"></iframe></section>`).join('')}</main>
<script>document.getElementById('r').onclick=async(e)=>{e.target.disabled=true;await fetch('/demo-reset',{method:'POST'});location.reload()}</script></html>`;
let busy = Promise.resolve();
VIEWS.forEach((v, k) => createServer(async (req, res) => {
  const path = req.url.split('?')[0], html = (h) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(h); };
  try {
    if (k === 0 && path === '/') return html(page());
    if (k === 0 && path === '/demo-reset' && req.method === 'POST') { busy = busy.then(seed); await busy; res.writeHead(204); return res.end(); }
    if (path === '/' || path === '/app') { // 이 포트의 사람으로 들어가 있는 상태로 열기. 세 화면 소리가 겹치지 않게 음악은 꺼 둠
      const keep = { pid: who[v.i].pid, tok: who[v.i].tok, ...(v.master ? { m: '0000' } : {}) };
      const boot = `<script>{const L=localStorage,k=${JSON.stringify(keep)};if(L.getItem('pid')!==k.pid){L.clear();Object.assign(L,k);L.setItem('bgmoff','1')}}</script>`;
      return html((await readFile(new URL('./public/index.html', import.meta.url), 'utf8')).replace('<head>', '<head>' + boot));
    }
    await handle(req, res);
  } catch (e) { console.error(e); if (!res.headersSent) res.writeHead(500); res.end(); }
}).listen(PORT + k, '127.0.0.1', () => { if (!k) console.log(`체험 화면: http://localhost:${PORT} (마스터 비밀번호 0000)`); }));
