export type SpeakerType = 'male' | 'female' | 'child' | 'elder';

export interface SpeakerDialogueLine {
  speakerLabel?: string;
  speakerType?: SpeakerType;
  speakerTone?: string;
  sourceText?: string;
  arabicText: string;
}

export interface SubtitleSegment {
  id: string;
  start: number;       // In seconds
  end: number;         // In seconds
  sourceText: string;  // Detected original language text (e.g. English)
  arabicText: string;  // Translated Arabic text
  sourceLang: string;  // e.g. "en", "ar-EG", "fr", "es"
  dialect?: string;    // e.g. "Colloquial / Slang (عامية)", "Formal (فصحى)"
  confidence: number;  // 0.0 - 1.0
  chunkIndex: number;
  speakerId?: string;        // Unique identifier for the speaker (e.g. 'speaker_1', 'speaker_2')
  speakerType?: SpeakerType; // 'male' (ذكر) | 'female' (أنثى) | 'child' (طفل) | 'elder' (شيخ / مسن)
  speakerTone?: string;      // نبرة الصوت المطابقة للمشهد (وقور، حماسي، طفولي، هادئ)
  speakerName?: string;
  audioBase64?: string;      // Exact synthesized audio cache for playback and export
  voiceName?: 'Kore' | 'Puck' | 'Fenrir' | 'Charon' | 'Zephyr';
  isSimultaneous?: boolean;  // True when 2 speakers are speaking at the same time
  speakerLines?: SpeakerDialogueLine[]; // Separate lines for speaker 1 and speaker 2
  isHidden?: boolean;        // Whether this segment should be hidden from display and exports
}

export type ArabicDialect =
  | 'msa'
  | 'egyptian'
  | 'saudi'
  | 'lebanese'
  | 'syrian'
  | 'yemeni'
  | 'levantine'
  | 'gulf'
  | 'maghrebi'
  | 'auto';

export interface DialectOption {
  id: ArabicDialect;
  name: string;
  englishName: string;
  flag: string;
  badge: string;
  description: string;
  samplePhrase?: string;
}

export const ARABIC_DIALECTS: DialectOption[] = [
  {
    id: 'msa',
    name: 'اللغة العربية الفصحى',
    englishName: 'Modern Standard Arabic',
    flag: '📚',
    badge: 'العربية الفصحى',
    description: 'ترجمة سينمائية فصيحة ومعتمدة ومثالية للأفلام الوثائقية والدراما العالمية والأخبار',
    samplePhrase: 'أهلاً بك، كيف تسير الأمور اليوم؟',
  },
  {
    id: 'egyptian',
    name: 'اللهجة المصرية',
    englishName: 'Egyptian Colloquial',
    flag: '🇪🇬',
    badge: 'مصري',
    description: 'أشهر لهجة دارجة في الوطن العربي، عفوية ومحبوبة للكوميديا والدراما والحوارات الحية',
    samplePhrase: 'إيه يا عم، عامل إيه النهارده؟',
  },
  {
    id: 'saudi',
    name: 'اللهجة السعودية',
    englishName: 'Saudi Dialect',
    flag: '🇸🇦',
    badge: 'سعودي',
    description: 'لهجة سعودية أصيلة بمفرداتها التعبيرية الدارجة والمناسبة للمحتوى الاجتماعي والحواري',
    samplePhrase: 'وش أخبارك يا الغالي، عساك طيب؟',
  },
  {
    id: 'lebanese',
    name: 'اللهجة اللبنانية',
    englishName: 'Lebanese Dialect',
    flag: '🇱🇧',
    badge: 'لبناني',
    description: 'لهجة لبنانية سلسة وأنيقة ومألوفة للسينما والدراما والحوارات العصرية',
    samplePhrase: 'كيفك اليوم؟ شو الأخبار يا معلم؟',
  },
  {
    id: 'syrian',
    name: 'اللهجة السورية',
    englishName: 'Syrian Dialect',
    flag: '🇸🇾',
    badge: 'سوري',
    description: 'لهجة الدبلجة الدرامية السورية الشهيرة بنبرتها الدافئة والمحبوبة في المسلسلات العالمية',
    samplePhrase: 'شلونك يا خال، شو القصة اليوم؟',
  },
  {
    id: 'yemeni',
    name: 'اللهجة اليمنية',
    englishName: 'Yemeni Dialect',
    flag: '🇾🇪',
    badge: 'يمني',
    description: 'لهجة يمنية أصيلة تمتاز بعمقها اللغوي وتعبيراتها الشعبية الغنية والواقعية',
    samplePhrase: 'كيف حالك يا خبير، مو الأخبار؟',
  },
  {
    id: 'maghrebi',
    name: 'اللهجة المغاربية (بيضاء مبسطة)',
    englishName: 'Maghrebi Dialect',
    flag: '🇲🇦',
    badge: 'مغاربي مبسط',
    description: 'صياغة مغاربية بيضاء وسلسة الفهم لكافة مشاهدي شمال إفريقيا',
  },
  {
    id: 'auto',
    name: 'تلقائي حسب المشهد (سياقي ذكي)',
    englishName: 'Context-Adaptive Auto',
    flag: '✨',
    badge: 'سياقي ذكي',
    description: 'يختار الذكاء الاصطناعي اللهجة المثالية تلقائياً بحسب طبيعة الحوار والمشهد',
  },
];

