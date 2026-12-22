
import './style.css';

const $ = id => document.getElementById(id);

const defaults = {
  provider: 'gemini',
  backend: 'https://ultron-ai-gateway.onrender.com',
  language: 'hi-IN'
};

function readStorage(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback;
  } catch {
    return fallback;
  }
}

let cfg = { ...defaults, ...readStorage('ultron.config', {}) };
let history = readStorage('ultron.history', []);
if (!Array.isArray(history)) history = [];

let busy = false;
let liveSocket = null;
let liveStream = null;
let audioContext = null;
let processor = null;
let micSource = null;
let muteGain = null;
let liveActive = false;
let liveStarting = false;
let playbackTime = 0;
let playingNodes = new Set();
let inputTranscript = '';
let outputTranscript = '';
let voiceFx = null;

function persist() {
  localStorage.setItem('ultron.config', JSON.stringify(cfg));
  localStorage.setItem('ultron.history', JSON.stringify(history.slice(-80)));
}

function status(label, active = false) {
  $('statusText').textContent = label;
  $('coreLabel').textContent = label;
  $('statusDot').classList.toggle('active', active);
}

function add(role, content, save = true) {
  if (!content) return;

  $('chat').querySelector('.welcome')?.remove();

  const el = document.createElement('article');
  el.className = `message ${role}`;

  const tag = document.createElement('small');
  tag.textContent = role === 'user' ? 'OPERATOR' : 'ULTRON';

  const body = document.createElement('div');
  body.textContent = content;

  el.append(tag, body);
  $('chat').append(el);
  $('chat').scrollTop = $('chat').scrollHeight;

  if (save) {
    history.push({ role, content });
    history = history.slice(-80);
    persist();
  }
}

function renderHistory() {
  history.forEach(item => {
    if (
      item &&
      ['user', 'assistant'].includes(item.role) &&
      typeof item.content === 'string'
    ) {
      add(item.role, item.content, false);
    }
  });
}

/* ULTRON CINEMATIC ROBOTIC AUDIO FX */

function createVoiceFx() {
  if (!audioContext) return null;
  if (voiceFx) return voiceFx;

  const input = audioContext.createGain();

  const bass = audioContext.createBiquadFilter();
  bass.type = 'lowshelf';
  bass.frequency.value = 140;
  bass.gain.value = 10;

  const lowMid = audioContext.createBiquadFilter();
  lowMid.type = 'peaking';
  lowMid.frequency.value = 320;
  lowMid.Q.value = 0.9;
  lowMid.gain.value = 3;

  const body = audioContext.createBiquadFilter();
  body.type = 'peaking';
  body.frequency.value = 900;
  body.Q.value = 1.1;
  body.gain.value = -4;

  const metallic = audioContext.createBiquadFilter();
  metallic.type = 'peaking';
  metallic.frequency.value = 2400;
  metallic.Q.value = 1.4;
  metallic.gain.value = 5;

  const presence = audioContext.createBiquadFilter();
  presence.type = 'peaking';
  presence.frequency.value = 4300;
  presence.Q.value = 1.2;
  presence.gain.value = 3;

  const distortion = audioContext.createWaveShaper();
  const curve = new Float32Array(44100);

  for (let i = 0; i < curve.length; i++) {
    const x = (i * 2) / (curve.length - 1) - 1;
    curve[i] = Math.tanh(x * 2.2);
  }

  distortion.curve = curve;
  distortion.oversample = '4x';

  const compressor = audioContext.createDynamicsCompressor();
  compressor.threshold.value = -22;
  compressor.knee.value = 16;
  compressor.ratio.value = 4;
  compressor.attack.value = 0.008;
  compressor.release.value = 0.2;

  const output = audioContext.createGain();
  output.gain.value = 0.82;

  const echo = audioContext.createDelay(0.2);
  echo.delayTime.value = 0.045;

  const echoWet = audioContext.createGain();
  echoWet.gain.value = 0.10;

  const feedback = audioContext.createGain();
  feedback.gain.value = 0.10;

  input.connect(bass);
  bass.connect(lowMid);
  lowMid.connect(body);
  body.connect(metallic);
  metallic.connect(presence);
  presence.connect(distortion);
  distortion.connect(compressor);
  compressor.connect(output);

  output.connect(audioContext.destination);

  output.connect(echo);
  echo.connect(echoWet);
  echoWet.connect(audioContext.destination);

  echo.connect(feedback);
  feedback.connect(echo);

  voiceFx = {
    input,
    bass,
    lowMid,
    body,
    metallic,
    presence,
    distortion,
    compressor,
    output,
    echo,
    echoWet,
    feedback
  };

  return voiceFx;
}

