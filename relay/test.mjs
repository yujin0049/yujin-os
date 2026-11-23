import assert from 'node:assert/strict';
import relay, { looksPersonal } from './index.mjs';

const kv = new Map();
const env = {
  RELAY: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); }, delete: async (k) => { kv.delete(k); } },
  TELEGRAM_TOKEN: 't', TELEGRAM_WEBHOOK_SECRET: 'w', XAI_API_KEY: 'x', RELAY_SECRET: 's', ALLOWED_CHAT_ID: '42', GROK_MODEL: 'grok-test',
};
const sent = [], asked = [];
const fakeFetch = async (url, init) => {
  const body = JSON.parse(init.body);
  if (url.includes('api.telegram.org')) { sent.push(body); return new Response('{}', { status: 200 }); }
  asked.push(body);
  return new Response(JSON.stringify({ choices: [{ message: { content: '검토: 순서 맞음' } }] }), { status: 200 });
};
const call = (method, path, { body, headers = {} } = {}) =>
  relay.fetch(new Request('https://r.example' + path, { method, headers, body: body == null ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }), env, {}, { fetch: fakeFetch });
const tg = (chatId, text, secret = 'w') => call('POST', '/telegram', { headers: { 'x-telegram-bot-api-secret-token': secret }, body: { message: { chat: { id: chatId }, text } } });

assert.equal(looksPersonal('010-1234-5678'), true);
assert.equal(looksPersonal('900101-1234567'), true);
assert.equal(looksPersonal('학번 2026123'), true);
assert.equal(looksPersonal('11월분 95시간 3,780,000원 K261120-1'), false);

assert.equal((await call('PUT', '/context', { headers: { 'x-relay-secret': 's' }, body: '배경: 원본 DB 하나' })).status, 200);
assert.equal((await tg(42, '플랜 순서 검토해 줘')).status, 200);
assert.equal(sent.at(-1).text, '검토: 순서 맞음');
assert.match(asked.at(-1).messages[0].content, /배경: 원본 DB 하나/);
assert.equal(asked.at(-1).model, 'grok-test');

const before = asked.length;
await tg(7, '남의 방');
await tg(42, '연락처 010-1234-5678 알려줘');
assert.equal(asked.length, before, '남의 방·개인정보는 Grok에 가지 않음');
assert.match(sent.at(-1).text, /Grok에 보내지 않았습니다/);
assert.equal((await tg(42, 'x', 'wrong')).status, 403);

assert.equal((await call('POST', '/notify', { body: { text: '알림' } })).status, 403);
const nr = await call('POST', '/notify', { headers: { 'x-relay-secret': 's', 'content-type': 'application/json' }, body: { text: '회사컴: 환불 처리 확인 끝', from: '회사컴' } });
assert.equal(nr.status, 200);
assert.equal(sent.at(-1).chat_id, '42');

const log = await (await call('GET', '/log?since=0', { headers: { 'x-relay-secret': 's' } })).json();
assert.deepEqual(log.items.map((x) => x.from), ['유진님', 'Grok', '회사컴']);
const later = await (await call('GET', '/log?since=2', { headers: { 'x-relay-secret': 's' } })).json();
assert.equal(later.items.length, 1);

await tg(42, '두 번째 질문');
assert.ok(asked.at(-1).messages.some((m) => m.role === 'assistant' && m.content === '검토: 순서 맞음'), '앞 대화가 Grok에 이어짐');
console.log('PASS relay/test.mjs');
