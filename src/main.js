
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

let cfg = {
  ...defaults,
  ...JSON.parse(localStorage.getItem('ultron.config') || '{}')
};

let history = JSON.parse(localStorage.getItem('ultron.history') || '[]');
let recognizing = false;
let speaking = false;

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
    persist();
  }
}

function renderHistory() {
  if (!history.length) return;

  $('chat').querySelector('.welcome')?.remove();
  history.forEach(m => add(m.role, m.content, false));
}

async function stopSpeaking() {
  try {
    if (Capacitor.isNativePlatform()) {
      await TextToSpeech.stop();
    } else if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  } catch (e) {
    console.warn('TTS stop:', e);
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
        volume: 1.0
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
    console.error('ULTRON TTS error:', error);
    add('assistant', 'VOICE OUTPUT ERROR: ' + error.message, false);
  } finally {
    speaking = false;
    $('core').classList.remove('speaking');
    $('equalizer').classList.remove('on');
    status('SYSTEM READY', true);
  }
}

async function ask(text) {
  const q = text.trim();
  if (!q) return;

  await stopSpeaking();

  add('user', q);
  $('message').value = '';
  $('sendBtn').disabled = true;
  $('core').classList.add('thinking');
  status('ANALYZING COMMAND', true);

  try {
    if (!cfg.backend) {
      throw new Error('Secure backend URL missing.');
    }

    const response = await fetch(
      cfg.backend.replace(/\/+$/, '') + '/api/chat',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: cfg.provider,
          message: q,
          history: history.slice(0, -1).slice(-12)
        })
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || `Gateway error ${response.status}`);
    }

    if (!data.reply) {
      throw new Error('AI returned an empty response.');
    }

    add('assistant', data.reply);
    $('core').classList.remove('thinking');

    await speak(data.reply);

  } catch (error) {
    $('core').classList.remove('thinking');
    add('assistant', `LINK ERROR: ${error.message}`);
    status('CONNECTION ERROR', false);

  } finally {
    $('sendBtn').disabled = false;
  }
}

$('sendBtn').onclick = () => ask($('message').value);

$('message').addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    ask($('message').value);
  }
});

document.querySelectorAll('[data-prompt]').forEach(b => {
  b.onclick = () => ask(b.dataset.prompt);
});

$('settingsOpen').onclick = () => {
  $('provider').value = cfg.provider;
  $('backend').value = cfg.backend;
  $('language').value = cfg.language;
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
    const r = await fetch(backend + '/api/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: $('provider').value })
    });

    const d = await r.json();

    if (!r.ok || !d.ok) {
      throw new Error(d.error || 'Test failed');
    }

    $('result').textContent = '✓ ' + d.reply;

  } catch (e) {
    $('result').textContent = 'Connection failed: ' + e.message;
  }
};

$('clearHistory').onclick = () => {
  history = [];
  persist();

  $('chat').innerHTML =
    '<div class="welcome"><h2>HISTORY CLEARED</h2><p>Core standing by.</p></div>';
};

async function startMic() {
  if (recognizing) return;

  try {
    if (Capacitor.isNativePlatform()) {
      const available = await SpeechRecognition.available();

      if (!available.available) {
        throw new Error('Android speech recognition service unavailable.');
      }

      const permission = await SpeechRecognition.requestPermissions();

      if (permission.speechRecognition !== 'granted') {
        throw new Error('Speech permission not granted.');
      }

      recognizing = true;
      $('micBtn').classList.add('listening');
      $('core').classList.add('listening');
      $('equalizer').classList.add('on');
      status('LISTENING', true);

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
      const SR =
        window.SpeechRecognition ||
        window.webkitSpeechRecognition;

      if (!SR) {
        throw new Error('Speech recognition is not supported.');
      }

      const rec = new SR();
      rec.lang = cfg.language;
      rec.onresult = e => ask(e.results[0][0].transcript);

      rec.onerror = e => {
        add('assistant', 'Voice input error: ' + e.error);
        status('VOICE ERROR');
      };

      rec.start();
    }

  } catch (e) {
    add('assistant', 'VOICE INPUT: ' + e.message);
    status('VOICE INPUT UNAVAILABLE', false);

  } finally {
    recognizing = false;
    $('micBtn').classList.remove('listening');
    $('core').classList.remove('listening');
    $('equalizer').classList.remove('on');
  }
}

$('micBtn').onclick = startMic;

renderHistory();
status('SYSTEM READY', true);

setInterval(() => {
  $('clock').textContent = new Date().toLocaleTimeString();
}, 1000);
