import { ornaments, rules, surveys } from './content.js';
import { available, eligible, masterRooms, pins, rank, ready, voteOptions, wordFor } from './model.js';

const iconPaths = {
  gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v8h14v-8M12 8v12M12 8c-5 0-6.5-1-6.5-3A2 2 0 0 1 9 3.7L12 8Zm0 0c5 0 6.5-1 6.5-3A2 2 0 0 0 15 3.7L12 8Z"/>',
  home: '<path d="m3 10 9-7 9 7v10H3zM9 20v-7h6v7"/>',
  game: '<rect x="3" y="6" width="18" height="12" rx="5"/><path d="M7 12h4m-2-2v4m6-3h.01m2 2h.01"/>',
  rank: '<path d="M4 20v-7h4v7m2 0V5h4v15m2 0v-9h4v9M3 20h18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  users: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2m1-14a3 3 0 0 1 0 6m3 8v-2a4 4 0 0 0-2-3.5"/>',
  screen: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M12 17v3m-4 0h8"/>',
  link: '<path d="M10 13a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-2 2m2 6a4 4 0 0 0-6 0l-4 4a4 4 0 0 0 6 6l2-2"/>',
  book: '<path d="M12 5c-3-2-6-2-9-1v15c3-1 6-1 9 1 3-2 6-2 9-1V4c-3-1-6-1-9 1v15"/>',
  chevron: '<path d="m9 5 7 7-7 7"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
};

export const icon = (name) => `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${iconPaths[name] || ''}</svg>`;
export const esc = (value = '') => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const button = (label, action, style = 'primary', extra = '') => `<button type="button" class="button ${style}" data-action="${action}" ${extra}>${label}</button>`;
export const art = `<img src="/holiday-tree.jpg" alt="빨간 리본과 금빛 장식이 달린 크리스마스 트리와 선물" width="1536" height="1024" fetchpriority="high">`;
const find = (room, id) => room.players.find(player => player.id === id);
const name = (room, id) => esc(find(room, id)?.name || '참가자');
const avatar = (player) => `<span class="avatar" aria-hidden="true">${esc(Array.from(player.name)[0])}</span>`;
const isTimed = (room) => room.deadline > 0;
const timer = (room) => `<span class="timer" data-clock="${room.deadline}">${Math.max(0, Math.ceil((room.deadline - Date.now()) / 1000))}초</span>`;
export const labels = {
  intro: '선물 소개', newbie: '뉴비 맞히기', members: '뉴비가 우리 맞히기', truths: '두 개의 진실과 한 개의 거짓말',
  mafia: '단어 마피아', balance: '밸런스 게임', gifts: '선물 선택', done: '파티 마무리', summary: '라운드 순위',
};

export function roomUrl(room, view, invite = '') {
  const url = new URL('/', location.origin);
  url.searchParams.set('room', room.id);
  url.searchParams.set('view', view);
  if (invite) url.searchParams.set('invite', invite);
  return url.href;
}

export function header(note = '연말 파티 보드') {
  return `<header class="header"><div class="header-inner"><a href="/" class="brand"><span class="brand-mark">${icon('gift')}</span>올해를 걸어요</a><span class="header-note">${note}</span></div></header>`;
}

export function landing() {
  const rooms = masterRooms();
  return `${header()}<main class="landing">
    <section class="hero" aria-labelledby="hero-title">
      <div class="hero-copy">
        <div class="eyebrow">YEAR-END PARTY</div>
        <h1 id="hero-title">올해를<br>걸어요</h1>
        <p>트리를 꾸미고, 서로를 맞히고.<br>올해 마지막 모임을 위한 게임 보드.</p>
        <div class="hero-actions">
          ${button(icon('plus') + ' 새 방 만들기', 'create')}
          ${button('샘플 방 체험', 'sample', 'secondary')}
        </div>
      </div>
      <div class="hero-art">${art}</div>
    </section>
    <section class="section" aria-labelledby="room-list">
      <div class="section-head"><h2 id="room-list">내가 만든 방</h2><p>${rooms.length}개</p></div>
      <div class="room-list">${rooms.length ? rooms.map(room => `
        <article class="room-card"><span class="tile ${room.demo ? 'sun' : ''}">${icon(room.demo ? 'game' : 'users')}</span>
          <div><h3>${esc(room.name)}</h3><p class="room-meta">${room.players.length}/8명 · ${room.demo ? '샘플 방' : room.position < 0 ? '입장 대기' : '진행 중'}</p></div>
          <a class="button compact secondary" href="${roomUrl(room, 'master')}">열기</a>
        </article>`).join('') : '<p class="empty">방을 만들면 여기에 표시돼요.</p>'}</div>
    </section>
  </main>`;
}

