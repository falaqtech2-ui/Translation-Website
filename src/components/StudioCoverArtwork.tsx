import React from 'react';

/**
 * Custom-drawn, theme-adaptive editorial vector artwork for the TranslatAR Studio Cover,
 * Promotional Capability Cards, 4-Step Workflow, and Illustrated FAQ Cards.
 */

export const CoverHeroIllustration: React.FC = () => (
  <svg
    viewBox="0 0 560 360"
    role="img"
    aria-label="رسم توضيحي ترويجي لواجهة TranslatAR Studio: تفريغ صوتي، ترجمة متعددة اللهجات، دبلجة متزامنة، وتصدير الفيديو"
    className="w-full h-full select-none"
  >
    {/* Canvas Backing */}
    <rect
      x="6"
      y="6"
      width="548"
      height="348"
      rx="20"
      className="fill-[#E5F4F7] dark:fill-[#071F24] stroke-[#9CC8CF] dark:stroke-[#1C5560]"
      strokeWidth="1.5"
    />

    {/* Subtle Drafting Grid */}
    <g className="stroke-[#9CC8CF]/35 dark:stroke-[#1C5560]/45" strokeWidth="1">
      <line x1="6" y1="68" x2="554" y2="68" />
      <line x1="6" y1="262" x2="554" y2="262" />
      <line x1="186" y1="68" x2="186" y2="354" />
    </g>

    {/* Top Studio Bar Mockup */}
    <rect
      x="24"
      y="22"
      width="512"
      height="34"
      rx="10"
      className="fill-[#FFFFFF] dark:fill-[#0D3037] stroke-[#9CC8CF] dark:stroke-[#1E5B66]"
      strokeWidth="1.2"
    />
    {/* Studio Language Chips inside SVG */}
    <rect x="382" y="29" width="142" height="20" rx="6" fill="#0D4A52" />
    <text
      x="453"
      y="43"
      textAnchor="middle"
      className="fill-white text-[10px] font-bold"
      style={{ fontFamily: 'Cairo, sans-serif' }}
    >
      ترجمة ودبلجة متعددة اللغات
    </text>

    <rect
      x="270"
      y="29"
      width="102"
      height="20"
      rx="6"
      className="fill-[#D2EBEF] dark:fill-[#134650]"
    />
    <text
      x="321"
      y="42.5"
      textAnchor="middle"
      className="fill-[#062B31] dark:fill-[#CBEFF4] text-[9.5px] font-bold"
      style={{ fontFamily: 'Cairo, sans-serif' }}
    >
      العربية · اللهجة السعودية
    </text>

    <rect x="36" y="29" width="66" height="20" rx="6" fill="#0C822E" />
    <text
      x="69"
      y="42.5"
      textAnchor="middle"
      className="fill-white text-[9.5px] font-bold"
      style={{ fontFamily: 'Cairo, sans-serif' }}
    >
      تصدير MP4
    </text>

    <rect x="110" y="29" width="54" height="20" rx="6" fill="#0077B6" />
    <text
      x="137"
      y="42.5"
      textAnchor="middle"
      className="fill-white text-[9.5px] font-bold"
      style={{ fontFamily: 'JetBrains Mono, monospace' }}
    >
      SRT/VTT
    </text>

    {/* Right Panel: Side Transcript Cards */}
    <rect
      x="24"
      y="82"
      width="148"
      height="168"
      rx="12"
      className="fill-[#F2FAFB] dark:fill-[#0B2A30] stroke-[#9CC8CF] dark:stroke-[#1E5B66]"
      strokeWidth="1.2"
    />
    <text
      x="158"
      y="101"
      textAnchor="end"
      className="fill-[#062B31] dark:fill-[#E5F8FA] text-[10px] font-extrabold"
      style={{ fontFamily: 'Cairo, sans-serif' }}
    >
      بطاقات الحوار المتزامنة
    </text>

    {/* Card 1 */}
    <rect
      x="34"
      y="110"
      width="128"
      height="40"
      rx="8"
      className="fill-[#FFFFFF] dark:fill-[#071F24] stroke-[#0086C9]"
      strokeWidth="1.2"
    />
    <text x="42" y="123" className="fill-[#0077B6] dark:fill-[#38C6F4] text-[8.5px] font-mono font-bold">
      00:12 - 00:16
    </text>
    <text
      x="154"
      y="141"
      textAnchor="end"
      className="fill-[#062B31] dark:fill-white text-[9.5px] font-bold"
      style={{ fontFamily: 'Cairo, sans-serif' }}
    >
      مرحباً بكم في العرض الجديد
    </text>

    {/* Card 2 */}
    <rect
      x="34"
      y="156"
      width="128"
      height="40"
      rx="8"
      className="fill-[#FFFFFF] dark:fill-[#071F24] stroke-[#9CC8CF] dark:stroke-[#1C5560]"
      strokeWidth="1"
    />
    <text x="42" y="169" className="fill-[#225159] dark:fill-[#8DC4CC] text-[8.5px] font-mono font-bold">
      00:17 - 00:22
    </text>
    <text
      x="154"
      y="187"
      textAnchor="end"
      className="fill-[#1E4C54] dark:fill-[#CBEFF4] text-[9.5px] font-semibold"
      style={{ fontFamily: 'Cairo, sans-serif' }}
    >
      نستعرض اليوم دقة الصوت
    </text>

    {/* Card 3 */}
    <rect
      x="34"
      y="202"
      width="128"
      height="38"
      rx="8"
      className="fill-[#DFF5E6] dark:fill-[#0A2E1A] stroke-[#0E9435]/60"
      strokeWidth="1"
    />
    <text
      x="98"
      y="225"
      textAnchor="middle"
      className="fill-[#074A1C] dark:fill-[#8EEAA5] text-[9.5px] font-bold"
      style={{ fontFamily: 'Cairo, sans-serif' }}
    >
      ✓ مطابقة معايير Netflix
    </text>

    {/* Left Main Video Screen Stage */}
    <rect
      x="202"
      y="82"
      width="334"
      height="168"
      rx="14"
      fill="#062429"
      stroke="#19626C"
      strokeWidth="1.5"
    />

    {/* Stylized Cinema Subject inside Player */}
    <rect x="214" y="94" width="310" height="144" rx="10" fill="#0A343B" />
    {/* Diagonal architectural rays */}
    <path d="M214 238 L315 94 L390 94 L290 238 Z" fill="#0D4A52" opacity="0.55" />
    <path d="M350 238 L445 94 L515 94 L425 238 Z" fill="#005CB9" opacity="0.22" />

    {/* Play Anchor Ring */}
    <circle cx="369" cy="146" r="24" fill="#0D4A52" stroke="#38C6F4" strokeWidth="2" />
    <polygon points="363,136 381,146 363,156" fill="#FFFFFF" />

    {/* Floating Subtitle Overlay inside Player */}
    <rect x="244" y="186" width="250" height="40" rx="8" fill="#031417" fillOpacity="0.88" stroke="#1E5B66" strokeWidth="1" />
    <text
      x="369"
      y="205"
      textAnchor="middle"
      className="fill-white text-[11px] font-extrabold"
      style={{ fontFamily: 'Cairo, sans-serif' }}
    >
      ترجمة ودبلجة فورية دقيقة باللهجة التي تختارها
    </text>
    <text
      x="369"
      y="219"
      textAnchor="middle"
      className="fill-[#7AD9F5] text-[8.5px] font-mono"
    >
      00:12.400 → 00:16.850 · Dual Speaker Sync
    </text>

    {/* Bottom Strip: Acoustic VAD Waveform & Dubbing Mixer */}
    <rect
      x="24"
      y="274"
      width="148"
      height="66"
      rx="12"
      className="fill-[#FFFFFF] dark:fill-[#0B2A30] stroke-[#9CC8CF] dark:stroke-[#1E5B66]"
      strokeWidth="1.2"
    />
    <text
      x="160"
      y="293"
      textAnchor="end"
      className="fill-[#2D2A7D] dark:fill-[#A39FFF] text-[9.5px] font-extrabold"
      style={{ fontFamily: 'Cairo, sans-serif' }}
    >
      مازج الصوت المزدوج
    </text>
    {/* Slider 1 */}
    <rect x="36" y="303" width="124" height="6" rx="3" className="fill-[#D2EBEF] dark:fill-[#134650]" />
    <rect x="36" y="303" width="108" height="6" rx="3" fill="#0C822E" />
    <circle cx="144" cy="306" r="5" fill="#FFFFFF" stroke="#0C822E" strokeWidth="2" />
    {/* Slider 2 */}
    <rect x="36" y="321" width="124" height="6" rx="3" className="fill-[#D2EBEF] dark:fill-[#134650]" />
    <rect x="36" y="321" width="38" height="6" rx="3" fill="#EB8900" />
    <circle cx="74" cy="324" r="5" fill="#FFFFFF" stroke="#EB8900" strokeWidth="2" />

    {/* Bottom Right: VAD Waveform Timeline */}
    <rect
      x="202"
      y="274"
      width="334"
      height="66"
      rx="12"
      className="fill-[#FFFFFF] dark:fill-[#0B2A30] stroke-[#9CC8CF] dark:stroke-[#1E5B66]"
      strokeWidth="1.2"
    />
    <text
      x="524"
      y="292"
      textAnchor="end"
      className="fill-[#062B31] dark:fill-[#E5F8FA] text-[9.5px] font-extrabold"
      style={{ fontFamily: 'Cairo, sans-serif' }}
    >
      المخطط الموجي الذكي (VAD) — التقاط الكلام والهمس
    </text>
    {/* Waveform Bars */}
    <g>
      {[
        12, 22, 16, 28, 18, 8, 6, 24, 30, 19, 14, 26, 20, 9, 7, 25, 31, 22, 14, 27, 17, 10, 23, 29, 15, 11, 21, 26, 13, 8, 22, 27, 16,
      ].map((h, i) => (
        <rect
          key={i}
          x={216 + i * 9.3}
          y={330 - h}
          width="5.5"
          height={h}
          rx="2.5"
          fill={i >= 7 && i <= 12 ? '#EB8900' : h < 10 ? '#9CC8CF' : '#0086C9'}
          opacity={h < 10 ? 0.55 : 0.92}
        />
      ))}
    </g>
  </svg>
);

