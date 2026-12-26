// 연말 파티 게임보드 화면. 서버 상태(/api/state)를 주기적으로 받아 그리고, 조작은 /api/act로 보냅니다.
import { GDEFS, GI, MYS, iconSvg, CC, ROT, ODEFS, star5, ORN, ONM, oicon, TI, inTree, GAR, LIGHTS, SNOW, SPK, SPOTS, IC } from './art.js';
import { RL, RN, FLOW, RULES, GRACE_MS } from './content.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const LS = localStorage;
const AVC = ['#d83a34', '#1f8a55', '#a8771c', '#7a1f2b', '#2c5d8f', '#b5453a', '#3f7d5c', '#8a5a9e', '#c0662b', '#4a6fa5'];
const ID = { pid: LS.getItem('pid') || '', tok: LS.getItem('tok') || '', m: LS.getItem('m') || '', host: LS.getItem('host') === '1' };
const saveId = () => { for (const k of ['pid', 'tok', 'm']) ID[k] ? LS.setItem(k, ID[k]) : LS.removeItem(k); ID.host ? LS.setItem('host', '1') : LS.removeItem('host'); };
const blankForm = () => ({ name: '', real: '', icon: 'gift', gift: '', desc: '', tl: ['', '', ''], tlLie: 2, ma: '', ba: null, br: '' });

let seqReq = 0, seqDone = 0;
let V = null, skew = 0, lastJson = '', D = null, toastT = 0;
const U = { tab: 'home', wide: LS.getItem('wide') === '1', sheet: null, flip: {}, draft: { t: null, w: '', l: '' }, err: '', ob: 0, f: null, edit: false, deck: {}, busy: false, toast: '' };
const LK = new Set();
const app = document.getElementById('app'), sheetEl = document.getElementById('sheet'), toastEl = document.getElementById('toast');

// ---------- 서버 ----------
async function load(force) {
  const q = new URLSearchParams({ pid: ID.pid, tok: ID.tok, m: ID.m });
  const my = ++seqReq;
  const r = await fetch('/api/state?' + q, { cache: 'no-store' });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || '서버에 연결할 수 없어요');
  if (my < seqDone) return;
  seqDone = my;
  skew = d.now - Date.now();
  if (ID.pid && !d.me) { ID.pid = ''; ID.tok = ''; U.f = null; U.fix = null; U.ob = 0; saveId(); }
  if (ID.m && !d.master) { ID.m = ''; ID.host = false; saveId(); }
  V = d;
  refresh(force);
  pop();
}
// soft: 입력하는 중이면 화면을 다시 그리지 않아요(적던 칸이 닫히지 않게)
async function act(body, soft) {
  try {
    const r = await fetch('/api/act', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pid: ID.pid, tok: ID.tok, m: ID.m, ...body }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || '잠시 후 다시 해 주세요');
    await load(!soft);
    return d;
  } catch (e) {
    toast(e.message);
    load(true).catch(() => {});
    throw e;
  }
}
const quiet = (p) => p?.catch?.(() => {});
function toast(t) { U.toast = t; toastEl.innerHTML = `<div class="toast" role="status">${esc(t)}</div>`; clearTimeout(toastT); toastT = setTimeout(() => { toastEl.innerHTML = ''; }, 2600); }
const typing = () => { const a = document.activeElement; return a && /^(INPUT|TEXTAREA)$/.test(a.tagName) && a.type !== 'radio' && a.type !== 'checkbox'; };
function refresh(force) {
  if (!V) return;
  const j = JSON.stringify({ ...V, now: 0 });
  if (!force && j === lastJson) { tick(); return; }
  if (!force && (D || typing() || swiping())) return; // 손을 떼면 다음 갱신 때 그려요
  lastJson = j;
  render(!force);
}

// ---------- 정답 공개 팝업 ----------
// 문제를 보던 화면이 정답 화면으로 넘어가는 순간에 한 번만 띄워요. 새로고침하거나 다시 그려져도 되풀이되지 않아요.
const popEl = document.body.appendChild(document.createElement('div')), popped = new Set();
let lastQ = null, popT = 0;
const popClose = () => { clearTimeout(popT); popEl.innerHTML = ''; };
popEl.addEventListener('click', popClose);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') popClose(); });
function pop() {
  const st = cur(), c = C(), from = lastQ;
  lastQ = st.k === 'qa' ? st.key : null;
  if (st.k !== 'qr') return popClose();
  if (from !== st.key || popped.has(st.key) || !inApp()) return;
  popped.add(st.key);
  const hit = c.counts[c.a], plays = inGame() && ME() !== c.from;
  const [kind, big, small] = !plays ? ['see', hit ? `${hit}명이 맞혔어요!` : '아무도 못 맞혔어요', ME() === c.from ? (hit ? '나를 꽤 잘 아는데요?' : '나는 아직 비밀이 많은 사람') : `${nm(c.from)}에 대한 문제`]
    : c.my === c.a ? ['yes', '정답!', '+1점'] : c.my != null ? ['no', '땡!', '아쉬워요. 다음 문제에서 만회해요'] : ['late', '시간 초과!', '이번 문제는 답을 못 골랐어요'];
  const R = rnd(st.key), bits = kind === 'yes' ? Array.from({ length: 44 }, (_, i) => `<i class="cf" style="--x:${Math.round(R() * 340 - 170)}px;--y:${Math.round(-120 - R() * 200)}px;--r:${Math.round(R() * 900 - 450)}deg;--t:${(1.3 + R() * 0.8).toFixed(2)}s;background:${['#e8c15a', '#d83a34', '#1f8a55', '#f6f1e7'][i % 4]}"></i>`).join('') : '';
  popEl.innerHTML = `<div class="pop ${kind}" role="status"><div class="pc"><div class="face" aria-hidden="true">${{ yes: '🎉', no: '🔔', late: '⏰', see: '👀' }[kind]}</div><b>${esc(big)}</b><span>${esc(small)}</span></div>${bits}</div>`;
  clearTimeout(popT); popT = setTimeout(popClose, 2200);
}

// ---------- 도우미 ----------
const ME = () => (V?.me ? V.me.id : null);
const IDS = () => V.ids;
const P = (id) => V.players[id] || { name: '?', real: '', icon: 'gift', gift: '', desc: '' };
const nm = (id) => P(id).name;
const rn = (id) => P(id).real;
const nmr = (id) => `${esc(nm(id))}${rn(id) ? ` <span class="rn">${esc(rn(id))}</span>` : ''}`;
const isM = () => Boolean(V?.master);
// 크게 보기는 마스터만. 마스터가 아니면 예전에 켜 둔 기기도 보통 화면으로 보여요
const wide = () => U.wide && isM();
const inGame = () => Boolean(ME() && IDS().includes(ME()));
const cur = () => V.steps[V.step];
const C = () => V.cur;
const gift = (id) => { const p = P(id); return [p.gift || '비밀 선물', p.desc || '', p.icon || 'gift']; };
const SC = (id) => V.scores[id] || [0, 0, 0];
const tot = (id) => SC(id).reduce((a, b) => a + b, 0);
const pos = (id) => 1 + IDS().filter((x) => tot(x) > tot(id)).length;
const now = () => Date.now() + skew;
const locked = () => now() >= (C().tEnd || 0);
function rnd(key) {
  let h = 1779033703 ^ key.length;
  for (const ch of key) { h = Math.imul(h ^ ch.charCodeAt(0), 3432918353); h = (h << 13) | (h >>> 19); }
  return () => { h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; };
}