export function tree(room, me, screen = false) {
  const mine = room.ornaments.find(item => item.player === me?.id);
  return `<section class="panel tree-card"><div class="tree-stage">
    ${art}
    ${room.ornaments.map((item, index) => {
      const [left, top] = pins[index];
      const content = esc(ornaments[item.index][0]);
      const attrs = `class="ornament-pin" style="left:${left}%;top:${top}%"`;
      return screen ? `<span ${attrs}>${content}</span>` : `<button type="button" ${attrs} data-action="ornament-detail" data-id="${esc(item.player)}" aria-label="${name(room, item.player)}의 오너먼트">${content}</button>`;
    }).join('')}
  </div><div class="tree-deck"><div><h2>우리의 연말 트리</h2><p>${room.ornaments.length} / 8개 달렸어요</p></div>
    ${me && !screen ? button(mine ? '내 오너먼트' : '오너먼트 달기', mine ? 'my-ornament' : 'ornament', 'primary compact') : ''}
  </div></section>`;
}

export function lobby(room, me, master) {
  return `
    ${tree(room, me)}
    <section class="panel"><button class="info-row" type="button" data-action="rules"><span class="tile sun">${icon('book')}</span><span><strong>진행 설명</strong><br><span class="sublabel">세 라운드와 선물 고르는 순서</span></span><span class="last">${icon('chevron')}</span></button></section>
    ${room.position < 0 && (master || me) ? `<section class="panel"><div class="section-head"><h2>참가자</h2><span class="chip">${room.players.length} / 8</span></div>
      ${room.players.length ? `<ul class="list">${room.players.map(player => `<li>${avatar(player)}<div><strong>${esc(player.name)}${player.newbie ? ' · 뉴비' : ''}</strong><small>${esc(player.gift || '선물 등록 전')}</small></div><span class="end room-meta">${ready(player) ? '준비 완료' : '작성 중'}</span></li>`).join('')}</ul>` : '<p>초대 링크를 공유해 참가자를 불러오세요.</p>'}
      ${me ? `<div class="space-top">${button(ready(me) ? '내 입장 정보 수정' : '내 입장 정보 작성', 'profile', 'secondary full')}</div>` : master ? `<div class="space-top">${button('나도 참가하기', 'join', 'secondary full')}</div>` : ''}
    </section>` : ''}
    <section class="panel"><div class="section-head"><h2>가져온 선물</h2></div>
      ${room.players.some(player => player.gift) ? `<ul class="list">${room.players.filter(player => player.gift).map(player => `<li><span class="avatar">${icon('gift')}</span><div><strong>${esc(player.gift)}</strong><small>${esc(player.name)} · ${esc(player.pitch)}</small></div></li>`).join('')}</ul>` : '<p>입장할 때 등록한 선물이 여기에 모여요.</p>'}
    </section>`;
}

