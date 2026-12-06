// Voice notes -> text. ElevenLabs Scribe (good Hebrew) when its key is set,
// otherwise (or if it fails) Whisper on Cloudflare Workers AI.
import { Buffer } from "node:buffer";
import type { Env } from "./env";
import { downloadMedia } from "./whatsapp";

// A Hebrew hint keeps Whisper in Hebrew and helps it spell common words.
const HINT = "הודעה קולית בעברית מגנאדי לעוזר האישי שלו: תזכורות, פגישות, צילומי חתונות, זוגות וספקים.";

async function elevenLabs(env: Env, audio: ArrayBuffer): Promise<string> {
  const form = new FormData();
  form.append("file", new Blob([audio], { type: "audio/ogg" }), "voice.ogg");
  form.append("model_id", env.ELEVENLABS_MODEL || "scribe_v2");
  form.append("language_code", "heb");
  form.append("tag_audio_events", "false");
  const res = await fetch("https://api.elevenlabs.io/v1/speech-to-text", {
    method: "POST",
    headers: { "xi-api-key": env.ELEVENLABS_API_KEY! },
    body: form,
  });
  if (!res.ok) throw new Error(`ElevenLabs ${res.status}: ${await res.text()}`);
  const data = await res.json<{ text?: string }>();
  return (data.text ?? "").trim();
}

async function whisper(env: Env, audio: ArrayBuffer): Promise<string> {
  const result = await env.AI.run("@cf/openai/whisper-large-v3-turbo", {
    audio: Buffer.from(audio).toString("base64"),
    task: "transcribe",
    language: "he",
    initial_prompt: HINT,
    condition_on_previous_text: false,
  });
  return (result.text ?? "").trim();
}

export async function transcribe(env: Env, mediaId: string): Promise<string> {
  const audio = await downloadMedia(env, mediaId);
  if (env.ELEVENLABS_API_KEY) {
    try {
      return await elevenLabs(env, audio);
    } catch (e) {
      console.error("ElevenLabs failed, using Whisper", e);
    }
  }
  return whisper(env, audio);
}