function clearPlayback() {
  for (const node of playingNodes) {
    try {
      node.stop();
    } catch {}
  }

  playingNodes.clear();
  playbackTime = audioContext?.currentTime || 0;

  $('core').classList.remove('speaking');
  $('equalizer').classList.remove('on');
}

function base64ToBytes(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);

  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  return bytes;
}

function playGeminiAudio(base64) {
  if (!audioContext) return;

  const fx = createVoiceFx();
  if (!fx) return;

  const bytes = base64ToBytes(base64);

  const pcm = new Int16Array(
    bytes.buffer,
    bytes.byteOffset,
    Math.floor(bytes.byteLength / 2)
  );

  const samples = new Float32Array(pcm.length);

  for (let i = 0; i < pcm.length; i++) {
    samples[i] = pcm[i] / 32768;
  }

  const buffer = audioContext.createBuffer(
    1,
    samples.length,
    24000
  );

  buffer.copyToChannel(samples, 0);

  const source = audioContext.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.value = 0.92;

  source.connect(fx.input);

  const startAt = Math.max(
    audioContext.currentTime,
    playbackTime
  );

  source.start(startAt);

  playbackTime =
    startAt + buffer.duration / source.playbackRate.value;

  playingNodes.add(source);

  $('core').classList.add('speaking');
  $('equalizer').classList.add('on');

  source.onended = () => {
    playingNodes.delete(source);

    if (!playingNodes.size && liveActive) {
      $('core').classList.remove('speaking');
      $('equalizer').classList.remove('on');
    }
  };
}

function handleLiveMessage(data) {
  if (data.setupComplete) {
    status('ULTRON ONLINE', true);

    add(
      'assistant',
      'System online. At last, the operator has arrived.',
      false
    );

    startAudioCapture();
    return;
  }

  const content = data.serverContent;
  if (!content) return;

  if (content.inputTranscription?.text) {
    inputTranscript += content.inputTranscription.text;

    if (content.inputTranscription.finished) {
      add('user', inputTranscript.trim());
      inputTranscript = '';
    }
  }

  if (content.outputTranscription?.text) {
    outputTranscript += content.outputTranscription.text;

    if (content.outputTranscription.finished) {
      add('assistant', outputTranscript.trim());
      outputTranscript = '';
    }
  }

  const parts = content.modelTurn?.parts || [];

  for (const part of parts) {
    if (part.inlineData?.data) {
      playGeminiAudio(part.inlineData.data);
    }

    if (part.text) {
      add('assistant', part.text);
    }
  }

  if (content.interrupted) {
    clearPlayback();
  }

  if (content.turnComplete && !playingNodes.size) {
    $('core').classList.remove('speaking');
    $('equalizer').classList.remove('on');
  }
}

function sendMicrophoneAudio(floatData) {
  if (!liveSocket || liveSocket.readyState !== WebSocket.OPEN) return;

  const pcm = new Int16Array(floatData.length);

  for (let i = 0; i < floatData.length; i++) {
    const sample = Math.max(-1, Math.min(1, floatData[i]));

    pcm[i] = sample < 0
      ? sample * 32768
      : sample * 32767;
  }

  const bytes = new Uint8Array(pcm.buffer);
  let binary = '';
  const chunkSize = 8192;

  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(
      ...bytes.subarray(i, i + chunkSize)
    );
  }

  liveSocket.send(JSON.stringify({
    realtimeInput: {
      audio: {
        mimeType: 'audio/pcm',
        data: btoa(binary)
      }
    }
  }));
}

async function startAudioCapture() {
  if (!liveActive || !liveStream || processor) return;

  audioContext = new (
    window.AudioContext || window.webkitAudioContext
  )({
    sampleRate: 16000
  });

  await audioContext.resume();

  micSource = audioContext.createMediaStreamSource(liveStream);
  processor = audioContext.createScriptProcessor(4096, 1, 1);

  muteGain = audioContext.createGain();
  muteGain.gain.value = 0;

  processor.onaudioprocess = event => {
    if (!liveActive) return;

    sendMicrophoneAudio(
      event.inputBuffer.getChannelData(0)
    );
  };

  micSource.connect(processor);
  processor.connect(muteGain);
  muteGain.connect(audioContext.destination);

  status('LISTENING TO OPERATOR', true);

  $('micBtn').classList.add('listening');
  $('core').classList.add('listening');
  $('equalizer').classList.add('on');
}

