import { act, masterOk } from '../lib/game.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST만 받아요' });
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    res.status(200).json({ ok: true, ...(await act(body, { master: masterOk(body.m) })) });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.status ? e.message : '서버 오류가 났어요' });
    if (!e.status) console.error(e);
  }
}