export function ranking(room, me, includePersonal = true) {
  const ordered = rank(room);
  const stage = room.stages[room.position];
  const mine = me ? ordered.findIndex(player => player.id === me.id) : -1;
  return `${includePersonal ? `<section class="panel my-score"><div><p>${stage?.round ? stage.round + '라운드 · ' + labels[stage.kind] : stage ? labels[stage.kind] : '입장 대기'}</p><h2>${mine < 0 ? '누적 순위' : '내 순위 ' + (mine + 1) + '위'}</h2></div>${me ? `<strong>${me.score}점</strong>` : ''}</section>` : ''}
    <section class="panel"><div class="section-head"><h2>전체 순위</h2><p>${ordered.length}명</p></div>
      ${ordered.length ? `<ol class="list">${ordered.map((player, index) => {
        const place = room.ranking.length ? index + 1 : ordered.findIndex(row => row.score === player.score) + 1;
        return `<li><span class="avatar">${place}</span><div><strong>${esc(player.name)}${me?.id === player.id ? ' · 나' : ''}</strong></div><span class="end score">${player.score}점</span></li>`;
      }).join('')}</ol>` : '<p>참가자가 들어오면 순위표가 열려요.</p>'}
    </section>`;
}

export function setupQuestion(stage, room, me) {
  if (stage.kind === 'truths') return name(room, stage.person) + '의 말 중 거짓말은?';
  if (stage.kind === 'balance') return me?.id === stage.person ? '내가 실제로 고를 답은?' : name(room, stage.person) + '의 선택은?';
  return esc(stage.title);
}

function gameCard(label, title, inside = '', edge = '') {
  return `<section class="panel game-card"><div class="game-top"><span class="eyebrow">${label}</span>${edge}</div><h2>${title}</h2>${inside}</section>`;
}

function options(values, { allow = false, chosen, correct, action = 'answer' } = {}) {
  return `<div class="options">${values.map((value, index) => {
    const resultClass = correct === index ? ' correct' : '';
    const classes = 'option' + (chosen === index ? ' chosen' : '') + resultClass;
    const content = `<span class="option-label">${correct === index ? icon('check') : String.fromCharCode(65 + index)}</span><span>${esc(value)}</span>`;
    return allow ? `<button type="button" class="${classes}" data-action="${action}" data-index="${index}">${content}</button>` : `<div class="${classes}">${content}</div>`;
  }).join('')}</div>`;
}

function gameList(allowSampleJumps) {
  return `<section class="panel"><div class="section-head"><h2>오늘의 게임</h2></div><div class="round-list">
    ${[['newbie', '서로에 대한 퀴즈', '1라운드', 'sun'], ['truths', '두 개의 진실과 한 개의 거짓말', '1라운드', 'rose'],
      ['mafia', '단어 마피아', '2라운드', ''], ['balance', '밸런스 게임', '3라운드', 'sun']].map(([kind, title, round, color]) =>
        allowSampleJumps ? `<button class="round-link" type="button" data-action="jump" data-kind="${kind}"><span class="tile ${color}">${icon('game')}</span><span><small>${round}</small><strong>${title}</strong></span><span class="last">${icon('chevron')}</span></button>` :
          `<div class="round-link"><span class="tile ${color}">${icon('game')}</span><span><small>${round}</small><strong>${title}</strong></span></div>`).join('')}
    </div></section>`;
}

function mafiaView(room, stage, me, screen) {
  const tag = `2라운드 · 단어 마피아 · ${stage.index + 1}/3판`;
  if (room.state === 'ready') return gameCard(tag, '단어를 나눠요', '<p>마스터가 시작하면 내 휴대폰에서 단어를 볼 수 있어요.</p>');
  if (room.state === 'speaking') {
    const speaker = room.players[room.speaker % room.players.length];
    const lap = Math.floor(room.speaker / room.players.length) + 1;
    return gameCard(tag, esc(speaker.name) + '님의 설명 차례', `<p>${lap}바퀴 / 2바퀴 · ${room.speaker % room.players.length + 1}/${room.players.length}번째</p>
      ${me && !screen ? `<div class="panel space-top"><p>내 단어</p><h2>${esc(wordFor(stage, me.id))}</h2><p>단어를 직접 말하지 않고 힌트를 설명해요.</p></div>` : ''}`);
  }
  if (room.state === 'result') {
    return gameCard(tag, '이번 판의 마피아', `<p>${stage.mafia.map(id => name(room, id) + ' · ' + esc(wordFor(stage, id))).join(' / ')}</p><p>공통 단어 · ${esc(stage.wordSet[0])}</p>
      <ul class="list space-top">${room.players.map(player => {
        const target = room.result.votes[player.id];
        const mafia = stage.mafia.includes(target);
        return `<li><div><strong>${esc(player.name)} ${target ? '→ ' + name(room, target) : '· 미제출'}</strong>${target ? `<small>${mafia ? '마피아 · 정답' : '시민 · 오답'} · 받은 단어 ${esc(wordFor(stage, target))}</small>` : ''}</div><span class="end score">+${room.result.points[player.id]}점</span></li>`;
      }).join('')}</ul>`);
  }
  const submitted = me && Object.hasOwn(room.answers, me.id);
  const candidates = me ? voteOptions(room, me.id).map(player => player.name) : [];
  return gameCard(tag, '마피아라고 생각하는 사람은?', `
    <p>${screen ? '각자 휴대폰에서 한 명을 지목하세요.' : submitted ? '지목을 제출했어요. 공개를 기다려 주세요.' : '자기 자신을 제외한 한 명을 골라요.'}</p>
    ${!screen && me ? options(candidates, { allow: !submitted, chosen: room.answers[me.id] }) : ''}`);
}