// The 6 core Arabic dialects presented in the Arabic Dialect Selection Popup Modal
export const POPUP_ARABIC_DIALECTS: DialectOption[] = [
  ARABIC_DIALECTS.find((d) => d.id === 'msa')!,
  ARABIC_DIALECTS.find((d) => d.id === 'egyptian')!,
  ARABIC_DIALECTS.find((d) => d.id === 'saudi')!,
  ARABIC_DIALECTS.find((d) => d.id === 'lebanese')!,
  ARABIC_DIALECTS.find((d) => d.id === 'syrian')!,
  ARABIC_DIALECTS.find((d) => d.id === 'yemeni')!,
];

export interface LanguageOption {
  code: string;
  nameAr: string;
  englishName: string;
  nativeName: string;
  flag: string;
  dir: 'rtl' | 'ltr';
}

export const WORLD_LANGUAGES: LanguageOption[] = [
  { code: 'ar', nameAr: 'العربية (الافتراضية)', englishName: 'Arabic', nativeName: 'العربية', flag: '🇸🇦', dir: 'rtl' },
  { code: 'en', nameAr: 'الإنجليزية', englishName: 'English', nativeName: 'English', flag: '🇺🇸', dir: 'ltr' },
  { code: 'fr', nameAr: 'الفرنسية', englishName: 'French', nativeName: 'Français', flag: '🇫🇷', dir: 'ltr' },
  { code: 'es', nameAr: 'الإسبانية', englishName: 'Spanish', nativeName: 'Español', flag: '🇪🇸', dir: 'ltr' },
  { code: 'de', nameAr: 'الألمانية', englishName: 'German', nativeName: 'Deutsch', flag: '🇩🇪', dir: 'ltr' },
  { code: 'it', nameAr: 'الإيطالية', englishName: 'Italian', nativeName: 'Italiano', flag: '🇮🇹', dir: 'ltr' },
  { code: 'tr', nameAr: 'التركية', englishName: 'Turkish', nativeName: 'Türkçe', flag: '🇹🇷', dir: 'ltr' },
  { code: 'ru', nameAr: 'الروسية', englishName: 'Russian', nativeName: 'Русский', flag: '🇷🇺', dir: 'ltr' },
  { code: 'zh', nameAr: 'الصينية (المبسطة)', englishName: 'Chinese (Simplified)', nativeName: '中文', flag: '🇨🇳', dir: 'ltr' },
  { code: 'ja', nameAr: 'اليابانية', englishName: 'Japanese', nativeName: '日本語', flag: '🇯🇵', dir: 'ltr' },
  { code: 'ko', nameAr: 'الكورية', englishName: 'Korean', nativeName: '한국어', flag: '🇰🇷', dir: 'ltr' },
  { code: 'pt', nameAr: 'البرتغالية', englishName: 'Portuguese', nativeName: 'Português', flag: '🇧🇷', dir: 'ltr' },
  { code: 'hi', nameAr: 'الهندية', englishName: 'Hindi', nativeName: 'हिन्दी', flag: '🇮🇳', dir: 'ltr' },
  { code: 'ur', nameAr: 'الأردية', englishName: 'Urdu', nativeName: 'اردو', flag: '🇵🇰', dir: 'rtl' },
  { code: 'fa', nameAr: 'الفارسية', englishName: 'Persian', nativeName: 'فارسی', flag: '🇮🇷', dir: 'rtl' },
  { code: 'id', nameAr: 'الإندونيسية', englishName: 'Indonesian', nativeName: 'Bahasa Indonesia', flag: '🇮🇩', dir: 'ltr' },
  { code: 'ms', nameAr: 'الماليزية', englishName: 'Malay', nativeName: 'Bahasa Melayu', flag: '🇲🇾', dir: 'ltr' },
  { code: 'nl', nameAr: 'الهولندية', englishName: 'Dutch', nativeName: 'Nederlands', flag: '🇳🇱', dir: 'ltr' },
  { code: 'pl', nameAr: 'البولندية', englishName: 'Polish', nativeName: 'Polski', flag: '🇵🇱', dir: 'ltr' },
  { code: 'sv', nameAr: 'السويدية', englishName: 'Swedish', nativeName: 'Svenska', flag: '🇸🇪', dir: 'ltr' },
  { code: 'no', nameAr: 'النرويجية', englishName: 'Norwegian', nativeName: 'Norsk', flag: '🇳🇴', dir: 'ltr' },
  { code: 'da', nameAr: 'الدنماركية', englishName: 'Danish', nativeName: 'Dansk', flag: '🇩🇰', dir: 'ltr' },
  { code: 'fi', nameAr: 'الفنلندية', englishName: 'Finnish', nativeName: 'Suomi', flag: '🇫🇮', dir: 'ltr' },
  { code: 'el', nameAr: 'اليونانية', englishName: 'Greek', nativeName: 'Ελληνικά', flag: '🇬🇷', dir: 'ltr' },
  { code: 'he', nameAr: 'العبرية', englishName: 'Hebrew', nativeName: 'עברית', flag: '🇮🇱', dir: 'rtl' },
  { code: 'uk', nameAr: 'الأوكرانية', englishName: 'Ukrainian', nativeName: 'Українська', flag: '🇺🇦', dir: 'ltr' },
  { code: 'cs', nameAr: 'التشيكية', englishName: 'Czech', nativeName: 'Čeština', flag: '🇨🇿', dir: 'ltr' },
  { code: 'ro', nameAr: 'الرومانية', englishName: 'Romanian', nativeName: 'Română', flag: '🇷🇴', dir: 'ltr' },
  { code: 'hu', nameAr: 'المجرية', englishName: 'Hungarian', nativeName: 'Magyar', flag: '🇭🇺', dir: 'ltr' },
  { code: 'th', nameAr: 'التايلاندية', englishName: 'Thai', nativeName: 'ไทย', flag: '🇹🇭', dir: 'ltr' },
  { code: 'vi', nameAr: 'الفيتنامية', englishName: 'Vietnamese', nativeName: 'Tiếng Việt', flag: '🇻🇳', dir: 'ltr' },
  { code: 'tl', nameAr: 'الفلبينية (تاغالوغ)', englishName: 'Filipino / Tagalog', nativeName: 'Tagalog', flag: '🇵🇭', dir: 'ltr' },
  { code: 'bn', nameAr: 'البنغالية', englishName: 'Bengali', nativeName: 'বাংলা', flag: '🇧🇩', dir: 'ltr' },
  { code: 'ta', nameAr: 'التاميلية', englishName: 'Tamil', nativeName: 'தமிழ்', flag: '🇮🇳', dir: 'ltr' },
  { code: 'sw', nameAr: 'السواحيلية', englishName: 'Swahili', nativeName: 'Kiswahili', flag: '🇰🇪', dir: 'ltr' },
  { code: 'ku', nameAr: 'الكردية', englishName: 'Kurdish', nativeName: 'کوردی', flag: '☀️', dir: 'rtl' },
  { code: 'ps', nameAr: 'البشتوية', englishName: 'Pashto', nativeName: 'پښتو', flag: '🇦🇫', dir: 'rtl' },
  { code: 'am', nameAr: 'الأمهرية', englishName: 'Amharic', nativeName: 'አማርኛ', flag: '🇪🇹', dir: 'ltr' },
  { code: 'so', nameAr: 'الصومالية', englishName: 'Somali', nativeName: 'Soomaali', flag: '🇸🇴', dir: 'ltr' },
  { code: 'az', nameAr: 'الأذربيجانية', englishName: 'Azerbaijani', nativeName: 'Azərbaycanca', flag: '🇦🇿', dir: 'ltr' },
  { code: 'bg', nameAr: 'البلغارية', englishName: 'Bulgarian', nativeName: 'Български', flag: '🇧🇬', dir: 'ltr' },
  { code: 'hr', nameAr: 'الكرواتية', englishName: 'Croatian', nativeName: 'Hrvatski', flag: '🇭🇷', dir: 'ltr' },
  { code: 'sr', nameAr: 'الصربية', englishName: 'Serbian', nativeName: 'Српски', flag: '🇷🇸', dir: 'ltr' },
];

