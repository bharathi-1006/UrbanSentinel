import React, { useRef, useState, useEffect } from 'react';
import { GoogleGenAI, Type } from "@google/genai";
import { AIAnalysisResult } from '../types';

interface EventScannerModalProps {
  onClose: () => void;
  onEventDetected: (result: AIAnalysisResult, image: string) => void;
}

const EventScannerModal: React.FC<EventScannerModalProps> = ({ onClose, onEventDetected }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);
  
  // Motion Detection Refs
  const motionCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const prevFrameDataRef = useRef<Uint8ClampedArray | null>(null);
  const lastApiCallTimeRef = useRef<number>(0);
  const motionLoopRef = useRef<number | null>(null);

  // State
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [status, setStatus] = useState('Initializing Sentry Core...');
  const [lastAnalysis, setLastAnalysis] = useState<AIAnalysisResult | null>(null);
  const [autoAudioAlert, setAutoAudioAlert] = useState(true);
  const [autoScanEnabled, setAutoScanEnabled] = useState(true); 
  const [motionScore, setMotionScore] = useState(0);
  
  // Fallback Logic
  const [isFallbackMode, setIsFallbackMode] = useState(false);
  const isFallbackModeRef = useRef(false);
  const autoScanEnabledRef = useRef(true);

  useEffect(() => {
    isFallbackModeRef.current = isFallbackMode;
  }, [isFallbackMode]);

  useEffect(() => {
    autoScanEnabledRef.current = autoScanEnabled;
    if (autoScanEnabled) {
        setStatus(isFallbackMode ? 'OFFLINE SENTRY ACTIVE' : 'SMART SENTRY ACTIVE');
    } else {
        setStatus('Sentry Paused. Manual Mode.');
    }
  }, [autoScanEnabled]);

  useEffect(() => {
    startCamera();
    
    // Initialize hidden motion canvas
    motionCanvasRef.current = document.createElement('canvas');
    motionCanvasRef.current.width = 64; // Low res for performance
    motionCanvasRef.current.height = 48;

    // Start Motion Detection Loop
    const loop = () => {
        if (autoScanEnabledRef.current && videoRef.current && !videoRef.current.paused) {
            const currentMotion = checkMotion();
            setMotionScore(currentMotion);
            
            // LOGIC: Only trigger if motion is significant (> 15%)
            if (currentMotion > 15) {
                const now = Date.now();
                // Increased cooldown to 12s to avoid 429 Quota errors (15 RPM limit on free tier)
                // Fallback mode checks every 3s (local only)
                const cooldown = isFallbackModeRef.current ? 3000 : 12000; 

                if (now - lastApiCallTimeRef.current > cooldown && !isAnalyzing) {
                    if (isFallbackModeRef.current) {
                        // FALLBACK: Local Motion Alert (100% Reliable if API down)
                        handleLocalIntrusionAlert(currentMotion);
                        lastApiCallTimeRef.current = now;
                    } else {
                        // NORMAL: Call AI
                        analyzeFrame();
                    }
                }
            }
        }
        motionLoopRef.current = requestAnimationFrame(loop);
    };
    motionLoopRef.current = requestAnimationFrame(loop);

    return () => {
      stopCamera();
      if (motionLoopRef.current) cancelAnimationFrame(motionLoopRef.current);
    };
  }, []);

  const checkMotion = (): number => {
      if (!videoRef.current || !motionCanvasRef.current) return 0;
      const ctx = motionCanvasRef.current.getContext('2d', { willReadFrequently: true });
      if (!ctx) return 0;

      // Draw small frame
      ctx.drawImage(videoRef.current, 0, 0, 64, 48);
      const imageData = ctx.getImageData(0, 0, 64, 48);
      const currentData = imageData.data;
      const prevData = prevFrameDataRef.current;

      let diffScore = 0;
      
      // Compare pixels (Stride 4 for speed)
      if (prevData) {
          for (let i = 0; i < currentData.length; i += 16) {
              const rDiff = Math.abs(currentData[i] - prevData[i]);
              const gDiff = Math.abs(currentData[i+1] - prevData[i+1]);
              const bDiff = Math.abs(currentData[i+2] - prevData[i+2]);
              if (rDiff + gDiff + bDiff > 100) diffScore++;
          }
      }

      prevFrameDataRef.current = currentData;
      
      // Normalize to 0-100 (Max pixels approx 768)
      return Math.min(100, Math.floor((diffScore / 50) * 100));
  };

  const startCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ 
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } 
      });
      if (videoRef.current) videoRef.current.srcObject = stream;
    } catch (err) {
      setStatus('Error: Camera Access Denied');
    }
  };

  const stopCamera = () => {
    if (videoRef.current && videoRef.current.srcObject) {
      const tracks = (videoRef.current.srcObject as MediaStream).getTracks();
      tracks.forEach(track => track.stop());
    }
  };

  const playSiren = () => {
    if (!autoAudioAlert) return;
    try {
        const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioContext) return;
        const ctx = new AudioContext();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(isFallbackMode ? 200 : 440, ctx.currentTime);
        osc.frequency.linearRampToValueAtTime(isFallbackMode ? 100 : 880, ctx.currentTime + 0.5);
        gain.gain.setValueAtTime(0.2, ctx.currentTime);
        gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.5);
        osc.start();
        osc.stop(ctx.currentTime + 0.5);
    } catch (e) { console.error(e); }
  };

  const drawHeatmap = (zones: number[]) => {
      if (!overlayCanvasRef.current || !videoRef.current) return;
      const ctx = overlayCanvasRef.current.getContext('2d');
      const video = videoRef.current;
      overlayCanvasRef.current.width = video.videoWidth;
      overlayCanvasRef.current.height = video.videoHeight;
      if (ctx) {
        ctx.clearRect(0, 0, video.videoWidth, video.videoHeight);
        ctx.globalAlpha = 0.4;
        for (let i = 0; i < zones.length; i += 4) {
            const x = (zones[i+1] / 1000) * video.videoWidth;
            const y = (zones[i] / 1000) * video.videoHeight;
            const w = ((zones[i+3] - zones[i+1]) / 1000) * video.videoWidth;
            const h = ((zones[i+2] - zones[i]) / 1000) * video.videoHeight;
            ctx.fillStyle = 'red';
            ctx.fillRect(x, y, w, h);
        }
    }
  };

  const handleLocalIntrusionAlert = (motionValue: number) => {
      // Local Fallback Event Generation
      const localEvent: AIAnalysisResult = {
          detected: true,
          events: [{
              type: 'Intrusion',
              confidence: 100,
              description: `OFFLINE SENTRY: High Velocity Motion Detected (${motionValue}%)`,
              severity: 'High'
          }],
          safetyScore: Math.max(0, 100 - motionValue),
          crowd: { peopleCount: 0, densityLabel: 'Low', riskScore: motionValue, densityZones: [] }
      };
      setLastAnalysis(localEvent);
      setStatus('⚠️ LOCAL SENTRY ALERT: MOTION DETECTED');
      playSiren();
  };

  const analyzeFrame = async () => {
    if (!videoRef.current || !canvasRef.current) return;
    
    lastApiCallTimeRef.current = Date.now();
    setIsAnalyzing(true);
    setStatus('Analyzing Threat Signatures...');

    const canvas = canvasRef.current;
    const video = videoRef.current;
    canvas.width = 640; // Reduced resolution for faster upload
    canvas.height = 360;
    
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const base64Image = canvas.toDataURL('image/jpeg', 0.5).split(',')[1];

      try {
        const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
        const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: {
            parts: [
            { inlineData: { mimeType: 'image/jpeg', data: base64Image } },
            { text: `Detect threats. JSON: { "detected": boolean, "events": [{ "type": "Violence"|"Weapon"|"Fire"|"Accident"|"Crowd"|"Intrusion"|"Safe", "confidence": number, "description": string, "severity": "Critical"|"High"|"Medium"|"Low" }], "safetyScore": number, "crowd": { "peopleCount": number, "densityLabel": string, "riskScore": number, "densityZones": [] } }` }
            ],
        },
        config: { responseMimeType: 'application/json' },
        });

        const text = response.text || "{}";
        const jsonMatch = text.match(/```json\s*([\s\S]*?)\s*```/);
        const result = JSON.parse(jsonMatch ? jsonMatch[1] : text.replace(/```json|```/g, '').trim()) as AIAnalysisResult;

        setLastAnalysis(result);
        drawHeatmap(result.crowd?.densityZones || []);

        if (result.events.some(e => e.severity === 'Critical' || e.severity === 'High')) {
            setStatus('⚠️ LIVE THREAT DETECTED');
            playSiren();
        } else {
            setStatus('Sector Secure.');
        }
        
        // If successful, ensure we are not in fallback mode
        if (isFallbackMode) setIsFallbackMode(false);

      } catch (err: any) {
         // Robust 429 Error Handling
         const msg = err.message || JSON.stringify(err);
         
         if (msg.includes('429') || msg.includes('Quota') || msg.includes('RESOURCE_EXHAUSTED') || (err?.error?.code === 429)) {
             console.warn("Gemini API Quota Exceeded. Switching to High-Precision Local Sentry Mode.");
             setStatus("API QUOTA HIT. ENGAGING OFFLINE SENTRY.");
             
             // Vital: Update both State and Ref immediately to stop next loop iteration from hitting API
             setIsFallbackMode(true);
             isFallbackModeRef.current = true; 
         } else {
             console.error("API Connection Error", err);
             setStatus("Connection Unstable. Retrying...");
         }
      } finally {
        setIsAnalyzing(false); 
      }
    }
  };

  const getEventConfig = (type: string) => {
    switch(type) {
        case 'Violence': return { color: 'red', icon: '👊' };
        case 'Weapon': return { color: 'red', icon: '🔫' };
        case 'Intrusion': return { color: 'red', icon: '🚨' };
        case 'Fire': return { color: 'orange', icon: '🔥' };
        case 'Safe': return { color: 'emerald', icon: '🛡️' };
        default: return { color: 'slate', icon: '⚠️' };
    }
  };

  const handleManualTrigger = () => {
    if (lastAnalysis && lastAnalysis.detected && canvasRef.current) {
         const imageData = canvasRef.current.toDataURL('image/jpeg');
         onEventDetected(lastAnalysis, imageData);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/95 backdrop-blur-xl flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="relative w-full max-w-6xl bg-slate-900 border border-slate-700 rounded-3xl overflow-hidden shadow-2xl" onClick={e => e.stopPropagation()}>
        
        {/* Header HUD */}
        <div className="absolute top-0 left-0 w-full p-6 flex justify-between items-start z-30 bg-gradient-to-b from-black/90 to-transparent">
            <div>
                <h2 className="text-2xl font-black text-white tracking-widest uppercase italic flex items-center gap-3">
                    <span className={`w-4 h-4 rounded-full shadow-[0_0_15px] ${isFallbackMode ? 'bg-red-500 shadow-red-500 animate-pulse' : isAnalyzing ? 'bg-orange-500 animate-pulse' : 'bg-emerald-500'}`}></span>
                    {isFallbackMode ? 'OFFLINE SENTRY MODE' : 'CLOUD SENTINEL AI'}
                </h2>
                <div className="flex gap-4 items-center mt-2">
                     <p className="text-xs font-mono uppercase tracking-[0.3em] text-cyan-400">{status}</p>
                </div>
            </div>
            
            {/* Motion Meter */}
            <div className="flex items-center gap-4">
                <div className="flex flex-col items-end">
                    <span className="text-[9px] uppercase text-slate-400 font-mono mb-1">Local Motion Sensor</span>
                    <div className="w-32 h-2 bg-slate-800 rounded-full overflow-hidden border border-slate-700">
                        <div 
                            className={`h-full transition-all duration-100 ${motionScore > 15 ? 'bg-red-500' : 'bg-cyan-500'}`}
                            style={{ width: `${motionScore}%` }}
                        ></div>
                    </div>
                </div>
                <button onClick={onClose} className="bg-slate-800 hover:bg-slate-700 text-white px-4 py-2 rounded-lg font-bold uppercase text-xs">Close</button>
            </div>
        </div>

        {/* Video Feed */}
        <div className="relative aspect-video bg-black">
            <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover opacity-80" />
            <canvas ref={overlayCanvasRef} className="absolute inset-0 pointer-events-none" />
            <canvas ref={canvasRef} className="hidden" />
            
            <div className="absolute inset-0 border-[40px] border-slate-900/40 pointer-events-none"></div>

            {/* Analysis Overlay */}
            {lastAnalysis && (
                <div className="absolute bottom-0 left-0 right-0 p-6 z-20 bg-gradient-to-t from-black via-black/80 to-transparent">
                     <div className="flex flex-wrap gap-4 items-end">
                        {lastAnalysis.events.map((event, idx) => {
                            const conf = getEventConfig(event.type);
                            return (
                                <div key={idx} className={`px-4 py-3 rounded-xl border backdrop-blur-md flex items-center gap-4 shadow-xl ${event.type === 'Safe' ? 'bg-emerald-900/40 border-emerald-500/30' : 'bg-slate-900/80 border-red-500/50'}`}>
                                    <span className="text-3xl">{conf.icon}</span>
                                    <div>
                                        <div className={`font-black uppercase tracking-widest text-${conf.color}-400`}>{event.type}</div>
                                        <div className="text-xs text-slate-300 font-mono">{event.description}</div>
                                    </div>
                                </div>
                            );
                        })}
                     </div>
                </div>
            )}
        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-950 border-t border-slate-800 flex justify-between items-center text-xs text-slate-500 font-mono">
             <div className="flex gap-4 items-center">
                 <button onClick={() => setAutoScanEnabled(!autoScanEnabled)} className={`px-3 py-1 rounded border ${autoScanEnabled ? 'bg-cyan-900/20 border-cyan-500 text-cyan-400' : 'border-slate-700'}`}>
                     {autoScanEnabled ? 'AUTO-GATING: ON' : 'AUTO-GATING: PAUSED'}
                 </button>
                 <button onClick={() => setAutoAudioAlert(!autoAudioAlert)} className={`px-3 py-1 rounded border ${autoAudioAlert ? 'bg-red-900/20 border-red-500 text-red-400' : 'border-slate-700'}`}>
                     {autoAudioAlert ? 'SIREN: ARMED' : 'SIREN: MUTED'}
                 </button>
             </div>
             
             {lastAnalysis?.detected && (
                <button onClick={handleManualTrigger} className="bg-red-600 hover:bg-red-500 text-white font-bold uppercase py-2 px-6 rounded-lg shadow-lg animate-pulse">
                    REPORT INCIDENT
                </button>
            )}
        </div>
      </div>
    </div>
  );
};

export default EventScannerModal;