const av = (id, s = 36) => `<span class="av" style="background:${AVC[Math.max(0, Object.keys(V.players).indexOf(id)) % AVC.length]};width:${s}px;height:${s}px;font-size:${Math.round(s * 0.42)}px">${esc((nm(id) || '?')[0])}</span>`;
// 퀴즈 맨 위: 누구에 대한 문제인지. 한 사람의 세 문제 동안 같은 자리에 그대로 있어요
const QN = [['t', '거짓말 찾기'], ['n', '질문'], ['b', '둘 중 하나']];
const star = (w, key) => { const k = QN.findIndex(([x]) => x === key[0]); return `<div class="star">${av(w, 54)}<div><div class="lb">${w === ME() ? '이번 주인공은 나!' : '이번 문제의 주인공'}</div><div class="nm">${esc(nm(w))}${rn(w) ? ` <small>${esc(rn(w))}</small>` : ''}</div></div><ol>${QN.map(([, t], j) => `<li class="${j === k ? 'on' : j < k ? 'done' : ''}"${j === k ? ' aria-current="step"' : ''}>${t}</li>`).join('')}</ol></div>`; };
function gcard(id, i, extra = '') {
  const [t, d, ic] = gift(id), c = CC[i % CC.length];
  return `<div class="gc${c[2] ? ' stamp' : ''}" style="background:${c[0]};color:${c[1]};--r:${ROT[i % 8]}deg"><div class="who">${esc(nm(id))}의 선물${rn(id) ? ` · ${esc(rn(id))}` : ''}</div>${iconSvg(ic)}<div><div class="gt">${esc(t)}</div><div class="gd">${esc(d)}</div></div>${extra}</div>`;
}
// 선물 카드 더미. ctrl: 'local'(내 화면만 넘김) | 'server'(마스터가 넘기면 모두 넘어감) | ''(못 넘김)
function deck(name, ids, idx, ctrl) {
  const n = ids.length;
  if (!n) return '<p class="note">아직 입장한 사람이 없어요</p>';
  idx = ((idx % n) + n) % n;
  return `<div class="deck" data-deck="${name}" data-ctrl="${ctrl}">${[2, 1, 0].map((k) => { const id = ids[(idx + k) % n]; return `<div class="dc" data-k="${k}" style="transform:translateY(${k * 14}px) scale(${1 - k * 0.06}) rotate(${[0, -5, 5][k]}deg);z-index:${3 - k}">${gcard(id, Object.keys(V.players).indexOf(id))}</div>`; }).join('')}</div>
  <div class="row" style="justify-content:center;gap:14px">${ctrl ? `<button class="chip" data-a="dk" data-v="${name}:-1" aria-label="이전 선물">‹</button>` : ''}<span class="sub">${idx + 1} / ${n} · ${esc(nm(ids[idx]))}의 선물</span>${ctrl ? `<button class="chip" data-a="dk" data-v="${name}:1" aria-label="다음 선물">›</button>` : ''}</div>${ctrl ? '<p class="note">카드를 손가락으로 밀어서 넘겨 보세요</p>' : ''}`;
}
// bare: 오너먼트 없이 그림만(초대장 표지)
function treeSvg(bare) {
  const me = ME();
  return `<div class="tree"><svg viewBox="0 0 300 380" role="img" aria-label="${bare ? '크리스마스 트리' : `오너먼트 ${V.orn.length}개가 달린 크리스마스 트리`}">${ODEFS}
  ${SNOW.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2" fill="#fff" opacity=".7"/>`).join('')}
  <ellipse cx="150" cy="356" rx="146" ry="18" fill="#e9eef5" opacity=".92"/>
  <rect x="138" y="312" width="24" height="40" rx="3" fill="#6b3f22"/>
  <g><rect x="52" y="326" width="38" height="28" rx="2" fill="#d83a34"/><rect x="68" y="326" width="6" height="28" fill="#e8c15a"/><rect x="200" y="332" width="32" height="22" rx="2" fill="#e8c15a"/><rect x="213" y="332" width="6" height="22" fill="#d83a34"/><rect x="92" y="338" width="24" height="16" rx="2" fill="#1f8a55"/><rect x="102" y="338" width="4" height="16" fill="#f6f1e7"/></g>
  ${TI.slice().reverse().map(([a, b, l, r]) => `<path d="M150 ${a}L${l} ${b}Q150 ${b + 18} ${r} ${b}Z" fill="url(#tg)"/><path d="M150 ${a}L${r} ${b}Q${(150 + r) / 2} ${b + 12} 150 ${b + 9}Z" fill="#000" opacity=".14"/><path d="M${l} ${b}Q150 ${b + 18} ${r} ${b}" stroke="#eef4f8" stroke-width="3.5" fill="none" stroke-linecap="round" opacity=".8"/>`).join('')}
  ${GAR.map((g) => `<path d="M${g[0]} ${g[1]}Q${g[2]} ${g[3]} ${g[4]} ${g[5]}" stroke="#e8c15a" stroke-width="3" stroke-dasharray=".1 6" stroke-linecap="round" fill="none"/>`).join('')}
  <g class="tls" filter="url(#gl)">${LIGHTS.map(([x, y, c]) => `<circle cx="${x.toFixed(1)}" cy="${(y + 3).toFixed(1)}" r="2.8" fill="${c}"/>`).join('')}</g>
  ${(bare ? [] : V.orn).map((o) => { const m = o.id === me; return `<g class="o${m ? ' mine' : ''}" transform="translate(${o.x} ${o.y})" ${m ? 'tabindex="0"' : `data-a="ornv" data-v="${o.t}"`} role="button" aria-label="${esc(nm(o.id))}의 ${ONM[o.t]}${m ? ', 끌어서 옮길 수 있어요' : ''}"><circle r="18" fill="transparent"/>${m ? '<circle r="17" fill="none" stroke="#fff" stroke-width="1.2" stroke-dasharray="3 3" opacity=".85"/>' : ''}${ORN[o.t]()}</g>`; }).join('')}
  ${SPK.map(([x, y, d]) => `<g transform="translate(${x} ${y})"><path class="twk" style="animation-delay:${d}s" d="M0-7L1.4-1.4 7 0 1.4 1.4 0 7-1.4 1.4-7 0-1.4-1.4Z" fill="#fff8dc"/></g>`).join('')}
  <g transform="translate(150 38)"><circle r="32" fill="url(#sg)" class="glow"/><polygon points="${star5(17, 7)}" fill="url(#oG)" stroke="#fff6cf" stroke-width="1" filter="url(#gl)"/></g>
  </svg></div>`;
}
function board(r) {
  const mx = Math.max(1, ...IDS().map(tot));
  if (!IDS().length) return '<p class="sub">아직 입장한 사람이 없어요</p>';
  return `<div class="list">${V.rank.map((id) => `<div class="rr${id === ME() ? ' me' : ''}"><b class="rk">${pos(id)}</b>${av(id)}<div><b>${nmr(id)}</b>${r ? ` <span class="tag y">+${SC(id)[r - 1]}</span>` : ''}<div class="bar"><i style="width:${(tot(id) / mx) * 100}%"></i></div></div><b>${tot(id)}점</b></div>`).join('')}</div>`;
}
// 보기는 모두 같은 모양. 하나를 고르고 제출하면 끝
const pickOf = (key, c) => (U.pick?.key === key ? U.pick : { v: c.my, sent: c.sent });
// 답이 길면 글자를 조금 줄여서 네 개가 한 화면에 들어오게 해요
const lg = (o) => (o.some((x) => String(x).length > 18) ? ' long' : '') + (o.length > 3 ? ' four' : '');
const radio = (o, v, on, act) => `<div class="ops${lg(o)}${on ? '' : ' off'}" role="radiogroup">${o.map((x, j) => `<button class="op${v === j ? ' sel' : ''}" role="radio" aria-checked="${v === j}" data-a="${act}" data-v="${j}" ${on ? '' : 'disabled'}><i aria-hidden="true"></i><span>${esc(x)}</span></button>`).join('')}</div>`;
const plain = (o) => `<div class="ops${lg(o)}">${o.map((x) => `<div class="op"><span>${esc(x)}</span></div>`).join('')}</div>`;

// 닉네임 받침에 맞춰 이/가, 을/를을 골라요
const josa = (s, a, b) => { const k = s.charCodeAt(s.length - 1) - 0xac00; return s + (k >= 0 && k < 11172 ? (k % 28 ? a : b) : `${a}(${b})`); };

// ---------- 게임 화면 ----------
function stage(st) {
  const c = C(), me = ME(), hd = `<div class="rd">${RL[st.r]}</div>`, play = inGame(), n = IDS().length;
  switch (st.k) {
    case 'ready': {
      const rl = c.ready || [], all = n > 0 && rl.length === n, my = rl.includes(me);
      return `${hd}<h2>파티를 시작할 준비</h2><p class="sub">준비 완료는 지금 한 번만 누르면 돼요</p>
      <button class="box row" data-a="how"><span class="tag y">룰</span><div style="flex:1"><b>게임 진행 방법 보기</b><div class="sub">전체 흐름과 점수 규칙을 한 번에</div></div><b aria-hidden="true">→</b></button>
      <div class="row" style="justify-content:space-between;margin-top:20px"><h3>준비 현황</h3><b style="color:var(--yel)">${rl.length}/${n}</b></div>
      <div class="grid4">${IDS().map((id) => `<div class="pp${rl.includes(id) ? ' sel' : ''}">${av(id, 44)}<span>${nmr(id)}</span><span class="tag${rl.includes(id) ? ' p' : ''}">${rl.includes(id) ? '준비 완료' : '대기 중'}</span></div>`).join('')}</div>
      ${!V.started ? `<p class="note">입장을 마친 사람 ${n}명 · 게임을 시작하면 참가자가 고정돼요</p>` : ''}
      ${play ? `<button class="btn ${my ? 'ghost' : 'yel'}" style="margin-top:16px" data-a="rdy">${my ? '준비 취소' : '준비 완료'}</button>` : ''}
      ${isM() ? `<button class="btn blue" style="margin-top:8px" data-a="next" ${all ? '' : 'disabled'}>${all ? '게임 시작' : `모두 준비되면 시작할 수 있어요 · ${rl.length}/${n}`}</button>${!all && n ? '<button class="btn ghost" style="margin-top:8px" data-a="force">준비 안 한 사람 빼고 그냥 시작</button>' : ''}` : `<p class="note">${all ? '모두 준비 완료! 마스터가 곧 시작해요' : '모두 준비되면 마스터가 시작해요'}</p>`}`;
    }
    case 'intro':
      return `${hd}<h2>선물 소개</h2><p class="sub">한 명씩 가져온 선물을 자랑해 주세요</p>${deck('intro', IDS(), c.deck, isM() ? 'server' : '')}`;
    case 'rules':
      return `${hd}<h2>이렇게 해요</h2><div class="box steps">${RULES[st.r].map((t, k) => `<div><b class="n" style="background:${['#d83a34', '#1f8a55', '#a8771c'][k]}">${k + 1}</b><div><b>${t}</b></div></div>`).join('')}</div>${st.r === 1 ? '<div class="prz">총점이 높은 순서대로 선물을 골라요.<br>꼴찌는 1등에게 스타벅스 기프티콘 1만 원!</div>' : ''}`;
    case 'qa': {
      const w = c.from, can = play && me !== w, lk = locked(), p = pickOf(st.key, c), on = can && !lk && !p.sent, all = c.answered >= c.total;
      const state = me === w ? '<div class="sentbox"><b>내 문제예요. 구경만 해요</b><span class="sub">다들 나를 얼마나 알까요?</span></div>'
        : !can ? '' : p.sent || (lk && p.v != null) ? `<div class="sentbox" role="status"><b><i>✓</i>${p.sent ? '제출했어요' : '시간이 끝나서 고른 답으로 제출했어요'}</b><span class="sub">${all ? '모두 제출했어요. 곧 정답이 공개돼요' : lk ? '곧 정답이 공개돼요' : `다른 사람을 기다리고 있어요 · ${c.answered}/${c.total}명 제출`}</span></div>`
        : lk ? '<div class="sentbox"><b>시간이 끝났어요</b><span class="sub">이번 문제는 답을 고르지 못했어요</span></div>'
        : `<div class="send"><button class="btn yel" data-a="send" ${p.v == null ? 'disabled' : ''}>${p.v == null ? '하나를 골라 주세요' : '제출'}</button></div>`;
      return `${star(w, st.key)}<h2 class="q">${esc(c.q)}</h2><div class="clock"><span class="sub">제출 ${c.answered}/${c.total}</span><div class="timer"><i data-tbar></i></div><b data-tnum></b></div>${can ? radio(c.opts, p.v, on, 'ans') : plain(c.opts)}${state}`;
    }
    case 'qr': {
      const w = c.from, lie = st.key[0] === 't';
      return `${star(w, st.key)}<h2 class="q">${esc(c.q)}</h2><div class="ops rev${lg(c.opts)}">${c.opts.map((x, j) => `<div class="op${j === c.a ? ' ok' : j === c.my ? ' no' : ''}"><i aria-hidden="true">${j === c.a ? '✓' : j === c.my ? '✕' : ''}</i><span>${esc(x)}${j === c.a || j === c.my ? `<small>${[j === c.my ? '내 선택' : '', j === c.a ? (lie ? '정답 · 거짓말' : '정답') : ''].filter(Boolean).join(' · ')}</small>` : ''}</span><b class="ct">${c.counts[j]}명</b></div>`).join('')}</div>${c.why ? `<div class="why">${av(w, 32)}<div><div class="sub">${esc(nm(w))}의 이유</div><b>${esc(c.why)}</b></div></div>` : ''}${play && me !== w ? `${c.my == null ? '<p class="note">시간 안에 답을 고르지 못했어요</p>' : ''}` : ''}<h3 style="margin-top:22px">빨리 맞힌 순서</h3><div class="list">${c.fast.filter(([id]) => id !== w).map(([id, t], k) => `<div class="rr${id === me ? ' me' : ''}"><b class="rk">${k + 1}</b>${av(id)}<b>${nmr(id)}</b><span class="sub">${(t / 1000).toFixed(1)}초 · +1점</span></div>`).join('') || '<p class="sub">아무도 못 맞혔어요</p>'}</div>`;
    }
    case 'score':
      return `${hd}<h2>Round ${st.r} 점수 공개</h2><p class="sub">노란 숫자는 이번 라운드에서 얻은 점수예요</p>${board(st.r)}`;
    case 'mw': {
      const g = st.i;
      return `${hd}<h2>내 단어를 확인하세요</h2><p class="sub">한 명만 살짝 다른 단어를 받았어요. 그게 나일 수도 있어요.</p><div class="box"><b>단어를 확인했으면 그 자리에서 돌아가며 설명해요</b><div class="sub">한 사람씩 한 문장, 총 두 바퀴</div></div>${!play ? '<div class="prz">각자 휴대폰에서 단어를 확인해 주세요</div>' : `<div class="flip${U.flip[g] ? ' on' : ''}" data-a="flip" data-v="${g}" role="button" tabindex="0" aria-label="눌러서 내 단어 확인"><div class="in"><div class="f"><div><div class="word">?</div><p>눌러서 확인</p></div></div><div class="bk"><div><p style="font-size:14px;font-weight:700">내 단어</p><div class="word">${esc(c.word)}</div><p style="font-size:14px">다른 사람에게 보여주지 마세요</p></div></div></div></div>`}`;
    }
    case 'mv':
      return `${hd}<h2>다른 단어를 받은 사람은?</h2><p class="sub">마피아는 한 명이에요 · 투표 ${c.voted}/${n}</p><div class="grid4">${IDS().filter((id) => id !== me).map((id) => `<button class="pp${c.my === id ? ' sel' : ''}" data-a="vote" data-v="${id}" ${play ? '' : 'disabled'}>${av(id, 44)}<span>${nmr(id)}</span></button>`).join('')}</div>${play ? `<p class="note">${c.my ? `${esc(nm(c.my))} 지목 완료 · 바꾸려면 다른 사람을 누르세요` : '의심 가는 사람 한 명을 눌러 주세요'}</p><button class="btn ghost" style="margin-top:8px" data-a="peek" data-v="${st.key}" aria-pressed="${U.peek === st.key}">${U.peek === st.key ? `내 단어: ${esc(c.word)} · 숨기기` : '내 단어 다시 보기'}</button>` : ''}`;
    case 'mr': {
      const maf = c.maf, vs = IDS().map((id) => [id, c.votes[id] || 0]).sort((a, b) => b[1] - a[1]), hit = maf.includes(c.my);
      return `${hd}<h2>마피아는 ${maf.map((m) => esc(nm(m))).join(', ')}${maf.includes(me) ? '<br>나도 마피아였어요!' : ''}</h2>${c.guessing ? `<div class="prz">들켰어요! 마지막 기회<br>${maf.includes(me) ? '시민들의 단어가 뭐였을까요? 말로 맞혀 보세요' : `${esc(josa(maf.map(nm).join(', '), '이', '가'))} 시민 단어를 말로 맞히면 +1점`}</div>${isM() ? '<div class="row" style="gap:10px;margin-top:10px"><button class="btn yel" data-a="guess" data-v="1">맞혔어요</button><button class="btn ghost" data-a="guess" data-v="0">틀렸어요</button></div>' : '<p class="note">단어는 맞히기가 끝나면 공개돼요</p>'}` : `<div class="row" style="gap:10px;margin-top:14px;align-items:stretch"><div class="box" style="flex:1;margin:0;text-align:center"><div class="sub">시민 단어</div><div class="word" style="font-size:${c.words.some((x) => x.length > 3) ? 28 : 40}px;white-space:nowrap">${esc(c.words[0])}</div></div><div class="box" style="flex:1;margin:0;text-align:center;background:var(--blue);color:#fff"><div style="font-size:14px">마피아 단어</div><div class="word" style="font-size:${c.words.some((x) => x.length > 3) ? 28 : 40}px;white-space:nowrap">${esc(c.words[1])}</div></div></div>
      <div class="prz">${maf.map((m) => `${esc(nm(m))}: ${c.votes[m] || 0}표 → ${!c.caught ? '안 들켜서 +2점' : c.guess ? '들켰지만 단어를 맞혀서 +1점' : '들켰어요'}`).join('<br>')}${play && !maf.includes(me) ? `<br>${hit ? '나는 마피아를 맞혔어요 → +1점' : c.my ? '나는 못 맞혔어요' : '나는 지목하지 않았어요'}` : ''}</div>${isM() && c.caught ? `<button class="chip" style="margin-top:10px" data-a="guess" data-v="${c.guess ? 0 : 1}">판정 바꾸기 · ${c.guess ? '틀렸어요로' : '맞혔어요로'}</button>` : ''}`}
      <h3 style="margin-top:22px">받은 표</h3><div class="list">${vs.map(([id, k]) => `<div class="rr${id === me ? ' me' : ''}"><span></span>${av(id)}<div><b>${nmr(id)}</b>${maf.includes(id) ? ' <span class="tag b">마피아</span>' : ''}<div class="bar"><i style="width:${(k / Math.max(1, n)) * 100}%;${maf.includes(id) ? 'background:var(--blue)' : ''}"></i></div></div><b>${k}표</b></div>`).join('')}</div>`;
    }
    case 'off':
      return `${hd}<h2>이제 폰은 내려놓고<br>다 같이 놀아요!</h2><p class="sub">게임마다 <b>1등 3점, 2등 1점</b>! 총점에 더해져요</p>${isM() ? offForm() : `<p class="note">마스터가 점수를 입력하면 여기에 바로 보여요</p>${board(3)}`}`;
    case 'final': {
      const r = V.rank, last = r[r.length - 1];
      if (r.length < 3) return `${hd}<h2>최종 순위</h2>${board()}`;
      return `${hd}<h2>최종 순위</h2><div class="pod">${[1, 0, 2].map((k) => `<div>${av(r[k], k ? 44 : 58)}<span>${nmr(r[k])}</span><div class="st" style="height:${[130, 96, 76][k]}px;background:${['var(--yel)', '#c9ccd6', '#b0703a'][k]};color:#121216">${pos(r[k])}위<br>${tot(r[k])}점</div></div>`).join('')}</div><div class="prz">${esc(nm(last))} → ${esc(nm(r[0]))}<br>스타벅스 기프티콘 1만 원 전달!</div>${board()}`;
    }
    case 'gift': {
      const order = c.order, cp = c.picker, taken = Object.values(V.picks), left = IDS().filter((g) => !V.picks[g]);
      const can = (g) => !V.picks[g] && cp && ((cp === me && (g !== me || left.length === 1)) || (isM() && cp !== me && (g !== cp || left.length === 1)));
      return `${hd}<h2>${cp ? (cp === me ? '내 차례! 선물을 골라 주세요' : `${esc(nm(cp))}의 차례예요`) : '선물 고르기 끝!'}</h2><div class="row wrap" style="margin-top:10px">${order.map((id, k) => `<span class="tag${id === cp ? ' k' : ''}" style="${taken.includes(id) ? 'opacity:.4' : ''}">${k + 1}. ${esc(nm(id))}</span>`).join('')}</div>${isM() && cp && cp !== me ? `<p class="note">마스터는 ${esc(nm(cp))} 대신 카드를 눌러 골라 줄 수 있어요</p>` : ''}<div class="ggrid">${IDS().map((g, i) => { const p = V.picks[g]; return `<button data-a="gpick" data-v="${g}" ${can(g) ? '' : 'disabled'} aria-label="${esc(gift(g)[0])}">${gcard(g, i, p ? `<div class="got">${esc(nm(p))}<br>선택</div>` : '')}</button>`; }).join('')}</div>`;
    }
    case 'tree':
      return `${hd}<h2>우리의 트리를 공개합니다</h2>${treeSvg()}<div class="list">${V.orn.map((o) => `<div class="box" style="margin:0"><div class="row">${oicon(o.t)}<b>${nmr(o.id)}</b><span class="sub">${ONM[o.t]}</span></div><p><span class="sub">새해 소망</span><br>${esc(o.w)}</p>${o.l ? `<p><span class="sub">연인·배우자에게</span><br>${esc(o.l)}</p>` : ''}</div>`).join('')}</div>`;
  }
  return '';
}

// ---------- 탭 ----------
const ico = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true">${IC[k]}</svg>`;
const top = () => `<div class="top"><span class="room">${ID.host ? `진행자 · 참가자 ${IDS().length}명` : `${isM() ? '' : '2026 연말 파티 · '}${IDS().length}명 입장`}</span>${!ID.host && ME() && !V.started ? `<button class="chip" data-a="editme">${ico('pen')}수정</button>` : ''}${bgmBtn()}${isM() ? `<button class="chip${U.wide ? ' on' : ''}" data-a="tv" aria-pressed="${U.wide}">${ico('tv')}${U.wide ? '작게 보기' : '크게 보기'}</button>` : ''}<button class="chip${isM() ? ' on' : ''}" data-a="key" aria-label="마스터 권한">${ico('key')}</button></div>`;
const tabs = () => `<nav class="tabs"><div>${[['home', '홈'], ['game', '게임'], ['rank', '순위']].map(([k, t]) => `<button class="${U.tab === k ? 'on' : ''}" data-a="tab" data-v="${k}">${ico(k)}${t}</button>`).join('')}</div></nav>`;
function nextLabel(st) {
  const nx = V.steps[V.step + 1];
  if (!nx) return '끝';
  if (st.k === 'ready') return '게임 시작';
  return ({ intro: '선물 소개', rules: `Round ${nx.r} 시작`, off: `Round ${nx.r} 시작`, qa: st.k === 'qr' ? '다음 문제' : '첫 문제 시작', qr: '바로 정답 공개', score: `Round ${nx.r} 결과`, mw: `마피아 ${(nx.i || 0) + 1}판 시작`, mv: '지목 시작', mr: '마피아 공개', final: '최종 순위', gift: '선물 고르기', tree: '트리 공개' })[nx.k] || '다음';
}
function mbar() {
  const st = cur();
  // 내가 할 일이 남은 화면(투표, 내 선물 고를 차례)과 마지막 화면에는 기다리라고 하지 않아요
  const c = C(), wait = !['ready', 'qa', 'tree'].includes(st.k) && !(st.k === 'mv' && inGame() && !c.my) && !(st.k === 'gift' && c.picker);
  if (!isM()) return U.tab === 'game' && wait ? '<p class="wait">마스터가 다음으로 넘길 때까지 기다려요</p>' : '';
  const can = V.step < V.steps.length - 1 && !C().guessing && (st.k !== 'ready' || (IDS().length && (C().ready || []).length === IDS().length));
  return `<div class="mbar"><div><button data-a="prev" ${V.step ? '' : 'disabled'}>이전</button><div class="t"><span style="opacity:.6">마스터 · ${V.step + 1}/${V.steps.length}</span><b>${esc(st.t)}</b></div><button class="go" data-a="next" ${can ? '' : 'disabled'}>${nextLabel(st)}</button></div></div>`;
}
const lights = () => `<svg class="lights" viewBox="0 0 320 46" preserveAspectRatio="none" aria-hidden="true"><path d="M0 6Q80 40 160 10T320 6" fill="none" stroke="#3a3a40" stroke-width="1.5"/>${[[16, 13, '#e5413a'], [48, 24, '#e8c15a'], [80, 29, '#5cc08a'], [112, 25, '#f6f1e7'], [144, 15, '#e5413a'], [176, 11, '#e8c15a'], [208, 19, '#5cc08a'], [240, 20, '#f6f1e7'], [272, 15, '#e5413a'], [304, 8, '#e8c15a']].map(([x, y, c]) => `<circle cx="${x}" cy="${y + 6}" r="4.5" fill="${c}" color="${c}"/>`).join('')}</svg>`;
function home() {
  const st = cur(), mo = V.orn.find((o) => o.id === ME());
  return `<div class="cols"><div><section class="hero">${lights()}<small>Merry Christmas · 2026 연말 파티</small><h1>올해의 마지막 밤,<br>선물은 누가 먼저?</h1></section><div class="fan">${IDS().map((id, i) => gcard(id, i)).join('') || '<p class="sub">아직 입장한 사람이 없어요</p>'}</div>
  <button class="box row" data-a="tab" data-v="game"><span class="tag b">진행 중</span><div style="flex:1"><b>${esc(st.t)}</b><div class="sub">${RL[st.r]}</div></div><b aria-hidden="true">→</b></button>
  <button class="btn ghost" style="margin-top:10px" data-a="flow">전체 진행 설명 보기</button>
  ${ME() && !V.started ? '<button class="btn ghost" style="margin-top:8px" data-a="editme">내 정보 수정하기</button><p class="note">게임 시작 전까지 선물, 올해의 나, 질문 답을 고칠 수 있어요</p>' : ''}
  ${ME() && V.started && !inGame() ? '<p class="note">게임이 이미 시작돼서 이번엔 구경만 할 수 있어요</p>' : ''}
  </div><div><section class="box"><div class="row"><h3 style="flex:1">우리의 트리</h3><span class="sub">오너먼트 ${V.orn.length}/${Object.keys(V.players).length}</span></div>${treeSvg()}${ME() ? `<button class="btn yel" style="margin-top:12px" data-a="${mo ? 'ornv' : 'orn'}" data-v="${mo ? mo.t : ''}">${mo ? '내 오너먼트 보기' : '내 오너먼트 달기'}</button>` : ''}<p class="note">${mo ? '점선 동그라미가 내 오너먼트예요. 끌어서 원하는 자리로 옮겨 보세요.' : '오너먼트를 누르면 주인이 보여요. 소망은 마지막에 함께 공개돼요.'}</p></section>
  </div></div>`;
}
function gameTab() {
  const st = cur();
  const qz = st.k === 'qa' || st.k === 'qr'; // 퀴즈 중에는 위쪽을 줄여서 문제와 제출 단추가 한 화면에 들어오게
  return `${qz ? '' : `<div class="row" style="justify-content:space-between;margin-top:8px"><h2 style="margin:0">게임</h2><button class="chip" data-a="how">진행 방법</button></div><div class="rounds">${[1, 2, 3].map((r) => `<span class="tag${r === st.r ? ' y' : ''}" style="${r < st.r ? 'opacity:.45' : ''}">${r === st.r ? '진행 중 · ' : ''}${RN[r]}</span>`).join('')}</div>`}${ID.host && !qz ? '<p class="note" style="margin-top:8px">진행자 화면이에요. 답은 각자 폰에서 골라요.</p>' : ''}<div class="cols g"><div>${stage(st)}</div><aside class="side"><h3>실시간 순위</h3>${board()}</aside></div>`;
}
function comment(p) {
  if (IDS().every((id) => tot(id) === 0)) return '🎄 아직 다들 0점! 첫 문제부터 달려 보자 🏃';
  if (p === 1) return '👑 현재 1위! 반드시 순위를 지켜라~ 🛡️';
  if (p <= 4) return '🔥 가능성 있다! 한 문제면 뒤집힌다 💪';
  if (p < IDS().length) return '😰 꼴찌 유력… 분발해라! 🏃‍♂️💨';
  return '☕ 이대로면 스벅 쏘는 사람… 정신 차려! 😱';
}
function rankTab() {
  const st = cur(), me = ME(), p = SC(me), ps = pos(me);
  const ph = [1, 2, 3].map((r) => { const all = V.steps.filter((s) => s.r === r), d = all.filter((s) => V.steps.indexOf(s) <= V.step).length; return `<div><i><b style="width:${all.length ? (d / all.length) * 100 : 0}%"></b></i><span>R${r} ${['퀴즈', '마피아', '오프라인'][r - 1]}</span></div>`; }).join('');
  return `<h2 style="margin-top:8px">순위</h2><div class="cols"><div>
  ${inGame() ? `<div class="box" style="background:linear-gradient(135deg,#b8302b,#7a1f2b);color:#fff"><div style="font-size:14px;opacity:.85">내 현재 순위</div><div class="row" style="align-items:baseline;gap:12px;margin-top:6px"><span class="big">${ps}위</span><b style="font-size:22px">${tot(me)}점</b></div><div style="font-size:14px;margin-top:8px;opacity:.9">퀴즈 ${p[0]} · 마피아 ${p[1]} · 오프라인 ${p[2]}</div><div class="cmt">${comment(ps)}</div></div>` : ''}
  <div class="box"><div class="sub">지금 진행 중</div><b>${esc(st.t)}</b><div class="phase">${ph}</div></div>
  </div><div><h3 style="margin-top:24px">전체 순위</h3>${board()}</div></div>`;
}