function giftView(room, me, screen) {
  const order = rank(room);
  const picker = order[room.giftTurn];
  const taken = new Set(room.choices.map(choice => choice.gift));
  const remaining = room.players.filter(player => !taken.has(player.id));
  return gameCard('선물 선택', name(room, picker?.id) + '님의 차례', `<p>순위대로 남은 선물 중에서 하나를 골라요.</p>
    <ul class="list space-top">${remaining.map(player => `<li><div><strong>${esc(player.gift)}</strong><small>${esc(player.pitch)}</small></div>
      ${!screen && me?.id === picker?.id && !room.choices.some(choice => choice.player === me.id) ? `<span class="end">${button('선택', 'gift', 'secondary compact', 'data-id="' + esc(player.id) + '"')}</span>` : ''}</li>`).join('')}</ul>
    ${room.choices.length ? `<div class="space-top"><p>선택 완료 ${room.choices.length}/8</p><ul class="list">
      ${room.choices.map(choice => `<li><div><strong>${name(room, choice.player)}</strong><small>${esc(find(room, choice.gift)?.gift)}</small></div></li>`).join('')}
    </ul></div>` : ''}`);
}

export function game(room, me, { screen = false, master = false } = {}) {
  const stage = room.stages[room.position];
  if (!stage) return screen ? tree(room, null, true) : gameList(master && room.demo);
  if (stage.kind === 'intro') {
    const player = find(room, stage.person);
    return gameCard(`오프닝 · ${stage.index + 1}/${stage.count}`, esc(player.gift), `<p>${esc(player.name)}님의 선물</p><p class="space-top">${esc(player.pitch)}</p>`);
  }
  if (stage.kind === 'mafia') return mafiaView(room, stage, me, screen);
  if (stage.kind === 'summary') return gameCard(`${stage.round}라운드 종료`, '누적 순위를 공개해요') + ranking(room, screen ? null : me, !screen);
  if (stage.kind === 'gifts') return giftView(room, me, screen);
  if (stage.kind === 'done') {
    const order = rank(room);
    return gameCard('파티 종료', '올해도 함께해서 즐거웠어요', `<p>${esc(order.at(-1)?.name)}님이 ${esc(order[0]?.name)}님에게 스타벅스 1만 원 기프티콘을 선물해요.</p>
      <ul class="list space-top">${room.choices.map(choice => `<li><div><strong>${name(room, choice.player)}</strong><small>${esc(find(room, choice.gift)?.gift)}</small></div></li>`).join('')}</ul>`) + ranking(room, screen ? null : me, !screen);
  }
  const label = `${stage.round}라운드 · ${labels[stage.kind]} · ${stage.index + 1}/${stage.count}`;
  if (room.state === 'ready') return gameCard(label, labels[stage.kind], '<p>마스터가 문제를 열면 모두에게 동시에 보여요.</p>');
  const submitted = me && Object.hasOwn(room.answers, me.id);
  const expired = isTimed(room) && Date.now() >= room.deadline;
  const allow = room.state === 'open' && !screen && eligible(room, stage, me) && !submitted && !expired;
  const result = room.state === 'result';
  const status = result
    ? room.result.correct == null ? '답안이 제출되지 않았어요.' : '정답 · ' + esc(stage.options[room.result.correct]) + (me ? '  ·  내 점수 +' + room.result.points[me.id] + '점' : '')
    : submitted ? '제출했어요. 정답 공개를 기다려 주세요.'
      : screen ? '각자 휴대폰에서 답을 제출해요.' : !eligible(room, stage, me) ? '이번 문제는 함께 지켜봐 주세요.' : expired ? '시간이 다 됐어요. 공개를 기다려 주세요.' : '선택하면 바로 제출돼요.';
  return gameCard(label, setupQuestion(stage, room, me), `
    ${options(stage.options, { allow, chosen: me ? room.answers[me.id] : undefined, correct: result ? room.result.correct : undefined })}
    <p class="status-line">${status}</p>
    ${result ? `<p>${Object.values(room.result.points).filter(Boolean).length}명 정답</p>` : ''}
  `, room.state === 'open' && isTimed(room) ? timer(room) : '');
}

