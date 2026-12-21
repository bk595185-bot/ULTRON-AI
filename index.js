const express = require("express");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: "12mb" }));
app.use(express.static(path.join(__dirname, "..", "www")));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, assistant: "ULTRON" });
});

app.post("/api/chat", async (req, res) => {
  try {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      return res.status(503).json({
        error: "AI server is not configured. Add OPENAI_API_KEY to the server environment."
      });
    }

    const { messages = [], imageDataUrl } = req.body || {};
    const recent = Array.isArray(messages) ? messages.slice(-12) : [];
    const input = recent.map((m) => ({
      role: m.role === "assistant" ? "assistant" : "user",
      content: [{ type: "input_text", text: String(m.content || "").slice(0, 6000) }]
    }));

    if (imageDataUrl && input.length) {
      const last = input[input.length - 1];
      last.content.push({ type: "input_image", image_url: imageDataUrl });
    }

    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "gpt-4.1-mini",
        instructions: [
          "You are ULTRON, a helpful personal AI assistant inspired by a futuristic sci-fi interface.",
          "Speak naturally in Hindi + English (Hinglish), matching the user's language.",
          "Be calm, concise, respectful, and transparent about limitations.",
          "Never claim to have performed a phone action unless the app confirms it.",
          "For phone actions, explain what the Android app can safely do and request permission when needed.",
          "Do not help with harmful, illegal, or unauthorized actions."
        ].join(" "),
        input
      })
    });

    const data = await response.json();
    if (!response.ok) {
      return res.status(response.status).json({
        error: data.error?.message || "AI provider request failed."
      });
    }

    const text = (data.output || [])
      .flatMap(item => item.content || [])
      .filter(part => part.type === "output_text")
      .map(part => part.text)
      .join("\n");

    res.json({ reply: text || "I couldn't create a reply. Please try again." });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server connection error." });
  }
});

app.listen(PORT, () => {
  console.log(`ULTRON server listening on port ${PORT}`);
});
