import './style.css';
import { SpeechRecognition } from '@capacitor-community/speech-recognition';
import { TextToSpeech } from '@capacitor-community/text-to-speech';
import { Capacitor } from '@capacitor/core';

const $ = id => document.getElementById(id);

const defaults = {
  provider: 'gemini',
  backend: 'https://ultron-ai-gateway.onrender.com',
  language: 'hi-IN'
};

function readStorage(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || 'null');
    return value ?? fallback;
  } catch {
    return fallback;
  }
}

let cfg = { ...defaults, ...readStorage('ultron.config', {}) };
let history = readStorage('ultron.history', []);
if (!Array.isArray(history)) history = [];

let recognizing = false;
let speaking = false;
let busy = false;

function persist() {
  localStorage.setItem('ultron.config', JSON.stringify(cfg));
  localStorage.setItem('ultron.history', JSON.stringify(history.slice(-80)));
}

function status(label, active = false) {
  $('statusText').textContent = label;
  $('statusDot').classList.toggle('active', active);
  $('coreLabel').textContent = label;
}

function add(role, content, save = true) {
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
  if (!history.length) return;
  $('chat').querySelector('.welcome')?.remove();
  history.forEach(item => {
    if (item && ['user', 'assistant'].includes(item.role) &&
        typeof item.content === 'string') {
      add(item.role, item.content, false);
    }
  });
}

async function stopSpeaking() {
  try {
    if (Capacitor.isNativePlatform()) {
      await TextToSpeech.stop();
    } else if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  } catch (error) {
    console.warn('TTS stop:', error);
  }

  speaking = false;
  $('core').classList.remove('speaking');
  $('equalizer').classList.remove('on');
}

async function speak(text) {
  if (!text || !text.trim()) return;

  await stopSpeaking();

  const cleanText = text
    .replace(/https?:\/\/\S+/g, ' link ')
    .replace(/[*_#`]/g, '')
    .trim();

  speaking = true;
  $('core').classList.add('speaking');
  $('equalizer').classList.add('on');
  status('ULTRON VOICE ACTIVE', true);

  try {
    if (Capacitor.isNativePlatform()) {
      await TextToSpeech.speak({
        text: cleanText,
        lang: cfg.language || 'hi-IN',
        rate: 0.84,
        pitch: 0.72,
        volume: 1
      });
    } else {
      if (!('speechSynthesis' in window)) {
        throw new Error('Speech output is not supported.');
      }

      await new Promise((resolve, reject) => {
        const utterance = new SpeechSynthesisUtterance(cleanText);
        utterance.lang = cfg.language || 'hi-IN';
        utterance.rate = 0.84;
        utterance.pitch = 0.72;
        utterance.volume = 1;
        utterance.onend = resolve;
        utterance.onerror = event => reject(
          new Error(event.error || 'Browser speech failed')
        );
        window.speechSynthesis.speak(utterance);
      });
    }
  } catch (error) {
    console.error('ULTRON voice error:', error);
    add('assistant', 'VOICE OUTPUT ERROR: ' + error.message, false);
  } finally {
    speaking = false;
    $('core').classList.remove('speaking');
    $('equalizer').classList.remove('on');
    if (!busy) status('SYSTEM READY', true);
  }
}

async function ask(text) {
  const q = String(text || '').trim();
  if (!q || busy) return;

  await stopSpeaking();

  add('user', q);
  $('message').value = '';
  busy = true;
  $('sendBtn').disabled = true;
  $('micBtn').disabled = true;
  $('core').classList.add('thinking');
  status('ANALYZING COMMAND', true);

  try {
    const backend = cfg.backend.replace(/\/+$/, '');
    if (!backend) throw new Error('Secure gateway URL missing.');

    const response = await fetch(backend + '/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: cfg.provider,
        message: q,
        history: history.slice(0, -1).slice(-12)
      })
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data.error || `Gateway error ${response.status}`);
    }

    if (!data.reply) throw new Error('AI returned an empty response.');

    add('assistant', data.reply);
    $('core').classList.remove('thinking');
    await speak(data.reply);

  } catch (error) {
    $('core').classList.remove('thinking');
    add('assistant', 'LINK ERROR: ' + error.message);
    status('CONNECTION ERROR', false);
  } finally {
    busy = false;
    $('sendBtn').disabled = false;
    $('micBtn').disabled = false;
    if (!$('core').classList.contains('speaking')) {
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
    const response = await fetch(backend + '/api/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: $('provider').value })
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok || !data.ok) {
      throw new Error(data.error || 'Connection test failed.');
    }

    $('result').textContent = '✓ ' + data.reply;
  } catch (error) {
    $('result').textContent = 'Connection failed: ' + error.message;
  }
};

$('clearHistory').onclick = () => {
  history = [];
  persist();
  $('chat').innerHTML =
    '<div class="welcome"><h2>HISTORY CLEARED</h2><p>Core standing by.</p></div>';
};

async function startMic() {
  if (recognizing || busy) return;

  recognizing = true;
  $('micBtn').classList.add('listening');
  $('core').classList.add('listening');
  $('equalizer').classList.add('on');
  status('LISTENING', true);

  try {
    if (Capacitor.isNativePlatform()) {
      const available = await SpeechRecognition.available();

      if (!available.available) {
        throw new Error('Android speech recognition service unavailable.');
      }

      const permission = await SpeechRecognition.requestPermissions();

      if (permission.speechRecognition !== 'granted') {
        throw new Error('Microphone permission not granted.');
      }

      const result = await SpeechRecognition.start({
        language: cfg.language,
        maxResults: 1,
        partialResults: false,
        popup: false
      });

      const phrase = result.matches?.[0];
      if (phrase) {
        await ask(phrase);
      } else {
        status('NO SPEECH DETECTED', false);
      }
    } else {
      const Recognition =
        window.SpeechRecognition || window.webkitSpeechRecognition;

      if (!Recognition) {
        throw new Error('Speech recognition is not supported.');
      }

      const phrase = await new Promise((resolve, reject) => {
        const recognition = new Recognition();
        recognition.lang = cfg.language;
        recognition.maxResults = 1;
        recognition.onresult = event =>
          resolve(event.results[0][0].transcript);
        recognition.onerror = event =>
          reject(new Error(event.error || 'Voice input failed.'));
        recognition.onend = () => {};
        recognition.start();
      });

      if (phrase) await ask(phrase);
    }
  } catch (error) {
    add('assistant', 'VOICE INPUT: ' + error.message, false);
    status('VOICE INPUT UNAVAILABLE', false);
  } finally {
    recognizing = false;
    $('micBtn').classList.remove('listening');
    $('core').classList.remove('listening');
    $('equalizer').classList.remove('on');
    if (!busy) status('SYSTEM READY', true);
  }
}

$('micBtn').onclick = startMic;

renderHistory();
status('SYSTEM READY', true);

setInterval(() => {
  $('clock').textContent = new Date().toLocaleTimeString();
}, 1000);
