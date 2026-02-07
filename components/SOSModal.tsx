import React, { useState, useEffect, useRef } from 'react';

interface SOSModalProps {
  onClose: () => void;
  onConfirm: (location: GeolocationCoordinates | null) => void;
  autoTrigger?: boolean;
}

const SOSModal: React.FC<SOSModalProps> = ({ onClose, onConfirm, autoTrigger = false }) => {
  const [isConfirmed, setIsConfirmed] = useState(false);
  const [location, setLocation] = useState<GeolocationCoordinates | null>(null);
  const [locationError, setLocationError] = useState('');
  
  // Manual Interaction State
  const [holdProgress, setHoldProgress] = useState(0);
  const holdTimeout = useRef<number | null>(null);
  const holdInterval = useRef<number | null>(null);

  // Auto Trigger State (Voice)
  const [countDown, setCountDown] = useState<number | null>(null);

  useEffect(() => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => setLocation(position.coords),
        (err) => setLocationError(`Could not fetch location: ${err.message}`)
      );
    } else {
      setLocationError('Geolocation is not supported by your browser.');
    }
    
    return () => clearHoldTimers();
  }, []);

  // Handle Auto Trigger (Voice Activation)
  useEffect(() => {
      if (autoTrigger && !isConfirmed) {
          let timer = 5;
          setCountDown(timer);
          const interval = setInterval(() => {
              timer -= 1;
              setCountDown(timer);
              if (timer <= 0) {
                  clearInterval(interval);
                  handleConfirm();
              }
          }, 1000);
          return () => clearInterval(interval);
      }
  }, [autoTrigger, isConfirmed]);

  const clearHoldTimers = () => {
    if(holdTimeout.current) clearTimeout(holdTimeout.current);
    if(holdInterval.current) clearInterval(holdInterval.current);
  };

  const handleConfirm = () => {
    setIsConfirmed(true);
    onConfirm(location);
    clearHoldTimers();
  };

  const handleMouseDown = () => {
    if (autoTrigger) return; // Prevent manual interference during auto-countdown
    holdInterval.current = window.setInterval(() => {
        setHoldProgress(p => Math.min(p + 10, 100));
    }, 150);
    holdTimeout.current = window.setTimeout(handleConfirm, 1500); // 1.5 seconds hold
  };

  const handleMouseUp = () => {
    if (autoTrigger) return;
    if(holdTimeout.current) clearTimeout(holdTimeout.current);
    if(holdInterval.current) clearInterval(holdInterval.current);
    setHoldProgress(0);
  };

  const handleClose = () => {
      onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-md flex items-center justify-center z-50 p-4" onClick={handleClose}>
      <div className="bg-slate-800 border border-red-500/50 rounded-xl shadow-[0_0_50px_rgba(239,68,68,0.3)] w-full max-w-sm text-center overflow-hidden" onClick={(e) => e.stopPropagation()}>
        {!isConfirmed ? (
          <>
            <div className="p-8">
              {autoTrigger ? (
                  // AUTO TRIGGER UI (VOICE)
                  <div className="flex flex-col items-center animate-in zoom-in duration-300">
                      <h2 className="text-2xl font-black text-red-500 mb-2 uppercase tracking-widest animate-pulse">Voice Triggered</h2>
                      <p className="text-slate-400 text-xs mb-6 font-mono">"Jack" phrase detected.</p>
                      
                      <div className="relative w-32 h-32 flex items-center justify-center mb-6">
                           <svg className="absolute w-full h-full text-red-900" viewBox="0 0 100 100">
                               <circle cx="50" cy="50" r="45" fill="none" stroke="currentColor" strokeWidth="8" />
                           </svg>
                           <svg className="absolute w-full h-full text-red-500 rotate-[-90deg]" viewBox="0 0 100 100">
                               <circle cx="50" cy="50" r="45" fill="none" stroke="currentColor" strokeWidth="8" strokeDasharray="283" strokeDashoffset={283 - (283 * ((countDown || 0) / 5))} className="transition-all duration-1000 ease-linear" />
                           </svg>
                           <span className="text-6xl font-black text-white z-10">{countDown}</span>
                      </div>
                      
                      <p className="text-slate-300 text-sm font-bold animate-pulse">Sending Emergency Alert...</p>
                  </div>
              ) : (
                  // MANUAL TRIGGER UI (TOUCH)
                  <>
                    <h2 className="text-2xl font-bold text-red-400 mb-2">Emergency SOS</h2>
                    <p className="text-slate-300 mb-6 text-sm">Alert authorities with your location. Press and hold to confirm.</p>
                    <div className="flex justify-center">
                        <button
                        onMouseDown={handleMouseDown}
                        onMouseUp={handleMouseUp}
                        onTouchStart={handleMouseDown}
                        onTouchEnd={handleMouseUp}
                        className="relative w-32 h-32 rounded-full bg-red-600 text-white font-bold text-lg flex items-center justify-center shadow-lg transform active:scale-95 transition-transform focus:outline-none ring-4 ring-red-900"
                        >
                        <div className="absolute inset-0 border-4 border-red-300 rounded-full transition-all duration-75" style={{ clipPath: `inset(${100 - holdProgress}% 0 0 0)` }}></div>
                        <span className="relative z-10">HOLD</span>
                        </button>
                    </div>
                  </>
              )}
            </div>
            
            <div className="bg-slate-900/50 px-6 py-4 flex justify-center rounded-b-xl border-t border-white/5">
              <button onClick={handleClose} className="px-8 py-3 text-xs font-black uppercase tracking-[0.2em] text-slate-400 bg-slate-800 rounded-lg hover:bg-slate-700 hover:text-white transition-colors w-full">
                  {autoTrigger ? 'CANCEL ALERT' : 'CANCEL'}
              </button>
            </div>
          </>
        ) : (
          <div className="p-8">
            <div className="w-16 h-16 bg-green-500 rounded-full flex items-center justify-center mx-auto mb-4 animate-bounce">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={3} stroke="currentColor" className="w-8 h-8 text-black">
                    <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                </svg>
            </div>
            <h2 className="text-2xl font-black text-green-400 mb-2 uppercase italic">SOS Activated</h2>
            <p className="text-slate-300 mb-6 text-sm">Help is on the way. Authorities have been notified.</p>
            
            <div className="bg-slate-900/80 rounded-lg p-3 text-xs text-cyan-300 font-mono mb-6 border border-cyan-500/20">
              {locationError && <p className="text-red-400">{locationError}</p>}
              {location && <p>LOC: {location.latitude.toFixed(5)}, {location.longitude.toFixed(5)}</p>}
              {!location && !locationError && <p>Triangulating Position...</p>}
            </div>
            
            <button onClick={onClose} className="w-full py-3 text-sm font-bold text-black bg-green-500 rounded-lg hover:bg-green-400 uppercase tracking-widest shadow-[0_0_20px_rgba(34,197,94,0.4)]">
                Close Interface
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default SOSModal;