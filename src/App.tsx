import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Play, Pause, Settings, X } from 'lucide-react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { invoke } from '@tauri-apps/api/core';

type Mode = 'WORK' | 'REST' | 'IDLE';

interface LogEntry {
  time: string;
  duration: string;
  label: string;
}

const appWindow = getCurrentWindow();

export default function App() {
  const [mode, setMode] = useState<Mode>('IDLE');
  const [seconds, setSeconds] = useState(0);
  const [isActive, setIsActive] = useState(false);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [flashWord, setFlashWord] = useState<string | null>(null);
  const [afkSeconds, setAfkSeconds] = useState(0);
  const [windowHeight, setWindowHeight] = useState(window.innerHeight);
  
  const [showSettings, setShowSettings] = useState(false);
  const [settings, setSettings] = useState({
    work: 25,
    rest: 5,
    afk: 3
  });

  // Watch for window height changes
  useEffect(() => {
    const handleResize = () => setWindowHeight(window.innerHeight);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const isCompact = windowHeight < 400;
  
  const WORK_NUDGE_LIMIT = settings.work * 60;
  const REST_MIN_LIMIT = settings.rest * 60;
  const AFK_TIMEOUT = settings.afk * 60;
  const OVERHEAT_MAX = 90 * 60;

  const timerRef = useRef<NodeJS.Timeout | null>(null);

  // Sync window state
  useEffect(() => {
    const sync = async () => {
      try {
        if (mode === 'REST') {
          await appWindow.unminimize();
          await appWindow.show();
          await appWindow.setFocus();
          await appWindow.maximize();
          await appWindow.setFullscreen(true);
          await appWindow.setAlwaysOnTop(true);
        } else if (mode === 'WORK' || mode === 'IDLE') {
          await appWindow.setFullscreen(false);
          await appWindow.setAlwaysOnTop(false);
        }
      } catch (err) {
        console.error("Failed to sync window state:", err);
      }
    };
    sync();
  }, [mode]);

  // Load persistence
  useEffect(() => {
    const savedSettings = localStorage.getItem('cycle_settings');
    if (savedSettings) setSettings(JSON.parse(savedSettings));

    (async () => {
      try {
        const savedLog: LogEntry[] = await invoke('load_log');
        if (savedLog && savedLog.length > 0) {
          setLog(savedLog);
        }
      } catch (e) {
        console.error("Failed to load log", e);
      }
    })();
  }, []);

  const updateSettings = (k: keyof typeof settings, v: number) => {
    const newSettings = { ...settings, [k]: v };
    setSettings(newSettings);
    localStorage.setItem('cycle_settings', JSON.stringify(newSettings));
  };

  // Main Loop
  useEffect(() => {
    if (isActive && mode !== 'IDLE') {
      timerRef.current = setInterval(async () => {
        setSeconds(s => s + 1);
        
        try {
          if (mode === 'WORK' && seconds + 1 === WORK_NUDGE_LIMIT) {
            const audio = new Audio('https://actions.google.com/sounds/v1/alarms/beep_short.ogg');
            audio.play().catch(e => console.error("Audio failed", e));
            invoke('force_window_to_front');
            setTimeout(async () => {
                if ((mode as string) !== 'REST') {
                   await appWindow.setAlwaysOnTop(false);
                   await appWindow.setFocus();
                }
            }, 1000);
          }

          const sysIdle: number = await invoke('get_idle_time');
          setAfkSeconds(sysIdle);

          const m = Math.floor(seconds / 60).toString().padStart(2, '0');
          const s = (seconds % 60).toString().padStart(2, '0');
          const timeVal = `${m}:${s}`;
          await invoke('update_tray_tooltip', { title: `${mode}: ${timeVal}` });

          if (mode === 'WORK' && sysIdle >= AFK_TIMEOUT) {
            await addLogEntry('WORK', seconds - sysIdle);
            setMode('REST');
            setSeconds(sysIdle);
            setFlashWord('AFK');
            new Audio('https://actions.google.com/sounds/v1/alarms/digital_watch_alarm_long.ogg').play().catch(() => {});
            invoke('force_window_to_front');
          }

          if (mode === 'REST' && sysIdle < 2 && seconds >= Math.max(REST_MIN_LIMIT, 5)) {
            startWork();
          }
        } catch (e) { console.error(e); }
      }, 1000);
    } else if (timerRef.current) {
        clearInterval(timerRef.current);
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [isActive, mode, seconds, log, WORK_NUDGE_LIMIT, AFK_TIMEOUT, REST_MIN_LIMIT]);

  const addLogEntry = async (m: Mode, durationSec: number) => {
    if (durationSec < 5) return; 
    const now = new Date();
    const timeStr = now.getHours().toString().padStart(2, '0') + ':' + now.getMinutes().toString().padStart(2, '0');
    const durStr = Math.max(1, Math.floor(durationSec / 60)) + 'M';
    const newEntry = { time: timeStr, duration: durStr, label: m };
    const newLog = [newEntry, ...log].slice(0, 3);
    setLog(newLog);
    try { await invoke('save_log', { entries: newLog }); } catch (e) { console.error(e); }
  };

  const startWork = async () => {
    if (mode === 'REST' && seconds > 5) await addLogEntry('REST', seconds);
    setFlashWord(['LOS', 'AUF', 'GO', '冲'].sort(() => 0.5 - Math.random())[0]);
    setMode('WORK');
    setSeconds(0);
    setIsActive(true);
  };

  const enterRest = async (offset = 0) => {
    if (mode === 'WORK' && seconds > 5) await addLogEntry('WORK', seconds);
    setFlashWord(['RUH', 'HALT', 'REST', '休'].sort(() => 0.5 - Math.random())[0]);
    setMode('REST');
    setSeconds(offset);
    setIsActive(true);
  };

  const formatTime = (totalSec: number) => {
    if (mode === 'IDLE') return '--:--';
    const m = Math.floor(totalSec / 60).toString().padStart(2, '0');
    const s = (totalSec % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  const dailyMinutes = () => log.filter(e => e.label === 'WORK').reduce((acc, curr) => acc + parseInt(curr.duration), 0);

  const isNudging = mode === 'WORK' && seconds >= WORK_NUDGE_LIMIT;
  const canReturnToWork = mode === 'REST' && seconds >= REST_MIN_LIMIT;
  const overheatProgress = mode === 'WORK' && seconds > WORK_NUDGE_LIMIT 
    ? Math.min(1, (seconds - WORK_NUDGE_LIMIT) / (OVERHEAT_MAX - WORK_NUDGE_LIMIT)) 
    : 0;

  const breakProgress = mode === 'WORK' ? Math.min(1, seconds / WORK_NUDGE_LIMIT) : 0;
  const afkProgress = mode === 'WORK' ? Math.min(1, afkSeconds / AFK_TIMEOUT) : 0;

  const colors = {
    bg: mode === 'IDLE' ? 'bg-[#050505]' : (mode === 'WORK' ? (isNudging ? 'bg-[#FF3300]' : 'bg-[#050505]') : (canReturnToWork ? 'bg-[#00FF66]' : 'bg-[#050505]')),
    text: mode === 'WORK' ? (isNudging ? 'text-black' : 'text-[#F4F4F0]') : (mode === 'REST' ? (canReturnToWork ? 'text-black' : 'text-[#F4F4F0]') : 'text-[#F4F4F0]')
  };

  return (
    <div className={`min-h-screen h-screen w-full flex flex-col transition-colors duration-700 ${colors.bg} ${colors.text} relative font-mono select-none overflow-hidden`}>
      {/* HUD Corners */}
      <div className="fixed top-4 left-4 w-6 h-6 border-t-2 border-l-2 border-current opacity-20 pointer-events-none z-0" />
      <div className="fixed top-4 right-4 w-6 h-6 border-t-2 border-r-2 border-current opacity-20 pointer-events-none z-0" />
      <div className="fixed bottom-4 left-4 w-6 h-6 border-b-2 border-l-2 border-current opacity-20 pointer-events-none z-0" />
      <div className="fixed bottom-4 right-4 w-6 h-6 border-b-2 border-r-2 border-current opacity-20 pointer-events-none z-0" />

      <div className="flex-1 flex flex-col w-full overflow-y-auto p-4 sm:p-6 scrollbar-hide">
        {/* Header - Hidden in compact */}
        {!isCompact && (
          <div className="w-full flex justify-between items-start z-20 shrink-0">
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-2 text-[10px] opacity-60 font-bold uppercase tracking-widest leading-none">
                <span className={`w-1.5 h-1.5 bg-current rounded-full ${isActive ? 'animate-pulse' : ''}`} />
                {mode} MODE
              </div>
              <div className="flex flex-col gap-1 text-[12px] font-bold">
                <div className="opacity-40 uppercase tracking-tighter mb-1 mt-1">DAY {dailyMinutes()}M</div>
                {log.map((entry, i) => (
                  <div key={i} className="flex gap-3 items-baseline leading-none">
                    <span className="opacity-50 text-[10px] tabular-nums shrink-0">{entry.time}</span>
                    <span className="w-10 shrink-0 whitespace-nowrap">+{entry.duration}</span>
                    <span className="opacity-70 text-[9px] truncate max-w-[80px]">{entry.label === 'WORK' ? 'WORKED' : 'RESTED'}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="flex flex-col gap-2 shrink-0">
                <button className="p-2 opacity-50 hover:opacity-100 cursor-pointer bg-white/5 rounded-md border border-current/10" onClick={() => setShowSettings(true)}><Settings size={16} /></button>
            </div>
          </div>
        )}

        {/* Floating Controls for Compact */}
        {isCompact && (
           <div className="fixed top-6 right-6 flex gap-2 z-50">
              <button className="p-2 opacity-30 hover:opacity-100" onClick={() => setShowSettings(true)}><Settings size={14} /></button>
           </div>
        )}

        {/* Center: Timer + Progress Bars (if compact) */}
        <div className={`flex-1 flex flex-col items-center justify-center py-4 min-h-0 ${isCompact ? 'mt-4' : ''}`}>
          <AnimatePresence mode="wait">
            <motion.div key={mode + (isNudging ? 'nudge' : '')} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1, x: overheatProgress > 0 ? [0, -1, 1, -1, 1, 0] : 0 }} exit={{ opacity: 0 }} className="flex flex-col items-center text-center relative">
              {flashWord && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none -z-10 opacity-10">
                   <span className={`font-black tracking-tighter leading-none ${isCompact ? 'text-[120px]' : 'text-[clamp(100px,30vw,200px)]'}`}>{flashWord}</span>
                </div>
              )}
              <div className={`font-black tracking-tighter leading-none ${mode === 'IDLE' ? (isCompact ? 'text-[48px]' : 'text-[72px]') : (isCompact ? 'text-[96px]' : 'text-[120px]')}`}>
                {mode === 'IDLE' ? 'READY' : formatTime(seconds)}
              </div>
              <div className="text-[10px] font-bold uppercase tracking-[0.3em] opacity-50 mt-2">
                {mode === 'IDLE' && "CYCLE IS STANDBY"}
                {mode === 'WORK' && (isNudging ? "REST NOW" : "FOCUSING")}
                {mode === 'REST' && (canReturnToWork ? "PRESS ANY KEY" : "RESTING")}
              </div>

              {isCompact && mode === 'WORK' && (
                <div className="w-[180px] flex flex-col gap-4 mt-8 opacity-20">
                   <div className="flex flex-col gap-1.5 text-[8px] font-black tracking-widest">
                      <div className="flex justify-between"><span>RST PROG</span><span>{Math.floor(breakProgress * 100)}%</span></div>
                      <div className="h-[1.5px] w-full bg-current/20 relative"><div className="h-full bg-current" style={{ width: `${breakProgress * 100}%` }} /></div>
                   </div>
                   <div className="flex flex-col gap-1.5 text-[8px] font-black tracking-widest">
                      <div className="flex justify-between"><span>AFK DETC</span><span>{Math.floor(afkProgress * 100)}%</span></div>
                      <div className="h-[1.5px] w-full bg-current/20 relative"><div className="h-full bg-current" style={{ width: `${afkProgress * 100}%` }} /></div>
                   </div>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Footer: Progress Bars (Regular) + Buttons */}
        <div className={`w-full flex flex-col items-center ${isCompact ? 'gap-4 mb-4' : 'gap-6 mt-auto pt-2 shrink-0'}`}>
          {!isCompact && mode === 'WORK' && (
            <div className="w-full max-w-[200px] flex flex-col gap-3 opacity-30">
              <div className="flex flex-col gap-1 text-[9px] font-bold tracking-[0.1em]">
                <div className="flex justify-between"><span>RST PROG</span><span>{Math.floor(breakProgress * 100)}%</span></div>
                <div className="h-[2px] w-full bg-current/10 relative rounded-full overflow-hidden"><div className="h-full bg-current" style={{ width: `${breakProgress * 100}%` }} /></div>
              </div>
              <div className="flex flex-col gap-1 text-[9px] font-bold tracking-[0.1em]">
                <div className="flex justify-between"><span>AFK DETC</span><span>{Math.floor(afkProgress * 100)}%</span></div>
                <div className="h-[2px] w-full bg-current/10 relative rounded-full overflow-hidden"><div className="h-full bg-current" style={{ width: `${afkProgress * 100}%` }} /></div>
              </div>
            </div>
          )}

          <div className="flex gap-4">
            {mode === 'IDLE' ? (
              <button onClick={startWork} className="h-10 px-8 rounded-full border-2 border-current font-bold text-[10px] tracking-widest hover:bg-current hover:text-black transition-all">START WORK</button>
            ) : mode === 'WORK' ? (
              <>
                <button onClick={() => setIsActive(!isActive)} className="w-12 h-12 rounded-full border-2 border-current flex items-center justify-center hover:bg-current hover:text-black transition-all">
                  {isActive ? <Pause size={20} /> : <Play size={20} />}
                </button>
                <button onClick={() => enterRest()} className="h-12 px-8 rounded-full border-2 border-current font-bold text-[10px] tracking-widest hover:bg-current hover:text-black transition-all">REST NOW</button>
              </>
            ) : (
              <button onClick={startWork} className="h-10 px-8 rounded-full border-2 border-current font-bold text-[10px] tracking-widest hover:bg-current hover:text-black transition-all">SKIP REST</button>
            )}
          </div>
        </div>
      </div>

      <AnimatePresence>
        {showSettings && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 bg-[#000000]/80 backdrop-blur-md flex items-center justify-center p-4">
            <div className="border border-white/20 p-8 flex flex-col gap-6 bg-[#0F0F0F] min-w-[300px] shadow-2xl rounded-xl">
              <div className="flex justify-between items-center mb-4 text-[#F4F4F0]">
                <span className="text-sm font-bold tracking-widest">SETTINGS</span>
                <X size={20} className="cursor-pointer hover:opacity-100 opacity-50" onClick={() => setShowSettings(false)} />
              </div>
              <div className="flex flex-col gap-5 text-xs font-bold tracking-widest opacity-90 text-[#F4F4F0]">
                <div className="flex justify-between items-center gap-8"><span>WORK LIMIT (MIN)</span><input type="number" min="1" value={settings.work || 25} onChange={(e) => updateSettings('work', parseInt(e.target.value) || 1)} className="w-16 bg-white/10 px-2 py-1 rounded-md text-right outline-none" /></div>
                <div className="flex justify-between items-center gap-8"><span>REST MIN (MIN)</span><input type="number" min="0" value={settings.rest || 5} onChange={(e) => updateSettings('rest', parseInt(e.target.value) || 0)} className="w-16 bg-white/10 px-2 py-1 rounded-md text-right outline-none" /></div>
                <div className="flex justify-between items-center gap-8"><span>AFK TRIGGER (MIN)</span><input type="number" min="1" value={settings.afk || 3} onChange={(e) => updateSettings('afk', parseInt(e.target.value) || 1)} className="w-16 bg-white/10 px-2 py-1 rounded-md text-right outline-none" /></div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {flashWord && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 0.15 }} exit={{ opacity: 0 }} className="fixed inset-0 flex items-center justify-center pointer-events-none z-0">
            <span className="text-[35vw] font-black tracking-tighter leading-none">{flashWord}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