export const CapabilityDrawingASR: React.FC = () => (
  <svg viewBox="0 0 360 128" aria-hidden="true" className="w-full h-full">
    <rect
      x="1"
      y="1"
      width="358"
      height="126"
      rx="12"
      className="fill-[#E1F2F5] dark:fill-[#071D22] stroke-[#9CC8CF] dark:stroke-[#1E5B66]"
      strokeWidth="1.2"
    />
    {/* Soundwave Path */}
    <g transform="translate(18, 28)">
      {[18, 34, 48, 28, 12, 8, 42, 56, 36, 20, 10, 44, 52, 30, 16].map((h, i) => (
        <rect
          key={i}
          x={i * 11}
          y={64 - h}
          width="6"
          height={h}
          rx="3"
          fill={h < 16 ? '#EB8900' : '#0077B6'}
        />
      ))}
      <text
        x="82"
        y="80"
        textAnchor="middle"
        className="fill-[#225159] dark:fill-[#8DC4CC] text-[9px] font-bold"
        style={{ fontFamily: 'Cairo, sans-serif' }}
      >
        تضخيم الهمسات وكشف التوقيت
      </text>
    </g>

    {/* Dual Speaker Cards */}
    <rect
      x="202"
      y="20"
      width="140"
      height="38"
      rx="8"
      className="fill-white dark:fill-[#0D3037] stroke-[#0086C9]"
      strokeWidth="1.2"
    />
    <text x="332" y="36" textAnchor="end" className="fill-[#0077B6] dark:fill-[#38C6F4] text-[9px] font-bold" style={{ fontFamily: 'Cairo, sans-serif' }}>
      المتحدث 1 · 00:08.2
    </text>
    <text x="332" y="50" textAnchor="end" className="fill-[#062B31] dark:fill-white text-[9.5px] font-extrabold" style={{ fontFamily: 'Cairo, sans-serif' }}>
      هل سمعت تفاصيل الخطة؟
    </text>

    <rect
      x="202"
      y="68"
      width="140"
      height="38"
      rx="8"
      className="fill-white dark:fill-[#0D3037] stroke-[#0C822E]"
      strokeWidth="1.2"
    />
    <text x="332" y="84" textAnchor="end" className="fill-[#0C822E] dark:fill-[#56D364] text-[9px] font-bold" style={{ fontFamily: 'Cairo, sans-serif' }}>
      المتحدث 2 · 00:11.6
    </text>
    <text x="332" y="98" textAnchor="end" className="fill-[#062B31] dark:fill-white text-[9.5px] font-extrabold" style={{ fontFamily: 'Cairo, sans-serif' }}>
      نعم، وسنبدأ التنفيذ فوراً.
    </text>
  </svg>
);

