/* yujin-relay: 유진님 텔레그램 ↔ Grok(xAI API) 중계, 기기 알림 받기. Cloudflare Worker라 회사컴·맥북·관제가 꺼져 있어도 돈다.
   POST /telegram        텔레그램 웹훅. 유진님 대화방(ALLOWED_CHAT_ID)만 받는다. 글을 Grok에 묻고 답을 같은 방에 보낸다.
                         개인정보로 보이는 숫자(전화·주민번호·학번)가 있으면 Grok에 보내지 않고 막는다.
   POST /notify          기기 → 유진님 텔레그램 알림. 머리글 x-relay-secret 필요. {text}
   PUT  /context         Grok이 읽는 배경(인수인계서) 바꾸기. x-relay-secret 필요. 본문 = 글
   GET  /log?since=N     기기가 대화 기록을 가져감(노션 옮기기용). x-relay-secret 필요. {items:[{n, at, from, text}], last}
   비밀값: TELEGRAM_TOKEN, TELEGRAM_WEBHOOK_SECRET, XAI_API_KEY, RELAY_SECRET. 변수: ALLOWED_CHAT_ID, GROK_MODEL. KV: RELAY. */

const XAI = 'https://api.x.ai/v1/chat/completions';
const LOG_KEEP = 200, HISTORY = 6, MAX_TEXT = 4000;
const SYSTEM = '너는 유진님 AI 업무 시스템의 검토자다. 아래 배경을 바탕으로 짧게, 결론 먼저 한국어로 답한다. ' +
  '검토할 때는 「무엇 / 왜 / 어떻게 확인하나」 세 줄로 쓴다. 학생·연수생 개인정보는 묻지도 쓰지도 않는다. ' +
  '결재·상신·외부 발송·돈·삭제는 유진님만 한다는 원칙과 부딪히는 제안이면 그렇다고 표시한다.';

export function looksPersonal(text) {
  return /01[016789][-\s.]?\d{3,4}[-\s.]?\d{4}/.test(text)
    || /\d{6}[-\s]?[1-4]\d{6}/.test(text)
    || /(?<!\d)\d{7,8}(?!\d)/.test(text);
}

async function logPush(env, from, text) {
  const n = Number(await env.RELAY.get('log:last') || 0) + 1;
  await env.RELAY.put('log:' + n, JSON.stringify({ n, at: new Date().toISOString(), from, text: text.slice(0, MAX_TEXT) }));
  await env.RELAY.put('log:last', String(n));
  if (n > LOG_KEEP) await env.RELAY.delete('log:' + (n - LOG_KEEP));
  return n;
}

async function recent(env, count) {
  const last = Number(await env.RELAY.get('log:last') || 0);
  const out = [];
  for (let n = Math.max(1, last - count + 1); n <= last; n++) {
    const v = await env.RELAY.get('log:' + n);
    if (v) out.push(JSON.parse(v));
  }
  return out;
}

async function telegram(env, f, chatId, text) {
  const r = await f(`https://api.telegram.org/bot${env.TELEGRAM_TOKEN}/sendMessage`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text: text.slice(0, MAX_TEXT) }),
  });
  return r.ok;
}

async function askGrok(env, f, question) {
  const context = await env.RELAY.get('context') || '(배경 없음)';
  const history = (await recent(env, HISTORY)).filter((x) => x.from === '유진님' || x.from === 'Grok')
    .map((x) => ({ role: x.from === 'Grok' ? 'assistant' : 'user', content: x.text }));
  const r = await f(XAI, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + env.XAI_API_KEY },
    body: JSON.stringify({ model: env.GROK_MODEL, messages: [
      { role: 'system', content: SYSTEM + '\n\n[배경]\n' + context }, ...history, { role: 'user', content: question }] }),
  });
  if (!r.ok) return `Grok이 답하지 못했습니다(상태 ${r.status}). 키나 모델 이름(GROK_MODEL)을 확인하세요.`;
  const j = await r.json();
  return (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content || '').trim() || '(빈 답)';
}

const json = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });

export default {
  async fetch(req, env, ctx, deps = {}) {
    const f = deps.fetch || fetch;
    const url = new URL(req.url);
    const secretOk = req.headers.get('x-relay-secret') === env.RELAY_SECRET && !!env.RELAY_SECRET;

    if (req.method === 'POST' && url.pathname === '/telegram') {
      if (req.headers.get('x-telegram-bot-api-secret-token') !== env.TELEGRAM_WEBHOOK_SECRET) return json(403, { error: '텔레그램 웹훅 비밀값이 다릅니다.' });
      const u = await req.json().catch(() => null);
      const m = u && u.message;
      if (!m || !m.chat || String(m.chat.id) !== String(env.ALLOWED_CHAT_ID) || typeof m.text !== 'string') return json(200, { ignored: true });
      const text = m.text.trim();
      if (looksPersonal(text)) {
        await telegram(env, f, m.chat.id, '전화번호·주민번호·학번처럼 보이는 숫자가 있어 Grok에 보내지 않았습니다. 숫자를 빼고 다시 보내 주세요.');
        return json(200, { blocked: true });
      }
      await logPush(env, '유진님', text);
      const answer = await askGrok(env, f, text);
      await logPush(env, 'Grok', answer);
      await telegram(env, f, m.chat.id, answer);
      return json(200, { ok: true });
    }

    if (!secretOk) return json(403, { error: 'x-relay-secret 머리글이 없거나 다릅니다.' });

    if (req.method === 'POST' && url.pathname === '/notify') {
      const body = await req.json().catch(() => null);
      if (!body || typeof body.text !== 'string' || !body.text.trim()) return json(400, { error: '{"text": "보낼 글"} 모양으로 보내세요.' });
      if (looksPersonal(body.text)) return json(422, { error: '개인정보로 보이는 숫자가 있어 보내지 않았습니다.' });
      const n = await logPush(env, body.from || '기기', body.text);
      return json(200, { ok: await telegram(env, f, env.ALLOWED_CHAT_ID, body.text), n });
    }
    if (req.method === 'PUT' && url.pathname === '/context') {
      const text = await req.text();
      if (!text.trim() || text.length > 60000) return json(400, { error: '배경 글이 비었거나 60,000자를 넘습니다.' });
      if (looksPersonal(text)) return json(422, { error: '개인정보로 보이는 숫자가 있어 저장하지 않았습니다.' });
      await env.RELAY.put('context', text);
      return json(200, { ok: true, chars: text.length });
    }
    if (req.method === 'GET' && url.pathname === '/log') {
      const since = Number(url.searchParams.get('since') || 0);
      const items = (await recent(env, LOG_KEEP)).filter((x) => x.n > since);
      return json(200, { items, last: Number(await env.RELAY.get('log:last') || 0) });
    }
    return json(404, { error: '없는 주소입니다: ' + req.method + ' ' + url.pathname });
  },
};