// ---------- 입장 ----------
const OB_N = 5;
function formFromMe() {
  const m = V?.me, f = blankForm();
  if (!m) return f;
  return { ...f, name: m.name, real: m.real, icon: m.icon || 'gift', gift: m.gift, desc: m.desc, tl: (m.tl || f.tl).slice(), tlLie: 2, ma: m.ma || '', ba: m.ba ?? null, br: m.br || '' };
}
const igb = (list) => list.map(([k, n, s]) => `<button class="${U.f.icon === k ? 'sel' : ''}" data-a="gico" data-v="${k}" aria-pressed="${U.f.icon === k}"><svg viewBox="0 0 100 80" aria-hidden="true">${s}</svg><span>${n}</span></button>`).join('');
function previewCard() {
  const f = U.f, c = CC[0];
  return `<div class="gc stamp" style="background:${c[0]};color:${c[1]};--r:${ROT[0]}deg"><div class="who">${esc(f.name || '나')}의 선물${f.real ? ` · ${esc(f.real)}` : ''}</div>${iconSvg(f.icon)}<div><div class="gt">${esc(f.gift || '비밀 선물')}</div><div class="gd">${esc(f.desc)}</div></div></div>`;
}
function onb() {
  U.f ??= formFromMe();
  const b = U.ob, m = U.f;
  let h = '';
  if (b === 0) h = `<h1 style="font-size:30px">파티에 오신 것을<br>환영해요! 🎄</h1><p class="sub" style="margin-bottom:0">먼저 닉네임과 이름을 알려 주세요.</p><p class="sub">로그인하지 않아도 정보가 저장돼요</p>
  <label class="f" for="o-name">닉네임 <span class="sub">(화면에 크게 보여요)</span></label><input class="inp" id="o-name" data-b="f.name" value="${esc(m.name)}" placeholder="예: 산타클로스" maxlength="12" autocomplete="off">
  <label class="f" for="o-real">이름 <span class="sub">(누가 누군지 알 수 있게 닉네임 옆에 작게 보여요)</span></label><input class="inp" id="o-real" data-b="f.real" value="${esc(m.real)}" placeholder="예: 김산타" maxlength="10" autocomplete="off">`;
  if (b === 1) h = `<h1 style="font-size:30px">어떤 선물을<br>가져왔나요?</h1><p class="sub">내가 가져온 선물을 밝히지 않아도 좋아요. 그래도 사람들이 고르도록 어필을 한 줄 적어 주세요</p>
  <label class="f" for="o-gift">선물 이름 <span class="sub">(비밀이면 비워 두세요)</span></label><input class="inp" id="o-gift" data-b="f.gift" value="${esc(m.gift)}" placeholder="예: 수제 쿠키 세트" maxlength="20">
  <label class="f" for="o-desc">한 줄 어필 <span class="sub">(필수)</span></label><textarea class="inp" id="o-desc" data-b="f.desc" placeholder="예: 직접 구웠어요. 버터 듬뿍" maxlength="60">${esc(m.desc)}</textarea>
  <label class="f">선물과 비슷한 아이콘</label><div class="ig">${igb(GI.filter((g) => !MYS.includes(g[0])))}</div><p class="igs">비밀로 하거나, 맞는 아이콘이 없다면</p><div class="ig">${igb(GI.filter((g) => MYS.includes(g[0])))}</div>
  <p class="sub" style="margin-top:18px">미리 보기</p><div class="prev">${previewCard()}</div>`;
  if (b === 2) h = `<h1 style="font-size:30px">올해의 나,<br>진실 둘 거짓말 하나</h1><p class="sub">올해 있었던 진짜 일 2개와 그럴듯한 거짓말 1개를 적어 주세요. 퀴즈 때 순서가 섞여서 나오고, 거짓말을 맞힌 사람이 1점을 받아요. 감쪽같이 속여 보세요!</p>${[['진실 1', '예: 올해 처음 마라톤을 뛰었다'], ['진실 2', '예: 혼자 해외여행을 다녀왔다'], ['거짓말', '예: 길에서 연예인한테 사인을 받았다']].map(([t, ph], k) => `<label class="f" for="o-tl${k}">${k === 2 ? '🤥 ' : '✅ '}${t}</label><input class="inp" id="o-tl${k}" data-b="f.tl.${k}" value="${esc(m.tl[k])}" placeholder="${ph}" maxlength="40">`).join('')}`;
  if (b === 3) h = `<h1 style="font-size:30px">나에 대한 퀴즈<br>두 개에 답해 주세요</h1><p class="sub">게임 때 다른 사람들이 내 답을 맞혀요. 솔직하게 골라 주세요.</p><div class="qb" style="background:var(--pur);color:#fff"><div style="font-size:13px;opacity:.8">1. 질문</div><div style="font-size:24px;font-weight:800;margin-top:4px">${esc(V.me?.mqText || '불러오는 중…')}</div></div><label class="f" for="o-ma">내 답</label><input class="inp" id="o-ma" data-b="f.ma" value="${esc(m.ma)}" placeholder="짧고 정확하게" maxlength="40"><p class="note">비슷한 오답 3개가 퀴즈 때 섞여 나와요</p><h3 style="margin-top:24px">2. 둘 중 하나만 고른다면?</h3>${radio(V.me?.bqOpts || [], m.ba, true, 'bsel')}<label class="f" for="o-br">고른 이유 <span class="sub">(짧게 한 줄)</span></label><input class="inp" id="o-br" data-b="f.br" value="${esc(m.br)}" placeholder="예: 이건 하루도 못 참아요" maxlength="40"><p class="note">정답이 공개될 때 다 같이 봐요</p>`;
  if (b === 4) { const row = (k, v) => `<div class="row" style="justify-content:space-between;gap:12px;margin-top:8px;align-items:flex-start"><span class="sub" style="flex:none">${k}</span><b style="text-align:right">${esc(v)}</b></div>`;
    // 질문(작게)과 답(크게)을 위아래로 나눠, 글이 길어도 줄바꿈이 자연스럽게
    const qa = (n, k, v) => `<div class="rv"><div class="k">${n ? `<b class="qn">${n}</b>` : ''}<span>${esc(k)}</span></div><div class="v${v ? '' : ' empty'}">${v ? esc(v) : '아직 안 적었어요'}</div></div>`;
    // 항목마다 고치기 버튼: 그 입력 화면으로 바로 갔다가 여기로 돌아와요
    const hd = (k, t) => `<div class="rvh" id="rv-${k}"><h3>${t}</h3><button class="chip" data-a="obfix" data-v="${k}" aria-label="${t} 고치기">${ico('pen')}고치기</button></div>`;
    h = `<h1 style="font-size:30px">마지막으로<br>확인해 주세요</h1><p class="sub">고칠 게 있으면 "고치기"를 눌러 주세요</p>
    ${hd(1, '내가 준비한 선물')}<div class="prev">${previewCard()}</div>
    ${hd(0, '나')}<div class="box" style="margin-top:8px">${row('닉네임', m.name)}${row('이름', m.real)}</div>
    ${hd(2, '올해의 나')}<div class="box" style="margin-top:8px">${qa('', '✅ 진실 1', m.tl[0])}${qa('', '✅ 진실 2', m.tl[1])}${qa('', '🤥 거짓말', m.tl[2])}</div>
    ${hd(3, '나에 대한 퀴즈')}<div class="box" style="margin-top:8px">${qa('1', V.me?.mqText || '', m.ma)}${qa('2', (V.me?.bqOpts || []).join(' / '), V.me?.bqOpts?.[m.ba] || '')}${qa('', '💬 고른 이유', m.br)}</div>`; }
  const started = V.started && !U.edit;
  return `${lights()}<div class="top"><button class="chip" data-a="obback" style="${b || U.edit || U.fix ? '' : 'visibility:hidden'}">${b && !U.fix ? '이전' : '취소'}</button><span style="flex:1"></span>${U.edit ? '' : `<button class="chip" data-a="hostin">${ico('key')}마스터로 입장</button>`}</div><div class="prog">${Array.from({ length: OB_N }, (_, k) => `<i class="${k <= b || U.fix ? 'on' : ''}"></i>`).join('')}</div>${started && b === 0 ? '<div class="prz">게임이 이미 시작됐어요. 지금 입장하면 구경만 할 수 있어요.</div>' : ''}${h}<p class="err" role="alert">${esc(U.err)}</p><button class="btn yel" data-a="${b < OB_N - 1 ? 'obnext' : 'enter'}" ${U.busy ? 'disabled' : ''}>${U.fix ? '고쳤어요' : b < OB_N - 1 ? '다음' : U.edit ? '저장하기' : '파티에 입장할게요!'}</button>`;
}