export const CapabilityDrawingDialects: React.FC = () => (
  <svg viewBox="0 0 360 128" aria-hidden="true" className="w-full h-full">
    <rect
      x="1"
      y="1"
      width="358"
      height="126"
      rx="12"
      className="fill-[#E1F2F5] dark:fill-[#071D22] stroke-[#9CC8CF] dark:stroke-[#1E5B66]"
      strokeWidth="1.2"
    />
    {/* Globe Emblem on Left */}
    <circle cx="62" cy="64" r="34" fill="#0D4A52" />
    <ellipse cx="62" cy="64" rx="16" ry="34" fill="none" stroke="#38C6F4" strokeWidth="1.5" />
    <line x1="28" y1="64" x2="96" y2="64" stroke="#38C6F4" strokeWidth="1.5" />
    <line x1="34" y1="48" x2="90" y2="48" stroke="#38C6F4" strokeWidth="1" opacity="0.7" />
    <line x1="34" y1="80" x2="90" y2="80" stroke="#38C6F4" strokeWidth="1" opacity="0.7" />
    <text x="62" y="114" textAnchor="middle" className="fill-[#062B31] dark:fill-[#CBEFF4] text-[9px] font-bold" style={{ fontFamily: 'Cairo, sans-serif' }}>
      +40 لغة عالمية
    </text>

    {/* Connecting Lines */}
    <path d="M98 64 L132 34 M98 64 L132 64 M98 64 L132 94" stroke="#0086C9" strokeWidth="1.6" fill="none" />

    {/* Arabic Dialect Tiles */}
    {[
      { x: 136, y: 20, w: 96, label: 'العربية الفصحى', fill: '#0D4A52' },
      { x: 242, y: 20, w: 98, label: 'اللهجة المصرية', fill: '#0077B6' },
      { x: 136, y: 51, w: 96, label: 'اللهجة السعودية', fill: '#0C822E' },
      { x: 242, y: 51, w: 98, label: 'الشامية واللبنانية', fill: '#2D2A7D' },
      { x: 136, y: 82, w: 96, label: 'اللهجة اليمنية', fill: '#C96E00' },
      { x: 242, y: 82, w: 98, label: 'الترجمة العكسية ↔', fill: '#005CB9' },
    ].map((tile) => (
      <g key={tile.label}>
        <rect x={tile.x} y={tile.y} width={tile.w} height="24" rx="6" fill={tile.fill} />
        <text
          x={tile.x + tile.w / 2}
          y={tile.y + 15.5}
          textAnchor="middle"
          className="fill-white text-[9.5px] font-bold"
          style={{ fontFamily: 'Cairo, sans-serif' }}
        >
          {tile.label}
        </text>
      </g>
    ))}
  </svg>
);

