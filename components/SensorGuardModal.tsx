import React, { useState, useEffect, useRef } from 'react';

interface SensorGuardModalProps {
  onClose: () => void;
  onAlert: (type: string, data: any) => void;
}

const SensorGuardModal: React.FC<SensorGuardModalProps> = ({ onClose, onAlert }) => {
  const [isMonitoring, setIsMonitoring] = useState(false);
  const [status, setStatus] = useState('SENSORS STANDBY');
  
  // Real-time Data Visualization
  const [accelData, setAccelData] = useState({ x: 0, y: 0, z: 0, total: 0 });
  const [maxG, setMaxG] = useState(0);
  const [audioLevel, setAudioLevel] = useState(0);
  const [audioThreshold, setAudioThreshold] = useState(75); // User adjustable
  
  const [countDown, setCountDown] = useState<number | null>(null);
  const [triggerReason, setTriggerReason] = useState<string | null>(null);

  // Audio Refs
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const isMonitoringRef = useRef(false);

  // Fall Detection State Machine Refs
  // Logic: Phone in Freefall (~0g) -> High Impact (>2g) -> FALL CONFIRMED
  const lastFreeFallTime = useRef<number>(0);
  const isFreeFalling = useRef<boolean>(false);
  
  useEffect(() => {
    return () => stopMonitoring();
  }, []);

  const requestPermissions = async () => {
    // iOS 13+ permission request
    if (typeof (DeviceMotionEvent as any).requestPermission === 'function') {
      try {
        const response = await (DeviceMotionEvent as any).requestPermission();
        if (response === 'granted') {
          startMonitoring();
        } else {
          setStatus('PERMISSION DENIED (iOS)');
        }
      } catch (e) {
        console.error(e);
        setStatus('PERMISSION ERROR');
      }
    } else {
      // Android / Desktop (Chrome)
      startMonitoring();
    }
  };

  const startMonitoring = async () => {
    try {
      setIsMonitoring(true);
      isMonitoringRef.current = true;
      setStatus('CALIBRATING SENSORS...');

      // 1. Initialize Audio
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
        audioContextRef.current = new AudioContextClass();
        analyserRef.current = audioContextRef.current.createAnalyser();
        analyserRef.current.fftSize = 512;
        analyserRef.current.smoothingTimeConstant = 0.3; // Responsive
        sourceRef.current = audioContextRef.current.createMediaStreamSource(stream);
        sourceRef.current.connect(analyserRef.current);
        monitorAudio();
      } catch (audioErr) {
        console.warn("Audio permission denied or unavailable", audioErr);
      }

      // 2. Initialize Motion
      if (window.DeviceMotionEvent) {
        window.addEventListener('devicemotion', handleMotion);
        setStatus('ACTIVE MONITORING');
      } else {
        setStatus('ACCELEROMETER NOT FOUND');
      }
      
    } catch (err) {
      console.error("Sensor Init Error", err);
      setStatus('SENSOR ERROR - USE SIMULATOR');
    }
  };

  const stopMonitoring = () => {
    setIsMonitoring(false);
    isMonitoringRef.current = false;
    window.removeEventListener('devicemotion', handleMotion);
    
    if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
        try {
            audioContextRef.current.close();
        } catch (e) { console.error(e); }
    }
    
    if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
    }
    
    setStatus('OFFLINE');
    setAccelData({ x: 0, y: 0, z: 0, total: 0 });
    setMaxG(0);
    setAudioLevel(0);
  };

  const handleMotion = (event: DeviceMotionEvent) => {
    if (!isMonitoringRef.current) return;
    
    // Use accelerationIncludingGravity for fall detection (Earth = 9.8m/s^2)
    const { x, y, z } = event.accelerationIncludingGravity || { x: 0, y: 0, z: 0 };
    
    // Calculate G-Force magnitude
    // Normal stationary = ~9.8
    const magnitude = Math.sqrt((x||0)**2 + (y||0)**2 + (z||0)**2);
    
    setAccelData({ 
        x: Math.round(x||0), 
        y: Math.round(y||0), 
        z: Math.round(z||0), 
        total: parseFloat(magnitude.toFixed(1)) 
    });
    
    if (magnitude > maxG) setMaxG(parseFloat(magnitude.toFixed(1)));

    // --- FALL DETECTION ALGORITHM ---
    
    // 1. FREEFALL PHASE: G-Force drops below 3.0 (Weightlessness)
    if (magnitude < 3.0) {
        isFreeFalling.current = true;
        lastFreeFallTime.current = Date.now();
    }

    // 2. IMPACT PHASE: G-Force spikes > 20.0 (Hard Hit)
    // Must happen within 1000ms of freefall start
    if (isFreeFalling.current && magnitude > 20.0) {
        const timeDiff = Date.now() - lastFreeFallTime.current;
        if (timeDiff < 1000) {
            handleTrigger('FALL DETECTED (Physics)');
            isFreeFalling.current = false; // Reset
        }
    }
    
    // Timeout freefall state if no impact happens
    if (isFreeFalling.current && Date.now() - lastFreeFallTime.current > 1000) {
        isFreeFalling.current = false;
    }

    // --- VIOLENCE/SHAKE DETECTION ---
    // Sustained Violent G-Force without freefall (e.g., struggling)
    if (magnitude > 35.0) {
        handleTrigger('VIOLENT MOTION SHOCK');
    }
  };

  const monitorAudio = () => {
    if (!isMonitoringRef.current || !analyserRef.current) return;
    
    const dataArray = new Uint8Array(analyserRef.current.frequencyBinCount);
    analyserRef.current.getByteFrequencyData(dataArray);
    
    // Root Mean Square (RMS) for better volume estimation
    let sum = 0;
    for (let i = 0; i < dataArray.length; i++) {
        sum += dataArray[i] * dataArray[i];
    }
    const rms = Math.sqrt(sum / dataArray.length);
    
    // Normalize to 0-100 scale (approximate)
    const normalizedVolume = Math.min(100, (rms / 128) * 100);
    setAudioLevel(normalizedVolume);

    // --- SCREAM DETECTION ---
    // If volume exceeds threshold
    if (normalizedVolume > audioThreshold) {
         handleTrigger('HIGH DECIBEL SCREAM');
    }

    animationFrameRef.current = requestAnimationFrame(monitorAudio);
  };

  const handleTrigger = (reason: string) => {
      // Debounce: Don't trigger if already counting down
      if (countDown !== null) return;
      
      setTriggerReason(reason);
      startCountdown(reason);
  };

  const startCountdown = (reason: string) => {
      let timer = 5;
      setCountDown(timer);
      
      const interval = setInterval(() => {
          timer -= 1;
          setCountDown(timer);
          if (timer <= 0) {
              clearInterval(interval);
              triggerSOS(reason);
          }
      }, 1000);
      
      // Allow cancel via window object for the button
      (window as any).cancelSosTimer = () => {
          clearInterval(interval);
          setCountDown(null);
          setTriggerReason(null);
          setStatus('ALARM CANCELLED - RESUMING...');
          
          // Brief pause before re-arming
          setTimeout(() => {
              isFreeFalling.current = false;
              setStatus('ACTIVE MONITORING');
          }, 2000);
      };
  };

  const triggerSOS = (reason: string) => {
      onAlert('SENSOR_ALERT', { reason, data: { accel: accelData, audio: audioLevel, maxG } });
      stopMonitoring();
      onClose();
  };

  // Helper for simulation
  const simulate = (type: string) => {
      handleTrigger(`SIMULATED: ${type}`);
  };

  return (
    <div className="fixed inset-0 bg-black/95 backdrop-blur-xl flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="bg-slate-900 border border-purple-500/50 rounded-3xl w-full max-w-2xl overflow-hidden shadow-[0_0_100px_rgba(168,85,247,0.2)] flex flex-col" onClick={e => e.stopPropagation()}>
        
        {/* Header */}
        <div className="bg-purple-950/30 p-6 border-b border-purple-500/20 flex justify-between items-center backdrop-blur-md">
            <div>
                <h2 className="text-2xl font-black text-purple-400 uppercase italic tracking-widest flex items-center gap-3">
                    <span className={`w-3 h-3 rounded-full shadow-[0_0_10px] ${isMonitoring ? 'bg-green-500 shadow-green-500 animate-pulse' : 'bg-red-500 shadow-red-500'}`}></span>
                    Sensor Guard AI
                </h2>
                <div className="flex items-center gap-2 mt-1">
                    <span className="text-[10px] text-purple-300 font-mono uppercase tracking-[0.2em]">{status}</span>
                </div>
            </div>
            {!isMonitoring ? (
                <button 
                    onClick={requestPermissions}
                    className="px-6 py-3 bg-purple-600 hover:bg-purple-500 text-white font-bold rounded-xl transition-all text-xs uppercase tracking-wider shadow-lg hover:shadow-purple-500/50"
                >
                    Activate Sensors
                </button>
            ) : (
                <button 
                    onClick={stopMonitoring}
                    className="px-6 py-3 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold rounded-xl transition-all text-xs uppercase tracking-wider border border-slate-600"
                >
                    Deactivate
                </button>
            )}
        </div>

        {/* Data Viz Grid */}
        <div className="p-8 grid grid-cols-1 md:grid-cols-2 gap-8 relative">
            
            {/* Accelerometer Card */}
            <div className="bg-black/40 rounded-2xl p-6 border border-purple-500/20 relative overflow-hidden group">
                <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-30 transition-opacity">
                    <svg className="w-16 h-16 text-purple-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M12 18l2-2 4 4M6 10l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                </div>
                
                <div className="flex justify-between items-end mb-4 relative z-10">
                    <div>
                        <span className="text-[10px] font-mono text-purple-400 uppercase tracking-widest block mb-1">G-Force (Total)</span>
                        <span className={`text-4xl font-black font-mono ${accelData.total > 20 ? 'text-red-500 animate-pulse' : 'text-white'}`}>
                            {accelData.total.toFixed(1)}<span className="text-sm text-slate-500 ml-1">m/s²</span>
                        </span>
                    </div>
                    <div className="text-right">
                        <span className="text-[9px] text-slate-500 uppercase">Max Peak</span>
                        <div className="text-sm font-mono text-purple-300">{maxG.toFixed(1)}</div>
                    </div>
                </div>

                {/* Physics Bars */}
                <div className="space-y-2 mt-4">
                    {['x', 'y', 'z'].map((axis) => (
                        <div key={axis} className="flex items-center gap-3">
                            <span className="text-[10px] font-mono text-slate-500 w-4 uppercase">{axis}</span>
                            <div className="flex-grow h-1.5 bg-slate-800 rounded-full overflow-hidden">
                                <div 
                                    className="h-full bg-purple-500 transition-all duration-75"
                                    style={{ 
                                        width: `${Math.min(100, (Math.abs((accelData as any)[axis]) / 20) * 100)}%`,
                                        opacity: (Math.abs((accelData as any)[axis]) / 20) + 0.3
                                    }}
                                ></div>
                            </div>
                        </div>
                    ))}
                </div>
                
                <div className="mt-4 pt-3 border-t border-white/5 flex justify-between items-center">
                    <span className="text-[9px] text-slate-400 font-mono">STATE: {isFreeFalling.current ? 'FREEFALL' : accelData.total > 20 ? 'IMPACT' : 'STABLE'}</span>
                    <span className="text-[9px] text-slate-600 uppercase">Physics Engine Active</span>
                </div>
            </div>

            {/* Microphone Card */}
            <div className="bg-black/40 rounded-2xl p-6 border border-purple-500/20 relative">
                 <div className="flex justify-between items-center mb-6">
                    <span className="text-[10px] font-mono text-purple-400 uppercase tracking-widest">Audio Decibels</span>
                    <span className={`text-xs font-bold px-2 py-1 rounded ${audioLevel > audioThreshold ? 'bg-red-500 text-white' : 'bg-slate-800 text-slate-400'}`}>
                        {Math.round(audioLevel)} / {audioThreshold}
                    </span>
                </div>

                <div className="relative h-24 flex items-end justify-center gap-1 bg-slate-900/50 rounded-lg p-2 border border-white/5 overflow-hidden">
                    {/* Threshold Line */}
                    <div 
                        className="absolute bottom-0 w-full border-t-2 border-dashed border-red-500/50 z-20 transition-all duration-300"
                        style={{ bottom: `${audioThreshold}%` }}
                    >
                         <span className="absolute right-1 -top-3 text-[8px] text-red-500 font-bold">TRIGGER</span>
                    </div>

                    {/* Volume Bar */}
                    <div 
                        className={`w-16 rounded-t-lg transition-all duration-75 ${audioLevel > audioThreshold ? 'bg-red-500 shadow-[0_0_20px_rgba(239,68,68,0.6)]' : 'bg-purple-500'}`}
                        style={{ height: `${Math.max(5, audioLevel)}%` }}
                    ></div>
                </div>

                {/* Sensitivity Slider */}
                <div className="mt-6">
                    <div className="flex justify-between text-[9px] text-slate-500 mb-2 uppercase">
                        <span>High Sensitivity</span>
                        <span>Low Sensitivity</span>
                    </div>
                    <input 
                        type="range" 
                        min="20" 
                        max="95" 
                        value={audioThreshold} 
                        onChange={(e) => setAudioThreshold(Number(e.target.value))}
                        className="w-full h-1 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-purple-500"
                    />
                </div>
            </div>
        </div>

        {/* Info & Simulation */}
        <div className="p-6 bg-slate-950 border-t border-purple-500/20 flex flex-col md:flex-row justify-between items-center gap-4">
             <div className="text-[10px] text-slate-500 font-mono max-w-sm">
                ALGORITHM: FALL (Freefall &lt; 3g + Impact &gt; 20g) OR SCREAM (Audio &gt; Threshold).
             </div>
             
             <div className="flex gap-2">
                 <button onClick={() => simulate('FALL')} className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-purple-400 text-[10px] font-bold uppercase rounded border border-slate-700 transition-all hover:scale-105 active:scale-95">
                    Test Fall
                 </button>
                 <button onClick={() => simulate('SCREAM')} className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-purple-400 text-[10px] font-bold uppercase rounded border border-slate-700 transition-all hover:scale-105 active:scale-95">
                    Test Scream
                 </button>
             </div>
        </div>

        {/* SOS COUNTDOWN OVERLAY */}
        {countDown !== null && (
            <div className="absolute inset-0 bg-red-950/90 backdrop-blur-xl flex flex-col items-center justify-center z-50 animate-in fade-in zoom-in duration-200">
                <div className="w-32 h-32 rounded-full border-4 border-red-500 flex items-center justify-center mb-6 animate-pulse relative">
                    <span className="text-6xl font-black text-white">{countDown}</span>
                    <div className="absolute inset-0 rounded-full border-4 border-t-transparent border-red-400 animate-spin"></div>
                </div>
                
                <h2 className="text-3xl font-black text-white uppercase tracking-widest mb-2">SOS TRIGGERED</h2>
                <p className="text-red-300 font-mono text-sm mb-8 uppercase tracking-wider">{triggerReason}</p>
                
                <button 
                    onClick={() => (window as any).cancelSosTimer()}
                    className="px-12 py-5 bg-white text-red-900 font-black text-xl rounded-full hover:scale-105 transition-transform shadow-[0_0_50px_rgba(255,255,255,0.5)]"
                >
                    I AM SAFE (CANCEL)
                </button>
            </div>
        )}
      </div>
    </div>
  );
};

export default SensorGuardModal;