// ---------- 시트 ----------
function sheet() {
  const s = U.sheet;
  let h = '';
  if (s.k === 'flow' || s.k === 'how') {
    const cr = cur().r;
    h = `<h2>게임 진행 방법</h2><div class="tl">${FLOW.map(([t, d], r) => `<div class="${r < cr ? 'done' : r === cr ? 'now' : ''}"><i>${r < cr ? '✓' : r}</i><div><b>${t}${r === cr ? ' <span class="tag y">지금</span>' : ''}</b><span class="sub">${d}</span></div></div>`).join('')}</div><p class="sub" style="margin-top:4px">점수 높은 순서대로 선물 선택 · 꼴찌는 1등에게 스벅 1만 원</p><button class="btn" style="margin-top:16px" data-a="close">알겠어요</button>`;
  }
  if (s.k === 'orn') {
    const tk = new Set(V.orn.filter((o) => o.id !== ME()).map((o) => o.t)), d = U.draft;
    h = `<h2>오너먼트 달기</h2><p class="sub">20가지 중 하나를 고르세요. 먼저 고른 사람이 임자예요.</p><div class="og">${ORN.map((_, t) => `<button class="${d.t === t ? 'sel' : ''}" data-a="osel" data-v="${t}" ${tk.has(t) ? 'disabled' : ''} aria-label="${ONM[t]}${tk.has(t) ? ' (이미 선택됨)' : ''}">${oicon(t)}</button>`).join('')}</div><div class="oname">${d.t == null ? '' : ONM[d.t]}</div>
    <label class="f" for="ow">내년 새해 소망</label><textarea class="inp" id="ow" data-b="draft.w" placeholder="예: 매달 한 번 여행 가기" maxlength="80">${esc(d.w)}</textarea>
    <label class="f" for="ol">연인·배우자에게 바라는 것 <span class="sub">(없으면 비워 두세요)</span></label><textarea class="inp" id="ol" data-b="draft.l" placeholder="예: 내년엔 기념일 먼저 챙겨 줘" maxlength="80">${esc(d.l)}</textarea>
    <p class="err" role="alert">${esc(U.err)}</p><button class="btn yel" data-a="hang">트리에 달기</button>`;
  }
  if (s.k === 'ornv') {
    const o = V.orn.find((x) => x.t === s.v);
    if (!o) { U.sheet = null; return ''; }
    const open = o.w != null;
    h = `<div class="row">${oicon(o.t, 60)}<div><div class="sub">${ONM[o.t]}</div><h2 style="margin:0">${esc(nm(o.id))}의 오너먼트</h2>${rn(o.id) ? `<div class="sub">${esc(rn(o.id))}</div>` : ''}</div></div>${open ? `<div class="box" style="background:var(--soft)"><span class="sub">새해 소망</span><p>${esc(o.w)}</p>${o.l ? `<p style="margin-top:10px"><span class="sub">연인·배우자에게</span><br>${esc(o.l)}</p>` : ''}</div>` : '<div class="prz">소망은 마지막 트리 공개 때 열려요</div>'}${o.id === ME() ? '<p class="note">트리에서 내 오너먼트를 끌면 자리를 옮길 수 있어요</p><button class="btn ghost" style="margin-top:12px" data-a="unhang">모양·내용 바꾸기</button>' : ''}<button class="btn" style="margin-top:8px" data-a="close">닫기</button>`;
  }
  if (s.k === 'key') {
    if (isM()) {
      const ps = Object.values(V.players).sort((a, b) => a.name.localeCompare(b.name));
      h = `<h2>마스터 권한이 켜져 있어요</h2><p class="sub">화면 아래 진행 바로 모두의 화면을 넘겨요.</p><h3 style="margin-top:18px">초대 링크</h3><div class="qb"><b>모두에게 보낼 링크</b><div class="sub" style="word-break:break-all">${esc(location.origin)}/</div><button class="chip" style="margin-top:8px" data-a="copy" data-v="${esc(location.origin)}/">복사</button></div><button class="btn yel" style="margin-top:16px" data-a="quiz">퀴즈 검수 (받은 답·오답 보기 확인)</button>
      <h3 style="margin-top:20px">입장한 사람 ${ps.length}명</h3><div class="list">${ps.map((p) => `<div class="rr" style="grid-template-columns:auto minmax(0,1fr) auto">${av(p.id, 32)}<div><b>${nmr(p.id)}</b><div class="sub">${p.done ? (V.ids.includes(p.id) ? '참가 중' : '입장 완료') : '입장 작성 중'}</div></div><div class="row wrap" style="gap:6px;justify-content:flex-end"><button class="chip${V.nomaf.includes(p.id) ? ' on' : ''}" data-a="nomaf" data-v="${p.id}" aria-pressed="${V.nomaf.includes(p.id)}">${V.nomaf.includes(p.id) ? '마피아 제외됨' : '마피아 제외'}</button>${V.started ? '' : `<button class="chip" data-a="kick" data-v="${p.id}">내보내기</button>`}</div></div>`).join('') || '<p class="sub">아직 없어요</p>'}</div>
      ${ID.host ? '<button class="btn ghost" style="margin-top:14px" data-a="hostout">진행자 모드 나가기</button>' : '<button class="btn ghost" style="margin-top:14px" data-a="unkey">마스터 권한 끄기</button>'}<button class="btn ghost" style="margin-top:8px" data-a="wipe">전체 초기화 (모든 기록 삭제)</button><button class="btn" style="margin-top:8px" data-a="close">닫기</button>`;
    } else if (!V.masterReady) {
      h = `<h2>마스터 비밀번호가 아직 없어요</h2><p class="sub">Vercel 환경 변수 MASTER_CODE를 설정한 뒤 다시 배포해 주세요.</p><button class="btn" style="margin-top:16px" data-a="close">닫기</button>`;
    } else {
      h = `<h2>비밀번호를 입력해 주세요</h2><input class="inp pin" id="mc" inputmode="numeric" maxlength="8" autocomplete="off" aria-label="마스터 비밀번호"><p class="err" role="alert">${esc(U.err)}</p><button class="btn yel" data-a="unlock">마스터로 진행하기</button>`;
    }
  }
  if (s.k === 'quiz') {
    const R = V.review || [];
    h = `<h2>퀴즈 검수</h2><p class="sub">입장할 때 받은 답과 오답 보기예요. 오답은 후보 목록에서 자동으로 골랐어요. 마음에 안 들면 고쳐서 저장하세요. 보기 순서는 퀴즈 때 섞여요.</p>${R.length ? `<button class="btn ghost" style="margin-top:12px" data-a="optcopy">정답과 오답 전체 복사</button><label class="f" for="optall">오답 한꺼번에 넣기 <span class="sub">(받은 글을 통째로 붙여 넣으세요)</span></label><textarea class="inp" id="optall"></textarea><button class="btn yel" style="margin-top:8px" data-a="optpaste">한꺼번에 저장</button>` : ''}${R.length ? R.map((q) => `<div class="qb"><b>${esc(q.label)}</b><div class="row wrap" style="margin-top:8px"><span class="tag y">정답 · ${esc(q.answer)}</span>${q.custom ? '<span class="tag">직접 고침</span>' : ''}</div>${[0, 1, 2].map((j) => `<textarea class="inp dq" id="d-${q.key}-${j}" maxlength="60" aria-label="오답 ${j + 1}">${esc(q.d[j] || '')}</textarea>`).join('')}<div class="row" style="gap:8px;margin-top:8px"><button class="chip" data-a="optsave" data-v="${q.key}">저장</button>${q.custom ? `<button class="chip" data-a="optauto" data-v="${q.key}">자동으로 되돌리기</button>` : ''}</div></div>`).join('') : '<p class="note">아직 입장을 마친 사람이 없어요</p>'}<button class="btn" style="margin-top:14px" data-a="close">닫기</button>`;
  }
  return `<div class="sheet" data-a="close"><div data-a="noop" role="dialog" aria-modal="true">${h}</div></div>`;
}