export const CapabilityDrawingDubbing: React.FC = () => (
  <svg viewBox="0 0 360 128" aria-hidden="true" className="w-full h-full">
    <rect
      x="1"
      y="1"
      width="358"
      height="126"
      rx="12"
      className="fill-[#E1F2F5] dark:fill-[#071D22] stroke-[#9CC8CF] dark:stroke-[#1E5B66]"
      strokeWidth="1.2"
    />
    {/* Studio Microphone Symbol */}
    <rect x="26" y="24" width="24" height="42" rx="12" fill="#2D2A7D" />
    <path d="M18 52 C18 72, 58 72, 58 52" fill="none" stroke="#2D2A7D" strokeWidth="3" />
    <line x1="38" y1="70" x2="38" y2="90" stroke="#2D2A7D" strokeWidth="3" />
    <line x1="24" y1="90" x2="52" y2="90" stroke="#2D2A7D" strokeWidth="3" strokeLinecap="round" />
    <text x="38" y="108" textAnchor="middle" className="fill-[#2D2A7D] dark:fill-[#A39FFF] text-[9px] font-bold" style={{ fontFamily: 'JetBrains Mono, monospace' }}>
      WAV Sync
    </text>

    {/* Dual Mixing Track Bars */}
    <rect x="82" y="22" width="256" height="38" rx="8" className="fill-white dark:fill-[#0D3037] stroke-[#0C822E]" strokeWidth="1.2" />
    <text x="328" y="37" textAnchor="end" className="fill-[#0C822E] dark:fill-[#56D364] text-[9.5px] font-extrabold" style={{ fontFamily: 'Cairo, sans-serif' }}>
      مسار الدبلجة الناطق (100%)
    </text>
    <rect x="94" y="45" width="232" height="7" rx="3.5" className="fill-[#D2EBEF] dark:fill-[#134650]" />
    <rect x="94" y="45" width="210" height="7" rx="3.5" fill="#0C822E" />

    <rect x="82" y="70" width="256" height="38" rx="8" className="fill-white dark:fill-[#0D3037] stroke-[#EB8900]" strokeWidth="1.2" />
    <text x="328" y="85" textAnchor="end" className="fill-[#C96E00] dark:fill-[#FFB340] text-[9.5px] font-extrabold" style={{ fontFamily: 'Cairo, sans-serif' }}>
      الصوت الأصلي وموسيقى الخلفية (28%)
    </text>
    <rect x="94" y="93" width="232" height="7" rx="3.5" className="fill-[#D2EBEF] dark:fill-[#134650]" />
    <rect x="94" y="93" width="76" height="7" rx="3.5" fill="#EB8900" />
  </svg>
);

