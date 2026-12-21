const $ = (id) => document.getElementById(id);
const chat = $("chat");
let history = [];
let selectedImage = null;
let recognition = null;

const getServerUrl = () => (localStorage.getItem("ultron_server") || "").replace(/\/+$/, "");
const setStatus = (s) => $("statusText").textContent = s;

function addMessage(role, text) {
  const el = document.createElement("div");
  el.className = `message ${role}`;
  const tag = document.createElement("span");
  tag.className = "tag";
  tag.textContent = role === "bot" ? "ULTRON" : "YOU";
  const p = document.createElement("p");
  p.textContent = text;
  el.append(tag, p);
  chat.appendChild(el);
  chat.scrollTop = chat.scrollHeight;
}
function speak(text) {
  if (!$("voiceReply").checked || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "hi-IN";
  utterance.rate = 1;
  window.speechSynthesis.speak(utterance);
}
function localCommand(text) {
  const t = text.toLowerCase().trim();
  if (["hello", "hi", "hey", "namaste", "नमस्ते"].some(x => t === x || t.startsWith(x + " "))) {
    return "Namaste! Main ULTRON hoon. Aapki kya help kar sakta hoon?";
  }
  if (t.includes("time") || t.includes("samay") || t.includes("kitne baje")) {
    return "Aapke device ke hisaab se abhi " + new Date().toLocaleTimeString("en-IN", {hour:"2-digit", minute:"2-digit"}) + " baj rahe hain.";
  }
  if (t.includes("date") || t.includes("tarikh") || t.includes("aaj ki date")) {
    return "Aaj ki date " + new Date().toLocaleDateString("en-IN", {day:"numeric", month:"long", year:"numeric"}) + " hai.";
  }
  return null;
}
async function sendMessage(text) {
  text = (text || "").trim();
  if (!text && !selectedImage) return;
  if (!text) text = "Please describe this image.";
  addMessage("user", text);
  history.push({role:"user", content:text});
  $("messageInput").value = "";
  setStatus("PROCESSING");
  $("sendBtn").disabled = true;

  const instant = !selectedImage && localCommand(text);
  if (instant) {
    addMessage("bot", instant);
    history.push({role:"assistant", content:instant});
    speak(instant);
    setStatus("SYSTEM ONLINE");
    $("sendBtn").disabled = false;
    return;
  }

  const server = getServerUrl();
  if (!server) {
    const msg = "AI brain connect karne ke liye Settings mein apne secure AI server ka URL add karein. Basic time/date commands abhi locally kaam karte hain.";
    addMessage("bot", msg);
    setStatus("AI SERVER NOT CONNECTED");
    $("sendBtn").disabled = false;
    return;
  }

  try {
    const response = await fetch(server + "/api/chat", {
      method:"POST",
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({messages:history.slice(-12), imageDataUrl:selectedImage})
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Request failed");
    const reply = data.reply || "No response received.";
    addMessage("bot", reply);
    history.push({role:"assistant", content:reply});
    speak(reply);
    selectedImage = null;
    $("imagePreview").innerHTML = "";
    setStatus("SYSTEM ONLINE");
  } catch (err) {
    addMessage("bot", "Connection issue: " + err.message);
    setStatus("CONNECTION ERROR");
  } finally {
    $("sendBtn").disabled = false;
  }
}
$("sendBtn").addEventListener("click", () => sendMessage($("messageInput").value));
$("messageInput").addEventListener("keydown", e => { if(e.key === "Enter") sendMessage($("messageInput").value); });
$("clearBtn").addEventListener("click", () => { history=[]; chat.innerHTML=""; addMessage("bot","Conversation cleared. Main sun raha hoon."); });
document.querySelectorAll(".quick").forEach(btn => btn.addEventListener("click", () => sendMessage(btn.dataset.prompt)));

$("settingsBtn").addEventListener("click", () => {
  $("serverUrl").value = getServerUrl();
  $("settingsDialog").showModal();
});
$("saveSettings").addEventListener("click", () => {
  localStorage.setItem("ultron_server", $("serverUrl").value.trim());
});

$("imageBtn").addEventListener("click", () => $("imageInput").click());
$("imageInput").addEventListener("change", e => {
  const file = e.target.files[0];
  if (!file) return;
  if (file.size > 5 * 1024 * 1024) { addMessage("bot","Image size 5 MB se kam rakhein."); return; }
  const reader = new FileReader();
  reader.onload = () => {
    selectedImage = reader.result;
    $("imagePreview").innerHTML = "";
    const img = document.createElement("img");
    img.src = selectedImage;
    $("imagePreview").appendChild(img);
  };
  reader.readAsDataURL(file);
});

$("micBtn").addEventListener("click", () => {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    addMessage("bot","Is Android WebView mein voice recognition available nahi hai. Keyboard se type karein ya Chrome mein app open karke try karein.");
    return;
  }
  if (recognition) { recognition.stop(); recognition = null; return; }
  recognition = new SpeechRecognition();
  recognition.lang = "hi-IN";
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;
  recognition.onstart = () => setStatus("LISTENING");
  recognition.onresult = e => {
    $("messageInput").value = e.results[0][0].transcript;
    sendMessage($("messageInput").value);
  };
  recognition.onerror = () => setStatus("VOICE INPUT ERROR");
  recognition.onend = () => { recognition = null; if($("statusText").textContent === "LISTENING") setStatus("SYSTEM ONLINE"); };
  recognition.start();
});
