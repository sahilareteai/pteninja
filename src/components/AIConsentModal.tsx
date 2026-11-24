import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ShieldCheck, Sparkles, Lock, Server, CheckCircle2, X } from 'lucide-react';
import { subscribeAiConsentModal, resolveAiConsentPrompt } from '../lib/aiConsent';

interface AIConsentModalProps {
  onOpenPrivacyPolicy?: () => void;
}

/**
 * Explicit user-permission modal shown before transmitting any voice recordings
 * or written responses to third-party AI scoring providers (Apple Guidelines 5.1.1(i) & 5.1.2(i)).
 */
export const AIConsentModal: React.FC<AIConsentModalProps> = ({ onOpenPrivacyPolicy }) => {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    return subscribeAiConsentModal(setIsOpen);
  }, []);

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[220] flex items-center justify-center p-4 bg-black/75 backdrop-blur-md overflow-y-auto">
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 16 }}
            className="bg-app-surface border border-app-primary/30 rounded-3xl p-6 sm:p-8 max-w-lg w-full shadow-2xl relative my-auto text-left"
          >
            <button
              type="button"
              onClick={() => resolveAiConsentPrompt(false)}
              className="absolute top-4 right-4 p-2 rounded-full hover:bg-app-bg text-app-text-muted hover:text-app-text transition-colors cursor-pointer"
              aria-label="Decline AI data sharing"
            >
              <X size={18} />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-12 h-12 rounded-2xl bg-app-primary/15 border border-app-primary/30 flex items-center justify-center shrink-0">
                <Sparkles className="text-app-primary" size={24} />
              </div>
              <div>
                <h3 className="text-xl font-black text-app-text tracking-tight">
                  AI Evaluation Permission
                </h3>
                <p className="text-xs text-app-text-muted font-medium">
                  Your consent is required before sending data to AI services
                </p>
              </div>
            </div>

            <div className="space-y-3 text-xs sm:text-sm text-app-text-muted leading-relaxed">
              <div className="p-3.5 rounded-2xl bg-app-bg/70 border border-app-border space-y-1.5">
                <p className="font-bold text-app-text flex items-center gap-2 text-xs uppercase tracking-wider">
                  <Server size={14} className="text-app-primary shrink-0" />
                  What Data Is Sent
                </p>
                <p>
                  Only the <strong>speaking audio recording</strong> or <strong>written essay/practice text</strong> you submit for evaluation (or your support question in Support Chat). Your name, email, and payment details are not included in AI scoring prompts.
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-app-bg/70 border border-app-border space-y-1.5">
                <p className="font-bold text-app-text flex items-center gap-2 text-xs uppercase tracking-wider">
                  <ShieldCheck size={14} className="text-app-primary shrink-0" />
                  Who Receives the Data
                </p>
                <p>
                  Your submitted practice audio or text is securely sent via our HTTPS backend to our third-party AI processors: <strong>Google LLC (Google Gemini API / Google Cloud Vertex AI)</strong> and <strong>Groq, Inc. (Groq Whisper &amp; LLM API)</strong> solely to transcribe and calculate your PTE 10–90 score and feedback.
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 space-y-1.5">
                <p className="font-bold text-emerald-400 flex items-center gap-2 text-xs uppercase tracking-wider">
                  <Lock size={14} className="shrink-0" />
                  Equal Privacy Protection
                </p>
                <p className="text-app-text/90">
                  All data is encrypted in transit (TLS), processed ephemerally solely for your feedback, never sold to data brokers or advertisers, and protected under enterprise agreements providing equal or greater privacy protection than our{' '}
                  {onOpenPrivacyPolicy ? (
                    <button
                      type="button"
                      onClick={() => {
                        resolveAiConsentPrompt(false);
                        onOpenPrivacyPolicy();
                      }}
                      className="text-app-primary font-bold underline hover:opacity-80 cursor-pointer"
                    >
                      Privacy Policy
                    </button>
                  ) : (
                    <a
                      href="https://www.pteninja.com/privacy"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-app-primary font-bold underline hover:opacity-80"
                    >
                      Privacy Policy
                    </a>
                  )}
                  .
                </p>
              </div>
            </div>

            <div className="mt-6 flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={() => resolveAiConsentPrompt(false)}
                className="flex-1 py-3 px-4 rounded-xl border border-app-border bg-app-bg hover:bg-app-surface text-app-text-muted font-bold text-xs sm:text-sm transition-all cursor-pointer"
              >
                Decline (Do Not Send)
              </button>
              <button
                type="button"
                onClick={() => resolveAiConsentPrompt(true)}
                className="flex-1 py-3 px-4 rounded-xl bg-app-primary text-app-bg font-black text-xs sm:text-sm hover:bg-app-accent transition-all shadow-lg shadow-app-primary/20 flex items-center justify-center gap-2 cursor-pointer"
              >
                <CheckCircle2 size={16} />
                <span>Allow AI Evaluation</span>
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