// ---------- 그리기 ----------
const inApp = () => ID.host || (V.me?.done && !U.edit);
// 맨 처음 화면: 초대장. 아직 입장을 시작하지 않은 사람에게만 보여요(게임 중 새로고침하면 안 나와요).
const invited = () => ID.pid || ID.host || U.opened;
const invite = () => `<div class="inv">${lights()}<div class="hero"><small>Merry Christmas</small><h1>크리스마스 홈파티에<br>초대합니다</h1></div>
  <button class="icard" data-a="invite" aria-label="초대장 열기"><span class="in">
    <span class="gc stamp f">${treeSvg(true)}<span class="gt">초대장</span></span>
    <span class="gc stamp bk"><span class="who">크리스마스 홈파티</span>${iconSvg('gift')}<span><span class="gt">12월 26일 (토)</span><span class="gd">연신내</span></span></span>
  </span></button>
  <button class="btn yel" data-a="invite">초대장 열기</button></div>`;
// 손가락으로 넘기는 중이거나 넘긴 카드가 아직 미끄러지는 중
let touching = false, slideAt = 0;
const swiping = () => touching || Date.now() - slideAt < 300;
for (const t of ['touchstart', 'touchend', 'touchcancel']) document.addEventListener(t, (e) => { touching = e.touches.length > 0; }, { capture: true, passive: true });
document.addEventListener('scroll', () => { slideAt = Date.now(); }, { capture: true, passive: true });
// 바뀐 게 없으면 그대로 두고, 다시 그릴 때는 보던 자리(카드 넘긴 위치, 창 스크롤)를 지켜요
const drawn = new Map();
let stepAt = null;
function draw(el, html, soft, box, key) {
  const old = drawn.get(el);
  if (soft && old?.html === html) return;
  touching = false; // 누르고 있던 요소가 사라지면 손 뗀 신호가 안 와요
  const b = old?.key === key ? el.querySelector(box) : null, x = b?.scrollLeft, y = b?.scrollTop;
  el.innerHTML = html;
  drawn.set(el, { html, key });
  const n = b && el.querySelector(box);
  if (n) { n.scrollLeft = x; n.scrollTop = y; }
}
// soft: 서버에서 새 내용을 받아 다시 그릴 때
function render(soft) {
  if (!V) return;
  // 초대장은 한 번만 그려요. 다시 그리면 열리는 움직임이 처음으로 돌아가요.
  if (!invited()) { if (!app.querySelector('.inv')) { app.innerHTML = invite(); drawn.delete(app); } }
  else if (!inApp()) draw(app, onb(), soft, '.fan', 'onb');
  else draw(app, top() + (wide() ? tabs() : '') + (U.tab === 'home' ? home() : U.tab === 'game' ? gameTab() : rankTab()) + (wide() ? '' : tabs()) + mbar(), soft, '.fan', U.tab);
  document.body.classList.toggle('wide', wide() && inApp());
  document.body.classList.toggle('mst', isM());
  const sh = U.sheet ? sheet() : ''; // sheet()이 창을 닫기도 해서 먼저 불러요
  draw(sheetEl, sh, soft, '.sheet>div', U.sheet?.k);
  // 단계가 넘어가면 내려 보던 화면을 맨 위로 올려서 새 문제가 바로 보이게 해요
  if (V.step !== stepAt) { stepAt = V.step; if (inApp() && U.tab === 'game') window.scrollTo(0, 0); }
  bgm();
  tick();
}
// 배경 음악: 앱에 넣어 둔 음원(public/bgm.mp3)을 앱 내내 반복해요. #app 밖에 있어서 화면이 다시 그려져도 끊기지 않아요.
// 브라우저는 화면을 누르기 전에는 소리를 막아요. 그래서 처음 누를 때(보통 초대장) 켜고, 막히면 다음에 누를 때 다시 켜요.
const bgmEl = document.getElementById('bgm'), bgmAu = new Audio('/bgm.mp3');
bgmAu.loop = true; bgmAu.preload = 'auto'; bgmAu.volume = 0.6;
let bgmOff = LS.getItem('bgmoff') === '1', bgmUsed = false;
const bgmBtn = () => { const on = !bgmAu.paused; return `<button class="chip" data-a="${on ? 'bgmoff' : 'bgmon'}" aria-label="${on ? '음악 끄기' : '음악 켜기'}">${on ? '🔊' : '🔇'}</button>`; };
const bgmPlay = () => { if (!bgmOff && bgmAu.paused) quiet(bgmAu.play()); };
function bgm() {
  if (!V) return;
  // 입장 화면에는 위쪽 바가 없어서 오른쪽 아래에 버튼을 따로 둬요
  bgmEl.innerHTML = inApp() ? '' : bgmBtn();
}
// 켜지고 꺼질 때는 버튼만 바꿔요. 화면 전체를 다시 그리면 누르던 버튼이 사라져요.
for (const t of ['play', 'pause']) bgmAu.addEventListener(t, () => { if (t === 'play') bgmUsed = true; document.querySelectorAll('[data-a=bgmon],[data-a=bgmoff]').forEach((b) => { b.outerHTML = bgmBtn(); }); });
for (const t of ['pointerup', 'touchend', 'click', 'keyup']) document.addEventListener(t, (e) => { if (!e.target.closest?.('[data-a=bgmon],[data-a=bgmoff]')) bgmPlay(); }, true);
// 다른 앱으로 나가면 멈추고, 돌아오면 이어서 틀어요
document.addEventListener('visibilitychange', () => { if (document.hidden) bgmAu.pause(); else if (bgmUsed) bgmPlay(); });
function tick() {
  if (!V || !inApp()) return;
  const st = cur();
  if (st.k !== 'qa') return;
  const rem = Math.max(0, (C().tEnd || 0) - now());
  document.querySelectorAll('[data-tbar]').forEach((e) => { e.style.width = (rem / (C().ms || 1)) * 100 + '%'; });
  document.querySelectorAll('[data-tnum]').forEach((e) => { e.textContent = rem ? Math.ceil(rem / 1000) + '초' : '마감'; });
  if (!rem && !LK.has(st.key)) { LK.add(st.key); render(); }
  // 시간이 끝나면 서버가 정답 화면으로 넘겨요. 다음 갱신을 기다리지 않고 바로 받아 옴
  if (now() > C().tEnd + GRACE_MS + 100 && !LK.has('r' + st.key)) { LK.add('r' + st.key); load().catch(() => {}); }
}
setInterval(tick, 100);

