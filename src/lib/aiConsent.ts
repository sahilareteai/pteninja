const AI_CONSENT_STORAGE_KEY = 'pte_ai_data_consent';
const AI_CONSENT_TIMESTAMP_KEY = 'pte_ai_data_consent_at';

export type AiConsentStatus = 'granted' | 'declined' | 'unset';

type ConsentResolver = (granted: boolean) => void;
type ConsentListener = (isOpen: boolean) => void;

let pendingResolvers: ConsentResolver[] = [];
const listeners = new Set<ConsentListener>();
let modalOpen = false;

/**
 * Returns the persisted AI data-sharing consent status.
 */
export function getAiConsentStatus(): AiConsentStatus {
  try {
    if (typeof localStorage === 'undefined') return 'unset';
    const val = localStorage.getItem(AI_CONSENT_STORAGE_KEY);
    if (val === 'granted' || val === 'declined') return val;
  } catch {
    // Ignore storage read errors in restricted contexts
  }
  return 'unset';
}

/**
 * Returns true only if the user has explicitly granted permission to share
 * their practice audio and text with third-party AI evaluation services.
 */
export function hasAiConsent(): boolean {
  return getAiConsentStatus() === 'granted';
}

/**
 * Saves the user's explicit AI data-sharing consent decision.
 */
export function setAiConsentGranted(granted: boolean): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(AI_CONSENT_STORAGE_KEY, granted ? 'granted' : 'declined');
      if (granted) {
        localStorage.setItem(AI_CONSENT_TIMESTAMP_KEY, new Date().toISOString());
      } else {
        localStorage.removeItem(AI_CONSENT_TIMESTAMP_KEY);
      }
    }
  } catch {
    // Ignore storage write errors
  }
}

/**
 * Subscribes to AI consent modal visibility changes.
 */
export function subscribeAiConsentModal(listener: ConsentListener): () => void {
  listeners.add(listener);
  listener(modalOpen);
  return () => {
    listeners.delete(listener);
  };
}

function notifyModalState(open: boolean) {
  modalOpen = open;
  listeners.forEach((fn) => fn(open));
}

/**
 * Resolves any pending ensureAiConsent() callers after the user responds to the modal.
 */
export function resolveAiConsentPrompt(granted: boolean): void {
  setAiConsentGranted(granted);
  notifyModalState(false);
  const resolvers = pendingResolvers;
  pendingResolvers = [];
  resolvers.forEach((resolve) => resolve(granted));
}

/**
 * Ensures explicit user permission has been granted before sending any audio or
 * text data to third-party AI evaluation providers (Google Gemini / Vertex AI & Groq).
 * If not yet granted, opens the disclosure modal and awaits the user's choice.
 */
export function ensureAiConsent(): Promise<boolean> {
  if (hasAiConsent()) {
    return Promise.resolve(true);
  }

  // In non-DOM test environments without a mounted modal listener, fail closed.
  if (typeof window === 'undefined' || listeners.size === 0) {
    return Promise.resolve(false);
  }

  return new Promise<boolean>((resolve) => {
    pendingResolvers.push(resolve);
    notifyModalState(true);
  });
}

