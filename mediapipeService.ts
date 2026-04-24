/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { 
  Mic, 
  Video, 
  Accessibility, 
  Languages, 
  Cpu, 
  Terminal, 
  Radio, 
  Github,
  Maximize2,
  Settings,
  ChevronRight,
  BrainCircuit,
  MessageSquare,
  Dot
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { initMediaPipe, getLandmarkers } from './services/mediapipeService';
import { interpretGestures, textToSignLanguage } from './services/geminiService';
import { cn } from './lib/utils';

// --- Types ---
type Mode = 'SIGN_TO_TEXT' | 'SPEECH_TO_SIGN' | 'TACTILE_DECODER';

export default function App() {
  const [activeMode, setActiveMode] = useState<Mode>('SIGN_TO_TEXT');
  const [isInitialized, setIsInitialized] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [translationText, setTranslationText] = useState('');
  const [confidence, setConfidence] = useState(0);
  const [inputText, setInputText] = useState('');
  const [commands, setCommands] = useState<any[]>([]);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isQuotaExceeded, setIsQuotaExceeded] = useState(false);
  const [cooldownTime, setCooldownTime] = useState(0);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const requestRef = useRef<number>(null);

  // --- Real-time Loop ---
  const predictWebcam = async () => {
    const { handLandmarker, faceLandmarker } = getLandmarkers();
    
    // GUARD: Ensure video is ready and has dimensions to avoid ROI error
    if (
      videoRef.current && 
      videoRef.current.readyState >= 2 && // HAVE_CURRENT_DATA
      videoRef.current.videoWidth > 0 && 
      handLandmarker && 
      faceLandmarker
    ) {
      const startTimeMs = performance.now();
      
      try {
        const handshakeResults = handLandmarker.detectForVideo(videoRef.current, startTimeMs);
        const faceResults = faceLandmarker.detectForVideo(videoRef.current, startTimeMs);

        const ctx = canvasRef.current?.getContext('2d');
        if (ctx && canvasRef.current) {
          ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
          
          // Draw Hands
          if (handshakeResults.landmarks) {
            for (const landmarks of handshakeResults.landmarks) {
              drawLandmarks(ctx, landmarks, { color: '#60A5FA', lineWidth: 2 });
            }
          }

          // Draw Face
          if (faceResults.faceLandmarks) {
            for (const landmarks of faceResults.faceLandmarks) {
              drawLandmarks(ctx, landmarks, { color: '#ffffff22', lineWidth: 1 });
            }
          }

          // Periodic Gesture Interpretation
          const frameCount = (window as any)._frameCount || 0;
          (window as any)._frameCount = frameCount + 1;

          // Adaptive interval: 300 frames + skip if quota is exceeded
          if (!isQuotaExceeded && frameCount % 300 === 0 && (handshakeResults.landmarks?.length || faceResults.faceLandmarks?.length)) {
             interpretGestures([{ 
               handLandmarks: handshakeResults.landmarks || [], 
               faceLandmarks: faceResults.faceLandmarks || [] 
             }]).then(result => {
               if (result.error === "QUOTA") {
                 triggerQuotaCooldown();
               }
               if (result.translation) {
                 setTranslationText(result.translation);
                 setConfidence(result.confidence);
               }
             });
          }
        }
      } catch (err) {
        console.warn("Processing error:", err);
      }
    }
    requestRef.current = requestAnimationFrame(predictWebcam);
  };

  useEffect(() => {
    if (isRecording) {
      requestRef.current = requestAnimationFrame(predictWebcam);
    }
    return () => {
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
    };
  }, [isRecording]);

  const drawLandmarks = (ctx: CanvasRenderingContext2D, landmarks: any[], options: any) => {
    ctx.fillStyle = options.color;
    ctx.strokeStyle = options.color;
    ctx.lineWidth = options.lineWidth;

    for (const landmark of landmarks) {
      const x = landmark.x * ctx.canvas.width;
      const y = landmark.y * ctx.canvas.height;
      ctx.beginPath();
      ctx.arc(x, y, 2, 0, 2 * Math.PI);
      ctx.fill();
    }
  };

  // --- Side Effects ---
  useEffect(() => {
    if (canvasRef.current && videoRef.current) {
      canvasRef.current.width = videoRef.current.videoWidth;
      canvasRef.current.height = videoRef.current.videoHeight;
    }
  }, [isRecording]);
  useEffect(() => {
    const setup = async () => {
      try {
        await initMediaPipe();
        setIsInitialized(true);
      } catch (err) {
        console.error("Failed to initialize MediaPipe:", err);
      }
    };
    setup();
  }, []);

  const startCamera = async () => {
    setCameraError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ 
        video: { width: 1280, height: 720 },
        audio: false // Disabled audio to reduce permission request complexity
      });
      // Set recording state first so the video element is rendered
      setIsRecording(true);
      // We'll attach the stream in a useEffect that watches isRecording
      (window as any)._pendingStream = stream;
    } catch (err) {
      console.error("Camera access denied:", err);
      setCameraError("Camera access denied. Please ensure you have allowed camera permissions in your browser and that no other application is using the webcam.");
    }
  };

  useEffect(() => {
    if (isRecording && videoRef.current && (window as any)._pendingStream) {
      videoRef.current.srcObject = (window as any)._pendingStream;
      videoRef.current.onloadedmetadata = () => {
        videoRef.current?.play();
        if (canvasRef.current) {
          canvasRef.current.width = videoRef.current.videoWidth;
          canvasRef.current.height = videoRef.current.videoHeight;
        }
      };
      delete (window as any)._pendingStream;
    }
  }, [isRecording]);

  const stopCamera = () => {
    if (videoRef.current?.srcObject) {
      const tracks = (videoRef.current.srcObject as MediaStream).getTracks();
      tracks.forEach(track => track.stop());
      videoRef.current.srcObject = null;
      setIsRecording(false);
    }
  };

  const handleSpeechToSign = async () => {
    if (!inputText || isQuotaExceeded) return;
    const res = await textToSignLanguage(inputText);
    if (res.error === "QUOTA") {
      triggerQuotaCooldown();
    } else {
      setCommands(res.commands || []);
    }
  };

  const triggerQuotaCooldown = () => {
    setIsQuotaExceeded(true);
    setCooldownTime(30);
    const timer = setInterval(() => {
      setCooldownTime((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          setIsQuotaExceeded(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  return (
    <div className="min-h-screen bg-[#0F172A] text-[#F8FAFC] font-sans selection:bg-blue-500/30 overflow-hidden grid-bg">
      <div className="relative z-10 flex h-screen">
        {/* Sidebar Nav */}
        <aside className="w-64 bg-slate-900 border-r border-slate-700 flex flex-col shadow-2xl">
          <div className="p-6 border-b border-slate-700">
            <h1 className="text-xl font-bold tracking-tight text-blue-400 uppercase">Echoghastz</h1>
            <p className="text-[10px] text-slate-400 mt-1 uppercase tracking-wider">Bi-Directional Translation Platform</p>
          </div>
          
          <nav className="flex-1 p-4 space-y-2">
            <div className="text-[10px] font-semibold text-slate-500 uppercase tracking-[0.2em] px-2 mb-4">System Layers</div>
            <NavItem 
              icon={<Video className="w-4 h-4" />} 
              label="Visual Capture" 
              active={activeMode === 'SIGN_TO_TEXT'} 
              onClick={() => setActiveMode('SIGN_TO_TEXT')} 
            />
            <NavItem 
              icon={<Mic className="w-4 h-4" />} 
              label="Speech Synthesis" 
              active={activeMode === 'SPEECH_TO_SIGN'} 
              onClick={() => setActiveMode('SPEECH_TO_SIGN')} 
            />
            <NavItem 
              icon={<Terminal className="w-4 h-4" />} 
              label="Tactile Decoding" 
              active={activeMode === 'TACTILE_DECODER'} 
              onClick={() => setActiveMode('TACTILE_DECODER')} 
            />
            <NavItem icon={<BrainCircuit className="w-4 h-4" />} label="LLM Synthesis" active={false} onClick={() => {}} />
            <NavItem icon={<Cpu className="w-4 h-4" />} label="Enterprise API" active={false} onClick={() => {}} />
          </nav>

          <div className="p-4 bg-slate-950 border-t border-slate-800 text-[10px] terminal-font space-y-2">
            <div className="flex justify-between">
              <span className="text-slate-500">API STATUS:</span>
              <span className={cn(
                isQuotaExceeded ? "text-red-400 animate-pulse" : "text-emerald-400"
              )}>
                {isQuotaExceeded ? `QUOTA LOCK (${cooldownTime}s)` : "OPERATIONAL"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">LATENCY:</span>
              <span className="text-emerald-400">{isQuotaExceeded ? "N/A" : "18ms"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">UPTIME:</span>
              <span>99.98%</span>
            </div>
            <div className="flex justify-between text-slate-500 italic">
              <span>Vertex Instance:</span>
              <span>v4.2.1</span>
            </div>
          </div>
        </aside>

        {/* Main Content Area */}
        <main className="flex-1 flex flex-col h-full overflow-hidden">
          {/* Header */}
          <header className="h-16 bg-slate-900/50 backdrop-blur-md border-b border-slate-700 flex items-center justify-between px-8">
            <div className="flex items-center space-x-2">
              <span className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]"></span>
              <span className="text-xs font-semibold uppercase tracking-wider">Real-Time Analysis Active</span>
            </div>
            
            <div className="flex items-center gap-3">
              <button className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-600 rounded text-[10px] font-bold uppercase tracking-wider transition-colors">
                Export Model
              </button>
              <button className="px-4 py-1.5 bg-blue-600 hover:bg-blue-500 rounded text-[10px] font-bold uppercase tracking-wider transition-all shadow-lg shadow-blue-600/20">
                Unity Integration
              </button>
            </div>
          </header>

          {/* Grid Layout */}
          <section className="flex-1 p-8 grid grid-cols-12 gap-8 overflow-y-auto">
            
            {/* Viewport: Live Tracking or Input */}
            <div className="col-span-12 lg:col-span-7 space-y-8">
              <div className="bg-black/60 rounded-2xl border border-slate-700 h-[480px] relative overflow-hidden group shadow-2xl">
                <AnimatePresence mode="wait">
                  {activeMode === 'SIGN_TO_TEXT' && (
                    <motion.div 
                      key="sign-view"
                      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                      className="w-full h-full relative"
                    >
                      {!isRecording ? (
                        <div className="absolute inset-0 flex flex-col items-center justify-center gap-6">
                          <div className="w-20 h-20 rounded-full bg-blue-500/10 border border-blue-500/20 flex items-center justify-center">
                            <Video className="text-blue-400" size={32} />
                          </div>
                          <div className="text-center space-y-2 px-6">
                            <h3 className="text-lg font-semibold uppercase tracking-tight">Spatial Capture Engine</h3>
                            <p className="text-xs text-slate-400 max-w-xs mx-auto">Initialize spatial capture to track hand landmarks and synchronize with Gemini synthesis.</p>
                            {cameraError && (
                              <div className="space-y-4">
                                <p className="text-[10px] text-red-400 bg-red-400/10 p-3 rounded-lg border border-red-400/20 max-w-xs mx-auto leading-relaxed font-mono">
                                  ERROR: {cameraError}
                                </p>
                                <div className="flex flex-col gap-2">
                                  <a 
                                    href={window.location.href} 
                                    target="_blank" 
                                    rel="noopener noreferrer"
                                    className="px-6 py-2 bg-white/10 hover:bg-white/20 text-white text-[10px] font-bold rounded uppercase tracking-widest transition-all inline-block border border-white/20"
                                  >
                                    Open in New Tab
                                  </a>
                                  <span className="text-[9px] text-slate-500 italic max-w-[200px] mx-auto">
                                    (Iframes often block camera access due to security policies)
                                  </span>
                                </div>
                              </div>
                            )}
                          </div>
                          <button 
                            onClick={startCamera}
                            className="px-6 py-2 bg-blue-600 text-white text-xs font-bold rounded hover:bg-blue-500 transition-all uppercase tracking-widest"
                          >
                            Initialize Cam_01
                          </button>
                        </div>
                      ) : (
                        <div className="w-full h-full relative">
                          <video ref={videoRef} className="w-full h-full object-cover scale-x-[-1]" autoPlay muted playsInline />
                          <canvas ref={canvasRef} className="absolute inset-0 w-full h-full z-20 pointer-events-none" />
                          
                          <div className="absolute top-4 left-4 text-[10px] terminal-font text-slate-400 uppercase bg-slate-900/80 px-2 py-1 rounded border border-slate-700">
                            <span>cam_01_hand_tracking</span>
                          </div>

                          <div className="absolute bottom-6 right-6 text-right">
                            <div className={cn(
                              "text-xs terminal-font font-bold uppercase tracking-widest",
                              isQuotaExceeded ? "text-red-400" : "text-blue-400"
                            )}>
                              {isQuotaExceeded ? "QUOTA LIMIT HIT (COOLDOWN)" : (translationText || "Neutral")}
                            </div>
                            <div className="text-[10px] text-slate-500 uppercase tracking-tighter">
                              {isQuotaExceeded ? "Auto-resuming in 30s..." : `Confidence: ${(confidence * 100).toFixed(1)}%`}
                            </div>
                          </div>
                        </div>
                      )}
                    </motion.div>
                  )}

                  {activeMode === 'SPEECH_TO_SIGN' && (
                    <motion.div 
                      key="speech-view"
                      initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }}
                      className="w-full h-full flex flex-col p-12 justify-center gap-8 bg-slate-900/30"
                    >
                      <div className="max-w-md mx-auto w-full space-y-6">
                        <h2 className="text-xs font-semibold text-blue-400 uppercase tracking-[0.3em]">Speech to Markups</h2>
                        <div className="relative">
                          <textarea 
                            value={inputText}
                            onChange={(e) => setInputText(e.target.value)}
                            placeholder="Input command sequence..."
                            className="w-full bg-slate-950/50 border border-slate-700 rounded-xl p-4 h-32 focus:outline-none focus:border-blue-500/50 transition-all text-sm terminal-font scrollbar-hide"
                          />
                          <button 
                            onClick={handleSpeechToSign}
                            className="absolute bottom-3 right-3 p-2 bg-blue-600 text-white rounded hover:bg-blue-500 transition-all"
                          >
                            <ChevronRight size={18} />
                          </button>
                        </div>
                        <p className="text-[10px] text-slate-500 italic uppercase">System ready for gRPC speech delivery.</p>
                      </div>
                    </motion.div>
                  )}

                  {activeMode === 'TACTILE_DECODER' && (
                    <motion.div 
                      key="tactile-view"
                      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                      className="w-full h-full flex flex-col p-8 gap-6"
                    >
                      <TactileSection 
                        title="Morse Code Engine" 
                        status="Ready" 
                        details="[.-.. --- --. --. .. -. --. ... .. --. -. .- .-.. ...]"
                      />
                      <TactileSection 
                        title="Braille Reader" 
                        status="Calibration Required" 
                        details="Awaiting high-resolution dot matrix scan."
                      />
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Logs */}
              <div className="bg-slate-900/50 rounded-2xl p-6 border border-slate-700">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-[10px] font-bold uppercase tracking-widest text-slate-500">System Inference Stream</h3>
                  <div className="text-[9px] font-bold text-blue-400 border border-blue-400/30 px-2 py-0.5 rounded uppercase">Gemini Multimodal</div>
                </div>
                <div className="space-y-2 terminal-font text-[11px] h-32 overflow-y-auto pr-2">
                  {isQuotaExceeded && (
                    <StreamLine time="SYSTEM" type="ERR" msg="Gemini API Quota Exceeded (429). Entering 30s cooldown phase." color="text-red-400" />
                  )}
                  <StreamLine time="14:02:11" type="INFO" msg="Landmark set normalized to 0.0 - 1.0 range." color="text-emerald-400" />
                  <StreamLine time="14:02:12" type="CALL" msg="Intent classification request sent to Gemini Pro." color="text-blue-400" />
                  <StreamLine time="14:02:12" type="RES" msg="Action identified: TRANSLATE_TO_VOICE (Target: English)." color="text-amber-400" />
                  <StreamLine time="14:02:13" type="INFO" msg="Buffer cleared. Waiting for next temporal window." color="text-emerald-400" />
                </div>
              </div>
            </div>

            {/* Pipeline and Metrics */}
            <div className="col-span-12 lg:col-span-5 space-y-8">
              <div className="bg-slate-900 border border-slate-700 rounded-2xl p-6 shadow-xl">
                <h3 className="text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-6">Translation Pipeline</h3>
                <div className="space-y-4">
                  <PipelineStep label="INPUT: VISUAL SIGN (ASL)" value={translationText || "User performing gesture..."} borderColor="border-blue-500" />
                  <div className="flex justify-center flex-col items-center">
                    <div className="h-4 w-[1px] bg-slate-700" />
                    <ChevronRight size={14} className="rotate-90 text-slate-600" />
                  </div>
                  <PipelineStep label="OUTPUT: SPOKEN/TEXT" value={`"Translation result: ${translationText || '---'}"`} borderColor="border-emerald-500" highlight={true} />
                </div>
              </div>

              <div className="bg-slate-900 border border-slate-700 rounded-2xl p-6 h-[340px]">
                <h3 className="text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-6">Accessibility Node Metrics</h3>
                <div className="grid grid-cols-2 gap-4">
                  <MetricBox label="Hand Nodes" value="21" />
                  <MetricBox label="Facial Mesh" value="468" />
                  <MetricBox label="Inference" value="18ms" />
                  <MetricBox label="Stability" value="99%" />
                </div>
                <div className="mt-8 pt-6 border-t border-slate-800 text-[10px] text-slate-500 italic leading-relaxed">
                  Modular Architecture: Pro-grade integration ready for C# (Unity) & Dart (Flutter) via high-performance gRPC hooks.
                </div>
              </div>
            </div>

          </section>

          {/* Footer Controls */}
          <footer className="h-14 flex items-center justify-between px-8 bg-slate-950/50 border-t border-slate-800">
            <div className="flex gap-4">
              <SocialIcon icon={<Github size={14} />} />
              <SocialIcon icon={<MessageSquare size={14} />} />
            </div>
            <div className="flex items-center">
              <span className="text-[9px] font-mono text-slate-600 uppercase tracking-[0.3em]">
                Engine Build v4.2.0 • SOLUTION CHALLENGE 2026
              </span>
            </div>
          </footer>
        </main>
      </div>
    </div>
  );
}

// --- Subcomponents ---

function NavItem({ icon, label, active, onClick }: { icon: React.ReactNode, label: string, active: boolean, onClick: () => void }) {
  return (
    <button 
      onClick={onClick}
      className={cn(
        "w-full flex items-center px-4 py-2.5 text-xs font-semibold rounded-lg transition-all border",
        active 
          ? "bg-blue-600/10 text-blue-400 border-blue-500/20" 
          : "text-slate-400 border-transparent hover:bg-slate-800 hover:text-slate-200"
      )}
    >
      <span className="mr-3">{icon}</span>
      <span className="tracking-wide">{label}</span>
    </button>
  );
}

function PipelineStep({ label, value, borderColor, highlight }: { label: string, value: string, borderColor: string, highlight?: boolean }) {
  return (
    <div className={cn("p-4 bg-slate-800/80 rounded-xl border-l-4", borderColor)}>
      <div className="text-[9px] font-bold text-slate-500 mb-2 uppercase tracking-widest">{label}</div>
      <div className={cn("text-xs font-semibold tracking-tight", highlight ? "text-emerald-400" : "text-slate-200")}>
        {value}
      </div>
    </div>
  );
}

function MetricBox({ label, value }: { label: string, value: string }) {
  return (
    <div className="p-4 bg-slate-800/50 rounded-xl text-center border border-slate-700/50">
      <div className="text-xl font-bold tracking-tighter text-blue-400">{value}</div>
      <div className="text-[9px] font-bold text-slate-500 uppercase tracking-widest mt-1">{label}</div>
    </div>
  );
}

function StreamLine({ time, type, msg, color }: { time: string, type: string, msg: string, color: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="text-slate-600">[{time}]</span>
      <span className={cn("font-bold", color)}>{type}:</span>
      <span className="text-slate-400">{msg}</span>
    </div>
  );
}

function TactileSection({ title, status, details }: { title: string, status: string, details: string }) {
  return (
    <div className="p-6 bg-slate-900 border border-slate-700 rounded-xl space-y-4">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-bold tracking-tight">{title}</h4>
        <span className="text-[9px] px-2 py-0.5 rounded bg-blue-400/10 text-blue-400 font-bold border border-blue-400/20 uppercase">
          {status}
        </span>
      </div>
      <p className="text-[11px] terminal-font text-slate-500 bg-slate-950/50 p-3 rounded-lg border border-slate-800">
        {details}
      </p>
    </div>
  );
}

function SocialIcon({ icon }: { icon: React.ReactNode }) {
  return (
    <button className="text-slate-500 hover:text-blue-400 transition-colors">
      {icon}
    </button>
  );
}