export const RTL_LANGUAGE_CODES = new Set(['ar', 'fa', 'ur', 'he', 'ku', 'ps', 'sd', 'ug', 'yi']);

export function isRtlLanguage(langCode?: string, textSample?: string): boolean {
  const sample = (textSample || '').trim();
  if (sample) {
    const rtlChars = (sample.match(/[\u0591-\u07FF\uFB1D-\uFDFD\uFE70-\uFEFC]/g) || []).length;
    const ltrChars = (sample.match(/[A-Za-z\u00C0-\u024F\u0400-\u04FF\u0370-\u03FF\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF\u0900-\u097F]/g) || []).length;
    if (rtlChars > 0 || ltrChars > 0) {
      return rtlChars >= ltrChars;
    }
  }
  const code = (langCode || 'ar').toLowerCase().split('-')[0];
  if (code === 'custom') return false;
  return RTL_LANGUAGE_CODES.has(code);
}

export function getLanguageInfo(langCode?: string, customName?: string): LanguageOption {
  const code = (langCode || 'ar').trim().toLowerCase();
  if (code === 'auto') {
    return {
      code: 'auto',
      nameAr: 'اكتشاف تلقائي (أي لغة)',
      englishName: 'Auto-Detect (Any Language)',
      nativeName: 'Auto',
      flag: '🌐',
      dir: 'ltr',
    };
  }
  if (code === 'custom') {
    const label = (customName || '').trim() || 'لغة مخصصة';
    return {
      code: 'custom',
      nameAr: label,
      englishName: label,
      nativeName: label,
      flag: '🌍',
      dir: isRtlLanguage(undefined, label) ? 'rtl' : 'ltr',
    };
  }
  const found = WORLD_LANGUAGES.find((l) => l.code === code);
  if (found) return found;
  return WORLD_LANGUAGES[0]; // Arabic default
}

