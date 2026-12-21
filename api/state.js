import { randomBytes } from 'node:crypto';
import { load, view, masterOk } from '../lib/game.js';
import { setnx } from '../lib/store.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const q = req.query || {};
    let g = await load();
    if (masterOk(q.m) && !g.nbCode) { await setnx('nb', randomBytes(6).toString('hex')); g = await load(); }
    const me = q.pid && g.players[q.pid]?.tok === q.tok ? q.pid : null;
    res.status(200).json(view(g, { pid: me, master: masterOk(q.m) }));
  } catch (e) {
    res.status(e.status || 500).json({ error: e.status ? e.message : '서버 오류가 났어요' });
    if (!e.status) console.error(e);
  }
}
