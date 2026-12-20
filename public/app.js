import { ornaments, surveys } from './content.js';
import { buildStages, eligible, go, loadRoom, makeRoom, open, person, rank, read, ready, reveal, saveRoom, voteOptions, write } from './model.js';
import { button, enter, esc, header, icon, landing, profileBody, roomUrl, ruleBody, shell } from './views.js';

const app = document.querySelector('#app');
const modal = document.querySelector('#modal');
const toast = document.querySelector('#toast');
const params = new URLSearchParams(location.search);
const id = params.get('room');
const route = params.get('view');
const isNewbie = params.get('invite') === 'newbie';
let room = id ? loadRoom(id) : null;
const isMaster = room && read('master', []).includes(room.id);
const mode = route === 'screen' ? 'screen' : route === 'master' && isMaster ? 'master' : 'play';
let tab = room?.position >= 0 ? 'game' : 'home';
let noticeTimer;
let ornamentIndex = -1;

function currentPlayer() {
  if (!room) return null;
  const seat = read('seat:' + room.id);
  return room.players.find(player => player.id === seat) || null;
}

function render() {
  const me = currentPlayer();
  if (!id) app.innerHTML = landing();
  else if (!room) app.innerHTML = `${header()}<main class="room"><section class="panel stack"><h1>이 브라우저에 저장된 방이 없어요.</h1><p>디자인 시안에서는 방을 만든 브라우저에서 초대 링크를 열 수 있어요.</p><a class="button primary" href="/">홈으로</a></section></main>`;
  else if (mode === 'play' && !me) app.innerHTML = enter(room, isNewbie);
  else app.innerHTML = shell(room, me, mode, tab);
  document.title = room ? room.name + ' · 올해를 걸어요' : '올해를 걸어요 · 연말 파티';
}

function feedback(message) {
  clearTimeout(noticeTimer);
  toast.textContent = message;
  noticeTimer = setTimeout(() => { toast.textContent = ''; }, 3600);
}

function show(title, body) {
  modal.innerHTML = `<div class="modal-header"><h2 id="modal-title">${title}</h2>${button(icon('close'), 'close', 'ghost compact', 'aria-label="닫기"')}</div>${body}`;
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
}

function save(nextTab = tab) {
  saveRoom(room);
  tab = nextTab;
  render();
}

function shareDialog() {
  const links = [
    ['참가자 초대', '일반 참가자에게 보내는 링크', roomUrl(room, 'play')],
    ['뉴비 초대', '뉴비 7문항과 입장 정보', roomUrl(room, 'play', 'newbie')],
    ['공용 화면', 'TV나 모니터에서 같이 보기', roomUrl(room, 'screen')],
  ];
  show('초대 링크', `<div class="stack">${links.map(([title, detail, url]) => `
    <div class="share-row"><div><strong>${title}</strong><p>${detail}</p></div>${button('복사', 'copy', 'secondary compact', 'data-url="' + esc(url) + '" aria-label="' + title + ' 링크 복사"')}</div>`).join('')}
    <p class="sublabel">디자인 시안에서는 방을 만든 브라우저의 새 탭에서 체험할 수 있어요.</p></div>`);
}

function ornamentDialog() {
  ornamentIndex = -1;
  show('오너먼트 달기', `<form class="stack" data-form="ornament">
    <div class="select-grid" aria-label="오너먼트 종류">${ornaments.map(([symbol, label], index) =>
      `<button type="button" class="ornament-choice" data-action="pick-ornament" data-index="${index}" aria-label="${label}" aria-pressed="false">${symbol}</button>`).join('')}</div>
    <label class="field">내년의 소망<textarea name="wish" maxlength="160" required rows="2" placeholder="내년에는 어떤 일들이 있으면 좋겠나요?"></textarea></label>
    <label class="check"><input type="checkbox" name="public-wish">트리에서 내 소망 공개</label>
    <label class="field">연인·배우자에게 바라는 점<textarea name="partner" maxlength="160" required rows="2" placeholder="해당 없으면 아래에서 선택할 수 있어요."></textarea></label>
    <label class="check"><input type="checkbox" name="no-partner">해당 없음</label>
    <label class="check"><input type="checkbox" name="public-partner">트리에서 이 답변 공개</label>
    <button class="button primary full">트리에 걸기</button>
  </form>`);
}

function ornamentDetail(playerId) {
  const item = room.ornaments.find(ornament => ornament.player === playerId);
  const player = room.players.find(row => row.id === playerId);
  if (!item || !player) return;
  const mine = currentPlayer()?.id === player.id;
  const details = [
    item.publicWish || mine ? ['내년의 소망', item.wish] : null,
    item.publicPartner || mine ? ['연인·배우자에게 바라는 점', item.partner] : null,
  ].filter(Boolean);
  show(esc(player.name) + '님의 ' + ornaments[item.index][1], details.length
    ? details.map(([title, value]) => `<div class="rule-item"><h3>${title}</h3><p>${esc(value || '해당 없음')}</p></div>`).join('')
    : '<p>공개한 소망이 없어요.</p>');
}

