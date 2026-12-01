/**
 * Audio TTS and AI Dubbing Manager
 * Handles real-time Arabic text-to-speech synchronization with video subtitles,
 * exclusively utilizing Google Gemini TTS (gemini-3.8-flash-lite-tts / gemini-3.8-flash-tts)
 * matching speaker persona (male, female, child, elder/sheikh) and scene tone.
 */

import { SpeakerType, ApiKeyRotationResult } from '../types';
import { generateTtsClient, isStandaloneBloggerMode } from './clientGeminiEngine';

class ArabicTTSManager {
  private activeAudioElements: Map<string, HTMLAudioElement> = new Map(); // segmentId -> element
  private lastSpokenSegmentId: string | null = null;
  private speechCache: Map<string, string> = new Map(); // cacheKey -> base64 audio
  private serverCooldownUntil: number = 0;
  private lastRequestTime: number = 0;

  /**
   * Generates speech base64 without playing it. Useful for prefetching or batch generation.
   */
  public async generateSpeechBase64(
    segmentId: string,
    arabicText: string,
    voice: string = 'Fenrir',
    speakerType: SpeakerType = 'male',
    speakerTone: string = '',
    targetDialect: string = 'msa',
    geminiOptions?: {
      apiKey?: string;
      getActiveApiKey?: () => string | undefined;
      onApiKeyQuotaExhausted?: (failedKey: string) => ApiKeyRotationResult | null;
      model?: string;
      preferredTtsEngine?: 'auto' | 'gemini' | 'edge-tts';
      targetLanguage?: string;
      customTargetLanguage?: string;
    }
  ): Promise<string | null> {
    if (!arabicText || !arabicText.trim()) return null;

    const chosenModel = geminiOptions?.model || 'default';
    const engine = geminiOptions?.preferredTtsEngine || 'auto';
    const targetLanguage = geminiOptions?.targetLanguage || 'ar';
    const customTargetLanguage = geminiOptions?.customTargetLanguage || '';
    const cacheKey = `${segmentId}_${arabicText}_${speakerType}_${targetLanguage}_${customTargetLanguage}_${targetDialect}_${chosenModel}_${engine}`;

    let base64Audio =
      this.speechCache.get(cacheKey) ||
      this.speechCache.get(arabicText) ||
      this.speechCache.get(segmentId);

    if (base64Audio) return base64Audio;

    // Resilient generation with automatic sequential key failover + retry for long films
    let keySwitchesUsed = 0;
    for (let attempt = 1; attempt <= 3; attempt++) {
      const now = Date.now();
      const timeSinceLast = now - this.lastRequestTime;
      if (timeSinceLast < 250) {
        await new Promise((r) => setTimeout(r, 250 - timeSinceLast));
      }
      this.lastRequestTime = Date.now();
      const activeKeyForAttempt = geminiOptions?.getActiveApiKey?.() ?? geminiOptions?.apiKey;

      try {
        if (isStandaloneBloggerMode()) {
          const clientRes = await generateTtsClient({
            text: arabicText.trim(),
            voice,
            speakerType,
            speakerTone,
            targetDialect,
            targetLanguage,
            customTargetLanguage,
            apiKey: activeKeyForAttempt,
            model: geminiOptions?.model,
          });

          if (clientRes.isQuotaError) {
            if (activeKeyForAttempt && geminiOptions?.onApiKeyQuotaExhausted && keySwitchesUsed < 25) {
              const rotated = geminiOptions.onApiKeyQuotaExhausted(activeKeyForAttempt);
              if (rotated) {
                keySwitchesUsed += 1;
                attempt -= 1;
                continue;
              }
            }
            if (attempt < 3) {
              await new Promise((r) => setTimeout(r, 2000));
              continue;
            }
            return null;
          }

          if (clientRes.success && clientRes.audioBase64) {
            this.speechCache.set(cacheKey, clientRes.audioBase64);
            this.speechCache.set(arabicText, clientRes.audioBase64);
            this.speechCache.set(segmentId, clientRes.audioBase64);
            return clientRes.audioBase64;
          }
          return null;
        }

        const res = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: arabicText.trim(),
            voice,
            speakerType,
            speakerTone,
            targetDialect,
            targetLanguage,
            customTargetLanguage,
            apiKey: activeKeyForAttempt,
            model: geminiOptions?.model,
            engine,
          }),
        });

        if (res.status === 429) {
          if (activeKeyForAttempt && geminiOptions?.onApiKeyQuotaExhausted && keySwitchesUsed < 25) {
            const rotated = geminiOptions.onApiKeyQuotaExhausted(activeKeyForAttempt);
            if (rotated) {
              keySwitchesUsed += 1;
              attempt -= 1;
              continue;
            }
          }
          if (attempt < 3) {
            // Brief 2s backoff on rate-limit before retry
            await new Promise((r) => setTimeout(r, 2000));
            continue;
          }
          return null;
        }

        if (!res.ok) {
          if (attempt < 3) {
            await new Promise((r) => setTimeout(r, 1000));
            continue;
          }
          return null;
        }

        const data = await res.json().catch(() => ({}));
        if (data && data.success && data.audioBase64) {
          const audioStr: string = String(data.audioBase64);
          this.speechCache.set(cacheKey, audioStr);
          this.speechCache.set(arabicText, audioStr);
          this.speechCache.set(segmentId, audioStr);
          return audioStr;
        }
      } catch (err) {
        console.warn(`Speech generation attempt ${attempt} warning:`, err);
        if (attempt < 3) {
          await new Promise((r) => setTimeout(r, 1500));
        }
      }
    }
    return null;
  }

  /**
   * Speaks Arabic text exclusively using Gemini TTS audio returned from the server.
   * If Gemini TTS is not available or disabled, no non-Gemini voices will be played.
   */
  public async speakArabicText(
    segmentId: string,
    arabicText: string,
    useServerAI: boolean = true,
    voice: string = 'Fenrir',
    speakerType: SpeakerType = 'male',
    speakerTone: string = '',
    onStart?: () => void,
    onEnd?: () => void,
    onAudioReady?: (base64: string) => void,
    targetDialect: string = 'msa',
    geminiOptions?: {
      apiKey?: string;
      model?: string;
      preferredTtsEngine?: 'auto' | 'gemini' | 'edge-tts';
      targetLanguage?: string;
      customTargetLanguage?: string;
    }
  ) {
    if (!arabicText || !arabicText.trim()) {
      onEnd?.();
      return;
    }
    if (this.lastSpokenSegmentId === segmentId) return;

    this.lastSpokenSegmentId = segmentId;

    if (!useServerAI) {
      onEnd?.();
      return;
    }

    try {
      const base64Audio = await this.generateSpeechBase64(
        segmentId,
        arabicText,
        voice,
        speakerType,
        speakerTone,
        targetDialect,
        geminiOptions
      );

      if (base64Audio) {
        onAudioReady?.(base64Audio);
        const mime =
          base64Audio.startsWith('//OEx') || base64Audio.startsWith('SUQz')
            ? 'audio/mp3'
            : 'audio/wav';
        const audio = new Audio(`data:${mime};base64,${base64Audio}`);

        this.activeAudioElements.set(segmentId, audio);

        // Natural persona playback rate adjustments
        if (speakerType === 'child') {
          audio.playbackRate = 1.15;
        } else if (speakerType === 'elder') {
          audio.playbackRate = 0.90;
        } else if (speakerType === 'female') {
          audio.playbackRate = 1.02;
        } else {
          audio.playbackRate = 1.0;
        }

        audio.onplay = () => onStart?.();
        audio.onended = () => {
          this.activeAudioElements.delete(segmentId);
          onEnd?.();
        };
        audio.onerror = () => {
          this.activeAudioElements.delete(segmentId);
          onEnd?.();
        };

        try {
          await audio.play();
        } catch {
          this.activeAudioElements.delete(segmentId);
          onEnd?.();
        }
      } else if (isStandaloneBloggerMode() && typeof window !== 'undefined' && 'speechSynthesis' in window) {
        // Native browser speech synthesis fallback in Blogger standalone mode when Gemini TTS is unavailable
        try {
          window.speechSynthesis.cancel();
          const utterance = new SpeechSynthesisUtterance(arabicText.trim());
          const langCode = geminiOptions?.targetLanguage || 'ar';
          utterance.lang = langCode === 'ar' ? 'ar-SA' : langCode;
          utterance.rate = speakerType === 'child' ? 1.12 : speakerType === 'elder' ? 0.9 : 1.0;
          utterance.pitch = speakerType === 'child' ? 1.25 : speakerType === 'elder' ? 0.85 : speakerType === 'female' ? 1.1 : 0.95;
          utterance.onstart = () => onStart?.();
          utterance.onend = () => onEnd?.();
          utterance.onerror = () => onEnd?.();
          window.speechSynthesis.speak(utterance);
        } catch {
          onEnd?.();
        }
      } else {
        onEnd?.();
      }
    } catch {
      onEnd?.();
    }
  }

  public isServerInCooldown(): boolean {
    return Date.now() < this.serverCooldownUntil;
  }

  public async prefetchArabicText(
    segmentId: string,
    arabicText: string,
    voice: string = 'Fenrir',
    speakerType: SpeakerType = 'male',
    speakerTone: string = '',
    targetDialect: string = 'msa',
    geminiOptions?: {
      apiKey?: string;
      model?: string;
      targetLanguage?: string;
      customTargetLanguage?: string;
    }
  ) {
    if (!arabicText || !arabicText.trim()) return;
    const chosenModel = geminiOptions?.model || 'default';
    const targetLanguage = geminiOptions?.targetLanguage || 'ar';
    const customTargetLanguage = geminiOptions?.customTargetLanguage || '';
    const cacheKey = `${segmentId}_${arabicText}_${speakerType}_${targetLanguage}_${customTargetLanguage}_${targetDialect}_${chosenModel}`;
    if (
      this.speechCache.has(cacheKey) ||
      this.speechCache.has(arabicText) ||
      this.speechCache.has(segmentId)
    ) {
      return;
    }

    try {
      const now = Date.now();
      const hasCustomKey = !!(geminiOptions?.apiKey && geminiOptions.apiKey.length > 5);
      if (!hasCustomKey && now < this.serverCooldownUntil) return;

      const timeSinceLast = now - this.lastRequestTime;
      if (timeSinceLast < 250) return;

      this.lastRequestTime = Date.now();

      if (isStandaloneBloggerMode()) {
        if (!hasCustomKey) return;
        const clientRes = await generateTtsClient({
          text: arabicText,
          voice,
          speakerType,
          speakerTone,
          targetDialect,
          targetLanguage,
          customTargetLanguage,
          apiKey: geminiOptions?.apiKey,
          model: geminiOptions?.model,
        });
        if (clientRes.success && clientRes.audioBase64) {
          this.speechCache.set(cacheKey, clientRes.audioBase64);
          this.speechCache.set(arabicText, clientRes.audioBase64);
          this.speechCache.set(segmentId, clientRes.audioBase64);
        }
        return;
      }

      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: arabicText,
          voice,
          speakerType,
          speakerTone,
          targetDialect,
          targetLanguage,
          customTargetLanguage,
          apiKey: geminiOptions?.apiKey,
          model: geminiOptions?.model,
        }),
      });

      if (res.status === 429) {
        if (!hasCustomKey) {
          this.serverCooldownUntil = Date.now() + 60000;
        }
        return;
      }

      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        if (data && data.success && data.audioBase64) {
          const audioStr: string = String(data.audioBase64);
          this.speechCache.set(cacheKey, audioStr);
          this.speechCache.set(arabicText, audioStr);
          this.speechCache.set(segmentId, audioStr);
        }
      }
    } catch {
      // Prefetch failures are silent
    }
  }

  public stop() {
    this.activeAudioElements.forEach((audio) => {
      audio.pause();
      audio.currentTime = 0;
      audio.src = '';
      audio.load();
    });
    this.activeAudioElements.clear();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }
    this.lastSpokenSegmentId = null;
  }

  public pause() {
    this.activeAudioElements.forEach((audio) => {
      audio.pause();
    });
  }

  public resume() {
    this.activeAudioElements.forEach((audio) => {
      audio.play().catch(() => {});
    });
  }

  public clearCache() {
    this.speechCache.clear();
    this.lastSpokenSegmentId = null;
  }

  public getCachedAudio(key: string): string | undefined {
    return this.speechCache.get(key);
  }

  public setCachedAudio(key: string, base64: string): void {
    this.speechCache.set(key, base64);
  }

  public getSegmentAudio(segmentId: string, arabicText?: string): string | undefined {
    if (this.speechCache.has(segmentId)) {
      return this.speechCache.get(segmentId);
    }
    if (arabicText && this.speechCache.has(arabicText)) {
      return this.speechCache.get(arabicText);
    }
    for (const [key, val] of this.speechCache.entries()) {
      if (key.includes(segmentId) || (arabicText && key.includes(arabicText))) {
        return val;
      }
    }
    return undefined;
  }
}

export const arabicTTS = new ArabicTTSManager();
