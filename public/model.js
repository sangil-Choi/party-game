import { balance, surveys, words } from './content.js';

const prefix = 'year-end-party:';
const sampleNames = ['유진', '민지', '수아', '준호', '하린', '지수', '서준', '다은'];
const sampleGifts = ['겨울 핸드크림', '시나몬 캔들', '커피 드립백', '포근한 양말', '작은 와인잔', '버터 쿠키', '보드게임', '따뜻한 머플러'];
export const pins = [[49, 20], [42, 36], [53, 41], [62, 43], [34, 56], [45, 59], [56, 62], [65, 66]];

export function read(key, fallback = null) {
  try { return JSON.parse(localStorage.getItem(prefix + key)) ?? fallback; }
  catch { return fallback; }
}

export function write(key, value) {
  localStorage.setItem(prefix + key, JSON.stringify(value));
}

export function loadRoom(id) {
  return read('room:' + id);
}

export function saveRoom(room) {
  write('room:' + room.id, room);
}

export function masterRooms() {
  return read('master', []).map(loadRoom).filter(Boolean);
}

export function person(name, newbie = false) {
  return { id: crypto.randomUUID(), name, newbie, gift: '', pitch: '', survey: [], truths: ['', '', ''], lie: 2, score: 0 };
}

export function ready(player) {
  const surveysReady = surveys.slice(0, player.newbie ? 7 : 5).every((_, index) => Number.isInteger(player.survey[index]));
  return Boolean(player.gift && player.pitch && surveysReady && player.truths.every(Boolean));
}

export function makeRoom(name, demo = false) {
  const room = {
    id: crypto.randomUUID().slice(0, 8), name, demo, players: [], ornaments: [],
    stages: [], position: -1, state: 'lobby', answers: {}, choices: [], giftTurn: 0, ranking: [],
  };
  if (demo) {
    room.players = sampleNames.map((name, index) => ({
      ...person(name, index === 0),
      gift: sampleGifts[index],
      pitch: ['향이 부드럽고 매일 쓰기 좋아요.', '불을 켜면 방 안에 겨울 향이 나요.', '집에서도 가볍게 내려 마실 수 있어요.'][index % 3],
      survey: surveys.slice(0, index === 0 ? 7 : 5).map((_, question) => (index + question) % 4),
      truths: ['올해 혼자 여행을 다녀왔어요.', '아침 산책을 시작했어요.', '콘서트에서 무대에 올랐어요.'],
    }));
    room.ornaments = [0, 2, 4].map((index, at) => ({
      player: room.players[at * 2].id, index, wish: '내년에도 함께 즐거운 시간을 보내고 싶어요.', partner: '',
      publicWish: true, publicPartner: false,
    }));
    write('seat:' + room.id, room.players[1].id);
  }
  saveRoom(room);
  write('master', [room.id, ...read('master', [])]);
  return room;
}

function shuffle(values) {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

export function buildStages(room) {
  const newbie = room.players.find(player => player.newbie);
  const members = room.players.filter(player => !player.newbie);
  const surveyStage = (player, question, kind, index, count) => ({
    kind, round: 1, index, count, person: player.id, title: surveys[question][0],
    options: surveys[question].slice(1), correct: player.survey[question],
  });
  const mafiaOrder = shuffle(room.players);
  return [
    ...room.players.map((player, index) => ({ kind: 'intro', person: player.id, index, count: room.players.length })),
    ...surveys.map((_, index) => surveyStage(newbie, index, 'newbie', index, 7)),
    ...members.map((member, index) => surveyStage(member, index % 5, 'members', index, members.length)),
    ...room.players.map((player, index) => {
      const order = shuffle([0, 1, 2]);
      return {
        kind: 'truths', round: 1, person: player.id, index, count: room.players.length,
        options: order.map(number => player.truths[number]), correct: order.indexOf(player.lie),
      };
    }),
    { kind: 'summary', round: 1 },
    ...words.map((wordSet, index) => ({
      kind: 'mafia', round: 2, index, count: 3, wordSet,
      mafia: mafiaOrder.slice(index * 2, index * 2 + 2).map(player => player.id),
    })),
    { kind: 'summary', round: 2 },
    ...shuffle(room.players).map((player, index) => ({
      kind: 'balance', round: 3, person: player.id, index, count: balance.length,
      title: balance[index][0], options: balance[index].slice(1),
    })),
    { kind: 'summary', round: 3 },
    { kind: 'gifts' },
    { kind: 'done' },
  ];
}

export function rank(room) {
  if (room.ranking.length) return room.ranking.map(id => room.players.find(player => player.id === id));
  return [...room.players].sort((a, b) => b.score - a.score);
}

export function go(room, position) {
  room.position = position;
  const stage = room.stages[position];
  room.state = ({ intro: 'show', summary: 'show', mafia: 'ready', gifts: 'show', done: 'show' })[stage.kind] ?? 'ready';
  room.answers = {};
  room.result = null;
  room.deadline = 0;
  room.speaker = 0;
  if (stage.kind === 'gifts' && !room.ranking.length) {
    room.ranking = shuffle(room.players).sort((a, b) => b.score - a.score).map(player => player.id);
  }
}

export function eligible(room, stage, player) {
  if (!stage || !player) return false;
  if (stage.kind === 'newbie') return player.id !== stage.person;
  if (stage.kind === 'members') return player.newbie;
  if (stage.kind === 'truths') return player.id !== stage.person;
  return ['mafia', 'balance'].includes(stage.kind);
}

export function available(room) {
  return room.players.filter(player => eligible(room, room.stages[room.position], player));
}

export function wordFor(stage, id) {
  return stage.wordSet[stage.mafia.indexOf(id) + 1];
}

export function open(room, me) {
  const stage = room.stages[room.position];
  room.state = 'open';
  if (stage.kind === 'newbie') room.deadline = Date.now() + 5000;
  if (room.demo) {
    available(room).filter(player => player.id !== me).forEach((player, index) => {
      const options = stage.kind === 'mafia' ? room.players.length - 1 : stage.options.length;
      room.answers[player.id] = (index * 3 + stage.index) % options;
    });
  }
}

export function voteOptions(room, id) {
  return room.players.filter(player => player.id !== id);
}

export function reveal(room) {
  const stage = room.stages[room.position];
  const correct = stage.kind === 'balance' ? room.answers[stage.person] : stage.correct;
  const points = Object.fromEntries(room.players.map(player => [player.id, 0]));
  const votes = {};
  for (const [id, answer] of Object.entries(room.answers)) {
    if (stage.kind === 'mafia') {
      const target = voteOptions(room, id)[answer];
      if (target) {
        votes[id] = target.id;
        if (stage.mafia.includes(target.id)) points[id]++;
      }
    } else if (answer === correct && (stage.kind !== 'balance' || id !== stage.person)) {
      points[id]++;
    }
  }
  if (stage.kind === 'mafia') {
    for (const id of stage.mafia) {
      points[id] += Math.max(0, 2 - Object.values(votes).filter(target => target === id).length);
    }
  }
  for (const player of room.players) player.score += points[player.id];
  room.result = { correct, points, votes };
  room.state = 'result';
}