export interface DubbingConfig {
  isEnabled: boolean;             // AI Voice Dubbing active
  adaptiveSpeakerVoice: boolean; // Auto-match speaker persona: male -> male, female -> female, child -> child, elder -> sheikh
  muteOriginalAudio: boolean;     // Full mute option (default false)
  duckOriginalAudio: boolean;     // Automatically lower original audio (Audio Ducking, default true)
  duckVolume: number;             // Ducked volume level (0.05 to 0.30, default 0.15)
  voice: 'Kore' | 'Puck' | 'Fenrir' | 'Charon' | 'Zephyr';
  useServerAI: boolean;           // High-fidelity Gemini TTS vs browser
  volume: number;                 // 0.0 to 1.0 (TTS volume)
  targetDialect?: ArabicDialect;  // Target Arabic dialect accent for voice generation
  targetLanguage?: string;        // Target language ISO code (default 'ar')
}

export interface VideoSample {
  id: string;
  title: string;
  description: string;
  url: string;
  duration: number;
  segments: SubtitleSegment[];
}

export interface SubtitleStyleConfig {
  fontFamily: 'Cairo' | 'Amiri' | 'IBM Plex Sans Arabic';
  fontSize: number;          // in px (e.g. 24)
  textColor: string;         // e.g. "#ffffff"
  backgroundColor: string;   // e.g. "rgba(10, 12, 18, 0.85)"
  backgroundOpacity: number; // 0.2 to 1.0
  showDualLanguage: boolean; // Show both translated and original language
  position: 'bottom' | 'top' | 'custom';
  verticalPosition: number; // 0 (top) to 100 (bottom)
  textShadow: boolean;
  minimalistMode: boolean; // Show only text, hide background and descriptive labels
  safeMargins?: boolean;   // Enforce 10% Broadcast Title-Safe Area margins
}

