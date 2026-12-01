import React, { useState } from 'react';
import { PYTHON_DESKTOP_CODE, PYTHON_REQUIREMENTS } from '../data/pythonCode';
import {
  Code, Download, Copy, Check, Terminal, Cpu, Layers,
  FileCode, CheckCircle2, ShieldAlert, PlayCircle
} from 'lucide-react';

export const DesktopCodeHub: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'python' | 'requirements' | 'architecture' | 'setup'>('python');
  const [copied, setCopied] = useState(false);

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = (filename: string, content: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="bg-[#F2FAFB] dark:bg-[#092328] border border-[#9CC8CF] dark:border-[#1C5560] rounded-2xl overflow-hidden shadow-sm flex flex-col h-full transition-colors">
      {/* Top Bar */}
      <div className="border-b border-[#9CC8CF] dark:border-[#1C5560] bg-[#D2EBEF] dark:bg-[#0E3138] px-5 py-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#2D2A7D] text-white flex items-center justify-center shadow-sm shrink-0">
            <FileCode className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-[#062B31] dark:text-white">
              تطبيق سطح المكتب (PyQt6 + faster-whisper)
            </h2>
            <p className="text-xs text-[#225159] dark:text-[#96CBD2]">
              ملف Python جاهز للتشغيل المحلي مع تعدد الخيوط وعرض الترجمة الفورية
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleCopy(activeTab === 'requirements' ? PYTHON_REQUIREMENTS : PYTHON_DESKTOP_CODE)}
            className="px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer btn-fx btn-surface"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-[#0E9435]" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'تم النسخ' : 'نسخ الكود'}</span>
          </button>

          <button
            type="button"
            onClick={() => handleDownload('desktop_player.py', PYTHON_DESKTOP_CODE)}
            className="px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer btn-fx btn-cobalt"
          >
            <Download className="w-3.5 h-3.5" />
            <span>تحميل desktop_player.py</span>
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1.5 px-5 py-2.5 border-b border-[#9CC8CF] dark:border-[#1C5560] bg-[#E3F3F5] dark:bg-[#072025] text-xs overflow-x-auto">
        {[
          { id: 'python', label: 'desktop_player.py', icon: Code },
          { id: 'requirements', label: 'requirements.txt', icon: Terminal },
          { id: 'architecture', label: 'معمارية الخيوط المتعددة', icon: Layers },
          { id: 'setup', label: 'خطوات التشغيل', icon: CheckCircle2 },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as any)}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl font-bold whitespace-nowrap cursor-pointer ${
                isActive ? 'btn-fx btn-teal' : 'btn-fx btn-surface'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Contents */}
      <div className="flex-1 overflow-y-auto p-5 custom-scrollbar">
        {activeTab === 'python' && (
          <pre
            dir="ltr"
            className="p-4 bg-[#041518] text-[#D5F2F6] rounded-xl border border-[#1C5560] text-xs font-mono leading-relaxed overflow-x-auto select-all max-h-[600px] custom-scrollbar"
          >
            {PYTHON_DESKTOP_CODE}
          </pre>
        )}

        {activeTab === 'requirements' && (
          <div className="space-y-5 max-w-4xl">
            <div className="bg-[#DFF1F4] dark:bg-[#0E3138] p-4 rounded-xl border border-[#9CC8CF] dark:border-[#1E5B66]">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-extrabold text-[#062B31] dark:text-white">requirements.txt</span>
                <button
                  type="button"
                  onClick={() => handleDownload('requirements.txt', PYTHON_REQUIREMENTS)}
                  className="px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer btn-fx btn-sky"
                >
                  <Download className="w-3.5 h-3.5" /> Download requirements.txt
                </button>
              </div>
              <pre dir="ltr" className="p-3 bg-[#041518] rounded-lg text-xs font-mono text-[#5CD0FF] overflow-x-auto">
                {PYTHON_REQUIREMENTS}
              </pre>
            </div>

            <div className="space-y-3">
              <h3 className="text-sm font-extrabold text-[#062B31] dark:text-white flex items-center gap-2">
                <Terminal className="w-4 h-4 text-[#005CB9] dark:text-[#38C6F4]" />
                أمر التثبيت الكامل عبر سطر الأوامر
              </h3>

              <div
                dir="ltr"
                className="bg-[#041518] p-3.5 rounded-xl border border-[#1C5560] font-mono text-xs text-[#E5F8FA] flex items-center justify-between gap-2"
              >
                <code className="overflow-x-auto">pip install PyQt6 python-vlc faster-whisper numpy scipy soundfile</code>
                <button
                  type="button"
                  onClick={() => handleCopy('pip install PyQt6 python-vlc faster-whisper numpy scipy soundfile')}
                  className="px-3 py-1 rounded-lg text-[11px] font-bold shrink-0 cursor-pointer btn-fx btn-orange"
                >
                  Copy
                </button>
              </div>

              <div className="p-3.5 rounded-xl bg-[#FFF3DC] dark:bg-[#2B1A05] border border-[#EB8900]/60 text-xs text-[#663600] dark:text-[#FFE0A8] flex gap-2.5">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-[#C96E00] dark:text-[#FFB340]" />
                <div>
                  <span className="font-bold block mb-0.5">متطلبات النظام (FFmpeg & VLC):</span>
                  يعتمد السكربت على <code className="font-mono">ffmpeg</code> لاستخراج الصوت و<code className="font-mono">libvlc</code> لتشغيل الفيديو بتسريع العتاد. تأكد من تثبيتهما على جهازك.
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'architecture' && (
          <div className="space-y-5 max-w-4xl text-[#16444C] dark:text-[#C5EAEF] text-sm">
            <div className="p-4 rounded-xl bg-[#DFF1F4] dark:bg-[#0E3138] border border-[#9CC8CF] dark:border-[#1E5B66]">
              <h3 className="text-sm font-extrabold text-[#062B31] dark:text-white mb-2 flex items-center gap-2">
                <Cpu className="w-4 h-4 text-[#005CB9] dark:text-[#38C6F4]" />
                أهمية تعدد الخيوط (QThread Multithreading)
              </h3>
              <p className="text-xs text-[#225159] dark:text-[#A4D5DC] leading-relaxed">
                يتم تشغيل نماذج Whisper في خيط خلفي مستقل بالكامل عن واجهة العرض لضمان سلاسة تشغيل الفيديو عند 60 إطاراً في الثانية دون أي تقطيع أو تجميد لعناصر التحكم.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-[#D8EEF7] dark:bg-[#082B3D] border border-[#0086C9]/50 space-y-2.5">
                <div className="flex items-center justify-between border-b border-[#0086C9]/30 pb-2">
                  <span className="text-xs font-extrabold text-[#005CB9] dark:text-[#5CD0FF]">Main UI Thread</span>
                  <span className="text-[11px] font-mono font-bold tabular-nums text-[#0077B6] dark:text-[#86DCFF]">60 FPS</span>
                </div>
                <ul className="text-xs space-y-2 text-[#0B3B42] dark:text-[#D5F2F6]">
                  <li><strong>VLC Player:</strong> عرض الفيديو بتسريع العتاد</li>
                  <li><strong>100ms Sync Timer:</strong> مزامنة شريط الوقت بسلاسة</li>
                  <li><strong>Subtitle Overlay:</strong> طبقة ترجمة عائمة تدعم RTL و LTR</li>
                  <li><strong>User Controls:</strong> تحكم كامل بالتشغيل والصوت والملء</li>
                </ul>
              </div>

              <div className="p-4 rounded-xl bg-[#DCF4E4] dark:bg-[#0A2E1A] border border-[#0E9435]/50 space-y-2.5">
                <div className="flex items-center justify-between border-b border-[#0E9435]/30 pb-2">
                  <span className="text-xs font-extrabold text-[#0C822E] dark:text-[#56D364]">Background QThread</span>
                  <span className="text-[11px] font-mono font-bold text-[#0C822E] dark:text-[#8EEAA5]">Whisper Worker</span>
                </div>
                <ul className="text-xs space-y-2 text-[#0B3B42] dark:text-[#D5F2F6]">
                  <li><strong>Audio Buffer:</strong> تقطيع مستمر لصوت 16kHz PCM</li>
                  <li><strong>faster-whisper:</strong> تفريغ وترجمة فورية عالية الدقة</li>
                  <li><strong>VAD Filter:</strong> اكتشاف الكلام النشط وتقليل الضوضاء</li>
                  <li><strong>Signal Emission:</strong> إرسال النتائج عبر <code className="font-mono">subtitle_ready</code></li>
                </ul>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'setup' && (
          <div className="space-y-4 max-w-3xl text-xs text-[#16444C] dark:text-[#C5EAEF]">
            <div className="p-4 rounded-xl bg-[#DFF1F4] dark:bg-[#0E3138] border border-[#9CC8CF] dark:border-[#1E5B66] space-y-3">
              <h4 className="text-sm font-extrabold text-[#062B31] dark:text-white flex items-center gap-2">
                <PlayCircle className="w-4 h-4 text-[#0E9435] dark:text-[#56D364]" />
                خطوات التشغيل السريع
              </h4>

              <div className="space-y-3" dir="ltr">
                <div className="p-3.5 rounded-xl bg-white dark:bg-[#061D22] border border-[#9CC8CF] dark:border-[#1C5560]">
                  <span className="font-extrabold text-[#005CB9] dark:text-[#38C6F4] block mb-1">1. Install VLC & FFmpeg</span>
                  <div className="text-[#1F4F57] dark:text-[#AEDAE0] font-mono leading-relaxed">
                    # Ubuntu/Debian: sudo apt update && sudo apt install -y vlc libvlc-dev ffmpeg<br />
                    # macOS: brew install vlc ffmpeg<br />
                    # Windows: Install VLC and FFmpeg and add them to PATH
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-white dark:bg-[#061D22] border border-[#9CC8CF] dark:border-[#1C5560]">
                  <span className="font-extrabold text-[#005CB9] dark:text-[#38C6F4] block mb-1">2. Install Python Dependencies</span>
                  <div className="text-[#1F4F57] dark:text-[#AEDAE0] font-mono">
                    pip install PyQt6 python-vlc faster-whisper numpy scipy soundfile
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-white dark:bg-[#061D22] border border-[#9CC8CF] dark:border-[#1C5560]">
                  <span className="font-extrabold text-[#005CB9] dark:text-[#38C6F4] block mb-1">3. Run Desktop App</span>
                  <div className="text-[#1F4F57] dark:text-[#AEDAE0] font-mono">
                    python desktop_player.py
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
