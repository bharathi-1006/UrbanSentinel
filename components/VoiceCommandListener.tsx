import React, { useEffect, useState, useRef } from 'react';

interface VoiceCommandListenerProps {
  onTrigger: () => void;
}

const VoiceCommandListener: React.FC<VoiceCommandListenerProps> = ({ onTrigger }) => {
  const [status, setStatus] = useState<'LISTENING' | 'ERROR' | 'DETECTED'>('LISTENING');
  const [lastHeard, setLastHeard] = useState<string>('');
  
  // Refs to maintain state inside closures without triggering re-renders
  const recognitionRef = useRef<any>(null);
  const isMounted = useRef(true);
  const shouldListen = useRef(true);

  useEffect(() => {
    isMounted.current = true;
    shouldListen.current = true;

    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    
    if (!SpeechRecognition) {
      setStatus('ERROR');
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'en-US';

    recognition.onstart = () => {
        if (isMounted.current && status !== 'DETECTED') setStatus('LISTENING');
    };
    
    recognition.onerror = (event: any) => {
        // "aborted" happens when we stop it manually or when it resets. It's not a real error.
        if (event.error === 'aborted' || event.error === 'no-speech') {
            return;
        }

        console.warn("Voice Recognition Status:", event.error);
        
        if (event.error === 'not-allowed') {
            shouldListen.current = false;
            if (isMounted.current) setStatus('ERROR');
        }
    };

    recognition.onend = () => {
        // Robust auto-restart loop
        if (shouldListen.current && isMounted.current) {
            setTimeout(() => {
               try {
                   if (shouldListen.current && recognitionRef.current) {
                       recognitionRef.current.start();
                   }
               } catch (e) {
                   // Ignore if already started
               }
            }, 300);
        }
    };

    recognition.onresult = (event: any) => {
        if (!isMounted.current) return;

        // Loop backwards to get the most recent result
        for (let i = event.results.length - 1; i >= event.resultIndex; --i) {
            const result = event.results[i];
            const transcript = result[0].transcript.toLowerCase().trim();
            const isFinal = result.isFinal;
            
            setLastHeard(transcript);
            
            // EXPANDED PHONETIC MATCHING LIST FOR "JACK"
            const keywords = [
                'jack', 'jack help', 'hey jack', 'hello jack',
                'hack', 'check', 'back', 'track', 'black', 'jac', // Phonetic variations that sound like Jack
                'hijack', 'hi jack', 'help jack'
            ];

            if (keywords.some(k => transcript.includes(k))) {
                shouldListen.current = false; // Stop auto-restart loop temporarily
                if (isMounted.current) setStatus('DETECTED');
                
                recognition.abort(); // Stop listening immediately
                onTrigger();
                
                // Cooldown before listening again
                setTimeout(() => {
                    if (isMounted.current) {
                        shouldListen.current = true;
                        setStatus('LISTENING');
                        setLastHeard('');
                        try { recognitionRef.current?.start(); } catch(e){}
                    }
                }, 5000);
                break;
            }
        }
    };

    recognitionRef.current = recognition;
    
    try {
        recognition.start();
    } catch (e) {
        console.log("Recognition start info:", e);
    }

    return () => {
      isMounted.current = false;
      shouldListen.current = false;
      if (recognitionRef.current) {
        recognitionRef.current.abort(); // Use abort instead of stop for faster cleanup
      }
    };
  }, [onTrigger]); // Dependency array minimized

  if (status === 'ERROR') {
      return (
        <div className="fixed bottom-4 right-4 z-50">
            <div className="flex items-center gap-2 px-3 py-1.5 bg-red-900/80 backdrop-blur-sm border border-red-500 rounded-full shadow-lg">
                <div className="w-2 h-2 bg-red-500 rounded-full"></div>
                <span className="text-[9px] text-white font-mono uppercase tracking-widest">
                    MIC BLOCKED
                </span>
            </div>
        </div>
      );
  }

  return (
    <div className={`fixed bottom-4 right-4 z-50 flex flex-col items-end gap-2 transition-all duration-300 ${status === 'DETECTED' ? 'scale-110 opacity-100' : 'opacity-80 hover:opacity-100'}`}>
        
        {/* Live Transcript Bubble */}
        {lastHeard && status !== 'DETECTED' && (
            <div className="bg-black/80 backdrop-blur-md border border-slate-700 px-3 py-1.5 rounded-lg text-[10px] text-cyan-400 font-mono mb-1 animate-fade-in-up max-w-[200px] truncate shadow-lg border-l-2 border-l-cyan-500">
                <span className="text-slate-500 mr-2">HEARING:</span>
                "{lastHeard}"
            </div>
        )}

        <div className={`flex items-center gap-2 px-3 py-1.5 backdrop-blur-sm border rounded-full shadow-lg transition-colors ${
            status === 'DETECTED' 
            ? 'bg-emerald-500 border-emerald-400 text-black shadow-[0_0_15px_rgba(16,185,129,0.5)]' 
            : 'bg-slate-900/60 border-slate-700/50 text-slate-400 hover:bg-slate-800 hover:border-slate-500'
        }`}>
            <div className={`w-1.5 h-1.5 rounded-full ${status === 'DETECTED' ? 'bg-white animate-ping' : 'bg-emerald-500 animate-pulse'}`}></div>
            <span className={`text-[9px] font-mono uppercase tracking-widest hidden sm:inline ${status === 'DETECTED' ? 'font-bold' : ''}`}>
                {status === 'DETECTED' ? 'VOICE TRIGGERED' : 'VOICE GUARD ACTIVE'}
            </span>
        </div>
    </div>
  );
};

export default VoiceCommandListener;