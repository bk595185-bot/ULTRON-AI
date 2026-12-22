// ULTRON secure AI gateway. Provider secrets belong in server environment variables only.
require('dotenv').config();
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const app = express();
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: process.env.ALLOWED_ORIGIN ? process.env.ALLOWED_ORIGIN.split(',').map(x=>x.trim()) : true }));
app.use(express.json({ limit: '256kb' }));
app.use(rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false }));
const PORT = Number(process.env.PORT || 8787);
const providerReady = () => ({
  openai: !!process.env.OPENAI_API_KEY,
  gemini: !!process.env.GEMINI_API_KEY,
  anthropic: !!process.env.ANTHROPIC_API_KEY,
  'openai-compatible': !!(process.env.COMPAT_API_KEY && process.env.COMPAT_BASE_URL && process.env.COMPAT_MODEL)
});
app.get('/health', (_req,res) => res.json({ ok:true, service:'ULTRON AI Gateway' }));
app.get('/api/providers', (_req,res) => res.json({ providers: providerReady() }));
async function callProvider({ provider='openai', model, message, history=[] }) {
  if (typeof message !== 'string' || !message.trim()) throw new Error('Message is required.');
  const safeHistory = Array.isArray(history) ? history.filter(x => x && ['user','assistant'].includes(x.role) && typeof x.content === 'string').slice(-12) : [];
  const messages = [{ role:'system', content:'You are ULTRON, a helpful and safe Hindi-English personal AI assistant. Be clear and practical.' }, ...safeHistory, { role:'user', content:message.trim() }];
  let response, data;
  if (provider === 'openai') {
    if (!process.env.OPENAI_API_KEY) throw new Error('OpenAI is not configured on the gateway. Add OPENAI_API_KEY in server environment variables.');
    response = await fetch('https://api.openai.com/v1/chat/completions', { method:'POST', headers:{ Authorization:`Bearer ${process.env.OPENAI_API_KEY}`, 'Content-Type':'application/json' }, body:JSON.stringify({ model:model || process.env.OPENAI_MODEL || 'gpt-4.1-mini', messages }) });
    data = await response.json(); if (!response.ok) throw new Error(data.error?.message || 'OpenAI request failed.');
    return data.choices?.[0]?.message?.content || '';
  }
  if (provider === 'gemini') {
    if (!process.env.GEMINI_API_KEY) throw new Error('Gemini is not configured on the gateway. Add GEMINI_API_KEY in server environment variables.');
    const chosen = model || process.env.GEMINI_MODEL || 'gemini-2.5-flash';
    const system = messages.shift().content;
    response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(chosen)}:generateContent?key=${encodeURIComponent(process.env.GEMINI_API_KEY)}`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ systemInstruction:{parts:[{text:system}]}, contents:messages.map(m=>({role:m.role==='assistant'?'model':'user',parts:[{text:m.content}]})) }) });
    data = await response.json(); if (!response.ok) throw new Error(data.error?.message || 'Gemini request failed.');
    return data.candidates?.[0]?.content?.parts?.map(p=>p.text || '').join('') || '';
  }
  if (provider === 'anthropic') {
    if (!process.env.ANTHROPIC_API_KEY) throw new Error('Claude is not configured on the gateway. Add ANTHROPIC_API_KEY in server environment variables.');
    const system = messages.shift().content;
    response = await fetch('https://api.anthropic.com/v1/messages', { method:'POST', headers:{'x-api-key':process.env.ANTHROPIC_API_KEY,'anthropic-version':'2023-06-01','content-type':'application/json'}, body:JSON.stringify({ model:model || process.env.ANTHROPIC_MODEL || 'claude-3-5-haiku-latest', max_tokens:1200, system, messages }) });
    data = await response.json(); if (!response.ok) throw new Error(data.error?.message || 'Claude request failed.');
    return data.content?.map(p=>p.text || '').join('') || '';
  }
  if (provider === 'openai-compatible') {
    if (!process.env.COMPAT_API_KEY || !process.env.COMPAT_BASE_URL || !process.env.COMPAT_MODEL) throw new Error('Compatible provider needs COMPAT_BASE_URL, COMPAT_API_KEY and COMPAT_MODEL on the gateway.');
    response = await fetch(process.env.COMPAT_BASE_URL.replace(/\/$/,'') + '/chat/completions', { method:'POST', headers:{Authorization:`Bearer ${process.env.COMPAT_API_KEY}`,'Content-Type':'application/json'}, body:JSON.stringify({model:model || process.env.COMPAT_MODEL,messages}) });
    data = await response.json(); if (!response.ok) throw new Error(data.error?.message || 'Compatible provider request failed.');
    return data.choices?.[0]?.message?.content || '';
  }
  throw new Error('Unsupported provider.');
}
app.post('/api/chat', async (req,res) => {
  try { const reply = await callProvider(req.body || {}); if (!reply) return res.status(502).json({error:'Provider returned an empty response.'}); res.json({reply}); }
  catch (e) { res.status(502).json({error:e.message || 'AI provider error.'}); }
});
app.post('/api/test', async (req,res) => {
  try { const reply = await callProvider({provider:req.body?.provider, model:req.body?.model, message:'Reply with exactly: ULTRON CONNECTION OK', history:[]}); res.json({ok:true,reply}); }
  catch (e) { res.status(502).json({ok:false,error:e.message || 'Connection test failed.'}); }
});
app.listen(PORT, '0.0.0.0', () => console.log(`ULTRON AI Gateway listening on ${PORT}`));