export const DEFAULT_SUBTITLE_STYLE_CONFIG: SubtitleStyleConfig = {
  fontFamily: 'Cairo',
  fontSize: 26,
  textColor: '#ffffff',
  backgroundColor: 'rgba(10, 14, 22, 0.82)',
  backgroundOpacity: 0.85,
  showDualLanguage: false,
  position: 'bottom',
  verticalPosition: 85,
  textShadow: true,
  minimalistMode: true,
  safeMargins: true,
};

export interface WhisperConfig {
  modelSize: 'tiny' | 'base' | 'small' | 'medium';
  device: 'cpu' | 'cuda';
  chunkDuration: number;     // in seconds (3 to 6)
  chunkOverlap: number;      // in seconds (0.2 to 1.0)
  beamSize: number;
  vadFilter: boolean;
  sourceLanguage?: string;         // 'auto' (default) | ISO code | 'custom'
  customSourceLanguage?: string;   // Free-text source language when sourceLanguage === 'custom'
  targetLanguage?: string;         // ISO code (default 'ar' = Arabic) | 'custom'
  customTargetLanguage?: string;   // Free-text target language when targetLanguage === 'custom'
  targetDialect: ArabicDialect;    // Selected Arabic dialect when targetLanguage === 'ar'
}

export interface ApiKeyItem {
  id: string;
  name: string;
  key: string;
  createdAt: number;
}

export interface ApiKeyRotationResult {
  apiKey: string;
  keyId: string;
  keyName: string;
  index: number;
  total: number;
}

export interface GeminiSettingsConfig {
  activeKeyId: string; // 'default' or custom ID
  customKeys: ApiKeyItem[];
  transcriptionModel: string; // e.g. 'models/gemini-4-hydrogen', 'models/gemini-3.1-flash-lite', etc.
  customTranscriptionModel?: string;
  ttsModel: string; // e.g. 'gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts', etc.
  customTtsModel?: string;
  deepseekKey?: string;
  groqKey?: string;
  preferredProvider: 'gemini' | 'deepseek' | 'groq';
  preferredTtsEngine?: 'auto' | 'gemini' | 'edge-tts';
  uncensoredMode?: boolean;               // Disable optional safety filters & instruct verbatim cinema translation
  enforceGlobalStandardsInAI?: boolean;   // Instruct AI to follow Netflix/BBC 42 CPL & 20 CPS rules
}

export const DEFAULT_GEMINI_CONFIG: GeminiSettingsConfig = {
  activeKeyId: 'default',
  customKeys: [],
  transcriptionModel: 'models/gemini-4-hydrogen',
  customTranscriptionModel: '',
  ttsModel: 'models/gemini-3.8-flash-tts',
  customTtsModel: '',
  deepseekKey: '',
  groqKey: '',
  preferredProvider: 'gemini',
  preferredTtsEngine: 'auto',
  uncensoredMode: false,
  enforceGlobalStandardsInAI: true,
};

export interface ThreadMetric {
  threadName: string;
  status: 'idle' | 'processing' | 'buffering' | 'emitting';
  activeChunk?: { start: number; end: number };
  cpuUsage: number;
  latencyMs: number;
}

export interface AcousticWaveformBin {
  timeStart: number;
  timeEnd: number;
  rms: number;
  peak: number;
  zcr: number;
  kind: 'speech' | 'whisper' | 'silence';
}

export interface DeepAudioAnalysis {
  duration: number;
  sampleRate: number;
  source: 'local-webaudio' | 'server-ffmpeg';
  waveformBins: AcousticWaveformBin[];
  speechIntervals: Array<{ start: number; end: number; kind: 'speech' | 'whisper' }>;
  silenceBoundaries: number[];
  activeSpeechSec: number;
  whisperSec: number;
  silentSec: number;
  speechRatio: number;
  peakDb: number;
  avgDb: number;
  estimatedActiveChunks: number;
  estimatedSkippedChunks: number;
  analyzedAt: number;
}

export interface AudioPreAnalysisProgress {
  status: 'idle' | 'analyzing' | 'ready' | 'error';
  percent: number;
  stageLabel: string;
  detail: string;
}