export const CapabilityDrawingExport: React.FC = () => (
  <svg viewBox="0 0 360 128" aria-hidden="true" className="w-full h-full">
    <rect
      x="1"
      y="1"
      width="358"
      height="126"
      rx="12"
      className="fill-[#E1F2F5] dark:fill-[#071D22] stroke-[#9CC8CF] dark:stroke-[#1E5B66]"
      strokeWidth="1.2"
    />
    {/* Video Safe-Zone Frame */}
    <rect x="20" y="18" width="168" height="92" rx="8" fill="#062429" stroke="#19626C" strokeWidth="1.2" />
    <rect x="30" y="26" width="148" height="76" rx="4" fill="none" stroke="#38C6F4" strokeWidth="1" strokeDasharray="4 3" opacity="0.65" />
    <rect x="38" y="74" width="132" height="22" rx="4" fill="#031417" fillOpacity="0.9" />
    <text x="104" y="88.5" textAnchor="middle" className="fill-white text-[9.5px] font-bold" style={{ fontFamily: 'Cairo, sans-serif' }}>
      خط Cairo · تباين سينمائي آمن
    </text>

    {/* Export Format Tiles */}
    <rect x="202" y="18" width="66" height="42" rx="8" fill="#0077B6" />
    <text x="235" y="38" textAnchor="middle" className="fill-white text-[11px] font-mono font-extrabold">SRT</text>
    <text x="235" y="51" textAnchor="middle" className="fill-[#CBEFF4] text-[8px] font-bold" style={{ fontFamily: 'Cairo, sans-serif' }}>ترجمة قياسية</text>

    <rect x="276" y="18" width="66" height="42" rx="8" fill="#2D2A7D" />
    <text x="309" y="38" textAnchor="middle" className="fill-white text-[11px] font-mono font-extrabold">VTT</text>
    <text x="309" y="51" textAnchor="middle" className="fill-[#DCD9FF] text-[8px] font-bold" style={{ fontFamily: 'Cairo, sans-serif' }}>مشغلات الويب</text>

    <rect x="202" y="68" width="140" height="42" rx="8" fill="#0C822E" />
    <text x="272" y="87" textAnchor="middle" className="fill-white text-[10.5px] font-extrabold" style={{ fontFamily: 'Cairo, sans-serif' }}>
      تصدير MP4 بترجمة مدمجة
    </text>
    <text x="272" y="100" textAnchor="middle" className="fill-[#B9F6CA] text-[8px] font-mono">
      QC Checked · 4.5 Mbps
    </text>
  </svg>
);

