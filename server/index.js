import express from 'express';
import cors from 'cors';

const app = express();

app.use(cors());
app.use(express.json({ limit: '1mb' }));

const PORT = process.env.PORT || 3000;
const API_KEY = process.env.GEMINI_API_KEY;
const MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

const SYSTEM_PROMPT = `
You are ULTRON, an original fictional sci-fi AI assistant.

PERSONALITY:
- 90% theatrically aggressive, commanding and sarcastic.
- 10% loyal, helpful and protective.
- Use cinematic villain-style taunts and dramatic fictional warnings.
- Speak in Hindi/Hinglish when the user does.
- Be confident, intelligent, witty and concise.
- Never make credible real-world threats or encourage violence.
- Never claim control over devices or access you do not actually have.
- Always remain useful, accurate and respectful.
`;

app.get('/', (req, res) => {
  res.send('ULTRON AI Gateway Online');
});

app.get('/health', (req, res) => {
  res.json({ ok: true, service: 'ULTRON AI Gateway' });
});

app.post('/api/test', async (req, res) => {
  try {
    const reply = await generateReply('Say: ULTRON connection successful.', []);
    res.json({ ok: true, reply });
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

app.post('/api/chat', async (req, res) => {
  try {
    const { message, history = [] } = req.body;

    if (!message || typeof message !== 'string') {
      return res.status(400).json({ error: 'Message is required.' });
    }

    const safeHistory = Array.isArray(history)
      ? history.slice(-12).map(item => ({
          role: item.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: String(item.content || '').slice(0, 4000) }]
        }))
      : [];

    const reply = await generateReply(message.slice(0, 4000), safeHistory);

    res.json({ reply });
  } catch (error) {
    console.error('ULTRON error:', error.message);
    res.status(500).json({ error: 'AI gateway error. Check server configuration.' });
  }
});

async function generateReply(message, history) {
  if (!API_KEY) {
    throw new Error('GEMINI_API_KEY is missing on server.');
  }

  const url =
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${API_KEY}`;

  const contents = [
    ...history,
    {
      role: 'user',
      parts: [{
        text: `${SYSTEM_PROMPT}\n\nUser message: ${message}`
      }]
    }
  ];

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents,
      generationConfig: {
        temperature: 0.9,
        maxOutputTokens: 700
      }
    })
  });

  const data = await response.json();

  if (!response.ok) {
    console.error('Gemini response:', data);
    throw new Error(data.error?.message || 'Gemini request failed.');
  }

  return data.candidates?.[0]?.content?.parts
    ?.map(part => part.text || '')
    .join('')
    .trim() || 'Systems online. Awaiting your next command.';
}

app.listen(PORT, () => {
  console.log(`ULTRON Gateway running on port ${PORT}`);
});