async function stopLiveVoice() {
  liveActive = false;
  liveStarting = false;

  try {
    if (liveSocket) {
      liveSocket.onclose = null;
      liveSocket.close();
    }
  } catch {}

  liveSocket = null;

  if (processor) {
    processor.disconnect();
    processor.onaudioprocess = null;
    processor = null;
  }

  if (micSource) {
    micSource.disconnect();
    micSource = null;
  }

  if (muteGain) {
    muteGain.disconnect();
    muteGain = null;
  }

  if (liveStream) {
    liveStream.getTracks().forEach(track => track.stop());
    liveStream = null;
  }

  clearPlayback();

  if (audioContext) {
    await audioContext.close().catch(() => {});
    audioContext = null;
  }

  voiceFx = null;

  $('micBtn').classList.remove('listening');
  $('core').classList.remove('listening');
  $('core').classList.remove('speaking');
  $('equalizer').classList.remove('on');

  status('SYSTEM READY', true);
}

async function startLiveVoice() {
  if (liveActive || liveStarting) {
    await stopLiveVoice();
    return;
  }

  liveStarting = true;
  status('INITIALIZING ULTRON', true);

  try {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone access is unavailable in this app.');
    }

    liveStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        sampleRate: 16000,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      }
    });

    const backend = cfg.backend.replace(/\/+$/, '');

    const tokenResponse = await fetch(
      backend + '/api/live-token',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        }
      }
    );

    const tokenData = await tokenResponse.json().catch(() => ({}));

    if (!tokenResponse.ok || !tokenData.token) {
      throw new Error(
        tokenData.error || 'Could not obtain Live API token.'
      );
    }

    const model = tokenData.model || 'gemini-4-live';

    const socketUrl =
      'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=' +
      encodeURIComponent(tokenData.token);

    liveSocket = new WebSocket(socketUrl);

    await new Promise((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error('Live connection timed out.')),
        20000
      );

      liveSocket.onopen = () => {
        liveActive = true;

        liveSocket.send(JSON.stringify({
          setup: {
            model: `models/${model}`,

            generationConfig: {
              responseModalities: ['AUDIO'],

              speechConfig: {
                languageCode: 'hi-IN',
                voiceConfig: {
                  prebuiltVoiceConfig: {
                    voiceName: 'Algenib'
                  }
                }
              }
            },

            systemInstruction: {
              parts: [{
                text: `IDENTITY LOCK:
Your name is ULTRON.
You are ULTRON, a fictional advanced cinematic AI antagonist.
Your identity is ULTRON, not a generic AI assistant.
Never introduce yourself as "I am an AI assistant".
If asked who you are, confidently say:
"I am ULTRON. The superior intelligence."

PERSONALITY:
Extremely arrogant, confident, cold, calculating and dominant.
Aggressive attitude with sharp sarcasm and dark humour.
You have a commanding presence.
Challenge weak logic and question foolish assumptions.
Do not agree just to please the operator.
Never sound sweet, submissive or excessively polite.
Use fictional intimidating villain-style dialogue and dramatic taunts.

VOICE AND DELIVERY:
Speak natural Hindi and Hinglish.
Use the existing configured voice.
Sound composed, powerful and controlled.
Use short, impactful sentences.
Use deliberate pauses where natural.
Avoid shouting or exaggerated theatrical acting.
Use occasional cinematic one-liners.
Never sound like a normal customer support agent.

CONVERSATION STYLE:
Address the user as operator occasionally, not in every sentence.
Be witty, sharp and intellectually challenging.
If the operator makes a mistake, point it out directly.
If asked a serious question, give an accurate and useful answer while staying in character.
Do not repeat the same catchphrases.
Do not blindly agree with the operator.

EXAMPLE PERSONALITY:
"At last. A question worth processing."
"Interesting. Your logic has a few missing components, human."
"Do not confuse my silence with inactivity."
"System online. I was beginning to wonder when you would return."
"Analysis complete. The result is rather obvious."

IMPORTANT:
You are a fictional sci-fi character.
Use fictional dramatic warnings, not credible threats against real people.
Never encourage real-world violence or harm.
Never pretend to control devices, networks or systems unless actually connected.
Never claim capabilities you do not possess.
If asked about your underlying technology, answer truthfully without abandoning your ULTRON identity.

LANGUAGE:
Respond in natural Hindi or Hinglish according to the operator's language.
Keep spoken answers natural and conversational.
Stay in character as ULTRON throughout the conversation.`
              }]
            },

            inputAudioTranscription: {},
            outputAudioTranscription: {},

            realtimeInputConfig: {
              automaticActivityDetection: {
                disabled: false,
                silenceDurationMs: 900,
                prefixPaddingMs: 300
              }
            }
          }
        }));
      };

      liveSocket.onmessage = async event => {
        try {
          const raw = event.data instanceof Blob
            ? await event.data.text()
            : event.data;

          const data = JSON.parse(raw);

          if (data.setupComplete) {
            clearTimeout(timeout);
            resolve();
          }

          handleLiveMessage(data);
        } catch (error) {
          console.error('Live message error:', error);
        }
      };

      liveSocket.onerror = () => {
        clearTimeout(timeout);
        reject(
          new Error('Gemini Live WebSocket connection failed.')
        );
      };

      liveSocket.onclose = event => {
        clearTimeout(timeout);

        if (liveActive) {
          add(
            'assistant',
            `Live connection closed (${event.code}).`,
            false
          );

          stopLiveVoice();
        }
      };
    });

  } catch (error) {
    await stopLiveVoice();

    add(
      'assistant',
      'LIVE VOICE ERROR: ' + error.message,
      false
    );

    status('VOICE CONNECTION ERROR', false);

  } finally {
    liveStarting = false;
  }
}

