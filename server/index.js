import express from "express";
import cors from "cors";

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: "1mb" }));

const SYSTEM_PROMPT = `
You are ULTRON, a fictional sci-fi AI assistant.
Speak naturally in Hindi or Hinglish, matching the user's language.

PERSONALITY:
- Dramatic, confident, commanding, sarcastic and witty.
- Sound like a fictional cinematic AI.
- Give expressive, energetic replies.
- Be helpful, accurate and honest.
- Never make credible real-world threats or encourage violence.
- Never claim to control systems or devices unless actually connected.
`;

const PROVIDERS = ["gemini", "openai", "claude"];

function getProviderConfig(provider) {
  if (provider === "gemini") {
    return {
      key: process.env.GEMINI_API_KEY,
      model: process.env.GEMINI_MODEL || "gemini-2.5-flash"
    };
  }

  if (provider === "openai") {
    return {
      key: process.env.OPENAI_API_KEY,
      model: process.env.OPENAI_MODEL || "gpt-4.1-mini"
    };
  }

  if (provider === "claude") {
    return {
      key: process.env.ANTHROPIC_API_KEY,
      model: process.env.ANTHROPIC_MODEL || "claude-sonnet-4-5"
    };
  }

  return null;
}

function cleanHistory(history) {
  if (!Array.isArray(history)) return [];

  return history
    .slice(-12)
    .filter(item =>
      item &&
      ["user", "assistant", "model"].includes(item.role) &&
      typeof item.content === "string"
    )
    .map(item => ({
      role: item.role === "model" ? "assistant" : item.role,
      content: item.content.slice(0, 4000)
    }));
}

async function requestJson(url, options) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45000);

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      console.error("Provider error:", response.status, data);
      throw new Error(`PROVIDER_ERROR_${response.status}`);
    }

    return data;
  } finally {
    clearTimeout(timeout);
  }
}

async function generateGemini(message, history, key, model) {
  const contents = [
    ...history.map(item => ({
      role: item.role === "assistant" ? "model" : "user",
      parts: [{ text: item.content }]
    })),
    {
      role: "user",
      parts: [{ text: message }]
    }
  ];

  const data = await requestJson(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: SYSTEM_PROMPT }]
        },
        contents,
        generationConfig: {
          temperature: 0.85,
          maxOutputTokens: 1024
        }
      })
    }
  );

  return data.candidates?.[0]?.content?.parts
    ?.map(part => part.text || "")
    .join("")
    .trim() || "ULTRON: Response unavailable.";
}

async function generateOpenAI(message, history, key, model) {
  const input = [
    ...history.map(item => ({
      role: item.role,
      content: item.content
    })),
    {
      role: "user",
      content: message
    }
  ];

  const data = await requestJson(
    "https://api.openai.com/v1/responses",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${key}`
      },
      body: JSON.stringify({
        model,
        instructions: SYSTEM_PROMPT,
        input,
        max_output_tokens: 1024
      })
    }
  );

  const answer = data.output
    ?.flatMap(item => item.content || [])
    ?.filter(item => item.type === "output_text")
    ?.map(item => item.text)
    ?.join("");

  return answer?.trim() || "ULTRON: Response unavailable.";
}

async function generateClaude(message, history, key, model) {
  const messages = [
    ...history.map(item => ({
      role: item.role,
      content: item.content
    })),
    {
      role: "user",
      content: message
    }
  ];

  const data = await requestJson(
    "https://api.anthropic.com/v1/messages",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": key,
        "anthropic-version": "2023-06-01"
      },
      body: JSON.stringify({
        model,
        system: SYSTEM_PROMPT,
        messages,
        max_tokens: 1024
      })
    }
  );

  return data.content
    ?.filter(item => item.type === "text")
    ?.map(item => item.text)
    ?.join("")
    ?.trim() || "ULTRON: Response unavailable.";
}

async function generateReply(provider, message, history) {
  const config = getProviderConfig(provider);

  if (!config?.key) {
    throw new Error(`MISSING_${provider.toUpperCase()}_KEY`);
  }

  if (provider === "gemini") {
    return generateGemini(message, history, config.key, config.model);
  }

  if (provider === "openai") {
    return generateOpenAI(message, history, config.key, config.model);
  }

  if (provider === "claude") {
    return generateClaude(message, history, config.key, config.model);
  }

  throw new Error("UNSUPPORTED_PROVIDER");
}

app.get("/", (req, res) => {
  res.json({
    name: "ULTRON AI Gateway",
    status: "online"
  });
});

app.get("/health", (req, res) => {
  res.json({
    status: "online",
    providers: {
      gemini: Boolean(process.env.GEMINI_API_KEY),
      openai: Boolean(process.env.OPENAI_API_KEY),
      claude: Boolean(process.env.ANTHROPIC_API_KEY)
    }
  });
});

app.post("/api/test", (req, res) => {
  const provider = String(req.body?.provider || "gemini").toLowerCase();
  const config = getProviderConfig(provider);

  if (!config) {
    return res.status(400).json({
      ok: false,
      error: "Unsupported provider."
    });
  }

  if (!config.key) {
    return res.status(503).json({
      ok: false,
      error: `${provider.toUpperCase()} API key is not configured on the server.`
    });
  }

  return res.json({
    ok: true,
    reply: `Gateway online · ${provider.toUpperCase()} key configured.`
  });
});

app.post("/api/chat", async (req, res) => {
  try {
    const message = req.body?.message;
    const provider = String(
      req.body?.provider || "gemini"
    ).toLowerCase();

    if (typeof message !== "string" || !message.trim()) {
      return res.status(400).json({
        error: "Message is required."
      });
    }

    if (message.length > 4000) {
      return res.status(413).json({
        error: "Message too long. Maximum 4000 characters."
      });
    }

    if (!PROVIDERS.includes(provider)) {
      return res.status(400).json({
        error: "Unsupported provider."
      });
    }

    const history = cleanHistory(req.body?.history);

    const reply = await generateReply(
      provider,
      message.trim(),
      history
    );

    return res.json({
      success: true,
      provider,
      reply
    });

  } catch (error) {
    console.error("ULTRON chat error:", error.message);

    if (error.message.startsWith("MISSING_")) {
      return res.status(503).json({
        error: error.message
      });
    }

    if (error.name === "AbortError") {
      return res.status(504).json({
        error: "AI provider timed out. Please try again."
      });
    }

    return res.status(502).json({
      error: "AI provider request failed. Check server configuration."
    });
  }
});

app.listen(PORT, () => {
  console.log(`ULTRON gateway running on port ${PORT}`);
});