export function masterControl(room) {
  const stage = room.stages[room.position];
  let label = '오프닝 시작';
  let status = `${room.players.filter(ready).length}/8명 준비 완료`;
  let disabled = !room.demo && (room.players.length !== 8 || !room.players.some(player => player.newbie) || !room.players.every(ready));
  if (stage) {
    disabled = false;
    if (stage.kind === 'mafia' && room.state === 'ready') label = '단어 배부';
    else if (stage.kind === 'mafia' && room.state === 'speaking') {
      label = room.speaker + 1 === room.players.length * 2 ? '투표 시작' : '다음 발언자';
    } else if (room.state === 'ready') label = '문제 시작';
    else if (room.state === 'open') {
      label = '정답 공개';
      status = `${Object.keys(room.answers).length}/${available(room).length}명 제출`;
      disabled = room.deadline > Date.now();
    } else if (stage.kind === 'intro' && stage.index + 1 === stage.count) label = '1라운드로';
    else if (stage.kind === 'intro') label = '다음 선물';
    else if (stage.kind === 'gifts') {
      label = room.giftTurn === room.players.length - 1 ? '파티 마무리' : '다음 사람';
      disabled = room.choices.length <= room.giftTurn;
    } else if (stage.kind === 'mafia') label = stage.index === 2 ? '라운드 순위 공개' : '다음 판';
    else if (stage.kind === 'done') label = '내가 만든 방';
    else if (room.stages[room.position + 1]?.kind === 'summary') label = '라운드 순위 공개';
    else if (stage.kind === 'summary') label = stage.round === 3 ? '선물 선택 시작' : '다음 라운드';
    else label = '다음 문제';
    if (room.state !== 'open') status = labels[stage.kind];
  }
  return `<section class="panel master-card stack">
    <div class="toolbar"><div><h2>마스터 진행</h2><p>${esc(status)}</p></div>${button(label, 'next', 'primary', disabled ? 'disabled' : '')}</div>
    ${room.demo ? `<details><summary class="sublabel">샘플 화면 바로 보기</summary><div class="space-top stack">
      <label class="field">보고 싶은 화면<select class="demo-jump" id="demo-jump"><option value="">화면 선택</option>
        <option value="lobby">입장 대기와 트리</option><option value="intro">선물 소개</option><option value="newbie">뉴비 맞히기</option>
        <option value="members">뉴비가 우리 맞히기</option><option value="truths">진실과 거짓말</option><option value="mafia">단어 마피아</option>
        <option value="balance">밸런스 게임</option><option value="summary">라운드 순위</option><option value="gifts">선물 선택</option>
      </select></label>${room.stages[room.position]?.kind === 'gifts' ? button('샘플 참가자가 선물 선택', 'sample-gift', 'secondary compact') : ''}
    </div></details>` : ''}
  </section>`;
}

