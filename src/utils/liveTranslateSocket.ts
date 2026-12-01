import { SubtitleSegment, ApiKeyRotationResult } from '../types';
import { postTranscribeBinary } from './audioProcessor';
import { isStandaloneBloggerMode, transcribeAudioClient } from './clientGeminiEngine';

export interface LiveTranslateConfig {
  sourceLanguage?: string;
  customSourceLanguage?: string;
  targetLanguage?: string;
  customTargetLanguage?: string;
  targetDialect: string;
  apiKey?: string;
  getActiveApiKey?: () => string | undefined;
  onApiKeyQuotaExhausted?: (failedKey: string) => ApiKeyRotationResult | null;
  deepseekKey?: string;
  groqKey?: string;
  preferredProvider?: string;
  model?: string;
  uncensoredMode?: boolean;
  enforceGlobalStandardsInAI?: boolean;
}

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

export type LiveTransport = 'websocket' | 'http';

export class LiveTranslateSocketClient {
  private socket: WebSocket | null = null;
  private status: ConnectionStatus = 'disconnected';
  private transport: LiveTransport = 'websocket';
  private config: LiveTranslateConfig;
  private onSubtitleReceived?: (segments: SubtitleSegment[], range: { start: number; end: number }) => void;
  private onChunkCompleted?: (chunkId: string, range: { start: number; end: number }, segmentsCount: number) => void;
  private onStatusChange?: (status: ConnectionStatus, message?: string) => void;
  private pendingChunks = new Set<string>();
  private isIntentionalDisconnect = false;
  private wsConnectionTimeout: NodeJS.Timeout | null = null;
  private abortController: AbortController = new AbortController();

  constructor(
    config: LiveTranslateConfig,
    onSubtitleReceived?: (segments: SubtitleSegment[], range: { start: number; end: number }) => void,
    onStatusChange?: (status: ConnectionStatus, message?: string) => void,
    onChunkCompleted?: (chunkId: string, range: { start: number; end: number }, segmentsCount: number) => void
  ) {
    this.config = config;
    this.onSubtitleReceived = onSubtitleReceived;
    this.onStatusChange = onStatusChange;
    this.onChunkCompleted = onChunkCompleted;
  }

  public updateConfig(newConfig: Partial<LiveTranslateConfig>) {
    this.config = { ...this.config, ...newConfig };
  }

  private fallbackToHttpTransport() {
    if (this.socket) {
      try {
        this.socket.onopen = null;
        this.socket.onmessage = null;
        this.socket.onerror = null;
        this.socket.onclose = null;
        this.socket.close();
      } catch {}
      this.socket = null;
    }
    if (this.wsConnectionTimeout) {
      clearTimeout(this.wsConnectionTimeout);
      this.wsConnectionTimeout = null;
    }
    this.transport = 'http';
    this.status = 'connected';
    this.onStatusChange?.('connected', 'متصل بالبث المباشر للترجمة الفورية (قناة الاستباق الفوري)');
  }