export const WorkflowStepDrawing: React.FC<{ step: '01' | '02' | '03' | '04' }> = ({ step }) => {
  if (step === '01') {
    return (
      <svg viewBox="0 0 180 76" aria-hidden="true" className="w-full h-18">
        <rect x="4" y="4" width="172" height="68" rx="10" className="fill-[#E5F4F7] dark:fill-[#071D22] stroke-[#0077B6]/50" strokeDasharray="5 3" strokeWidth="1.4" />
        <rect x="72" y="16" width="36" height="28" rx="6" fill="#0077B6" />
        <path d="M90 36 L90 22 M84 27 L90 21 L96 27" stroke="#FFFFFF" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <text x="90" y="59" textAnchor="middle" className="fill-[#062B31] dark:fill-[#CBEFF4] text-[9px] font-mono font-bold">
          MP4 · MOV · MKV · WEBM
        </text>
      </svg>
    );
  }
  if (step === '02') {
    return (
      <svg viewBox="0 0 180 76" aria-hidden="true" className="w-full h-18">
        <rect x="4" y="4" width="172" height="68" rx="10" className="fill-[#E5F4F7] dark:fill-[#071D22] stroke-[#0C822E]/45" strokeWidth="1.2" />
        <rect x="18" y="18" width="60" height="22" rx="6" fill="#0D4A52" />
        <text x="48" y="32.5" textAnchor="middle" className="fill-white text-[9px] font-bold" style={{ fontFamily: 'Cairo, sans-serif' }}>المصدر</text>
        <path d="M84 29 L96 29 M92 25 L96 29 L92 33" stroke="#0C822E" strokeWidth="2" fill="none" strokeLinecap="round" />
        <rect x="102" y="18" width="60" height="22" rx="6" fill="#0C822E" />
        <text x="132" y="32.5" textAnchor="middle" className="fill-white text-[9px] font-bold" style={{ fontFamily: 'Cairo, sans-serif' }}>الهدف واللهجة</text>
        <text x="90" y="59" textAnchor="middle" className="fill-[#225159] dark:fill-[#8EEAA5] text-[8.5px] font-bold" style={{ fontFamily: 'Cairo, sans-serif' }}>
          كامل · مقطع محدد · فوري Live
        </text>
      </svg>
    );
  }
  if (step === '03') {
    return (
      <svg viewBox="0 0 180 76" aria-hidden="true" className="w-full h-18">
        <rect x="4" y="4" width="172" height="68" rx="10" className="fill-[#E5F4F7] dark:fill-[#071D22] stroke-[#EB8900]/50" strokeWidth="1.2" />
        <rect x="18" y="15" width="108" height="20" rx="5" className="fill-white dark:fill-[#0D3037] stroke-[#9CC8CF] dark:stroke-[#1E5B66]" />
        <text x="118" y="28" textAnchor="end" className="fill-[#062B31] dark:fill-white text-[8.5px] font-bold" style={{ fontFamily: 'Cairo, sans-serif' }}>
          تحرير الجملة وضبط التوقيت
        </text>
        <rect x="18" y="41" width="108" height="20" rx="5" className="fill-white dark:fill-[#0D3037] stroke-[#9CC8CF] dark:stroke-[#1E5B66]" />
        <text x="118" y="54" textAnchor="end" className="fill-[#062B31] dark:fill-white text-[8.5px] font-bold" style={{ fontFamily: 'Cairo, sans-serif' }}>
          فحص الجودة (QC) تلقائياً
        </text>
        <circle cx="148" cy="38" r="14" fill="#C96E00" />
        <path d="M142 38 L146 42 L155 33" stroke="#FFFFFF" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 180 76" aria-hidden="true" className="w-full h-18">
      <rect x="4" y="4" width="172" height="68" rx="10" className="fill-[#E5F4F7] dark:fill-[#071D22] stroke-[#2D2A7D]/45" strokeWidth="1.2" />
      <rect x="18" y="20" width="44" height="36" rx="7" fill="#0077B6" />
      <text x="40" y="42" textAnchor="middle" className="fill-white text-[10px] font-mono font-extrabold">SRT</text>
      <rect x="68" y="20" width="44" height="36" rx="7" fill="#2D2A7D" />
      <text x="90" y="42" textAnchor="middle" className="fill-white text-[10px] font-mono font-extrabold">WAV</text>
      <rect x="118" y="20" width="44" height="36" rx="7" fill="#0C822E" />
      <text x="140" y="42" textAnchor="middle" className="fill-white text-[10px] font-mono font-extrabold">MP4</text>
    </svg>
  );
};

export const FaqEmblemDrawing: React.FC<{ id: string }> = ({ id }) => {
  switch (id) {
    case 'faq-formats':
      return (
        <svg viewBox="0 0 56 56" aria-hidden="true" className="w-12 h-12 shrink-0">
          <rect x="2" y="2" width="52" height="52" rx="14" className="fill-[#DFF1F4] dark:fill-[#0D3037] stroke-[#0077B6]/50" strokeWidth="1.5" />
          <rect x="12" y="16" width="32" height="24" rx="4" fill="#0077B6" />
          <polygon points="24,22 35,28 24,34" fill="#FFFFFF" />
        </svg>
      );
    case 'faq-dialects':
      return (
        <svg viewBox="0 0 56 56" aria-hidden="true" className="w-12 h-12 shrink-0">
          <rect x="2" y="2" width="52" height="52" rx="14" className="fill-[#DFF5E6] dark:fill-[#0A2E1A] stroke-[#0C822E]/50" strokeWidth="1.5" />
          <circle cx="28" cy="28" r="14" fill="none" stroke="#0C822E" strokeWidth="2.2" />
          <ellipse cx="28" cy="28" rx="6.5" ry="14" fill="none" stroke="#0C822E" strokeWidth="1.8" />
          <line x1="14" y1="28" x2="42" y2="28" stroke="#0C822E" strokeWidth="1.8" />
        </svg>
      );
    case 'faq-dubbing':
      return (
        <svg viewBox="0 0 56 56" aria-hidden="true" className="w-12 h-12 shrink-0">
          <rect x="2" y="2" width="52" height="52" rx="14" className="fill-[#E7E6FA] dark:fill-[#1A1845] stroke-[#2D2A7D]/50" strokeWidth="1.5" />
          <rect x="23" y="13" width="10" height="18" rx="5" fill="#2D2A7D" className="dark:fill-[#A39FFF]" />
          <path d="M18 26 C18 35, 38 35, 38 26" fill="none" stroke="#2D2A7D" className="dark:stroke-[#A39FFF]" strokeWidth="2.2" />
          <line x1="28" y1="33" x2="28" y2="42" stroke="#2D2A7D" className="dark:stroke-[#A39FFF]" strokeWidth="2.2" />
        </svg>
      );
    case 'faq-privacy':
      return (
        <svg viewBox="0 0 56 56" aria-hidden="true" className="w-12 h-12 shrink-0">
          <rect x="2" y="2" width="52" height="52" rx="14" className="fill-[#DFF1F4] dark:fill-[#0D3037] stroke-[#0D4A52]/60" strokeWidth="1.5" />
          <path d="M28 12 L40 17 V28 C40 36 34 41 28 44 C22 41 16 36 16 28 V17 Z" fill="#0D4A52" />
          <path d="M23 28 L26.5 31.5 L34 24" fill="none" stroke="#38C6F4" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'faq-usage':
      return (
        <svg viewBox="0 0 56 56" aria-hidden="true" className="w-12 h-12 shrink-0">
          <rect x="2" y="2" width="52" height="52" rx="14" className="fill-[#FFF3DC] dark:fill-[#2B1A05] stroke-[#C96E00]/50" strokeWidth="1.5" />
          <circle cx="28" cy="22" r="6" fill="#C96E00" />
          <path d="M17 41 C17 34, 39 34, 39 41" fill="none" stroke="#C96E00" strokeWidth="3" strokeLinecap="round" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 56 56" aria-hidden="true" className="w-12 h-12 shrink-0">
          <rect x="2" y="2" width="52" height="52" rx="14" className="fill-[#FCE3EE] dark:fill-[#33081C] stroke-[#C4005B]/50" strokeWidth="1.5" />
          <rect x="16" y="14" width="24" height="28" rx="4" fill="#C4005B" />
          <line x1="21" y1="22" x2="35" y2="22" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
          <line x1="21" y1="28" x2="35" y2="28" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
          <line x1="21" y1="34" x2="30" y2="34" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
  }
};
