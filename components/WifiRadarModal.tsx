import React, { useState, useEffect, useRef } from 'react';

interface WifiRadarModalProps {
  onClose: () => void;
  onAlert: (type: string, data: any) => void;
}

const WifiRadarModal: React.FC<WifiRadarModalProps> = ({ onClose, onAlert }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [disturbance, setDisturbance] = useState(0);
  const [status, setStatus] = useState('CALIBRATING BASELINE CSI...');
  const [isAlerting, setIsAlerting] = useState(false);
  
  // Refs for loop access
  const disturbanceRef = useRef(0);

  useEffect(() => {
    let animationFrame: number;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Simulation Parameters
    const columns = 60; // Higher resolution
    const rows = 30;
    let t = 0;

    const render = () => {
        t += 0.08; // Faster wave speed
        const currentDisturbance = disturbanceRef.current;
        
        // Clear Background
        ctx.fillStyle = '#020617'; // Dark Slate 950
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        const cellW = canvas.width / columns;
        const cellH = canvas.height / rows;

        // Draw CSI Spectrogram Grid
        for (let y = 0; y < rows; y++) {
            for (let x = 0; x < columns; x++) {
                // Base Wave: Smooth sine wave representing stable WiFi carrier
                let val = Math.sin(x * 0.15 + t + y * 0.1) * 0.5 + 0.5;

                // Apply Disturbance: Human movement scatters the signal
                // We add random noise proportional to the disturbance level
                if (currentDisturbance > 0.5) {
                     const noise = (Math.random() - 0.5) * (currentDisturbance * 0.8);
                     val += noise;
                }
                
                // Clamp value 0-1
                val = Math.max(0, Math.min(1, val));

                // Color Logic: High Contrast Separation
                if (currentDisturbance > 3.0) {
                    // DANGER STATE: Red / Orange / White Glitches
                    const isGlitch = Math.random() > 0.9;
                    if (isGlitch) {
                        ctx.fillStyle = '#ffffff';
                    } else {
                        // Map value to Fire colors
                        const r = 255;
                        const g = Math.floor((1 - val) * 100); 
                        const b = 0;
                        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${val})`;
                    }
                } else {
                    // CALM STATE: Cool Cyan / Blue / Transparent
                    // Map value to "Signal Strength" opacity
                    const r = 0;
                    const g = Math.floor(val * 200); 
                    const b = 255;
                    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${val * 0.8})`; 
                }
                
                // Draw Cell with slight gap for grid effect
                ctx.fillRect(x * cellW, y * cellH, cellW - 1, cellH - 1);
            }
        }

        // Draw Oscilloscope Line Overlay
        ctx.beginPath();
        ctx.moveTo(0, canvas.height / 2);
        for (let x = 0; x < canvas.width; x+=5) {
            const normalizedX = x / 100;
            // Line gets jagged with disturbance
            const amplitude = currentDisturbance > 2 ? 100 : 20;
            const freq = currentDisturbance > 2 ? 1.5 : 0.5;
            
            let y = Math.sin(normalizedX * freq + t * 2) * amplitude;
            
            if (currentDisturbance > 1) {
                y += (Math.random() - 0.5) * (currentDisturbance * 30);
            }

            ctx.lineTo(x, (canvas.height / 2) + y);
        }
        ctx.strokeStyle = currentDisturbance > 3.0 ? '#ef4444' : '#22d3ee'; // Red vs Cyan
        ctx.lineWidth = 2;
        ctx.stroke();

        
        // Auto-Alert Logic Update
        if (currentDisturbance > 4.5 && !isAlerting) {
            setIsAlerting(true);
            setStatus('⚠️ CRITICAL: HUMAN MOVEMENT DETECTED');
        } else if (currentDisturbance < 2 && isAlerting) {
            setIsAlerting(false);
            setStatus('SCANNING SECTOR (CSI MONITORING)');
        } else if (currentDisturbance > 1 && !isAlerting) {
             setStatus(`ANALYZING SIGNAL SCATTER... (Level: ${currentDisturbance.toFixed(1)})`);
        }

        animationFrame = requestAnimationFrame(render);
    };

    render();

    // Interaction Handlers (Mouse & Touch)
    const handleInteract = () => {
        setDisturbance(prev => {
            const next = Math.min(prev + 1.2, 8.0); // Increase rapidly to max 8
            disturbanceRef.current = next;
            return next;
        });
    };
    
    // Decay Loop: Returns to calm state when movement stops
    const decayInterval = setInterval(() => {
        setDisturbance(prev => {
            const next = Math.max(prev - 0.3, 0); // Decay slowly
            disturbanceRef.current = next;
            return next;
        });
    }, 50);

    window.addEventListener('mousemove', handleInteract);
    window.addEventListener('touchmove', handleInteract);

    return () => {
        cancelAnimationFrame(animationFrame);
        clearInterval(decayInterval);
        window.removeEventListener('mousemove', handleInteract);
        window.removeEventListener('touchmove', handleInteract);
    };
  }, [isAlerting]);

  const triggerManualAlert = () => {
      onAlert('WIFI_ACTIVITY', { disturbanceLevel: 'Critical', location: 'Living Room AP' });
      onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/95 backdrop-blur-xl flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="bg-slate-900 border border-blue-500/50 rounded-2xl w-full max-w-4xl overflow-hidden shadow-[0_0_80px_rgba(59,130,246,0.3)] flex flex-col" onClick={e => e.stopPropagation()}>
        
        {/* Header */}
        <div className={`p-6 border-b transition-colors duration-300 flex justify-between items-center ${isAlerting ? 'bg-red-900/40 border-red-500/50' : 'bg-blue-900/20 border-blue-500/20'}`}>
             <div>
                <h2 className={`text-2xl font-black uppercase italic tracking-widest flex items-center gap-3 ${isAlerting ? 'text-red-500' : 'text-blue-400'}`}>
                    <span className={`w-3 h-3 rounded-full animate-pulse ${isAlerting ? 'bg-red-500' : 'bg-blue-500'}`}></span>
                    {isAlerting ? 'INTRUSION DETECTED' : 'Wi-Fi CSI Radar'}
                </h2>
                <p className="text-[10px] text-slate-400 font-mono tracking-[0.2em] mt-1">
                    {status}
                </p>
            </div>
            <div className="flex gap-4 items-center">
                <div className="flex flex-col items-end">
                    <span className="text-[9px] uppercase text-slate-500">Signal Variance</span>
                    <div className="w-32 h-2 bg-slate-800 rounded-full mt-1 overflow-hidden">
                        <div 
                            className={`h-full transition-all duration-75 ${disturbance > 4 ? 'bg-red-500' : 'bg-blue-500'}`} 
                            style={{ width: `${Math.min(100, (disturbance / 8) * 100)}%` }}
                        ></div>
                    </div>
                </div>
                <button onClick={onClose} className="text-slate-500 hover:text-white ml-4">✕</button>
            </div>
        </div>

        {/* Visualizer */}
        <div className="relative aspect-[21/9] bg-black">
            <canvas ref={canvasRef} width={800} height={340} className="w-full h-full" />
            
            {/* Overlay UI Stats */}
            <div className="absolute top-4 left-4 font-mono text-xs text-blue-500/50 pointer-events-none">
                <div>MODE: {isAlerting ? 'ACTIVE TRACKING' : 'PASSIVE SCAN'}</div>
                <div>FREQ: 2.412 GHz (CH 1)</div>
                <div>TX_POWER: 20 dBm</div>
                <div>CSI_PACKETS: {Math.floor(Date.now() / 100)}</div>
            </div>

            {/* Warning Overlay */}
            <div className={`absolute inset-0 flex items-center justify-center pointer-events-none transition-opacity duration-300 ${isAlerting ? 'opacity-100' : 'opacity-0'}`}>
                <div className="border-[6px] border-red-500 p-8 rounded-2xl bg-black/60 backdrop-blur-md animate-pulse">
                    <h1 className="text-5xl font-black text-red-500 uppercase tracking-widest text-center">Movement<br/>Detected</h1>
                </div>
            </div>
        </div>

        {/* Footer Controls */}
        <div className="p-6 bg-slate-950 border-t border-blue-500/20 flex justify-between items-center">
            <div className="text-xs text-slate-400 max-w-lg">
                <strong className={isAlerting ? "text-red-400" : "text-blue-400"}>
                    {isAlerting ? "THREAT LEVEL CRITICAL" : "SYSTEM STABLE"}
                </strong> 
                <span className="block mt-1 opacity-70">
                    Interact with the screen (move mouse/touch) to simulate physical body interference in the Wi-Fi field.
                </span>
            </div>
            <button 
                onClick={triggerManualAlert}
                className={`px-8 py-3 font-bold rounded-lg uppercase tracking-wider text-xs shadow-lg transition-colors ${isAlerting ? 'bg-red-600 hover:bg-red-500 text-white animate-pulse' : 'bg-slate-800 text-slate-500 hover:bg-slate-700'}`}
            >
                {isAlerting ? 'REPORT INTRUSION NOW' : 'Report Anomaly'}
            </button>
        </div>
      </div>
    </div>
  );
};

export default WifiRadarModal;