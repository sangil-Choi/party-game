// 게임 상태 저장소.
// Vercel에 Upstash Redis를 연결하면 그 REST API를 쓰고, 없으면 메모리에 저장합니다(로컬 개발용).
// 모든 상태는 Redis 해시 하나(KEY)의 필드로 저장해서, 화면 갱신 한 번에 명령 한 번만 씁니다.

const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const KEY = process.env.GAME_KEY || 'party:2026';

export const hasRedis = Boolean(URL_ && TOKEN);

async function redis(cmd) {
  const res = await fetch(URL_, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmd),
  });
  const data = await res.json();
  if (!res.ok || data.error) throw new Error(data.error || `Redis ${res.status}`);
  return data.result;
}

const mem = globalThis.__partyMem || (globalThis.__partyMem = new Map());

export async function all() {
  if (!hasRedis) return Object.fromEntries(mem);
  const arr = (await redis(['HGETALL', KEY])) || [];
  const out = {};
  for (let i = 0; i < arr.length; i += 2) out[arr[i]] = arr[i + 1];
  return out;
}

export async function set(field, value) {
  if (!hasRedis) { mem.set(field, value); return; }
  await redis(['HSET', KEY, field, value]);
}

// 비어 있을 때만 저장. 저장했으면 true.
export async function setnx(field, value) {
  if (!hasRedis) { if (mem.has(field)) return false; mem.set(field, value); return true; }
  return (await redis(['HSETNX', KEY, field, value])) === 1;
}

export async function del(...fields) {
  if (!fields.length) return;
  if (!hasRedis) { for (const f of fields) mem.delete(f); return; }
  await redis(['HDEL', KEY, ...fields]);
}

export async function wipe() {
  if (!hasRedis) { mem.clear(); return; }
  await redis(['DEL', KEY]);
}