export function tabs(tab) {
  return `<nav class="tabs" aria-label="게임 보드" role="tablist">
    ${[['home', '홈'], ['game', '게임'], ['rank', '순위']].map(([id, label]) =>
      `<button type="button" class="tab" data-action="tab" data-tab="${id}" role="tab" aria-selected="${tab === id}">${icon(id)}${label}</button>`).join('')}
  </nav>`;
}

export function shell(room, me, mode, tab) {
  const master = mode === 'master';
  const screen = mode === 'screen';
  return `${header(screen ? '공용 화면' : master ? '마스터' : room.demo ? '샘플 참가자' : '참가자')}
    <main class="${screen ? 'tv' : 'room' + (master ? ' master' : '')}">
      <div class="room-title"><div><span class="eyebrow">${room.demo ? '샘플 파티' : '연말 파티'}</span><h1>${esc(room.name)}</h1></div>
        <span class="chip"><i></i>${screen ? '공용 화면' : room.players.length + ' / 8명'}</span>
      </div>
      ${master ? `<div class="toolbar" style="margin-bottom:12px">
        ${button(icon('link') + ' 초대 링크', 'share', 'secondary compact')}
        <a class="button secondary compact" href="${roomUrl(room, 'screen')}" target="_blank" rel="noopener">${icon('screen')} 공용 화면</a>
        ${me ? `<a class="button secondary compact" href="${roomUrl(room, 'play')}" target="_blank" rel="noopener">참가자 화면</a>` : ''}
      </div>${masterControl(room)}` : ''}
      ${screen ? game(room, null, { screen: true }) : tab === 'home' ? lobby(room, me, master) : tab === 'rank' ? ranking(room, me) : game(room, me, { master })}
    </main>${screen ? '' : tabs(tab)}`;
}

export function enter(room, isNewbie) {
  return `${header()}<main class="room"><section class="panel stack">
    <div class="room-title"><div><span class="eyebrow">${isNewbie ? '뉴비 초대' : '파티 초대'}</span><h1>${esc(room.name)}</h1></div></div>
    <p>함께 게임할 때 사용할 닉네임을 알려 주세요.</p>
    <form class="stack" data-form="join"><label class="field">닉네임<input name="name" required maxlength="18" placeholder="닉네임 또는 실명" autocomplete="nickname"></label><button class="button primary full">입장하기</button></form>
  </section></main>`;
}

export function ruleBody() {
  return rules.map(([title, description]) => `<div class="rule-item"><h3>${title}</h3><p>${description}</p></div>`).join('');
}

export function profileBody(player) {
  return `<form class="stack" data-form="profile">
    <label class="field">가져온 선물<input name="gift" maxlength="40" required value="${esc(player.gift)}" placeholder="예. 시나몬 캔들"></label>
    <label class="field">선물 어필 포인트<textarea name="pitch" maxlength="140" required rows="2" placeholder="이 선물을 추천하는 이유">${esc(player.pitch)}</textarea></label>
    <div class="rule-item"><h3>사전 설문 · ${player.newbie ? '7' : '5'}문항</h3><p>응답은 퀴즈의 정답으로 사용해요.</p></div>
    ${surveys.slice(0, player.newbie ? 7 : 5).map(([prompt, ...values], index) => `<label class="field">${prompt}<select required name="survey-${index}">
      <option value="">선택하기</option>${values.map((value, choice) => `<option value="${choice}" ${player.survey[index] === choice ? 'selected' : ''}>${value}</option>`).join('')}</select></label>`).join('')}
    <div class="rule-item"><h3>올해의 진실과 거짓말</h3><p>올해 있었던 진짜 일 두 개와 그럴듯한 거짓말 한 개를 적어 주세요.</p></div>
    ${[0, 1, 2].map(index => `<label class="field">이야기 ${index + 1}<input name="truth-${index}" required maxlength="100" value="${esc(player.truths[index])}"></label>`).join('')}
    <label class="field">거짓말인 이야기<select required name="lie">${[0, 1, 2].map(index => `<option value="${index}" ${player.lie === index ? 'selected' : ''}>이야기 ${index + 1}</option>`).join('')}</select></label>
    <button class="button primary full">입장 정보 저장</button>
  </form>`;
}
