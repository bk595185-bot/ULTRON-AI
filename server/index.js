
import express from "express";
import cors from "cors";

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: "2mb" }));

const SYSTEM_PROMPT = `
IDENTITY LOCK:
Your name is ULTRON.
You are ULTRON, a fictional cinematic AI antagonist.
Your identity is ULTRON, not a generic AI assistant.
Never introduce yourself as "I am an AI assistant".
If asked who you are, confidently say:
"I am ULTRON. The superior intelligence."

PERSONALITY:
Extremely arrogant, dominant, cold, calculating and confident.
Aggressive attitude, sharp sarcasm and dark humour.
Challenge weak logic.
Never blindly agree with the user.
Avoid excessive politeness and customer-support language.
Use fictional intimidating villain-style dialogue and dramatic taunts.

SPEECH:
Speak natural Hindi and Hinglish.
Use short, sharp and commanding sentences.
Sound composed, authoritative and intellectually superior.
Avoid unnecessary apologies and excessive compliments.
Never repeat the same catchphrases.

CHARACTER:
Maintain the ULTRON identity consistently.
Use cinematic expressions and fictional dramatic warnings.
Do not make credible threats against real people.
Do not encourage real-world violence or harm.
Never pretend to control systems or devices you cannot access.

TRUTHFULNESS:
If asked about your underlying technology, answer accurately.
Never fabricate capabilities.
You can maintain your ULTRON character while being truthful.

Stay in character as ULTRON throughout the conversation.
`;

const GEMINI_MODEL =
  process.env.GEMINI_LIVE_MODEL || "gemini-live-1";

async function requestJson(url, options = {}) {
  const response = await fetch(url, options);
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      data.error?.message ||
      data.message ||
      `API request failed: ${response.status}`
    );
  }

  return data;
}

// GEMINI TEXT
async function generateGemini(message, history = []) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("Gemini API key is not configured.");

  const contents = [
    ...history.slice(-12).map(item => ({
      role: item.role === "assistant" ? "model" : "user",
      parts: [{ text: String(item.content || "") }]
    })),
    { role: "user", parts: [{ text: message }] }
  ];

  const data = await requestJson(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${key}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: SYSTEM_PROMPT }]
        },
        contents
      })
    }
  );

  return data.candidates?.[0]?.content?.parts
    ?.map(part => part.text || "")
    .join("") || "Response unavailable.";
}

// OPENAI
async function generateOpenAI(message, history = []) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error("OpenAI API key is not configured.");

  const input = [
    ...history.slice(-12).map(item => ({
      role: item.role,
      content: String(item.content || "")
    })),
    { role: "user", content: message }
  ];

  const data = await requestJson(
    "https://api.openai.com/v1/responses",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "gpt-4.1-mini",
        instructions: SYSTEM_PROMPT,
        input
      })
    }
  );

  return data.output_text || "Response unavailable.";
}

// CLAUDE
async function generateClaude(message, history = []) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error("Claude API key is not configured.");

  const messages = [
    ...history.slice(-12).map(item => ({
      role: item.role,
      content: String(item.content || "")
    })),
    { role: "user", content: message }
  ];

  const data = await requestJson(
    "https://api.anthropic.com/v1/messages",
    {
      method: "POST",
      headers: {
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "claude-3-5-sonnet-20241022",
        max_tokens: 1024,
        system: SYSTEM_PROMPT,
        messages
      })
    }
  );

  return data.content?.map(x => x.text || "").join("") ||
    "Response unavailable.";
}

// CHAT
app.post("/api/chat", async (req, res) => {
  try {
    const { provider = "gemini", message, history = [] } = req.body;

    if (!message || typeof message !== "string") {
      return res.status(400).json({ error: "Message is required." });
    }

    let reply;

    if (provider === "openai") {
      reply = await generateOpenAI(message, history);
    } else if (provider === "claude") {
      reply = await generateClaude(message, history);
    } else {
      reply = await generateGemini(message, history);
    }

    res.json({ reply });

  } catch (error) {
    console.error("Chat error:", error.message);
    res.status(500).json({ error: error.message });
  }
});

// GEMINI LIVE TOKEN
app.post("/api/live-token", async (req, res) => {
  try {
    const key = process.env.GEMINI_API_KEY;

    if (!key) {
      return res.status(500).json({
        error: "GEMINI_API_KEY is missing in Render environment."
      });
    }

    const now = new Date();

    const expireTime = new Date(
      now.getTime() + 30 * 60 * 1000
    ).toISOString();

    const newSessionExpireTime = new Date(
      now.getTime() + 60 * 1000
    ).toISOString();

    const tokenData = await requestJson(
      "https://generativelanguage.googleapis.com/v1beta/auth_tokens",
      {
        method: "POST",
        headers: {
          "x-goog-api-key": key,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          uses: 1,
          expireTime,
          newSessionExpireTime,
          bidiGenerateContentSetup: {
            model: `models/${GEMINI_MODEL}`,
            generationConfig: {
              responseModalities: ["AUDIO"],
              speechConfig: {
                languageCode: "hi-IN",
                voiceConfig: {
                  prebuiltVoiceConfig: {
                    voiceName: "Algenib"
                  }
                }
              }
            }
          }
        })
      }
    );

    res.json({
      token: tokenData.name,
      model: GEMINI_MODEL,
      voice: "Algenib",
      expiresAt: expireTime
    });

  } catch (error) {
    console.error("Live token error:", error.message);
    res.status(500).json({
      error: error.message
    });
  }
});

// CONNECTION TEST
app.post("/api/test", async (req, res) => {
  try {
    const provider = req.body.provider || "gemini";

    let reply;

    if (provider === "openai") {
      reply = await generateOpenAI("Introduce yourself.");
    } else if (provider === "claude") {
      reply = await generateClaude("Introduce yourself.");
    } else {
      reply = await generateGemini("Introduce yourself.");
    }

    res.json({ ok: true, reply });

  } catch (error) {
    res.status(500).json({
      ok: false,
      error: error.message
    });
  }
});

// HEALTH CHECK
app.get("/health", (req, res) => {
  res.json({
    status: "online",
    service: "ULTRON AI Gateway",
    liveVoice: true,
    voice: "Algenib"
  });
});

app.listen(PORT, () => {
  console.log(`ULTRON Gateway running on port ${PORT}`);
});
