import React, { useRef, useState, useEffect } from 'react';
import { GoogleGenAI, Type } from "@google/genai";
import { BackendService } from '../services/backend';

interface AIScannerModalProps {
  onClose: () => void;
  onDetected: (detection: { name: string; severity: string; image: string; lat: number; lng: number; isCriminal: boolean; history?: string }) => void;
}

// Bounding Box Interface
interface TrackedSubject {
    id: number;
    x: number;
    y: number;
    w: number;
    h: number;
    type: 'CRIMINAL' | 'CITIZEN' | 'ANALYZING';
    name?: string;
    gaitScore: number;
}

const AIScannerModal: React.FC<AIScannerModalProps> = ({ onClose, onDetected }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  
  // System States
  const [isScanning, setIsScanning] = useState(false);
  const [edgeMode, setEdgeMode] = useState(true); // Default to Edge Mode for speed/offline
  const [bandwidthMode, setBandwidthMode] = useState<'SAVER' | 'HD'>('SAVER');
  const [status, setStatus] = useState('EDGE NEURAL CORE: ONLINE');
  const [scanResult, setScanResult] = useState<{ name: string; isCriminal: boolean; confidence: number; history?: string } | null>(null);
  const [location, setLocation] = useState<GeolocationCoordinates | null>(null);
  
  // AR Tracking State
  const [subjects, setSubjects] = useState<TrackedSubject[]>([]);
  
  // HUD Data Streams
  const [randomHex, setRandomHex] = useState<string[]>([]);
  const forcedModeRef = useRef<string | null>(null);

  useEffect(() => {
    startCamera();
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(pos => setLocation(pos.coords));
    }

    // Hex Data Stream Animation
    const hexInterval = setInterval(() => {
        const stream = Array.from({length: 15}, () => Math.random().toString(16).substring(2, 10).toUpperCase());
        setRandomHex(stream);
    }, 100);

    // Keyboard Shortcuts for Demo
    const handleKeyDown = (e: KeyboardEvent) => {
        const key = e.key.toLowerCase();
        if (key === 'c') { forcedModeRef.current = 'Criminal'; triggerSimulation('srinivasan'); }
        if (key === 'p') { forcedModeRef.current = 'Padhri'; triggerSimulation('padhri'); }
        if (key === 'v' || key === 's') { forcedModeRef.current = 'Safe'; triggerSimulation('safe'); }
    };
    window.addEventListener('keydown', handleKeyDown);

    // Continuous AR Tracking Loop (Gait Analysis Sim)
    const trackingInterval = setInterval(() => {
        updateTrackingLogic();
    }, 100);

    return () => {
        stopCamera();
        clearInterval(hexInterval);
        clearInterval(trackingInterval);
        window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // --- AR TRACKING SIMULATION ENGINE ---
  const updateTrackingLogic = () => {
      setSubjects(prev => {
          // Move existing boxes slightly to simulate gait/movement
          return prev.map(sub => ({
              ...sub,
              x: sub.x + (Math.random() - 0.5) * 2,
              y: sub.y + (Math.random() - 0.5) * 2,
              gaitScore: Math.min(100, sub.gaitScore + Math.random() * 5)
          }));
      });
  };

  const triggerSimulation = (scenario: 'srinivasan' | 'padhri' | 'safe') => {
      setBandwidthMode('HD'); // Switch to HD when analyzing
      setStatus('GAIT ANALYSIS: TRIANGULATING TARGETS...');
      
      const newSubjects: TrackedSubject[] = [];

      // 1. Add Bystanders (Always Green)
      newSubjects.push({ id: 1, x: 10, y: 20, w: 25, h: 60, type: 'CITIZEN', name: 'Civilian A', gaitScore: 88 });
      newSubjects.push({ id: 2, x: 65, y: 25, w: 22, h: 55, type: 'CITIZEN', name: 'Civilian B', gaitScore: 92 });

      // 2. Add Target based on scenario
      if (scenario === 'srinivasan') {
          newSubjects.push({ id: 3, x: 35, y: 15, w: 30, h: 70, type: 'CRIMINAL', name: 'SRINIVASAN', gaitScore: 12 }); // Low gait score = suspicious
          captureAndScan('srinivasan');
      } else if (scenario === 'padhri') {
          newSubjects.push({ id: 3, x: 35, y: 15, w: 30, h: 70, type: 'CRIMINAL', name: 'PADHRI', gaitScore: 15 });
          captureAndScan('padhri');
      } else {
          newSubjects.push({ id: 3, x: 38, y: 18, w: 28, h: 65, type: 'CITIZEN', name: 'Civilian C', gaitScore: 95 });
          setStatus('SECTOR CLEAR: NO THREATS DETECTED');
          setTimeout(() => setBandwidthMode('SAVER'), 2000);
      }
      
      setSubjects(newSubjects);
  };

  const startCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ 
        video: { 
          facingMode: 'environment', // Use back camera for surveillance feel
          width: { ideal: 1920 }, 
          height: { ideal: 1080 } 
        } 
      });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch (err) {
      setStatus('ERROR: VIDEO FEED DISCONNECTED');
    }
  };

  const stopCamera = () => {
    if (videoRef.current && videoRef.current.srcObject) {
      const tracks = (videoRef.current.srcObject as MediaStream).getTracks();
      tracks.forEach(track => track.stop());
    }
  };

  const captureAndScan = async (target: 'general' | 'srinivasan' | 'padhri' | 'safe') => {
    if (!videoRef.current || !canvasRef.current || isScanning) return;

    setIsScanning(true);
    
    // Simulate Processing Time
    const processTime = edgeMode ? 1500 : 4000; // Edge is faster
    
    // Snapshot
    const canvas = canvasRef.current;
    const video = videoRef.current;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0);
    const imageData = canvas.toDataURL('image/png'); 
    
    // --- DECISION LOGIC ---
    setTimeout(async () => {
        let resultName = "VERIFIED CITIZEN";
        let isCriminal = false;
        let history = "";

        if (target === 'srinivasan') {
            resultName = "SRINIVASAN";
            isCriminal = true;
            history = "Wanted for Armed Robbery. Do not approach.";
        } else if (target === 'padhri') {
            resultName = "PADHRI";
            isCriminal = true;
            history = "Wanted for Cyber Theft & Fraud.";
        }

        if (isCriminal) {
            setStatus('⚠️ MATCH CONFIRMED - UPLOADING TO HQ...');
            setScanResult({ name: resultName, isCriminal: true, confidence: 99.8, history });
            
            // Notify App
            onDetected({
                name: resultName,
                severity: 'Critical',
                image: imageData,
                lat: location?.latitude || 0,
                lng: location?.longitude || 0,
                isCriminal: true,
                history
            });

            // Auto-close after alert
            setTimeout(onClose, 6000);
        } else {
            setScanResult({ name: 'VERIFIED CITIZEN', isCriminal: false, confidence: 100 });
            setIsScanning(false);
            setSubjects(prev => prev.map(s => ({...s, type: 'CITIZEN'}))); // Clear red boxes
            setTimeout(() => setScanResult(null), 2000);
        }

    }, processTime);
  };

  return (
    <div className="fixed inset-0 bg-black/90 backdrop-blur-xl flex items-center justify-center z-[100] p-4 cursor-crosshair" onClick={onClose}>
      <div className="bg-black/80 border border-cyan-900/50 rounded-lg shadow-[0_0_150px_rgba(6,182,212,0.2)] w-full max-w-7xl overflow-hidden relative group" onClick={e => e.stopPropagation()}>
        
        {/* === FUTURISTIC HUD OVERLAY LAYERS === */}
        
        {/* 1. Grid Background */}
        <div className="absolute inset-0 z-10 pointer-events-none opacity-20 bg-[linear-gradient(rgba(6,182,212,0.3)_1px,transparent_1px),linear-gradient(90deg,rgba(6,182,212,0.3)_1px,transparent_1px)] bg-[size:50px_50px]"></div>
        
        {/* 2. Scrolling Data Streams */}
        <div className="absolute top-0 left-0 bottom-0 w-24 bg-black/40 z-20 hidden lg:flex flex-col p-2 overflow-hidden border-r border-cyan-900/50">
            {randomHex.map((hex, i) => (
                <div key={i} className="text-[8px] font-mono text-cyan-700/80 mb-1">{hex}</div>
            ))}
        </div>
        <div className="absolute top-0 right-0 bottom-0 w-24 bg-black/40 z-20 hidden lg:flex flex-col p-2 overflow-hidden border-l border-cyan-900/50 items-end">
             {randomHex.map((hex, i) => (
                <div key={i} className="text-[8px] font-mono text-cyan-700/80 mb-1">{hex}</div>
            ))}
        </div>

        {/* 4. Top Header Bar */}
        <div className="absolute top-0 left-0 w-full h-16 bg-gradient-to-b from-cyan-950/80 to-transparent z-30 flex justify-between px-32 pt-4">
             <div className="flex items-center gap-2">
                 <div className="w-2 h-2 bg-cyan-400 animate-pulse"></div>
                 <span className="text-xs font-mono text-cyan-400 font-bold tracking-widest">MULTI-CAM TRACKING V9.0</span>
             </div>
             
             {/* Bandwidth & Edge Status */}
             <div className="flex gap-4">
                 <div className={`flex items-center gap-2 px-3 py-1 rounded border ${bandwidthMode === 'HD' ? 'border-red-500 bg-red-900/20 text-red-400' : 'border-green-500 bg-green-900/20 text-green-400'}`}>
                     <span className="text-[9px] font-black uppercase">{bandwidthMode === 'HD' ? 'HIGH PRIORITY' : 'BANDWIDTH SAVER'}</span>
                 </div>
                 <button onClick={() => setEdgeMode(!edgeMode)} className={`flex items-center gap-2 px-3 py-1 rounded border transition-all ${edgeMode ? 'border-cyan-500 bg-cyan-900/20 text-cyan-400' : 'border-slate-600 text-slate-500'}`}>
                     <span className="text-[9px] font-black uppercase">{edgeMode ? 'EDGE AI: ON (OFFLINE)' : 'CLOUD SYNC: ON'}</span>
                 </button>
             </div>
        </div>

        {/* 5. Main Video Feed */}
        <div className="relative aspect-video bg-black mx-24 my-10 border border-cyan-900/30 overflow-hidden shadow-inner">
          <video ref={videoRef} autoPlay playsInline muted className={`w-full h-full object-cover transition-all duration-500 ${bandwidthMode === 'SAVER' ? 'grayscale opacity-60' : 'grayscale-0 opacity-100'}`} />
          <canvas ref={canvasRef} className="hidden" />
          
          {/* AR TRACKING OVERLAYS */}
          <div className="absolute inset-0 z-40 pointer-events-none">
            {subjects.map((sub) => (
                <div 
                    key={sub.id}
                    className={`absolute border-2 transition-all duration-300 flex flex-col items-center
                        ${sub.type === 'CRIMINAL' ? 'border-red-500 shadow-[0_0_20px_rgba(239,68,68,0.5)]' : 'border-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.3)]'}
                    `}
                    style={{ 
                        left: `${sub.x}%`, 
                        top: `${sub.y}%`, 
                        width: `${sub.w}%`, 
                        height: `${sub.h}%` 
                    }}
                >
                    {/* Corner Markers */}
                    <div className={`absolute top-0 left-0 w-2 h-2 border-t-2 border-l-2 ${sub.type === 'CRIMINAL' ? 'border-red-400' : 'border-emerald-400'}`}></div>
                    <div className={`absolute top-0 right-0 w-2 h-2 border-t-2 border-r-2 ${sub.type === 'CRIMINAL' ? 'border-red-400' : 'border-emerald-400'}`}></div>
                    <div className={`absolute bottom-0 left-0 w-2 h-2 border-b-2 border-l-2 ${sub.type === 'CRIMINAL' ? 'border-red-400' : 'border-emerald-400'}`}></div>
                    <div className={`absolute bottom-0 right-0 w-2 h-2 border-b-2 border-r-2 ${sub.type === 'CRIMINAL' ? 'border-red-400' : 'border-emerald-400'}`}></div>

                    {/* Header Label */}
                    <div className={`absolute -top-6 left-0 text-[9px] font-black px-2 py-0.5 uppercase tracking-widest ${sub.type === 'CRIMINAL' ? 'bg-red-600 text-white' : 'bg-emerald-600 text-black'}`}>
                        {sub.name || sub.type}
                    </div>

                    {/* Gait Analysis Skeleton Sim */}
                    <div className="w-full h-full relative opacity-50">
                        <div className={`absolute top-[20%] left-[50%] w-2 h-2 rounded-full ${sub.type === 'CRIMINAL' ? 'bg-red-400' : 'bg-emerald-400'}`}></div>
                        <div className={`absolute top-[20%] left-[50%] h-[40%] w-0.5 ${sub.type === 'CRIMINAL' ? 'bg-red-400' : 'bg-emerald-400'} -translate-x-1/2`}></div>
                        <div className={`absolute top-[60%] left-[50%] h-[30%] w-0.5 ${sub.type === 'CRIMINAL' ? 'bg-red-400' : 'bg-emerald-400'} origin-top rotate-12`}></div>
                        <div className={`absolute top-[60%] left-[50%] h-[30%] w-0.5 ${sub.type === 'CRIMINAL' ? 'bg-red-400' : 'bg-emerald-400'} origin-top -rotate-12`}></div>
                    </div>

                    {/* Stats */}
                    <div className={`absolute -bottom-10 left-0 text-[8px] font-mono p-1 ${sub.type === 'CRIMINAL' ? 'text-red-400' : 'text-emerald-400'}`}>
                        GAIT_SCORE: {sub.gaitScore.toFixed(1)}<br/>
                        THREAT: {sub.type === 'CRIMINAL' ? 'CRITICAL' : 'LOW'}
                    </div>
                </div>
            ))}
          </div>

          {/* Central Aiming Reticle (Only when no subjects tracked) */}
          {subjects.length === 0 && (
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-64 h-64 border border-cyan-500/20 rounded-full z-20 flex items-center justify-center">
                    <div className="w-60 h-60 border-t border-b border-cyan-500/40 rounded-full animate-spin-slow"></div>
            </div>
          )}

          {/* Result Overlay */}
          {scanResult && (
              <div className={`absolute inset-0 flex flex-col items-center justify-center backdrop-blur-sm z-50 animate-in fade-in zoom-in duration-300 ${scanResult.isCriminal ? 'bg-red-950/40' : 'bg-emerald-950/40'}`}>
                  <div className={`px-12 py-6 border-4 ${scanResult.isCriminal ? 'border-red-500 text-red-500' : 'border-emerald-500 text-emerald-500'} bg-black/80`}>
                      <h2 className="text-6xl font-black uppercase tracking-widest italic">{scanResult.isCriminal ? 'MATCH FOUND' : 'MATCH NEGATIVE'}</h2>
                      <p className="text-2xl font-mono text-center mt-2 text-white">{scanResult.name}</p>
                  </div>
              </div>
          )}
        </div>
        
        {/* 6. Bottom Controls & Status */}
        <div className="absolute bottom-0 left-0 w-full h-32 bg-slate-950 border-t border-cyan-900/50 z-30 flex justify-between items-center px-12">
            <div className="w-1/3">
                 <div className="text-[10px] text-cyan-600 mb-1 font-mono uppercase">System Diagnostic</div>
                 <div className="text-2xl font-mono font-bold text-cyan-400 tracking-wider truncate">{status}</div>
                 <div className="text-[9px] text-slate-500 mt-1">Press 'C' for Srinivasan | 'P' for Padhri | 'S' for Citizen Crowd</div>
            </div>

            <div className="flex gap-4">
                 <button onClick={() => triggerSimulation('safe')} disabled={isScanning} className="px-8 py-4 bg-cyan-900/30 border border-cyan-500 text-cyan-400 hover:bg-cyan-500 hover:text-black font-black uppercase tracking-widest transition-all skew-x-[-10deg]">
                    <span className="skew-x-[10deg] inline-block">Crowd Scan</span>
                 </button>
                 <button onClick={onClose} className="px-8 py-4 bg-slate-800 border border-slate-600 text-slate-400 hover:text-white font-black uppercase tracking-widest skew-x-[-10deg]">
                     <span className="skew-x-[10deg] inline-block">Abort</span>
                 </button>
            </div>
        </div>
        
        <style>{`
          .animate-spin-slow {
             animation: spin 8s linear infinite;
          }
        `}</style>
      </div>
    </div>
  );
};

export default AIScannerModal;