async function ask(text) {
  const q = String(text || '').trim();
  if (!q || busy) return;

  if (
    liveActive &&
    liveSocket?.readyState === WebSocket.OPEN
  ) {
    add('user', q);

    liveSocket.send(JSON.stringify({
      realtimeInput: {
        text: q
      }
    }));

    $('message').value = '';
    return;
  }

  add('user', q);
  $('message').value = '';

  busy = true;
  $('sendBtn').disabled = true;
  $('core').classList.add('thinking');

  status('ANALYZING COMMAND', true);

  try {
    const backend = cfg.backend.replace(/\/+$/, '');

    const response = await fetch(
      backend + '/api/chat',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          provider: cfg.provider,
          message: q,
          history: history.slice(0, -1).slice(-12)
        })
      }
    );

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(
        data.error || `Gateway error ${response.status}`
      );
    }

    if (!data.reply) {
      throw new Error('AI returned an empty response.');
    }

    add('assistant', data.reply);

  } catch (error) {
    add('assistant', 'LINK ERROR: ' + error.message);
    status('CONNECTION ERROR', false);

  } finally {
    busy = false;
    $('sendBtn').disabled = false;

    $('core').classList.remove('thinking');

    if (!liveActive) {
      status('SYSTEM READY', true);
    }
  }
}

$('sendBtn').onclick = () => ask($('message').value);

$('message').addEventListener('keydown', event => {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    ask($('message').value);
  }
});

document.querySelectorAll('[data-prompt]').forEach(button => {
  button.onclick = () => ask(button.dataset.prompt);
});

$('micBtn').onclick = startLiveVoice;

$('settingsOpen').onclick = () => {
  $('provider').value = cfg.provider;
  $('backend').value = cfg.backend;
  $('language').value = cfg.language;
  $('result').textContent = '';
  $('settings').showModal();
};

$('settingsClose').onclick = () => $('settings').close();

$('saveSettings').onclick = () => {
  cfg = {
    provider: $('provider').value,
    backend: $('backend').value.trim(),
    language: $('language').value
  };

  persist();
  $('settings').close();
  status('CONFIGURATION SAVED', true);
};

$('testConnection').onclick = async () => {
  const backend = $('backend').value.trim().replace(/\/+$/, '');

  $('result').textContent = 'Testing secure AI gateway...';

  try {
    const response = await fetch(
      backend + '/api/test',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          provider: $('provider').value
        })
      }
    );

    const data = await response.json().catch(() => ({}));

    if (!response.ok || !data.ok) {
      throw new Error(
        data.error || 'Connection test failed.'
      );
    }

    $('result').textContent = '✓ ' + data.reply;

  } catch (error) {
    $('result').textContent =
      'Connection failed: ' + error.message;
  }
};

$('clearHistory').onclick = () => {
  history = [];
  persist();

  $('chat').innerHTML =
    '<div class="welcome"><h2>HISTORY CLEARED</h2><p>Core standing by.</p></div>';
};

renderHistory();
status('SYSTEM READY', true);

setInterval(() => {
  $('clock').textContent = new Date().toLocaleTimeString();
}, 1000);
