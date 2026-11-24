import { auth } from '../firebase';
import { API_BASE_URL, resolveApiUrl, isNativeMobile, isIOS } from '../lib/mobile';
import { ensureAiConsent } from '../lib/aiConsent';

/** Returns the current user's Firebase ID token, ensuring an authentic session exists without hanging. */
export async function getIdToken(forceRefresh = false): Promise<string | null> {
  try {
    if (!auth.currentUser) {
      try {
        const { signInAnonymously } = await import('firebase/auth');
        await Promise.race([
          signInAnonymously(auth),
          new Promise((_, reject) => setTimeout(() => reject(new Error('Auth bootstrap timeout')), 2500))
        ]);
      } catch (anonErr) {
        console.warn('[geminiService] Anonymous session bootstrap deferred:', anonErr);
      }
    }
    if (!auth.currentUser) return null;
    return await Promise.race([
      auth.currentUser.getIdToken(forceRefresh),
      new Promise<null>((_, reject) => setTimeout(() => reject(new Error('Get token timeout')), 2500))
    ]);
  } catch (err) {
    console.warn('[geminiService] Could not retrieve auth token in time:', err);
    return null;
  }
}

/** POST to a server-side Gemini proxy endpoint with auth and automatic 401 retry. */
async function proxyPost<T>(path: string, body: Record<string, unknown>, retryCount = 0): Promise<T> {
  let token = await getIdToken(retryCount > 0);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (isNativeMobile()) {
    headers['X-PTE-App-Platform'] = 'mobile';
    if (auth.currentUser?.uid) headers['X-PTE-UID'] = auth.currentUser.uid;
    if (auth.currentUser?.email) headers['X-PTE-Email'] = auth.currentUser.email;
  }

  // Direct target URL resolution: on native mobile or relative /api/ paths, always resolve to absolute API_BASE_URL
  let targetUrl: string;
  if (typeof path === 'string') {
    if (path.startsWith('http://') || path.startsWith('https://')) {
      targetUrl = path;
    } else {
      const cleanPath = path.startsWith('/') ? path : `/${path}`;
      targetUrl = isNativeMobile() ? `${API_BASE_URL}${cleanPath}` : cleanPath;
    }
  } else {
    targetUrl = String(resolveApiUrl(path));
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 22000); // 22s hard network timeout

  let res: Response;
  try {
    res = await fetch(targetUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal
    });
  } catch (netErr: any) {
    if (netErr.name === 'AbortError') {
      throw new Error("Request timed out. Please check your internet connection and try again.");
    }
    throw netErr;
  } finally {
    clearTimeout(timeoutId);
  }

  if (!res.ok) {
    // If token expired or session just linked, refresh token and retry once
    if (res.status === 401 && retryCount === 0) {
      console.warn('[geminiService] Received 401 Unauthorized, refreshing token and retrying...');
      return proxyPost<T>(path, body, retryCount + 1);
    }
    const errData = await res.json().catch(() => ({}));
    if (res.status === 503) {
      const err = new Error('GEMINI_QUOTA_EXCEEDED');
      (err as any).status = 429;
      throw err;
    }
    throw new Error(errData.error ?? `Server error ${res.status}`);
  }
  return res.json() as Promise<T>;
}

function addWavHeader(base64Pcm: string, sampleRate: number = 24000): string {
  const binaryPcm = atob(base64Pcm);
  const pcmData = new Uint8Array(binaryPcm.length);
  for (let i = 0; i < binaryPcm.length; i++) {
    pcmData[i] = binaryPcm.charCodeAt(i);
  }

  const dataSize = pcmData.length;
  const header = new ArrayBuffer(44);
  const view = new DataView(header);

  view.setUint32(0, 0x52494646, false); // "RIFF"
  view.setUint32(4, 36 + dataSize, true);
  view.setUint32(8, 0x57415645, false); // "WAVE"
  view.setUint32(12, 0x666d7420, false); // "fmt "
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);   // PCM
  view.setUint16(22, 1, true);   // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  view.setUint32(36, 0x64617461, false); // "data"
  view.setUint32(40, dataSize, true);

  const headerUint8 = new Uint8Array(header);
  const combined = new Uint8Array(headerUint8.length + pcmData.length);
  combined.set(headerUint8);
  combined.set(pcmData, headerUint8.length);

  let binary = '';
  const chunkSize = 8192;
  for (let i = 0; i < combined.length; i += chunkSize) {
    binary += String.fromCharCode(...combined.slice(i, i + chunkSize));
  }
  return btoa(binary);
}

export async function generateTTS(text: string): Promise<string | null> {
  if (!text || text.trim().length === 0) {
    console.warn('generateTTS: Empty text provided');
    return null;
  }

  try {
    const { audio } = await proxyPost<{ audio: string }>('/api/generate-tts', { text });
    if (!audio) return null;
    // Add WAV header if the audio is raw PCM (does not start with RIFF signature)
    return audio.startsWith('UklGR') ? audio : addWavHeader(audio, 24000);
  } catch (e: any) {
    console.error('generateTTS failed:', e);
    throw e;
  }
}

