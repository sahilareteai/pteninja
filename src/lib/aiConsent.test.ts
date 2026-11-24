import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  getAiConsentStatus,
  hasAiConsent,
  setAiConsentGranted,
  ensureAiConsent,
  subscribeAiConsentModal,
  resolveAiConsentPrompt,
} from './aiConsent';

describe('AI Data-Sharing Consent (Apple Guidelines 5.1.1(i) & 5.1.2(i))', () => {
  beforeEach(() => {
    const store: Record<string, string> = {};
    (globalThis as any).localStorage = {
      getItem: (k: string) => (k in store ? store[k] : null),
      setItem: (k: string, v: string) => {
        store[k] = String(v);
      },
      removeItem: (k: string) => {
        delete store[k];
      },
    };
    if (typeof (globalThis as any).window === 'undefined') {
      (globalThis as any).window = globalThis;
    }
  });

  it('defaults to unset and denies consent until explicitly granted', async () => {
    expect(getAiConsentStatus()).toBe('unset');
    expect(hasAiConsent()).toBe(false);
    // Without a mounted modal listener, ensureAiConsent fails closed
    await expect(ensureAiConsent()).resolves.toBe(false);
  });

  it('opens the consent modal when subscribed and resolves true when user clicks Allow', async () => {
    const states: boolean[] = [];
    const unsub = subscribeAiConsentModal((open) => states.push(open));

    const promise = ensureAiConsent();
    expect(states[states.length - 1]).toBe(true);

    resolveAiConsentPrompt(true);
    await expect(promise).resolves.toBe(true);
    expect(hasAiConsent()).toBe(true);
    expect(getAiConsentStatus()).toBe('granted');
    expect(states[states.length - 1]).toBe(false);

    unsub();
  });

  it('resolves false and persists declined state when user clicks Decline', async () => {
    const unsub = subscribeAiConsentModal(() => {});
    const promise = ensureAiConsent();

    resolveAiConsentPrompt(false);
    await expect(promise).resolves.toBe(false);
    expect(hasAiConsent()).toBe(false);
    expect(getAiConsentStatus()).toBe('declined');

    unsub();
  });

  it('allows revoking previously granted consent', () => {
    setAiConsentGranted(true);
    expect(hasAiConsent()).toBe(true);

    setAiConsentGranted(false);
    expect(hasAiConsent()).toBe(false);
    expect(getAiConsentStatus()).toBe('declined');
  });
});