// 눈과 반짝이
{
  document.body.insertAdjacentHTML('afterbegin', '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>' + GDEFS + '</defs></svg>');
  const fx = document.createElement('div');
  fx.className = 'fx'; fx.setAttribute('aria-hidden', 'true');
  let h = '';
  const R = rnd('snow');
  for (let i = 0; i < 22; i++) h += `<i class="fl" style="--l:${(R() * 100).toFixed(1)}%;--s:${(1.5 + R() * 2.5).toFixed(1)}px;--o:${(0.2 + R() * 0.3).toFixed(2)};--d:${(7 + R() * 10).toFixed(1)}s;--dl:-${(R() * 17).toFixed(1)}s;--x:${(R() * 60 - 30).toFixed(0)}px"></i>`;
  for (let i = 0; i < 4; i++) h += `<i class="fl g" style="--l:${(R() * 100).toFixed(1)}%;--s:${(8 + R() * 5).toFixed(0)}px;--o:${(0.2 + R() * 0.2).toFixed(2)};--d:${(10 + R() * 10).toFixed(1)}s;--dl:-${(R() * 20).toFixed(1)}s;--x:${(R() * 80 - 40).toFixed(0)}px">❄</i>`;
  for (let i = 0; i < 6; i++) h += `<i class="sp" style="--l:${(R() * 96).toFixed(1)}%;--t:${(R() * 96).toFixed(1)}%;--s:${(8 + R() * 12).toFixed(0)}px;--d:${(2 + R() * 3).toFixed(1)}s;--dl:-${(R() * 5).toFixed(1)}s"></i>`;
  fx.innerHTML = h;
  document.body.appendChild(fx);
}