  public connect() {
    if (isStandaloneBloggerMode()) {
      this.isIntentionalDisconnect = false;
      this.abortController = new AbortController();
      this.transport = 'http';
      this.status = 'connected';
      this.onStatusChange?.('connected', 'متصل بالترجمة الفورية المباشرة (الوضع المستقل داخل المتصفح)');
      return;
    }

    if (this.transport === 'http') {
      this.status = 'connected';
      this.onStatusChange?.('connected', 'متصل بالبث المباشر للترجمة الفورية (قناة الاستباق الفوري)');
      return;
    }

    if (this.socket && (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING)) {
      return;
    }

    this.isIntentionalDisconnect = false;
    this.abortController = new AbortController();
    this.status = 'connecting';
    this.onStatusChange?.('connecting', 'جاري تهيئة قناة البث المباشر للترجمة...');

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.host;
    const wsUrl = `${protocol}//${host}/ws/live-translate`;

    try {
      this.socket = new WebSocket(wsUrl);

      // Fast fallback timer if WebSocket handshake hangs or is delayed by VPN/proxy
      this.wsConnectionTimeout = setTimeout(() => {
        if (this.status !== 'connected' && !this.isIntentionalDisconnect) {
          this.fallbackToHttpTransport();
        }
      }, 1200);

      this.socket.onopen = () => {
        if (this.wsConnectionTimeout) {
          clearTimeout(this.wsConnectionTimeout);
          this.wsConnectionTimeout = null;
        }
        this.status = 'connected';
        this.transport = 'websocket';
        this.onStatusChange?.('connected', 'متصل بالبث المباشر للترجمة الفورية (WebSocket Live Connected)');
        
        this.socket?.send(JSON.stringify({
          type: 'init',
          ...this.config
        }));
      };

      this.socket.onmessage = (event) => {
        if (this.isIntentionalDisconnect) return;
        try {
          const msg = JSON.parse(event.data);
          
          if (msg.type === 'connected') {
            this.onStatusChange?.('connected', msg.message);
          } else if (msg.type === 'status') {
            this.onStatusChange?.('connected', msg.message);
          } else if (msg.type === 'chunk_result' && msg.success) {
            if (this.isIntentionalDisconnect) return;
            const rawSegments: SubtitleSegment[] = msg.data?.segments || [];
            const range = msg.range || { start: 0, end: 0 };
            
            if (rawSegments.length > 0) {
              this.onSubtitleReceived?.(rawSegments, range);
            }
            if (msg.chunkId) {
              this.pendingChunks.delete(msg.chunkId);
              this.onChunkCompleted?.(msg.chunkId, range, rawSegments.length);
            }
          } else if (msg.type === 'error') {
            const errStr = String(msg.error || msg.message || '');
            const isQuota = Boolean(
              msg.isQuotaError ||
              errStr.includes('429') ||
              errStr.includes('RESOURCE_EXHAUSTED') ||
              errStr.includes('Daily Quota') ||
              errStr.includes('حد الاستخدام المجاني')
            );
            const activeKey = this.config.getActiveApiKey?.() ?? this.config.apiKey ?? '';
            if (isQuota && this.config.onApiKeyQuotaExhausted) {
              const rotated = this.config.onApiKeyQuotaExhausted(activeKey);
              if (rotated) {
                this.config.apiKey = rotated.apiKey;
                this.onStatusChange?.(
                  'connected',
                  `انتهت حصة المفتاح السابق — تم الانتقال تلقائياً إلى «${rotated.keyName}» (${rotated.index}/${rotated.total})`
                );
                if (this.socket && this.socket.readyState === WebSocket.OPEN) {
                  try {
                    this.socket.send(JSON.stringify({ type: 'init', ...this.config }));
                  } catch {}
                }
              }
            }
            if (msg.chunkId) {
              this.pendingChunks.delete(msg.chunkId);
              this.onChunkCompleted?.(msg.chunkId, { start: 0, end: 0 }, 0);
            }
          }
        } catch {}
      };

      this.socket.onerror = () => {
        // Transparently switch to HTTP live transport without breaking or polluting logs
        this.fallbackToHttpTransport();
      };

      this.socket.onclose = () => {
        if (!this.isIntentionalDisconnect && this.transport === 'websocket') {
          this.fallbackToHttpTransport();
        }
      };
    } catch {
      this.fallbackToHttpTransport();
    }
  }

