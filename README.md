# Margaret — communication practice simulator

A voice-first training prototype for care staff. The learner talks out loud to **Margaret Doyle**, a fictional 82-year-old resident with mild memory loss who has declined a shower this morning. She answers by voice, stays in character, remembers what the learner said, reacts differently to a rushed tone than to a patient one, and hands the learner off to a trainer if they sound genuinely distressed. The session ends with short feedback on communication, consent and dignity.

**Live demo:** https://dhruv3140.github.io/margaret-voice-demo/

Built for the GEMINI Education AI Agent Development internship assignment (December 2026).

---

## How the brief maps to the build

| Requirement in the brief | Where it lives |
| --- | --- |
| Web prototype, student speaks by voice, resident answers by voice | `app.js` — Web Speech API (`SpeechRecognition`) in, `SpeechSynthesis` out. Typing is a fallback so the demo works without a microphone. |
| Stays in character, remembers earlier turns | `dialogue.js` — persona bank plus a `memory` object (name, promise, topics, and the turn each topic was raised on). She calls the learner by name and brings a detail back at fixed points, so the recall is observable rather than lucky. |
| Reacts differently to forceful/rushed vs patient/respectful | `dialogue.js` — `analyseTone()` scores every utterance against forceful and respectful phrase sets; the score moves rapport, and rapport selects which reply she gives. |
| Hands off to a trainer if the student is distressed | `dialogue.js` — `DISTRESS` patterns route to a handoff that is checked **before** anything else and is not model-dependent. `app.js` shows the handoff card. |
| Brief feedback on communication, consent, dignity | `dialogue.js` — `feedback()` scores the three axes from tracked events and quotes the exact lines that earned each score. |
| Code, demo video, one-page note | This repo, `demo/margaret-demo.mp4`, `notes/one-page-note.pdf`. |
| No real student or resident data | Margaret, Willow House, Claire, Tom and Pip are invented. Nothing is stored or sent anywhere: no server, no analytics, no API keys. |

## Run it

Open `index.html` in Chrome or Edge, or visit the live link above. Nothing to install.

- **Voice:** press *Hold to talk*, speak, and release. Chrome and Edge only (Web Speech API).
- **Typing:** type in the box and press Enter — same engine, no microphone needed.
- **Coach view:** shows the engine's state (rapport, detected tone, intent, what she remembers) so the mechanics are visible while demoing.
- **End & get feedback:** scores the session on communication, consent and dignity.

Two runs worth trying: introduce yourself, ask how she is, ask permission, then ask for the shower again. Then try *"Come on Margaret, we need to hurry"* three times and watch the conversation close down.

## Architecture

```
index.html      markup: resident panel, transcript, composer, coach panel, handoff + feedback modals
styles.css      calm, high-contrast, large-type interface
dialogue.js     conversation engine: tone analysis, intent routing, memory, safety, scoring
app.js          UI: speech in/out, transcript rendering, coach panel, overlays
```

Everything is client-side and dependency-free. The engine is deliberately deterministic: a seeded PRNG keeps a session reproducible, which is what makes the demo video and the tests repeatable.

### Why not an LLM

The honest reason: this runs on free static hosting with no API key, and the brief allows any tools but does not supply credentials. The design reason is more interesting: the parts that must never be wrong — the safety handoff, the consent check, the scoring — should not depend on a model's judgement. So the structure is *deterministic policy around a conversational surface*.

`dialogue.js` ends with the exact seam where an LLM would go (`LLM_ADAPTER`): the system prompt, the state object it would receive, and the rule that the model only produces Margaret's *lines*, never the routing or the safety decision. Swapping the bank for a model is a change to one function.

## Limitations

- **Replies are authored, not generated.** The bank covers the situations this scenario needs; it will repeat itself on unusual input. An LLM behind the documented seam fixes this.
- **Tone detection is lexical.** It catches obvious rushing ("come on", "hurry", "you must") and obvious care ("may I", "take your time"), and it will miss sarcasm, and non-English or code-switched speech. A real build needs an audio-level prosody signal, not just words.
- **Speech recognition depends on the browser.** Chrome/Edge only, English, and it struggles in noisy rooms. Typing is always available.
- **No persistence.** Nothing is saved between sessions and no session data leaves the page — which is also why there is no progress tracking for a trainer yet.
- **One scenario.** The engine is structured for more (resident, situation, difficulty), but only Margaret's shower refusal is written.

## Cost per session

The submitted prototype costs **$0.00 per session**: browser speech recognition and synthesis are free, the app is static, and hosting on GitHub Pages is free. There is no key to leak and no per-minute meter.

A production version with better voice quality and open-ended dialogue would pay for three things per session (indicative list prices, December 2026 — verify against current vendor pricing before committing):

| Component | Rough unit price | Per 10-minute session |
| --- | --- | --- |
| Streaming speech-to-text | ~$0.004–0.006 / minute | ~$0.05 |
| LLM turn generation (≈40 short turns) | ~$0.001 / turn at small-model prices | ~$0.04 |
| Streaming text-to-speech | ~$0.05–0.10 / minute of audio | ~$0.50–1.00 |
| **Total** | | **≈$0.60–1.10 per session** |

Voice output dominates. Caching Margaret's common lines as pre-recorded audio, and only synthesising the dynamic ones, is the cheapest way to cut that.

## Next steps

1. Put an LLM behind the documented seam and keep the policy layer deterministic.
2. Add prosody from the audio stream so "rushed" is heard, not just read.
3. Add the trainer's side: session list, transcripts, the handoff queue this prototype only simulates.
4. Two or three more scenarios (refusing medication, a resident who wants to leave) on the same engine.
5. Replace browser speech with a streaming stack once there is a budget: Deepgram or Cartesia for latency, ElevenLabs for voice quality.

## Licence

MIT. Margaret is fictional; any resemblance to a real person is unintended.
