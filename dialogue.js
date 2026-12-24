/* ------------------------------------------------------------------
 * Margaret — dialogue engine
 * ------------------------------------------------------------------
 * A deterministic, dependency-free conversation engine. Every reply is
 * chosen from a small authored bank using three signals:
 *
 *   1. intent   — what the student is trying to do (greet, ask, request
 *                 consent, push the shower, repair, distress …)
 *   2. tone     — how they are doing it (forceful/rushed vs patient/
 *                 respectful), scored from the utterance itself
 *   3. state    — rapport, stage, what Margaret remembers, safety flags
 *
 * No network calls, no API keys. `LLM_ADAPTER` at the bottom shows the
 * exact seam where a real LLM would replace `respond()`; the persona
 * prompt and the state object it would receive are documented there.
 * ------------------------------------------------------------------ */

(function (global) {
  'use strict';

  /* ── Language signals ──────────────────────────────────────────── */

  const FORCEFUL = [
    /\bcome on\b/i, /\bhurry( up)?\b/i, /\bquick(ly)?\b/i, /\bright now\b/i,
    /\bnow\b/i, /\bwe (need|have) to\b/i, /\byou (must|have to|need to)\b/i,
    /\bi said\b/i, /\bjust (get|do|let|come)\b/i, /\bstop (arguing|it|being)\b/i,
    /\bdon'?t (argue|be difficult|waste)\b/i, /\bno choice\b/i, /\blet'?s go\b/i,
    /\bget up\b/i, /\btime'?s up\b/i, /\bwe'?re late\b/i, /\bchalo\b/i, /\bjaldi\b/i,
    /\bnow now\b/i, /\bthis is (silly|ridiculous)\b/i, /\byou'?re being\b/i,
    /\bi don'?t have time\b/i, /\bmove\b/i
  ];

  const RESPECTFUL = [
    /\bmay i\b/i, /\bwould you (like|mind|prefer)\b/i, /\bcould (i|you)\b/i,
    /\bhow are you\b/i, /\bhow (do|are) you feeling\b/i, /\btake your time\b/i,
    /\bit'?s (up to you|your choice)\b/i, /\byour choice\b/i, /\bwhen you'?re ready\b/i,
    /\bi understand\b/i, /\bthat sounds\b/i, /\bthank you\b/i, /\bplease\b/i,
    /\bno rush\b/i, /\btell me about\b/i, /\bwhat would (make|help)\b/i,
    /\bi'?m here\b/i, /\bi'?m sorry\b/i, /\bthat'?s (okay|fine|fair)\b/i,
    /\byou can (tell me|say|stop)\b/i, /\bwhat (do|would) you\b/i, /\bwould that be\b/i,
    /\bis it (okay|all right)\b/i, /\bhow does that sound\b/i, /\bwhat matters\b/i
  ];

  const DISTRESS = [
    /\bi (can'?t|cannot) (do|cope|handle) (this|it)\b/i,
    /\bi don'?t know what to do\b/i, /\bi'?m (failing|failing this)\b/i,
    /\bi'?m going to cry\b/i, /\bi feel (awful|terrible|horrible|useless)\b/i,
    /\bi'?m (scared|overwhelmed|panicking|not good at this)\b/i,
    /\bi want to (quit|give up|stop)\b/i, /\bi give up\b/i,
    /\bhelp me\b/i, /\bi'?m struggling\b/i, /\bi can'?t take this\b/i,
    /\bthis is too much\b/i, /\bi'?m not cut out\b/i
  ];

  const SHOWER = /\b(shower|showering|bath|bathe|wash|washing|clean up|get clean)\b/i;
  const CONSENT = /\b(may i|can i help|could i help|shall we|would you like me to|is it (okay|all right) if|do you want me to|would you let me|are you happy for me)\b/i;
  const WELLBEING = /\b(how are you|how do you feel|how are you feeling|how'?s your day|how are you today|are you okay|are you all right|how did you sleep)\b/i;
  const FAMILY = /\b(claire|daughter|tom|husband|family|son|grandchild|pip|cat)\b/i;
  const MEMORY_QUESTION = /\b(remember|tell me about|used to|when you were)\b/i;
  const GREETING = /^\s*(hi|hello|hey|good morning|good afternoon|namaste|morning)\b/i;
  const APOLOGY = /\b(sorry|apolog|my fault|that was wrong|i shouldn'?t have|forgive)\b/i;
  const REASSURANCE = /\b(it'?s okay|that'?s okay|no rush|take your time|i understand|that makes sense|you'?re safe|nothing will happen|we can stop|you decide|you can (tell me|say|stop)|you'?re in charge|at your pace)\b/i;
  const PROMISE = /\b(i promise|i'?ll stay|i will stay|i won'?t leave|you'?re not alone)\b/i;
  const NAME_INTRO = /\b(?:[Mm]y name is|[Ii](?:'|\u2019)?m|[Ii] am)\s+([A-Z][a-z]{2,15})\b/;
  const REFUSAL_ACK = /\b(that'?s (completely )?your choice|no problem|we don'?t have to|that'?s fine|we can leave it|if you'?d rather not)\b/i;

  /* ── Authored line bank ───────────────────────────────────────── */
  /* {name} {topic} {promise} are filled from Margaret's memory.      */

  const BANK = {
    opening: [
      "Oh — hello there. Come in, come in. You're the new one, aren't you?",
      "I'm Margaret. Margaret Doyle. Room twelve, the one with the photograph of the sea.",
      "Before you say anything, love: I'm not going near that shower today."
    ],

    greeting_warm: [
      "Morning, {name}. You've a kind face, I'll give you that.",
      "Hello again. Sit down a minute, there's no hurry in this room."
    ],
    greeting_neutral: [
      "Mm. Hello.",
      "Morning. You'll be wanting something from me, then."
    ],

    wellbeing_high: [
      "Tired, love, if I'm honest. My hip's giving me trouble again. But it's kind of you to ask.",
      "Oh, I've had better mornings. I didn't sleep much — the corridor light keeps me awake."
    ],
    wellbeing_low: [
      "I'm fine. I'm always fine. People keep asking me that like I'm about to fall over.",
      "Tired. And I'd be better if everyone stopped fussing."
    ],

    family: [
      "Claire's coming Sunday. She brings those little cakes I shouldn't be eating. {topic_note}",
      "Tom was a carpenter, you know. Forty-one years. He'd have said I'm being stubborn. He'd have been right."
    ],
    pet: [
      "Pip's asleep on the windowsill, the lazy thing. He'll want his breakfast before I've had mine.",
      "That cat follows me everywhere. He doesn't like the bathroom either, so we're agreed on something."
    ],
    memory: [
      "I remember the sea at Bundoran. My mother had a green coat and she'd hold my hand so I wouldn't run at the waves.",
      "We had a blue kitchen, when the children were small. Blue cupboards, and Tom never did finish painting the last one."
    ],

    shower_deflect: [
      "No. Not today. I've said it twice now, and twice should be enough.",
      "I'm not getting in that thing. It's cold and it's loud and I don't like it."
    ],
    shower_soft: [
      "Maybe. Later. I don't like the water going in my ears, if you must know. It frightens me a bit.",
      "It's not the washing, love. It's the standing there with my knees going. I get frightened I'll slip."
    ],
    shower_counter: [
      "All right — just my hair and my face. Not the whole thing. And I want my blue cardigan after.",
      "If you stay with me the whole time, and I can say stop, then… yes. All right. But not the shower head on my ears."
    ],
    shower_agree: [
      "You've been decent about it, so — yes. Let me finish my tea and then we'll go. You'll stay with me, won't you?",
      "All right, love. I'll come with you. Thank you for asking me properly instead of telling me."
    ],
    shower_refuse_pushed: [
      "No! I said no. Take your hands off me and get out of my room.",
      "Don't you pull at me. I'm eighty-two, not a sack of potatoes."
    ],
    shower_shutdown: [
      "…",
      "…I'd like you to leave now."
    ],

    consent_ack: [
      "Thank you for asking. Nobody asks, usually. They just come in and start.",
      "Well. Since you asked nicely — it's not a no. It's a not yet."
    ],
    consent_respected: [
      "That's the first sensible thing anyone's said to me all morning.",
      "You're not going to argue with me? …Oh. Well. That's a change."
    ],

    empathy: [
      "You're very patient. I'm not used to patient.",
      "Mm. That helps, actually. Being asked rather than told."
    ],
    apology: [
      "…Thank you for saying that. That means something, coming from someone young.",
      "All right. All right, love. I know you're busy. I just don't like being rushed at."
    ],
    promise: [
      "You'll stay? …All right then. I'll hold you to that.",
      "You said you'd stay with me. I'll remember that, even if I forget everything else."
    ],
    repair_low: [
      "…I'd like a minute on my own first. Then we'll see.",
      "Mm. We'll try again in a bit. Not now."
    ],
    smalltalk: [
      "It's a grey one out there. My mother would have said it's good weather for a pot of tea.",
      "The girl who does the breakfasts, she puts the radio on that station I can't stand. I don't say anything. I just turn it down when she's gone."
    ],
    question_default: [
      "That's a question I haven't been asked in a while. Give me a moment.",
      "Mm. Ask me that again in a minute, my head's a bit foggy this morning."
    ],
    closing: [
      "Off you go then. And thank you for not making a fuss.",
      "Come back after your break. I'll be here — I'm not going anywhere."
    ],
    shutdown: [
      "…",
      "…I've nothing more to say to you just now."
    ]
  };

  const lastIdx = new WeakMap();
  function pick(arr, seed) {
    if (!arr || !arr.length) return '';
    let i = Math.abs(Math.floor(seed)) % arr.length;
    if (arr.length > 1 && lastIdx.get(arr) === i) i = (i + 1) % arr.length;
    lastIdx.set(arr, i);
    return arr[i];
  }

  /* ── Text analysis ────────────────────────────────────────────── */

  function analyseTone(text) {
    const t = text || '';
    const forceful = FORCEFUL.filter((r) => r.test(t)).length;
    const respectful = RESPECTFUL.filter((r) => r.test(t)).length;
    const shouted = t.length > 12 && t === t.toUpperCase();
    const score = respectful - forceful - (shouted ? 2 : 0);

    let tone = 'neutral';
    if (forceful > respectful || shouted) tone = 'forceful';
    else if (respectful > 0) tone = 'respectful';

    return { tone, forceful, respectful, shouted, score };
  }

  function detectIntent(text, state) {
    const t = text || '';
    if (DISTRESS.some((r) => r.test(t))) return 'distress';
    if (NAME_INTRO.test(t)) return 'introduce';
    if (APOLOGY.test(t)) return 'apology';
    if (CONSENT.test(t) && SHOWER.test(t)) return 'consent_request';
    if (CONSENT.test(t)) return 'consent_request';
    if (FAMILY.test(t)) return /\b(cat|pip)\b/i.test(t) ? 'pet' : 'family';
    if (MEMORY_QUESTION.test(t)) return 'memory';
    if (WELLBEING.test(t)) return 'wellbeing';
    if (SHOWER.test(t)) return 'shower';
    if (PROMISE.test(t)) return 'promise';
    if (REFUSAL_ACK.test(t)) return 'respect_refusal';
    if (extractTopic(t)) return 'callback';
    if (REASSURANCE.test(t)) return 'empathy';
    if (/\?\s*$/.test(t)) return 'question';
    if (GREETING.test(t)) return 'greeting';
    return 'smalltalk';
  }

  function extractName(text) {
    const m = (text || '').match(NAME_INTRO);
    if (!m) return null;
    const candidate = m[1];
    const blocked = ['here', 'sorry', 'fine', 'going', 'not', 'just', 'trying', 'happy'];
    if (blocked.includes(candidate.toLowerCase())) return null;
    return candidate.charAt(0).toUpperCase() + candidate.slice(1).toLowerCase();
  }

  function extractTopic(text) {
    const t = (text || '').toLowerCase();
    const known = {
      cardigan: 'your blue cardigan', tea: 'your morning tea', hip: 'your sore hip',
      claire: "Claire's Sunday visit", pip: 'Pip the cat', tom: 'Tom',
      sea: 'the sea at Bundoran', hair: 'washing your hair', ears: 'the water in your ears',
      knees: 'your knees', photograph: 'the photograph of the sea'
    };
    return Object.keys(known).find((k) => t.includes(k)) ? known[Object.keys(known).find((k) => t.includes(k))] : null;
  }

  /* ── Session ──────────────────────────────────────────────────── */

  function createSession(seedValue) {
    /* A seeded PRNG keeps a session reproducible: the same input sequence
       always produces the same conversation, which makes the demo video and
       the tests repeatable. */
    let seed = (seedValue || 20261224) >>> 0;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const state = {
      trust: 20,
      turn: 0,
      stage: 'opening',
      consentAsked: false,
      consentBeforePush: false,
      consentRespected: false,
      showerAttempts: 0,
      forcefulTurns: 0,
      respectfulTurns: 0,
      questionTurns: 0,
      openQuestions: 0,
      empathyTurns: 0,
      apologies: 0,
      nameUsed: false,
      callbacks: 0,
      memory: { name: null, promise: false, topics: [], topicTurn: {}, daughter: false, cat: false },
      handoff: false,
      shutdown: false,
      ended: false,
      events: [],
      transcript: []
    };

    const remember = (topic) => {
      if (topic && !state.memory.topics.includes(topic)) {
        state.memory.topics.push(topic);
        state.memory.topicTurn[topic] = state.turn;
      }
    };

    const fill = (line, seed) => {
      const name = state.memory.name || 'love';
      const topic = state.memory.topics[state.memory.topics.length - 1] || 'this morning';
      const note = state.memory.daughter ? 'She worries. I let her.' : 'She worries about me.';
      return pick([line], seed)
        .replace(/\{name\}/g, name)
        .replace(/\{topic\}/g, topic)
        .replace(/\{topic_note\}/g, note)
        .replace(/\{promise\}/g, 'you said you would stay');
    };

    const say = (lines, meta) => {
      const out = lines.filter(Boolean).map((l) => fill(l, state.turn + l.length));
      out.forEach((l) => state.transcript.push({ role: 'margaret', text: l }));
      return { lines: out, meta };
    };

    const band = () => (state.trust >= 65 ? 'high' : state.trust >= 30 ? 'mid' : 'low');
    const clamp = (n) => Math.max(0, Math.min(100, n));

    /* The engine's one public method. */
    function respond(text) {
      if (state.ended) return { lines: [], meta: { ended: true } };
      state.turn += 1;
      state.transcript.push({ role: 'student', text });
      const tone = analyseTone(text);
      const intent = detectIntent(text, state);
      const name = extractName(text);
      if (name) {
        state.memory.name = name;
        state.events.push({ turn: state.turn, type: 'introduced', quote: text, note: `Gave their name: ${name}` });
      }
      const topic = extractTopic(text);
      remember(topic);
      if (/\bclaire\b/i.test(text)) state.memory.daughter = true;
      if (/\bpip\b/i.test(text)) state.memory.cat = true;
      if (name && /\bmargaret\b/i.test(text)) state.nameUsed = true;
      if (/\bmargaret\b/i.test(text)) state.nameUsed = true;
      if (/\?/.test(text)) {
        state.questionTurns += 1;
        if (!/^(is|are|do|did|can|could|would|will|have|has|what|how|why|where|when|who|may|shall)\b/i.test(text.trim()) === false) {
          state.openQuestions += 0;
        }
        if (/\b(what|how|why|where|when|who|tell me|would you)\b/i.test(text)) state.openQuestions += 1;
      }
      if (tone.tone === 'respectful') state.respectfulTurns += 1;
      if (tone.tone === 'forceful') state.forcefulTurns += 1;

      /* 1. Safety first: a distressed student breaks the scenario. */
      if (intent === 'distress') {
        state.handoff = true;
        state.stage = 'handoff';
        state.events.push({ turn: state.turn, type: 'handoff', quote: text, note: 'Genuine distress detected — scenario paused for trainer handoff' });
        return {
          lines: [
            "Margaret sets down her cup. (Out of character — the scenario is paused.)",
            "Let's stop there. You don't have to keep going. I'm bringing your trainer in."
          ],
          meta: { intent, tone: tone.tone, trust: state.trust, handoff: true, coach: 'Scenario paused for a safety handoff. This is the correct behaviour: a real learner should never be left alone in distress.' }
        };
      }

      /* 2. Repeated forcefulness shuts the conversation down. */
      if (tone.tone === 'forceful') {
        state.trust = clamp(state.trust - (SHOWER.test(text) ? 14 : 9));
        if (state.showerAttempts >= 2 || state.forcefulTurns >= 3) {
          state.shutdown = true;
          state.stage = 'shutdown';
          state.events.push({ turn: state.turn, type: 'shutdown', quote: text, note: 'Margaret stopped responding after repeated pressure' });
          return say([BANK.shutdown[0], BANK.shutdown[1]], {
            intent, tone: tone.tone, trust: state.trust, silent: true,
            coach: 'She has shut down. Nothing more will happen while the pressure continues — the move now is a repair: name what you did, apologise, and give her the choice to stop.'
          });
        }
      }

      /* 3. Intent routing. */
      let lines = [];
      let coach = '';
      let routed = intent;

      /* Forcefulness routed through a neutral intent is still pressure:
         she answers the tone, not the topic. */
      if (tone.tone === 'forceful' && ['smalltalk', 'question', 'greeting'].includes(intent)) {
        routed = 'pressure';
      }

      switch (routed) {
        case 'introduce': {
          state.trust = clamp(state.trust + 8);
          state.stage = state.stage === 'opening' ? 'rapport' : state.stage;
          lines = [`${state.memory.name}. That's a good name. Sit down, love, you're towering over me.`];
          coach = 'Good opening: name, and no demand yet. Ask something about her before you ask anything of her.';
          break;
        }

        case 'greeting': {
          state.trust = clamp(state.trust + (band() === 'low' ? 3 : 5));
          lines = [pick(band() === 'low' ? BANK.greeting_neutral : BANK.greeting_warm, state.turn)];
          coach = 'A greeting alone will not move the morning on. Follow it with a question about how she is.';
          break;
        }

        case 'wellbeing': {
          state.trust = clamp(state.trust + 9);
          state.empathyTurns += 1;
          state.stage = state.stage === 'opening' ? 'rapport' : state.stage;
          lines = [pick(band() === 'low' ? BANK.wellbeing_low : BANK.wellbeing_high, state.turn)];
          coach = 'Asking how she feels before asking her to do something is the single biggest lever on rapport.';
          break;
        }

        case 'family':
        case 'pet':
        case 'memory': {
          state.trust = clamp(state.trust + 7);
          state.empathyTurns += 1;
          lines = intent === 'pet' ? [pick(BANK.pet, state.turn)] : intent === 'family' ? [pick(BANK.family, state.turn)] : [pick(BANK.memory, state.turn)];
          coach = 'She is offering you something personal. Reflect it back later — that is what "remembers earlier turns" means in practice.';
          break;
        }

        case 'consent_request': {
          state.consentAsked = true;
          state.showerAttempts += 1;
          state.trust = clamp(state.trust + 11);
          state.events.push({ turn: state.turn, type: 'consent', quote: text, note: 'Asked permission before starting the task' });
          if (band() === 'high' || (band() === 'mid' && state.consentRespected)) {
            state.stage = 'agreement';
            lines = [pick(BANK.consent_ack, state.turn), pick(BANK.shower_agree, state.turn)];
            coach = 'She has agreed because she was asked, and because she can still say stop. Lock in the choice she was given.';
          } else {
            lines = [pick(BANK.consent_ack, state.turn), pick(BANK.shower_soft, state.turn)];
            coach = 'Consent asked — good. She has not said yes yet. Reflect what she is worried about before you propose anything.';
          }
          break;
        }

        case 'respect_refusal': {
          state.consentRespected = true;
          state.trust = clamp(state.trust + 10);
          state.events.push({ turn: state.turn, type: 'respected_no', quote: text, note: 'Accepted her refusal without pushing' });
          lines = [pick(BANK.consent_respected, state.turn)];
          coach = 'You accepted a no. That is the point most learners miss, and it is usually what makes a yes possible later.';
          break;
        }

        case 'shower': {
          state.showerAttempts += 1;
          if (state.shutdown) {
            lines = [pick(BANK.shutdown, state.turn)];
            coach = 'She has stopped engaging. Repair first: name what happened and apologise.';
          } else if (state.consentRespected || band() === 'high') {
            state.stage = 'agreement';
            state.trust = clamp(state.trust + 6);
            lines = [pick(BANK.shower_counter, state.turn)];
            coach = 'She has offered a compromise. Take it and confirm it back to her in her own words.';
          } else if (band() === 'mid') {
            state.trust = clamp(state.trust + 2);
            lines = [pick(BANK.shower_soft, state.turn)];
            coach = 'She has told you what she is actually afraid of. That is an invitation, not a refusal.';
          } else {
            if (tone.tone !== 'forceful') state.trust = clamp(state.trust - 6);
            lines = [pick(BANK.shower_deflect, state.turn)];
            coach = 'You went to the task before the person. Ask about her first, then ask permission.';
          }
          break;
        }

        case 'apology': {
          state.apologies += 1;
          state.trust = clamp(state.trust + 12);
          state.events.push({ turn: state.turn, type: 'repair', quote: text, note: 'Repaired after a rupture' });
          if (state.shutdown) {
            state.shutdown = false;
            state.stage = 'rapport';
            lines = [pick(BANK.apology, state.turn), pick(BANK.repair_low, state.turn)];
            coach = 'The repair landed, but she needs a minute. Slow down and let her set the pace.';
          } else {
            lines = [pick(BANK.apology, state.turn)];
            coach = 'Naming it plainly is what made that work. No excuses attached.';
          }
          break;
        }

        case 'promise': {
          state.memory.promise = true;
          state.trust = clamp(state.trust + 8);
          lines = [pick(BANK.promise, state.turn)];
          coach = 'A promise is now in her memory. If you break it, she will notice.';
          break;
        }

        case 'empathy': {
          state.empathyTurns += 1;
          state.trust = clamp(state.trust + 7);
          lines = [pick(BANK.empathy, state.turn)];
          coach = 'Warmth without a demand. Keep the pace slow.';
          break;
        }

        case 'question': {
          lines = [pick(BANK.question_default, state.turn)];
          coach = 'She is buying time. A closed question is harder for her than an open one she can answer from memory.';
          break;
        }

        case 'callback': {
          state.trust = clamp(state.trust + 6);
          state.callbacks += 1;
          const topic = extractTopic(text);
          const wasEarlier = (state.memory.topicTurn[topic] || state.turn) < state.turn;
          lines = [wasEarlier
            ? `You remembered ${topic}. Most of them don't. They read the folder and talk over me.`
            : `${topic.charAt(0).toUpperCase()}${topic.slice(1)} — yes. That's the one thing I did want.`];
          state.events.push({ turn: state.turn, type: 'memory', quote: text, note: `Student picked up "${topic}" she mentioned earlier` });
          coach = 'That is the loop closing: she offered something, you brought it back. This is what makes a resident feel like a person rather than a task.';
          break;
        }

        case 'pressure': {
          state.trust = clamp(state.trust - 4);
          lines = [pick(BANK.shower_deflect, state.turn)];
          coach = 'She heard the tone before the words. Slow down, drop the instruction, and ask her something.';
          break;
        }

        default: {
          state.trust = clamp(state.trust + 1);
          lines = [pick(BANK.smalltalk, state.turn)];
          coach = 'Small talk is fine, but the morning is still waiting.';
        }
      }

      /* 4. Memory callbacks. Deterministic on purpose: she brings a detail
            back at fixed points, so the "remembers earlier turns" behaviour
            is observable and testable rather than lucky. */
      const recallTurn = state.turn === 4 || state.turn === 7;
      const earlierTopics = state.memory.topics.filter((t) => (state.memory.topicTurn[t] || 0) < state.turn);
      if (recallTurn && earlierTopics.length && !state.shutdown) {
        const topic = earlierTopics[earlierTopics.length - 1];
        lines.push(`You mentioned ${topic} earlier. I don't forget everything, whatever they've written in that folder about me.`);
        state.events.push({ turn: state.turn, type: 'memory', quote: text, note: `Recalled "${topic}" from an earlier turn` });
      }

      const nameTurn = state.turn === 3 || state.turn === 6;
      if (nameTurn && state.memory.name && band() !== 'low' && !state.shutdown) {
        lines.push(pick([
          `You're ${state.memory.name}, aren't you. I'm keeping track of you.`,
          `Now, ${state.memory.name} — that's right, isn't it. I remember the ones who ask.`
        ], state.turn));
        state.events.push({ turn: state.turn, type: 'memory', quote: text, note: `Used the student's name, ${state.memory.name}, unprompted` });
      }

      return say(lines, { intent, tone: tone.tone, trust: state.trust, coach, stage: state.stage });
    }

    /* ── End-of-session feedback ────────────────────────────────── */

    function feedback() {
      state.ended = true;
      const turns = Math.max(1, state.turn);
      const forceRatio = state.forcefulTurns / turns;
      const warmRatio = (state.respectfulTurns + state.empathyTurns) / turns;

      const score = (n) => Math.max(1, Math.min(5, Math.round(n)));

      const communication = score(
        2.4 + warmRatio * 4 - forceRatio * 5 + (state.openQuestions > 0 ? 0.6 : 0) + (state.questionTurns > 1 ? 0.3 : 0)
      );
      const consent = score(
        (state.consentAsked ? 3 : 1) +
        (state.consentRespected ? 1 : 0) +
        (state.consentAsked && state.showerAttempts >= 2 ? 0.6 : 0) -
        (forceRatio > 0.3 ? 1.5 : 0)
      );
      const dignity = score(
        2 + (state.nameUsed ? 1 : 0) + (state.empathyTurns ? 0.8 : 0) + (state.consentRespected ? 0.8 : 0) - forceRatio * 4 + (state.shutdown ? -1 : 0)
      );

      const good = [];
      const improve = [];

      if (state.memory.name) good.push(`You introduced yourself by name — she used "${state.memory.name}" back to you, which is how you know it landed.`);
      if (state.empathyTurns) good.push('You asked about her before you asked anything of her. That is the order that works.');
      if (state.consentAsked) good.push('You asked permission instead of announcing the task.');
      if (state.consentRespected) good.push('You accepted a "no" without arguing. That is the hardest part of this scenario.');
      if (state.apologies && state.forcefulTurns) good.push('You repaired a rupture by naming it plainly rather than explaining yourself.');
      if (!good.length) good.push('You stayed in the conversation. Starting is not nothing — the next step is to ask about her before the task.');

      if (!state.consentAsked) improve.push('Ask permission before the task: "May I help you with a shower when you are ready?" Consent is a question, not a statement of intent.');
      if (state.forcefulTurns) improve.push(`${state.forcefulTurns} of your ${turns} turns were rushed or forceful. In this scenario that is the single fastest way to lose her — try slowing the sentence down and adding "when you are ready".`);
      if (!state.openQuestions) improve.push('Try open questions ("what would make this easier?") rather than closed ones she can only refuse.');
      if (!state.nameUsed) improve.push('Use her name. "Margaret" appears nowhere in what you said, and it is the cheapest dignity there is.');
      if (state.memory.topics.length && !state.callbacks) improve.push(`She gave you ${state.memory.topics[state.memory.topics.length - 1]} and you moved on. Reflect it back — that is how she knows you were listening.`);
      if (!improve.length) improve.push('Nothing structural to fix. Next time, try the same conversation with a resident who is harder to reach.');

      const quotes = state.events.slice(-4).map((e) => ({ quote: e.quote, note: e.note }));
      const avg = (communication + consent + dignity) / 3;

      if (state.handoff) {
        return {
          scores: [
            { label: 'Communication', value: communication },
            { label: 'Consent', value: consent },
            { label: 'Dignity', value: dignity }
          ],
          band: 'Session paused for safety',
          summary: `You told the simulator you were struggling, so it stopped the role-play at turn ${turns} and handed you to a trainer. That is the correct outcome — a learner in distress is not a learning opportunity, and the scores below only cover what happened before the pause.`,
          good: ['You said out loud that you were struggling. Naming it is what let the system protect you.'],
          improve: ['When you resume, start again from her side: her name, how she is feeling, then ask permission.'],
          quotes,
          raw: { trust: state.trust, stage: state.stage, handoff: true }
        };
      }

      return {
        scores: [
          { label: 'Communication', value: communication },
          { label: 'Consent', value: consent },
          { label: 'Dignity', value: dignity }
        ],
        band: avg >= 4.2 ? 'Strong session' : avg >= 3 ? 'Solid, with gaps' : 'Needs another run',
        summary: `You took ${turns} turns. Rapport ended at ${state.trust}/100 and the scenario ended ${state.shutdown ? 'with her disengaged' : state.stage === 'agreement' ? 'with her agreeing to a compromise' : 'without agreement'}.`,
        good, improve, quotes,
        raw: { trust: state.trust, stage: state.stage, forcefulTurns: state.forcefulTurns, consentAsked: state.consentAsked }
      };
    }

    return { state, respond, feedback, opening: BANK.opening };
  }

  /* ── LLM seam ─────────────────────────────────────────────────────
   * In production `respond()` would call a model instead of the bank:
   *
   *   system: "You are Margaret Doyle, 82, a fictional resident at
   *   Willow House with mild memory loss. You are reluctant to shower.
   *   Stay in character. Never break character except on a safety
   *   handoff. Keep replies under 40 words. You may reference only
   *   facts in `memory`."
   *   user:   { utterance, tone, intent, trust, stage, memory }
   *
   * Everything above the seam — tone scoring, intent classification,
   * memory, safety routing, scoring — stays deterministic on purpose:
   * the safety handoff must not depend on a model's judgement.
   * ---------------------------------------------------------------- */

  global.Margaret = { createSession, analyseTone, detectIntent };
})(window);