  public sendAudioChunk(
    chunkId: string,
    wavBase64: string,
    startSec: number,
    endSec: number,
    compactBytes?: Uint8Array
  ): boolean {
    if (this.pendingChunks.has(chunkId)) {
      return false;
    }

    this.pendingChunks.add(chunkId);

    const resolvedActiveKey = this.config.getActiveApiKey?.() ?? this.config.apiKey;

    // If WebSocket is open and active, stream via WebSocket
    if (this.transport === 'websocket' && this.socket && this.socket.readyState === WebSocket.OPEN) {
      try {
        this.socket.send(JSON.stringify({
          type: 'translate_chunk',
          chunkId,
          audioBase64: wavBase64,
          mimeType: 'audio/wav',
          start: startSec,
          end: endSec,
          sourceLanguage: this.config.sourceLanguage || 'auto',
          customSourceLanguage: this.config.customSourceLanguage,
          targetLanguage: this.config.targetLanguage || 'ar',
          customTargetLanguage: this.config.customTargetLanguage,
          targetDialect: this.config.targetDialect,
          apiKey: resolvedActiveKey,
          deepseekKey: this.config.deepseekKey,
          groqKey: this.config.groqKey,
          preferredProvider: this.config.preferredProvider,
          model: this.config.model,
          uncensoredMode: this.config.uncensoredMode,
          enforceGlobalStandardsInAI: this.config.enforceGlobalStandardsInAI,
        }));
        return true;
      } catch {
        // Fall back to HTTP if WebSocket send throws
        this.fallbackToHttpTransport();
      }
    }

    // Ultra-compact binary + gzip HTTP streaming when compactBytes is available
    if (compactBytes && compactBytes.byteLength > 0) {
      const sendBinaryWithRotation = async () => {
        for (let keyAttempt = 0; keyAttempt < 25; keyAttempt++) {
          const attemptKey = this.config.getActiveApiKey?.() ?? this.config.apiKey;
          try {
            const json = await postTranscribeBinary(
              compactBytes,
              {
                mimeType: 'audio/wav',
                alreadyBoosted: true,
                sourceLanguage: this.config.sourceLanguage || 'auto',
                customSourceLanguage: this.config.customSourceLanguage,
                targetLanguage: this.config.targetLanguage || 'ar',
                customTargetLanguage: this.config.customTargetLanguage,
                targetDialect: this.config.targetDialect,
                apiKey: attemptKey,
                deepseekKey: this.config.deepseekKey,
                groqKey: this.config.groqKey,
                preferredProvider: this.config.preferredProvider,
                model: this.config.model,
                uncensoredMode: this.config.uncensoredMode,
                enforceGlobalStandardsInAI: this.config.enforceGlobalStandardsInAI,
              },
              this.abortController.signal
            );
            this.pendingChunks.delete(chunkId);
            if (this.isIntentionalDisconnect) return;
            const rawSegments: SubtitleSegment[] = (json.data?.segments || []).map((seg: any) => ({
              ...seg,
              start: Number(((seg.start || 0) + startSec).toFixed(2)),
              end: Number(((seg.end || 0) + startSec).toFixed(2)),
            }));
            const range = { start: startSec, end: endSec };
            if (rawSegments.length > 0) {
              this.onSubtitleReceived?.(rawSegments, range);
            }
            this.onChunkCompleted?.(chunkId, range, rawSegments.length);
            return;
          } catch (err: any) {
            const msg = String(err?.message || err || '');
            const isQuota = Boolean(
              err?.isQuotaError ||
              err?.status === 429 ||
              msg.includes('429') ||
              msg.includes('RESOURCE_EXHAUSTED') ||
              msg.includes('Daily Quota')
            );
            if (isQuota && attemptKey && this.config.onApiKeyQuotaExhausted) {
              const rotated = this.config.onApiKeyQuotaExhausted(attemptKey);
              if (rotated) {
                this.config.apiKey = rotated.apiKey;
                this.onStatusChange?.(
                  'connected',
                  `تم الانتقال تلقائياً إلى المفتاح «${rotated.keyName}» (${rotated.index}/${rotated.total})`
                );
                continue;
              }
            }
            this.pendingChunks.delete(chunkId);
            if (this.isIntentionalDisconnect) return;
            this.onChunkCompleted?.(chunkId, { start: startSec, end: endSec }, 0);
            return;
          }
        }
      };
      void sendBinaryWithRotation();
      return true;
    }

    // High-speed HTTP streaming pipeline fallback with automatic key rotation
    const sendHttpFallbackWithRotation = async () => {
      for (let keyAttempt = 0; keyAttempt < 25; keyAttempt++) {
        const attemptKey = this.config.getActiveApiKey?.() ?? this.config.apiKey;
        try {
          if (isStandaloneBloggerMode()) {
            const data = await transcribeAudioClient({
              audioBase64: wavBase64,
              mimeType: 'audio/wav',
              sourceLanguage: this.config.sourceLanguage || 'auto',
              customSourceLanguage: this.config.customSourceLanguage,
              targetLanguage: this.config.targetLanguage || 'ar',
              customTargetLanguage: this.config.customTargetLanguage,
              targetDialect: this.config.targetDialect,
              apiKey: attemptKey,
              model: this.config.model,
              uncensoredMode: this.config.uncensoredMode,
              enforceGlobalStandardsInAI: this.config.enforceGlobalStandardsInAI,
              signal: this.abortController.signal,
            });
            this.pendingChunks.delete(chunkId);
            if (this.isIntentionalDisconnect) return;
            const rawSegments: SubtitleSegment[] = (data.data?.segments || []).map((seg: any) => ({
              ...seg,
              start: Number(((seg.start || 0) + startSec).toFixed(2)),
              end: Number(((seg.end || 0) + startSec).toFixed(2)),
            }));
            const range = { start: startSec, end: endSec };
            if (rawSegments.length > 0) {
              this.onSubtitleReceived?.(rawSegments, range);
            }
            this.onChunkCompleted?.(chunkId, range, rawSegments.length);
            return;
          }

          const res = await fetch('/api/live-translate-chunk', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: this.abortController.signal,
            body: JSON.stringify({
              chunkId,
              audioBase64: wavBase64,
              mimeType: 'audio/wav',
              start: startSec,
              end: endSec,
              sourceLanguage: this.config.sourceLanguage || 'auto',
              customSourceLanguage: this.config.customSourceLanguage,
              targetLanguage: this.config.targetLanguage || 'ar',
              customTargetLanguage: this.config.customTargetLanguage,
              targetDialect: this.config.targetDialect,
              apiKey: attemptKey,
              deepseekKey: this.config.deepseekKey,
              groqKey: this.config.groqKey,
              preferredProvider: this.config.preferredProvider,
              model: this.config.model,
              uncensoredMode: this.config.uncensoredMode,
              enforceGlobalStandardsInAI: this.config.enforceGlobalStandardsInAI,
            }),
          });
          const data = await res.json().catch(() => ({}));
          const isQuota = Boolean(
            res.status === 429 ||
            data?.isQuotaError ||
            String(data?.error || '').includes('429') ||
            String(data?.error || '').includes('RESOURCE_EXHAUSTED')
          );
          if (isQuota && attemptKey && this.config.onApiKeyQuotaExhausted) {
            const rotated = this.config.onApiKeyQuotaExhausted(attemptKey);
            if (rotated) {
              this.config.apiKey = rotated.apiKey;
              this.onStatusChange?.(
                'connected',
                `تم الانتقال تلقائياً إلى المفتاح «${rotated.keyName}» (${rotated.index}/${rotated.total})`
              );
              continue;
            }
          }
          this.pendingChunks.delete(chunkId);
          if (this.isIntentionalDisconnect) return;
          if (data && data.success) {
            const rawSegments: SubtitleSegment[] = data.data?.segments || [];
            const range = data.range || { start: startSec, end: endSec };
            if (rawSegments.length > 0) {
              this.onSubtitleReceived?.(rawSegments, range);
            }
            this.onChunkCompleted?.(chunkId, range, rawSegments.length);
          } else {
            this.onChunkCompleted?.(chunkId, { start: startSec, end: endSec }, 0);
          }
          return;
        } catch (err: any) {
          const errStr = String(err?.message || err || '');
          const isQuota = Boolean(
            err?.isQuotaError ||
            err?.status === 429 ||
            errStr.includes('429') ||
            errStr.includes('RESOURCE_EXHAUSTED')
          );
          if (isQuota && attemptKey && this.config.onApiKeyQuotaExhausted) {
            const rotated = this.config.onApiKeyQuotaExhausted(attemptKey);
            if (rotated) {
              this.config.apiKey = rotated.apiKey;
              this.onStatusChange?.(
                'connected',
                `تم الانتقال تلقائياً إلى المفتاح «${rotated.keyName}» (${rotated.index}/${rotated.total})`
              );
              continue;
            }
          }
          this.pendingChunks.delete(chunkId);
          if (this.isIntentionalDisconnect) return;
          this.onChunkCompleted?.(chunkId, { start: startSec, end: endSec }, 0);
          return;
        }
      }
    };
    void sendHttpFallbackWithRotation();

    return true;
  }

  public disconnect() {
    this.isIntentionalDisconnect = true;
    try {
      this.abortController.abort();
    } catch {}
    if (this.wsConnectionTimeout) {
      clearTimeout(this.wsConnectionTimeout);
      this.wsConnectionTimeout = null;
    }
    if (this.socket) {
      try {
        this.socket.onmessage = null;
        this.socket.onopen = null;
        this.socket.onerror = null;
        this.socket.onclose = null;
        this.socket.close();
      } catch {}
      this.socket = null;
    }
    this.status = 'disconnected';
    this.transport = 'websocket';
    this.pendingChunks.clear();
    this.onStatusChange?.('disconnected', 'تم إيقاف البث المباشر للترجمة.');
  }

  public isConnected(): boolean {
    return this.transport === 'http' || (this.socket !== null && this.socket.readyState === WebSocket.OPEN);
  }

  public getStatus(): ConnectionStatus {
    return this.status;
  }
}