function nextStage() {
  if (mode !== 'master') return;
  const me = currentPlayer();
  const stage = room.stages[room.position];
  if (!stage) {
    if (room.players.length !== 8 || !room.players.some(player => player.newbie) || !room.players.every(ready)) return;
    room.stages = buildStages(room);
    go(room, 0);
  } else if (stage.kind === 'done') {
    location.assign('/');
    return;
  } else if (stage.kind === 'mafia' && room.state === 'ready') {
    room.state = 'speaking';
  } else if (stage.kind === 'mafia' && room.state === 'speaking') {
    if (room.speaker + 1 < room.players.length * 2) room.speaker++;
    else open(room, me?.id);
  } else if (room.state === 'ready') {
    open(room, me?.id);
  } else if (room.state === 'open') {
    if (room.deadline > Date.now()) return;
    reveal(room);
  } else if (stage.kind === 'gifts' && room.giftTurn + 1 < room.players.length) {
    if (room.choices.length <= room.giftTurn) return;
    room.giftTurn++;
  } else {
    if (stage.kind === 'gifts' && room.choices.length < room.players.length) return;
    go(room, room.position + 1);
  }
  save('game');
}

function jump(kind) {
  if (!room?.demo || mode !== 'master') return;
  if (kind === 'lobby') {
    room.state = 'lobby';
    room.position = -1;
    save('home');
    return;
  }
  if (!room.stages.length) room.stages = buildStages(room);
  const position = room.stages.findIndex(stage => stage.kind === kind);
  if (position < 0) return;
  if (kind === 'gifts') {
    room.choices = [];
    room.giftTurn = 0;
  }
  go(room, position);
  save('game');
}

function setAnswer(index) {
  const me = currentPlayer();
  const stage = room.stages[room.position];
  if (!eligible(room, stage, me) || room.state !== 'open' || (room.deadline && room.deadline <= Date.now()) || Object.hasOwn(room.answers, me.id)) return;
  const options = stage.kind === 'mafia' ? voteOptions(room, me.id) : stage.options;
  if (!Number.isInteger(index) || index < 0 || index >= options.length) return;
  room.answers[me.id] = index;
  save();
  feedback('제출했어요.');
}

function chooseGift(gift, sample = false) {
  const active = rank(room)[room.giftTurn];
  const player = sample && room.demo && mode === 'master' ? active : currentPlayer();
  if (!player || active?.id !== player.id || room.stages[room.position]?.kind !== 'gifts') return;
  if (room.choices.some(choice => choice.gift === gift || choice.player === player.id)) return;
  if (!room.players.some(row => row.id === gift)) return;
  room.choices.push({ player: player.id, gift });
  if (modal.open) modal.close();
  save('game');
  feedback('선물을 골랐어요.');
}

async function copyLink(url) {
  try {
    await navigator.clipboard.writeText(url);
    feedback('초대 링크를 복사했어요.');
  } catch {
    show('초대 링크 복사', `<label class="field">이 주소를 복사해 주세요<input id="copy-url" readonly value="${esc(url)}"></label>`);
    document.querySelector('#copy-url').select();
  }
}

document.addEventListener('click', (event) => {
  const control = event.target.closest('[data-action]');
  if (!control) return;
  const { action, index, kind, id: selectedId, url } = control.dataset;
  const me = currentPlayer();
  switch (action) {
    case 'create':
      show('새 방 만들기', '<form class="stack" data-form="create"><label class="field">방 이름<input name="name" required maxlength="32" placeholder="예. 우리들의 연말 파티"></label><button class="button primary full">방 만들기</button></form>');
      break;
    case 'sample':
      location.assign(roomUrl(makeRoom('우리들의 연말 파티', true), 'master'));
      break;
    case 'close': modal.close(); break;
    case 'tab':
      tab = control.dataset.tab;
      render();
      app.querySelector('[aria-selected="true"]')?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
      break;
    case 'rules': show('파티 진행 설명', ruleBody()); break;
    case 'share': if (mode === 'master') shareDialog(); break;
    case 'copy': copyLink(url); break;
    case 'join':
      show('나도 참가하기', '<form class="stack" data-form="join"><label class="field">닉네임<input name="name" required maxlength="18" placeholder="닉네임 또는 실명"></label><button class="button primary full">입장하기</button></form>');
      break;
    case 'profile': if (me && room.position < 0) show('내 입장 정보', profileBody(me)); break;
    case 'ornament':
      if (me && !room.ornaments.some(ornament => ornament.player === me.id)) ornamentDialog();
      break;
    case 'pick-ornament':
      ornamentIndex = Number(index);
      modal.querySelectorAll('.ornament-choice').forEach(choice => {
        choice.setAttribute('aria-pressed', String(choice === control));
      });
      break;
    case 'ornament-detail': ornamentDetail(selectedId); break;
    case 'my-ornament': if (me) ornamentDetail(me.id); break;
    case 'next': nextStage(); break;
    case 'jump': jump(kind); break;
    case 'answer': setAnswer(Number(index)); break;
    case 'gift': {
      const gift = room.players.find(player => player.id === selectedId);
      if (gift) show('이 선물을 고를까요?', `<div class="rule-item"><h3>${esc(gift.gift)}</h3><p>${esc(gift.pitch)}</p></div>${button('선물 확정', 'confirm-gift', 'primary full', 'data-id="' + esc(selectedId) + '"')}`);
      break;
    }
    case 'confirm-gift': chooseGift(selectedId); break;
    case 'sample-gift': {
      const gift = room.players.find(player => !room.choices.some(choice => choice.gift === player.id));
      if (gift) chooseGift(gift.id, true);
      break;
    }
  }
});