export async function analyzeSpeaking(
  audioData: string,
  taskType: string,
  mimeType: string = 'audio/webm',
  correctAnswer?: string,
) {
  const consented = await ensureAiConsent();
  if (!consented) {
    throw new Error('AI_CONSENT_REQUIRED');
  }

  const rawAudio = audioData.includes(',') ? audioData.split(',')[1].trim() : audioData.trim();

  // Auto-detect container from base64 signature for iOS/Android recordings
  let effectiveMime = mimeType;
  if (rawAudio.startsWith('AAAA') || rawAudio.slice(0, 48).includes('ftyp') || isIOS() || mimeType.includes('mp4')) {
    effectiveMime = 'audio/mp4';
  } else if (rawAudio.startsWith('GkXf') || mimeType.includes('webm')) {
    effectiveMime = 'audio/webm';
  } else if (rawAudio.startsWith('UklGR') || mimeType.includes('wav')) {
    effectiveMime = 'audio/wav';
  }

  try {
    return await proxyPost('/api/analyze-speaking', { audioData: rawAudio, taskType, mimeType: effectiveMime, correctAnswer });
  } catch (e: any) {
    console.warn('[geminiService] Proxy analyze-speaking failed, attempting Firebase AI fallback:', e?.message);
    try {
      const { getAI, getGenerativeModel } = await import('firebase/ai');
      const { app } = await import('../firebase');
      const ai = getAI(app);
      const model = getGenerativeModel(ai, { model: 'gemini-2.5-flash' });
      const prompt = `You are a strict PTE Academic Speaking Examiner. Analyze this spoken audio for ${taskType}.
Expected answer (if any): "${correctAnswer || ''}".
Score strictly on the 10-90 PTE Academic scale for Content, Oral Fluency, and Pronunciation.
Provide actionable feedback, list any mispronounced words, estimate hesitations, pace, and stress.
Return a valid JSON object matching this structure:
{
  "overall": number,
  "fluency": number,
  "pronunciation": number,
  "content": number,
  "transcription": string,
  "feedback": string[],
  "mispronounced": string[],
  "hesitations": number,
  "pace": string,
  "stress": string
}`;

      const res = await model.generateContent([
        { inlineData: { mimeType: effectiveMime, data: rawAudio } },
        { text: prompt }
      ]);
      const resText = res.response.text();
      const match = resText.match(/\{[\s\S]*\}/);
      if (match) {
        return JSON.parse(match[0]);
      }
    } catch (fbErr) {
      console.error('[geminiService] Firebase AI speaking fallback error:', fbErr);
    }
    throw e;
  }
}

export interface WritingAnalysisResult {
  overall: number;
  grammar: number;
  vocabulary: number;
  spelling: number;
  content: number;
  tips: string[];
  mistakes: string[];
}

export async function analyzeWriting(text: string, taskType: string): Promise<WritingAnalysisResult> {
  const consented = await ensureAiConsent();
  if (!consented) {
    throw new Error('AI_CONSENT_REQUIRED');
  }

  try {
    return await proxyPost<WritingAnalysisResult>('/api/analyze-writing', { text, taskType });
  } catch (e: any) {
    console.warn('[geminiService] Proxy analyze-writing failed, attempting Firebase AI fallback:', e?.message);
    try {
      const { getAI, getGenerativeModel } = await import('firebase/ai');
      const { app } = await import('../firebase');
      const ai = getAI(app);
      const model = getGenerativeModel(ai, { model: 'gemini-2.5-flash' });
      const prompt = `You are a strict PTE Academic Writing Examiner. Analyze this student response for task "${taskType}":
"${text}"
Score strictly on the 10-90 scale for: overall, grammar, vocabulary, spelling, content.
Provide actionable tips and list specific mistakes.
Return a valid JSON object matching:
{
  "overall": number,
  "grammar": number,
  "vocabulary": number,
  "spelling": number,
  "content": number,
  "tips": string[],
  "mistakes": string[]
}`;

      const res = await model.generateContent(prompt);
      const resText = res.response.text();
      const match = resText.match(/\{[\s\S]*\}/);
      if (match) {
        return JSON.parse(match[0]) as WritingAnalysisResult;
      }
    } catch (fbErr) {
      console.error('[geminiService] Firebase AI writing fallback error:', fbErr);
    }

    if (e.message === 'GEMINI_QUOTA_EXCEEDED') throw e;
    return {
      overall: 50,
      grammar: 50,
      vocabulary: 50,
      spelling: 50,
      content: 50,
      tips: ['Could not analyze response correctly.'],
      mistakes: [],
    };
  }
}
