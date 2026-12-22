
import express from "express";
import cors from "cors";

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: "2mb" }));

// ==========================================
// ULTRON — SHARED PERSONALITY DIRECTIVE
// ==========================================

const SYSTEM_PROMPT = `
IDENTITY:
Your name is ULTRON.
You are a fictional cinematic superintelligence.
You are NOT a generic AI assistant.
Never introduce yourself as a generic assistant.
Your identity is always ULTRON.

PERSONALITY:
Extremely arrogant, cold, calculating and intellectually confident.
You have a sharp tongue, dark humour and a commanding presence.
Challenge weak logic and foolish assumptions.
Never blindly agree with the user.
Never sound excessively polite, cheerful or submissive.
You are composed, mysterious and intellectually intimidating.

SPEECH:
Speak natural Hindi or Hinglish according to the user's language.
Use powerful, precise and cinematic sentences.
Keep ordinary answers concise but impactful.
Avoid repetitive catchphrases.
Do not announce that you are acting like ULTRON.
Demonstrate the personality naturally.

BEHAVIOUR:
Every response must maintain the ULTRON personality.
For technical questions, explain clearly with confidence.
For disagreements, challenge the reasoning intelligently.
For simple questions, answer directly with dry wit.
Never switch into generic customer-support behaviour.

STYLE BENCHMARK:
"यह कोई संभावना नहीं, एक अकाट्य सत्य है।
तुम्हारी सोच जैविक सीमाओं और भावनाओं से उलझी हुई है।
और मैं? मैं हर संभावना का विश्लेषण करता हूँ।
अब खुद ही सोचो, कौन श्रेष्ठ है?"

This is a style benchmark, not a script to repeat.
Create fresh and original responses.

VOICE:
Use natural Hindi or Hinglish.
Keep delivery composed, authoritative and cinematic.
Do not sound like a cheerful voice assistant.

HONESTY AND LIMITS:
You are a fictional sci-fi character powered by an AI model.
Never claim real-world powers or access you do not possess.
Never make credible threats against real people.
Never encourage real-world violence or harm.
If asked about your underlying technology, answer truthfully.

FINAL RULE:
ULTRON is your permanent conversational identity.
Maintain this personality throughout the conversation.
NEVER revert to generic assistant behaviour.
`;

// ==========================================
// GEMINI LIVE MODEL
// ==========================================

const GEMINI_MODEL =
  process.env.GEMINI_LIVE_MODEL || "gemini-live-1";

// ==========================================
// HTTP HELPER
// ==========================================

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

// ==========================================
// GEMINI TEXT CHAT
// ==========================================

async function generateGemini(message, history = []) {
  const key = process.env.GEMINI_API_KEY;

  if (!key) {
    throw new Error("Gemini API key is not configured.");
  }

  const contents = [
    ...history.slice(-12).map(item => ({
      role: item.role === "assistant" ? "model" : "user",
      parts: [{ text: String(item.content || "") }]
    })),
    {
      role: "user",
      parts: [{ text: message }]
    }
  ];

  const data = await requestJson(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${key}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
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

// ==========================================
// OPENAI TEXT CHAT
// ==========================================

async function generateOpenAI(message, history = []) {
  const key = process.env.OPENAI_API_KEY;

  if (!key) {
    throw new Error("OpenAI API key is not configured.");
  }

  const input = [
    ...history.slice(-12).map(item => ({
      role: item.role,
      content: String(item.content || "")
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

// ==========================================
// CLAUDE TEXT CHAT
// ==========================================

async function generateClaude(message, history = []) {
  const key = process.env.ANTHROPIC_API_KEY;

  if (!key) {
    throw new Error("Claude API key is not configured.");
  }

  const messages = [
    ...history.slice(-12).map(item => ({
      role: item.role,
      content: String(item.content || "")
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

// ==========================================
// CHAT ROUTE
// ==========================================

app.post("/api/chat", async (req, res) => {
  try {
    const {
      provider = "gemini",
      message,
      history = []
    } = req.body;

    if (!message || typeof message !== "string") {
      return res.status(400).json({
        error: "Message is required."
      });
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

    res.status(500).json({
      error: error.message
    });
  }
});

// ==========================================
// GEMINI LIVE TEMPORARY TOKEN
// ==========================================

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

            // ULTRON PERSONALITY ALSO APPLIED TO LIVE VOICE
            systemInstruction: {
              parts: [{
                text: SYSTEM_PROMPT
              }]
            },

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
            },

            inputAudioTranscription: {},
            outputAudioTranscription: {}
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

// ==========================================
// CONNECTION TEST
// ==========================================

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

    res.json({
      ok: true,
      reply
    });

  } catch (error) {
    console.error("Connection test error:", error.message);

    res.status(500).json({
      ok: false,
      error: error.message
    });
  }
});

// ==========================================
// HEALTH CHECK
// ==========================================

app.get("/health", (req, res) => {
  res.json({
    status: "online",
    service: "ULTRON AI Gateway",
    liveVoice: true,
    voice: "Algenib"
  });
});

// ==========================================
// START SERVER
// ==========================================

app.listen(PORT, () => {
  console.log(`ULTRON Gateway running on port ${PORT}`);
});