document.addEventListener('change', event => {
  if (event.target.id === 'demo-jump' && event.target.value) jump(event.target.value);
  if (event.target.name === 'no-partner') {
    const field = event.target.form.elements.partner;
    const share = event.target.form.elements['public-partner'];
    field.disabled = event.target.checked;
    share.disabled = event.target.checked;
  }
});

document.addEventListener('submit', (event) => {
  const form = event.target;
  if (!form.dataset.form) return;
  event.preventDefault();
  const data = new FormData(form);
  const value = (key) => String(data.get(key) || '').trim();
  const me = currentPlayer();
  switch (form.dataset.form) {
    case 'create': {
      if (!value('name')) return feedback('방 이름을 입력해 주세요.');
      const created = makeRoom(value('name'));
      location.assign(roomUrl(created, 'master'));
      return;
    }
    case 'join': {
      if (!value('name') || !room || room.position >= 0) return feedback('입장할 수 없어요.');
      const regularCount = room.players.filter(player => !player.newbie).length;
      if (isNewbie ? room.players.some(player => player.newbie) : regularCount >= 7) return feedback('이미 해당 자리가 찼어요.');
      if (room.players.some(player => player.name === value('name'))) return feedback('이미 사용 중인 닉네임이에요.');
      const player = person(value('name'), isNewbie);
      room.players.push(player);
      write('seat:' + room.id, player.id);
      if (modal.open) modal.close();
      save('home');
      show('내 입장 정보', profileBody(player));
      return;
    }
    case 'profile':
      if (!me || room.position >= 0) return;
      if (!['gift', 'pitch', 'truth-0', 'truth-1', 'truth-2'].every(key => value(key))) return feedback('빈칸을 채워 주세요.');
      me.gift = value('gift');
      me.pitch = value('pitch');
      me.survey = surveys.slice(0, me.newbie ? 7 : 5).map((_, index) => Number(value('survey-' + index)));
      me.truths = [0, 1, 2].map(index => value('truth-' + index));
      me.lie = Number(value('lie'));
      break;
    case 'ornament':
      if (!me || room.ornaments.some(item => item.player === me.id)) return;
      if (ornamentIndex < 0) return feedback('오너먼트를 먼저 골라 주세요.');
      if (!value('wish') || (!value('partner') && !data.has('no-partner'))) return feedback('소망과 바라는 점을 입력해 주세요.');
      room.ornaments.push({
        player: me.id, index: ornamentIndex, wish: value('wish'), partner: value('partner'),
        publicWish: data.has('public-wish'), publicPartner: data.has('public-partner'),
      });
      break;
    default: return;
  }
  if (modal.open) modal.close();
  save();
  feedback(form.dataset.form === 'ornament' ? '트리에 오너먼트를 걸었어요.' : '입장 정보를 저장했어요.');
});

window.addEventListener('storage', (event) => {
  if (!id || event.key !== 'year-end-party:room:' + id) return;
  const updated = loadRoom(id);
  if (!updated) return;
  if (updated.position !== room?.position || updated.state !== room?.state) {
    if (updated.position >= 0) tab = 'game';
  }
  room = updated;
  render();
});

setInterval(() => {
  const clock = document.querySelector('[data-clock]');
  if (!clock) return;
  const seconds = Math.max(0, Math.ceil((Number(clock.dataset.clock) - Date.now()) / 1000));
  if (clock.textContent !== seconds + '초') {
    if (seconds === 0) render();
    else clock.textContent = seconds + '초';
  }
}, 150);

render();
