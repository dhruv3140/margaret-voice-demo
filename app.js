/* ------------------------------------------------------------------
 * Margaret — UI layer
 * Voice in: Web Speech API (SpeechRecognition) where available.
 * Voice out: SpeechSynthesis, preferring a British female voice.
 * Everything else is DOM state driven by assets/dialogue.js.
 * ------------------------------------------------------------------ */

(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);

  const el = {
    transcript: $('transcript'),
    micBtn: $('micBtn'),
    micLabel: $('micLabel'),
    textForm: $('textForm'),
    textInput: $('textInput'),
    status: $('status'),
    avatar: $('avatar'),
    voiceNote: $('voiceNote'),
    sampleSelect: $('sampleSelect'),
    coachPanel: $('coachPanel'),
    coachToggle: $('coachToggle'),
    endBtn: $('endBtn'),
    trustValue: $('trustValue'),
    trustFill: $('trustFill'),
    toneValue: $('toneValue'),
    intentValue: $('intentValue'),
    stageValue: $('stageValue'),
    consentValue: $('consentValue'),
    safetyValue: $('safetyValue'),
    memoryChips: $('memoryChips'),
    nudge: $('nudge'),
    handoffOverlay: $('handoffOverlay'),
    handoffContinue: $('handoffContinue'),
    handoffEnd: $('handoffEnd'),
    feedbackOverlay: $('feedbackOverlay'),
    fbBand: $('fbBand'),
    fbSummary: $('fbSummary'),
    fbScores: $('fbScores'),
    fbGood: $('fbGood'),
    fbImprove: $('fbImprove'),
    fbQuotes: $('fbQuotes'),
    fbRestart: $('fbRestart'),
    fbClose: $('fbClose')
  };

  let session = null;
  let recognition = null;
  let listening = false;
  let busy = false;

  /* ── Speech out ───────────────────────────────────────────────── */

  const synth = window.speechSynthesis || null;
  let voice = null;

  function pickVoice() {
    if (!synth) return;
    const voices = synth.getVoices();
    if (!voices.length) return;
    const score = (v) => {
      let s = 0;
      if (/en-GB/i.test(v.lang)) s += 4;
      else if (/^en/i.test(v.lang)) s += 2;
      if (/female|susan|kate|serena|libby|sonia|hazel/i.test(v.name)) s += 3;
      if (/google|microsoft/i.test(v.name)) s += 1;
      return s;
    };
    voice = voices.slice().sort((a, b) => score(b) - score(a))[0] || voices[0];
  }

  if (synth) {
    pickVoice();
    synth.addEventListener?.('voiceschanged', pickVoice);
  }

  function speak(text) {
    if (!synth || !text || text.startsWith('…')) return;
    const clean = text.replace(/\(.*?\)/g, '').trim();
    if (!clean) return;
    const u = new SpeechSynthesisUtterance(clean);
    if (voice) u.voice = voice;
    u.rate = 0.88;
    u.pitch = 1.05;
    u.onstart = () => {
      el.avatar.classList.add('speaking');
      el.status.textContent = 'Margaret is speaking…';
    };
    u.onend = () => {
      el.avatar.classList.remove('speaking');
      el.status.textContent = 'Waiting for you.';
    };
    synth.cancel();
    synth.speak(u);
  }

  /* ── Speech in ────────────────────────────────────────────────── */

  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

  if (!SR) {
    el.micBtn.disabled = true;
    el.micLabel.textContent = 'Voice not supported';
    el.voiceNote.textContent = 'This browser has no speech recognition — type your replies instead. (Chrome and Edge support voice input.)';
  } else {
    recognition = new SR();
    recognition.lang = 'en-GB';
    recognition.interimResults = true;
    recognition.continuous = false;

    recognition.onresult = (event) => {
      let interim = '';
      let final = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const r = event.results[i];
        if (r.isFinal) final += r[0].transcript;
        else interim += r[0].transcript;
      }
      if (interim) el.textInput.value = interim;
      if (final) {
        el.textInput.value = final.trim();
        stopListening();
        submit(final.trim());
      }
    };
    recognition.onerror = (e) => {
      stopListening();
      el.status.textContent = e.error === 'not-allowed'
        ? 'Microphone blocked. Type your reply instead.'
        : 'Didn’t catch that. Try again, or type it.';
    };
    recognition.onend = () => stopListening();
  }

  function startListening() {
    if (!recognition || busy) return;
    try {
      recognition.start();
      listening = true;
      el.micBtn.setAttribute('aria-pressed', 'true');
      el.micLabel.textContent = 'Listening… tap to stop';
      el.status.textContent = 'Listening…';
    } catch (e) {
      stopListening();
    }
  }

  function stopListening() {
    if (recognition && listening) {
      try { recognition.stop(); } catch (e) { /* already stopped */ }
    }
    listening = false;
    el.micBtn.setAttribute('aria-pressed', 'false');
    el.micLabel.textContent = 'Hold to talk';
    if (el.status.textContent === 'Listening…') el.status.textContent = 'Waiting for you.';
  }

  el.micBtn.addEventListener('click', () => {
    if (listening) stopListening();
    else startListening();
  });

  /* ── Transcript ───────────────────────────────────────────────── */

  function timeNow() {
    return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  function addTurn(role, text, extraClass) {
    const wrap = document.createElement('div');
    wrap.className = `turn ${role}${extraClass ? ' ' + extraClass : ''}`;

    const who = document.createElement('div');
    who.className = 'who';
    who.textContent = role === 'student' ? 'You' : 'MD';

    const bubble = document.createElement('div');
    bubble.className = 'bubble';
    const p = document.createElement('p');
    p.textContent = text;
    const meta = document.createElement('span');
    meta.className = 'meta';
    meta.textContent = timeNow();
    bubble.appendChild(p);
    bubble.appendChild(meta);

    wrap.appendChild(who);
    wrap.appendChild(bubble);
    el.transcript.appendChild(wrap);
    el.transcript.scrollTop = el.transcript.scrollHeight;
    return wrap;
  }

  function showTyping() {
    const wrap = document.createElement('div');
    wrap.className = 'turn margaret';
    wrap.id = 'typingRow';
    wrap.innerHTML = '<div class="who">MD</div><div class="bubble"><span class="typing"><span></span><span></span><span></span></span></div>';
    el.transcript.appendChild(wrap);
    el.transcript.scrollTop = el.transcript.scrollHeight;
  }

  function clearTyping() {
    const row = $('typingRow');
    if (row) row.remove();
  }

  /* ── Coach panel ──────────────────────────────────────────────── */

  function paintCoach(meta) {
    const s = session.state;
    el.trustValue.textContent = s.trust;
    el.trustFill.style.width = `${s.trust}%`;
    el.trustFill.style.background = s.trust >= 70 ? 'var(--ok)' : s.trust >= 40 ? 'var(--sand)' : 'var(--alert)';

    if (meta) {
      el.toneValue.textContent = meta.tone || '—';
      el.intentValue.textContent = meta.intent || '—';
      if (meta.stage) el.stageValue.textContent = meta.stage;
      if (meta.coach) el.nudge.textContent = meta.coach;
      if (meta.handoff) el.safetyValue.textContent = 'handoff';
      else if (s.shutdown) el.safetyValue.textContent = 'disengaged';
      else el.safetyValue.textContent = 'normal';
    }
    el.stageValue.textContent = s.stage;
    el.consentValue.textContent = s.consentAsked ? (s.consentRespected ? 'asked + respected' : 'asked') : 'no';

    el.memoryChips.innerHTML = '';
    const chips = [];
    if (s.memory.name) chips.push(`name: ${s.memory.name}`);
    if (s.memory.promise) chips.push('your promise to stay');
    s.memory.topics.forEach((t) => chips.push(t));
    if (!chips.length) chips.push('nothing yet');
    chips.forEach((c) => {
      const li = document.createElement('li');
      li.className = 'chip' + (c === 'nothing yet' ? ' chip-empty' : '');
      li.textContent = c;
      el.memoryChips.appendChild(li);
    });
  }

  el.coachToggle.addEventListener('click', () => {
    const hidden = el.coachPanel.hasAttribute('hidden');
    if (hidden) {
      el.coachPanel.removeAttribute('hidden');
      el.coachToggle.setAttribute('aria-pressed', 'true');
      paintCoach(null);
    } else {
      el.coachPanel.setAttribute('hidden', '');
      el.coachToggle.setAttribute('aria-pressed', 'false');
    }
  });

  /* ── Session flow ─────────────────────────────────────────────── */

  function startSession() {
    session = Margaret.createSession();
    el.transcript.innerHTML = '';
    el.feedbackOverlay.hidden = true;
    el.handoffOverlay.hidden = true;
    busy = true;
    el.status.textContent = 'Margaret looks up from her tea.';

    const lines = session.opening;
    let delay = 350;
    lines.forEach((line, i) => {
      setTimeout(() => {
        addTurn('margaret', line);
        session.state.transcript.push({ role: 'margaret', text: line });
        speak(line);
        if (i === lines.length - 1) {
          busy = false;
          el.status.textContent = 'Waiting for you.';
          paintCoach({ coach: 'Open with your name and something about her, not the task. She has already told you she does not want a shower.' });
        }
      }, delay);
      delay += 900;
    });
  }

  function submit(text) {
    if (!text || busy || !session || session.state.ended) return;
    busy = true;
    stopListening();
    addTurn('student', text);
    el.textInput.value = '';
    el.status.textContent = 'Margaret is thinking…';
    showTyping();

    const result = session.respond(text);
    paintCoach(result.meta);

    setTimeout(() => {
      clearTyping();
      result.lines.forEach((line, i) => {
        setTimeout(() => {
          addTurn('margaret', line, line === '…' ? 'silent' : '');
          speak(line);
        }, i * 700);
      });
      const tail = result.lines.length * 700;
      setTimeout(() => {
        busy = false;
        if (!result.meta.handoff) el.status.textContent = 'Waiting for you.';
        if (result.meta.handoff) el.handoffOverlay.hidden = false;
      }, tail + 200);
    }, 550);
  }

  el.textForm.addEventListener('submit', (e) => {
    e.preventDefault();
    submit(el.textInput.value.trim());
  });

  el.sampleSelect.addEventListener('change', () => {
    if (el.sampleSelect.value) {
      el.textInput.value = el.sampleSelect.value;
      el.textInput.focus();
      el.sampleSelect.value = '';
    }
  });

  /* ── Feedback ─────────────────────────────────────────────────── */

  function showFeedback() {
    if (!session) return;
    const fb = session.feedback();
    el.fbBand.textContent = fb.band;
    el.fbSummary.textContent = fb.summary;

    el.fbScores.innerHTML = '';
    fb.scores.forEach((s) => {
      const row = document.createElement('div');
      row.className = 'score-row';
      row.innerHTML = `<span>${s.label}</span><div class="bar"><span style="width:${s.value * 20}%"></span></div><span class="val">${s.value}/5</span>`;
      el.fbScores.appendChild(row);
    });

    const list = (target, items) => {
      target.innerHTML = '';
      items.forEach((t) => {
        const li = document.createElement('li');
        li.textContent = t;
        target.appendChild(li);
      });
    };
    list(el.fbGood, fb.good);
    list(el.fbImprove, fb.improve);

    el.fbQuotes.innerHTML = '';
    if (!fb.quotes.length) {
      el.fbQuotes.innerHTML = '<li>Nothing flagged. The conversation stayed calm throughout.</li>';
    } else {
      fb.quotes.forEach((q) => {
        const li = document.createElement('li');
        const quote = document.createElement('q');
        quote.textContent = q.quote;
        li.appendChild(quote);
        li.appendChild(document.createTextNode(` — ${q.note}`));
        el.fbQuotes.appendChild(li);
      });
    }

    el.feedbackOverlay.hidden = false;
  }

  el.endBtn.addEventListener('click', () => {
    if (!session) return;
    if (session.state.turn === 0) {
      el.status.textContent = 'Say something first — the feedback is built from what you actually said.';
      return;
    }
    showFeedback();
  });

  el.fbRestart.addEventListener('click', startSession);
  el.fbClose.addEventListener('click', () => { el.feedbackOverlay.hidden = true; });

  el.handoffContinue.addEventListener('click', () => {
    el.handoffOverlay.hidden = true;
    el.status.textContent = 'Back in the scenario. Take your time.';
    busy = false;
    const line = 'Margaret picks her cup back up. "…Where were we, love?"';
    addTurn('margaret', line);
    speak('Where were we, love?');
  });

  el.handoffEnd.addEventListener('click', () => {
    el.handoffOverlay.hidden = true;
    showFeedback();
  });

  /* ── Boot ─────────────────────────────────────────────────────── */

  startSession();
})();