// ---------- 조작 ----------
function hangPos() {
  for (const [x, y] of SPOTS) if (V.orn.every((o) => o.id === ME() || Math.hypot(o.x - x, o.y - y) > 26)) return { x, y };
  return { x: 150, y: 200 };
}
function validate(b, m) {
  if (b === 0 && !m.name.trim()) return '닉네임을 적어 주세요';
  if (b === 0 && !m.real.trim()) return '이름을 적어 주세요';
  if (b === 1 && !m.desc.trim()) return '어필을 한 줄 적어 주세요';
  if (b === 2 && m.tl.some((x) => !x.trim())) return '세 문장을 모두 적어 주세요';
  if (b === 3 && !m.ma.trim()) return '1번 질문에 답을 적어 주세요';
  if (b === 3 && m.ba == null) return '2번에서 둘 중 하나를 골라 주세요';
  if (b === 3 && !m.br.trim()) return '2번에서 고른 이유를 한 줄 적어 주세요';
  return '';
}
// 고치기를 마치면 확인 화면의 그 항목으로 돌아가요
function fixed() {
  const k = U.ob;
  U.fix = null; U.ob = OB_N - 1; U.err = ''; render();
  document.getElementById('rv-' + k)?.scrollIntoView();
}
async function saveForm(extra = {}) {
  if (U.busy) throw new Error('저장하는 중이에요. 잠시만요');
  U.busy = true;
  try { await saveForm2(extra); } finally { U.busy = false; }
}
async function saveForm2(extra) {
  const f = U.f;
  if (!ID.pid) {
    const d = await act({ a: 'join', name: f.name, real: f.real });
    ID.pid = d.pid; ID.tok = d.tok; saveId();
  }
  await act({ a: 'profile', set: { ...f, mo: V.me?.mqText, bo: V.me?.bqOpts?.[f.ba], ...extra } });
}
// 오프라인 게임 점수(마스터). U.off에는 아직 저장 안 된 값만 두고, 잠깐 기다렸다가 한꺼번에 저장해요
U.off = {};
let offT = 0, offP = null;
const offV = (id) => U.off[id] ?? SC(id)[2];
const offMsg = () => (Object.keys(U.off).length ? '저장하는 중…' : '적는 대로 저장돼요. 언제든 고칠 수 있어요');
function offForm() {
  return `<h3 style="margin-top:20px">점수 입력 <span class="sub">1등 3점 · 2등 1점</span></h3><p class="sub" id="offmsg">${offMsg()}</p><div class="list">${IDS().map((id) => `<div class="rr off">${av(id, 32)}<div><b>${nmr(id)}</b><div class="sub">총 <span id="ot-${id}">${tot(id) - SC(id)[2] + offV(id)}</span>점</div></div><div class="stp"><button data-a="offadd" data-v="${id}:-1" aria-label="${esc(nm(id))} 1점 빼기">−</button><input inputmode="numeric" pattern="[0-9]*" maxlength="3" data-off="${id}" value="${offV(id)}" aria-label="${esc(nm(id))} 점수" autocomplete="off"><button data-a="offadd" data-v="${id}:1" aria-label="${esc(nm(id))} 1점 더하기">+</button></div></div>`).join('')}</div>`;
}
function offSet(id, n) {
  U.off[id] = Math.min(999, Math.max(0, n));
  const t = document.getElementById('ot-' + id), m = document.getElementById('offmsg');
  if (t) t.textContent = tot(id) - SC(id)[2] + U.off[id];
  if (m) m.textContent = offMsg();
  clearTimeout(offT); offT = setTimeout(() => quiet(offSave()), 400);
}
async function offSave() {
  clearTimeout(offT);
  if (offP) await offP.catch(() => {}); // 앞의 저장이 끝난 뒤에 보내서 순서가 안 뒤바뀌게
  const set = Object.fromEntries(Object.entries(U.off).filter(([id]) => IDS().includes(id)));
  if (!Object.keys(set).length) return;
  offP = act({ a: 'off', set }, true);
  // 인터넷이 잠깐 끊겨 저장이 안 되면 3초 뒤에 다시 보내요
  try { await offP; } catch (e) { offT = setTimeout(() => quiet(offSave()), 3000); throw e; } finally { offP = null; }
  for (const id in set) if (U.off[id] === set[id]) delete U.off[id];
  const m = document.getElementById('offmsg'); if (m) m.textContent = offMsg();
}
document.addEventListener('input', (e) => {
  const id = e.target.dataset?.off; if (!id) return;
  const v = e.target.value.replace(/\D/g, ''); if (v !== e.target.value) e.target.value = v;
  offSet(id, Number(v));
});
let ansQ = Promise.resolve();
function sendAns(b, key) {
  ansQ = ansQ.then(async () => {
    if (cur().key !== key || cur().k !== 'qa') return;
    try { await act({ a: 'ans', ...b }); } catch { if (U.pick?.key === key) { U.pick = null; render(); } } // 못 보냈으면 서버에 남은 답으로 되돌림
  });
}
const step = (to, force) => quiet(act({ a: 'go', to, force }).then(() => { U.tab = 'game'; window.scrollTo(0, 0); render(); }));
// 마스터 권한을 켠 참가자는 제시어를 알 수 있으니 마피아 후보에서 자동으로 뺌(열쇠 화면에서 되돌릴 수 있음)
const noMafiaMe = () => { if (isM() && V.me?.done && !V.nomaf.includes(ME())) quiet(act({ a: 'nomaf', id: ME(), on: true })); };
const ACT = {
  bgmon() { bgmOff = false; LS.removeItem('bgmoff'); bgmPlay(); },
  bgmoff() { bgmOff = true; LS.setItem('bgmoff', '1'); bgmAu.pause(); },
  noop() {},
  // 첫 번째로 누르면 카드가 뒤집히고, 잠시 뒤(또는 한 번 더 누르면) 입장 화면으로
  invite() {
    const el = app.querySelector('.inv'), t = Date.now();
    const go = () => { clearTimeout(U.invT); U.opened = true; render(); window.scrollTo(0, 0); };
    if (!el) return;
    if (el.classList.contains('open')) { if (t - U.invAt > 900) go(); return; }
    el.classList.add('open'); U.invAt = t; U.invT = setTimeout(go, 3600);
  },
  tab(v) { U.tab = v; render(); window.scrollTo(0, 0); },
  next() {
    if (cur().k !== 'off') { step(V.step + 1); return; }
    // 점수를 다 저장한 뒤에 넘어가고, 빠뜨린 사람이 있으면 한 번 물어봐요
    quiet(offSave().then(() => {
      const left = IDS().filter((id) => !C().entered?.includes(id));
      if (!left.length || confirm(`아직 점수를 입력하지 않은 사람: ${left.map(nm).join(', ')}\n0점으로 두고 최종 순위로 넘어갈까요?`)) step(V.step + 1);
    }));
  },
  offadd(v) {
    const [id, d] = v.split(':'); offSet(id, offV(id) + +d);
    const i = document.querySelector(`[data-off="${id}"]`); if (i) i.value = U.off[id];
  },
  prev() { step(V.step - 1); },
  force() { if (confirm('준비 안 한 사람이 있어요. 그래도 시작할까요?')) step(V.step + 1, true); },
  // 고르면 서버에도 바로 적어 둬서, 제출 전에 시간이 끝나도 고른 답이 남아요. 보내는 순서가 뒤바뀌지 않게 한 번에 하나씩
  ans(v) { const key = cur().key; if (pickOf(key, C()).sent) return; U.pick = { key, v: +v, sent: false }; render(); sendAns({ v: +v, d: 1 }, key); },
  send() { const key = cur().key, p = pickOf(key, C()); if (p.v == null || p.sent) return; U.pick = { key, v: p.v, sent: true }; render(); sendAns({ v: p.v }, key); },
  vote(v) { C().my = v; render(); quiet(act({ a: 'ans', v })); },
  rdy() { quiet(act({ a: 'ready' })); },
  flip(v, b) { U.flip[v] = !U.flip[v]; b.classList.toggle('on', U.flip[v]); },
  guess(v) { quiet(act({ a: 'guess', ok: v === '1' })); },
  nomaf(v) { quiet(act({ a: 'nomaf', id: v, on: !V.nomaf.includes(v) })); },
  peek(v) { U.peek = U.peek === v ? null : v; render(); },
  dk(v) {
    const [n, d] = v.split(':');
    if (n === 'intro') { if (isM()) quiet(act({ a: 'deck', d: +d })); return; }
    U.deck[n] = (U.deck[n] || 0) + +d; render();
  },
  gpick(v) { const c = C(); quiet(act(c.picker === ME() ? { a: 'pick', g: v } : { a: 'pickfor', g: v })); },
  orn() { U.draft = { t: null, w: '', l: '' }; U.err = ''; U.sheet = { k: 'orn' }; render(); },
  osel(v) { U.draft.t = +v; U.err = ''; render(); },
  hang() {
    const d = U.draft;
    if (d.t == null) { U.err = '오너먼트를 먼저 골라 주세요'; render(); return; }
    if (!d.w.trim()) { U.err = '새해 소망을 적어 주세요'; render(); return; }
    const p = hangPos();
    act({ a: 'orn', t: d.t, w: d.w, l: d.l, x: p.x, y: p.y }).then(() => { U.sheet = null; U.err = ''; render(); }).catch((e) => { U.err = e.message; render(); });
  },
  ornv(v) { U.sheet = { k: 'ornv', v: +v }; render(); },
  unhang() { const o = V.orn.find((x) => x.id === ME()); U.draft = { t: o.t, w: o.w || '', l: o.l || '' }; U.err = ''; U.sheet = { k: 'orn' }; render(); },
  flow() { U.sheet = { k: 'flow' }; render(); },
  how() { U.sheet = { k: 'how' }; render(); },
  quiz() { U.sheet = { k: 'quiz' }; render(); },
  key() { U.err = ''; U.sheet = { k: 'key' }; render(); setTimeout(() => document.getElementById('mc')?.focus(), 50); },
  async unlock() {
    const v = document.getElementById('mc')?.value || '';
    const q = new URLSearchParams({ m: v });
    const d = await fetch('/api/state?' + q, { cache: 'no-store' }).then((r) => r.json()).catch(() => ({}));
    if (!d.master) { U.err = '비밀번호가 맞지 않아요'; render(); return; }
    ID.m = v;
    if (U.sheet?.host) { ID.host = true; U.tab = 'home'; }
    saveId(); U.sheet = null; U.err = '';
    await load(true);
    noMafiaMe();
  },
  unkey() { ID.m = ''; saveId(); U.sheet = null; quiet(load(true)); },
  hostin() { U.err = ''; U.sheet = { k: 'key', host: 1 }; render(); setTimeout(() => document.getElementById('mc')?.focus(), 50); },
  hostout() { ID.m = ''; ID.host = false; U.wide = false; LS.removeItem('wide'); saveId(); U.sheet = null; quiet(load(true)); },
  kick(v) { if (confirm(`${josa(nm(v), '을', '를')} 내보낼까요? 입력한 내용이 지워져요.`)) quiet(act({ a: 'kick', id: v })); },
  wipe() { if (confirm('모든 참가자, 답, 점수, 트리를 지워요. 되돌릴 수 없어요. 초기화할까요?')) quiet(act({ a: 'reset' }).then(() => { U.sheet = null; render(); })); },
  optsave(v) { const d = [0, 1, 2].map((j) => document.getElementById(`d-${v}-${j}`)?.value || ''); quiet(act({ a: 'opts', key: v, d }).then(() => toast('저장했어요'))); },
  optcopy() {
    const t = (V.review || []).map((q) => `#${q.key}${q.custom ? ' (직접 고침)' : ''}\n질문: ${q.label}\n정답: ${q.answer}\n${q.d.map((x) => '- ' + x).join('\n')}`).join('\n\n');
    const old = () => { const e = document.createElement('textarea'); e.value = t; e.style.cssText = 'position:fixed;top:0;opacity:0'; document.body.append(e); e.select(); const ok = document.execCommand('copy'); e.remove(); return ok; };
    const done = (ok) => { if (ok) toast('복사했어요'); else { document.getElementById('optall').value = t; toast('아래 칸의 글을 길게 눌러 복사해 주세요'); } };
    if (navigator.clipboard) navigator.clipboard.writeText(t).then(() => done(true), () => done(old())); else done(old());
  },
  // "#문제번호" 아래 "- 오답" 세 줄씩. 세 개가 다 있는 문제만 저장해요
  async optpaste() {
    const e = document.getElementById('optall'), R = V.review || [], L = [];
    for (const b of e.value.split(/(?=#m[0-9a-f]{10})/)) {
      const key = /^#(m[0-9a-f]{10})/.exec(b)?.[1], d = b.split('\n').map((x) => /^\s*[-–—•]\s*(.+)$/.exec(x)?.[1].trim()).filter(Boolean);
      if (d.length === 3 && R.some((q) => q.key === key)) L.push({ key, d });
    }
    if (!L.length) { toast('넣을 오답을 찾지 못했어요'); return; }
    try { for (const x of L) await act({ a: 'opts', ...x }); e.value = ''; e.blur(); await load(true); toast(`${L.length}문제를 저장했어요`); } catch { /* act가 이유를 보여 줘요 */ }
  },
  optauto(v) { quiet(act({ a: 'opts', key: v, d: [] })); },
  gico(v) { U.f.icon = v; render(); },
  bsel(v) { U.f.ba = +v; U.err = ''; render(); },
  copy(v) { navigator.clipboard?.writeText(v).then(() => toast('복사했어요'), () => toast('길게 눌러 직접 복사해 주세요')); },
  close() { U.sheet = null; U.err = ''; render(); },
  tv() { U.wide = !U.wide; U.wide ? LS.setItem('wide', '1') : LS.removeItem('wide'); U.sheet = null; render(); window.scrollTo(0, 0); },
  editme() { U.fix = null; U.f = formFromMe(); U.edit = true; U.ob = 0; U.err = ''; render(); window.scrollTo(0, 0); },
  // 확인 화면에서 한 항목만 고치기. U.fix는 고치기 전 내용(취소하면 되돌림)
  obfix(v) { U.fix = structuredClone(U.f); U.ob = +v; U.err = ''; render(); window.scrollTo(0, 0); },
  obback() {
    if (U.fix) { U.f = U.fix; fixed(); return; }
    if (!U.ob && U.edit) { U.edit = false; U.f = null; } U.ob = Math.max(0, U.ob - 1); U.err = ''; render();
  },
  obnext() {
    U.err = validate(U.ob, U.f);
    if (U.err) { render(); return; }
    const at = U.ob; // 저장하는 사이에 취소나 이전을 눌렀으면 그대로 둠
    saveForm().then(() => { if (U.ob !== at) return; if (U.fix) { fixed(); return; } U.ob++; render(); window.scrollTo(0, 0); }).catch((e) => { U.err = e.message; render(); });
  },
  enter() {
    for (let b = 0; b < OB_N - 1; b++) { const e = validate(b, U.f); if (e) { ACT.obfix(b); U.err = e; render(); return; } }
    const first = !U.edit;
    saveForm({ done: true }).then(() => { if (first) noMafiaMe(); U.edit = false; U.f = null; U.tab = 'home'; U.err = ''; render(); window.scrollTo(0, 0); }).catch((e) => { U.err = e.message; render(); });
  },
};
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-a]');
  if (!b || b.disabled) return;
  if (b.dataset.a === 'noop' && e.target.closest('summary')) return;
  ACT[b.dataset.a]?.(b.dataset.v, b);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.id === 'mc') { ACT.unlock(); return; }
  if (e.key === 'Enter' && e.target.dataset?.off) { e.target.blur(); return; }
  const o = e.target.closest?.('.o.mine');
  if (o && /^Arrow/.test(e.key)) {
    e.preventDefault();
    const m = V.orn.find((x) => x.id === ME()), d = { ArrowLeft: [-6, 0], ArrowRight: [6, 0], ArrowUp: [0, -6], ArrowDown: [0, 6] }[e.key], x = m.x + d[0], y = m.y + d[1];
    if (inTree(x, y)) { m.x = x; m.y = y; o.setAttribute('transform', `translate(${x} ${y})`); quiet(act({ a: 'ornmove', x, y })); }
    return;
  }
  if (o && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); ACT.ornv(V.orn.find((x) => x.id === ME()).t); return; }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('[data-a][role=button]')) { e.preventDefault(); e.target.click(); }
});
// 끌기: 내 오너먼트, 선물 카드 더미, 가로 카드 목록(마우스)
const svgPt = (svg, e) => { const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; return p.matrixTransform(svg.getScreenCTM().inverse()); };
document.addEventListener('pointerdown', (e) => {
  const o = e.target.closest('.o.mine');
  if (o) { D = { k: 'orn', o, svg: o.ownerSVGElement, x0: e.clientX, y0: e.clientY, moved: false }; o.setPointerCapture?.(e.pointerId); e.preventDefault(); return; }
  const dc = e.target.closest('.dc[data-k="0"]');
  if (dc && dc.parentElement.dataset.ctrl) { D = { k: 'deck', el: dc, x0: e.clientX, dx: 0, name: dc.parentElement.dataset.deck }; dc.style.transition = 'none'; dc.setPointerCapture?.(e.pointerId); return; }
  const fan = e.target.closest('.fan');
  if (fan && e.pointerType === 'mouse') { D = { k: 'fan', el: fan, x0: e.clientX, s0: fan.scrollLeft }; fan.style.scrollSnapType = 'none'; e.preventDefault(); }
});
document.addEventListener('pointermove', (e) => {
  if (!D) return;
  if (D.k === 'orn') {
    if (Math.hypot(e.clientX - D.x0, e.clientY - D.y0) > 5) D.moved = true;
    if (!D.moved) return;
    const p = svgPt(D.svg, e);
    if (inTree(p.x, p.y)) { D.o.setAttribute('transform', `translate(${p.x.toFixed(0)} ${p.y.toFixed(0)})`); D.p = p; }
  } else if (D.k === 'deck') { D.dx = e.clientX - D.x0; D.el.style.transform = `translateX(${D.dx}px) rotate(${D.dx / 14}deg)`; }
  else D.el.scrollLeft = D.s0 - (e.clientX - D.x0);
});
function endDrag() {
  if (!D) return;
  const d = D; D = null;
  if (d.k === 'orn') {
    const m = V.orn.find((x) => x.id === ME());
    if (!d.moved) { ACT.ornv(m.t); return; }
    if (d.p) { m.x = Math.round(d.p.x); m.y = Math.round(d.p.y); quiet(act({ a: 'ornmove', x: m.x, y: m.y })); }
  } else if (d.k === 'deck') {
    d.el.style.transition = 'transform .28s';
    if (Math.abs(d.dx) > 70) {
      const sg = Math.sign(d.dx);
      d.el.style.transform = `translateX(${sg * 420}px) rotate(${sg * 28}deg)`;
      setTimeout(() => ACT.dk(d.name + ':1'), 260);
    } else d.el.style.transform = '';
  } else d.el.style.scrollSnapType = '';
}
document.addEventListener('pointerup', endDrag);
document.addEventListener('pointercancel', endDrag);
function bind(e) {
  const el = e.target, b = el.dataset?.b;
  if (!b) return;
  if (el.type === 'radio' && !el.checked) return;
  const v = el.type === 'checkbox' ? el.checked : el.type === 'radio' ? +el.value : el.value, ks = b.split('.');
  let x = U;
  for (const k of ks.slice(0, -1)) x = x[k];
  x[ks.at(-1)] = v;
  if (b === 'f.gift' || b === 'f.desc') { const pv = document.querySelector('.prev'); if (pv) pv.innerHTML = previewCard(); }
}
document.addEventListener('input', bind);
document.addEventListener('change', bind);
document.addEventListener('focusout', () => setTimeout(() => refresh(false), 400));

// 시작: 처음 불러오고, 1.5초마다 새로 받기(화면이 꺼져 있으면 쉼)
function boot() {
  load(true).catch((e) => { app.innerHTML = `<p class="note">${esc(e.message)}</p><button class="btn" onclick="location.reload()">다시 시도</button>`; });
}
boot();
setInterval(() => { if (!document.hidden && !U.busy) load().catch(() => {}); }, 1500);
document.addEventListener('visibilitychange', () => { if (!document.hidden) load().catch(() => {}); });
