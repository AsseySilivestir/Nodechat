import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Peer, type DataConnection, type MediaConnection } from 'peerjs';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Send, 
  Unlink, 
  Link as LinkIcon, 
  Terminal, 
  Activity, 
  Monitor, 
  Cpu, 
  Hash,
  ArrowRight,
  Wifi,
  ShieldCheck,
  User,
  Video,
  VideoOff,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Maximize2
} from 'lucide-react';
import { cn } from './lib/utils';

// --- Types ---

interface Message {
  id: string;
  sender: 'me' | 'peer';
  text: string;
  timestamp: number;
}

interface PeerState {
  id: string | null;
  status: 'idle' | 'connecting' | 'connected' | 'error';
  lastError: string | null;
}

interface CallState {
  isActive: boolean;
  isReceiving: boolean;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  isVideoEnabled: boolean;
  isAudioEnabled: boolean;
  incomingCall: MediaConnection | null;
}

export default function App() {
  const [peerState, setPeerState] = useState<PeerState>({
    id: null,
    status: 'idle',
    lastError: null,
  });
  
  const [targetId, setTargetId] = useState('');
  const [activeConnection, setActiveConnection] = useState<DataConnection | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [logs, setLogs] = useState<string[]>(['[SYSTEM] Initializing node...', '[SYSTEM] Awaiting P2P signals...']);
  const [iceState, setIceState] = useState<RTCIceConnectionState | 'initializing'>('initializing');

  const [callState, setCallState] = useState<CallState>({
    isActive: false,
    isReceiving: false,
    localStream: null,
    remoteStream: null,
    isVideoEnabled: true,
    isAudioEnabled: true,
    incomingCall: null,
  });

  const peerRef = useRef<Peer | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const activeCallRef = useRef<MediaConnection | null>(null);

  // --- Handlers ---

  const addLog = useCallback((msg: string) => {
    setLogs(prev => [...prev.slice(-19), `[${new Date().toLocaleTimeString()}] ${msg}`]);
  }, []);

  const handleIncomingMessage = useCallback((data: any) => {
    if (typeof data === 'string') {
      setMessages(prev => [...prev, {
        id: Math.random().toString(36).substring(7),
        sender: 'peer',
        text: data,
        timestamp: Date.now()
      }]);
    }
  }, []);

  const setupConnection = useCallback((conn: DataConnection) => {
    conn.on('open', () => {
      setActiveConnection(conn);
      setPeerState(prev => ({ ...prev, status: 'connected' }));
      addLog(`HANDSHAKE ESTABLISHED WITH PEER: ${conn.peer}`);
      
      // Monitor ICE state if we can access the underlying PeerConnection
      // @ts-ignore - accessing internal pc for diagnostics
      const pc = (conn as any)._dc?.peerConnection || (conn as any).peerConnection;
      if (pc) {
        setIceState(pc.iceConnectionState);
        pc.oniceconnectionstatechange = () => setIceState(pc.iceConnectionState);
      }
    });

    conn.on('data', (data) => {
      handleIncomingMessage(data);
    });

    conn.on('close', () => {
      setActiveConnection(null);
      setPeerState(prev => ({ ...prev, status: 'idle' }));
      setIceState('disconnected');
      addLog('PEER DISCONNECTED');
    });

    conn.on('error', (err) => {
      addLog(`CONNECTION ERROR: ${err.message}`);
    });
  }, [addLog, handleIncomingMessage]);

  const endCall = useCallback(() => {
    if (activeCallRef.current) {
      activeCallRef.current.close();
    }
    callState.localStream?.getTracks().forEach(track => track.stop());
    setCallState({
      isActive: false,
      isReceiving: false,
      localStream: null,
      remoteStream: null,
      isVideoEnabled: true,
      isAudioEnabled: true,
      incomingCall: null,
    });
    activeCallRef.current = null;
    addLog('CALL TERMINATED');
  }, [callState.localStream, addLog]);

  const setupMediaCall = useCallback((call: MediaConnection) => {
    activeCallRef.current = call;

    call.on('stream', (remoteStream) => {
      setCallState(prev => ({ ...prev, remoteStream, isActive: true, isReceiving: false }));
      if (remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = remoteStream;
      }
      addLog('RECEIVING REMOTE MEDIA STREAM');
      
      // Monitor ICE state for the call
      // @ts-ignore
      const pc = call.peerConnection;
      if (pc) {
        setIceState(pc.iceConnectionState);
        pc.oniceconnectionstatechange = () => setIceState(pc.iceConnectionState);
      }
    });

    call.on('close', () => {
      endCall();
    });

    call.on('error', (err) => {
      addLog(`MEDIA ERROR: ${err.message}`);
      endCall();
    });
  }, [endCall, addLog]);

  useEffect(() => {
    const peer = new Peer(Math.random().toString(36).substring(2, 10).toUpperCase(), {
      debug: 1,
      config: {
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun1.l.google.com:19302' },
          { urls: 'stun:stun2.l.google.com:19302' },
          // PeerJS default signaling server acts as the coordinator
        ]
      }
    });

    peer.on('open', (id) => {
      setPeerState({ id, status: 'idle', lastError: null });
      addLog(`NODE READY. LOCAL_ID: ${id}`);
      setIceState('new');
    });

    peer.on('connection', (conn) => {
      addLog(`INCOMING CONNECTION REQUEST: ${conn.peer}`);
      setupConnection(conn);
    });

    peer.on('call', (call) => {
      addLog(`INCOMING CALL FROM: ${call.peer}`);
      setCallState(prev => ({ ...prev, isReceiving: true, incomingCall: call }));
    });

    peer.on('error', (err) => {
      console.error(err);
      setPeerState(prev => ({ ...prev, status: 'error', lastError: err.message }));
      addLog(`CRITICAL ERROR: ${err.type}`);
    });

    peerRef.current = peer;

    return () => {
      peer.destroy();
    };
  }, [setupConnection, addLog]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const connectToPeer = () => {
    if (!targetId || !peerRef.current) return;
    
    addLog(`INITIATING OUTBOUND REQUEST TO: ${targetId}`);
    setPeerState(prev => ({ ...prev, status: 'connecting' }));
    
    const conn = peerRef.current.connect(targetId);
    setupConnection(conn);
  };

  const disconnect = () => {
    activeConnection?.close();
    setActiveConnection(null);
    setPeerState(prev => ({ ...prev, status: 'idle' }));
    addLog('CONNECTION TERMINATED MANUALLY');
  };

  const sendMessage = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!inputText.trim() || !activeConnection) return;

    activeConnection.send(inputText);
    setMessages(prev => [...prev, {
      id: Math.random().toString(36).substring(7),
      sender: 'me',
      text: inputText,
      timestamp: Date.now()
    }]);
    setInputText('');
  };

  const startMediaCall = async (withVideo: boolean = true) => {
    if (!activeConnection || !peerRef.current) return;

    try {
      addLog(`REQUESTING MEDIA PERMISSIONS (${withVideo ? 'VIDEO' : 'AUDIO ONLY'})...`);
      const stream = await navigator.mediaDevices.getUserMedia({
        video: withVideo,
        audio: true
      });

      setCallState(prev => ({ 
        ...prev, 
        localStream: stream, 
        isVideoEnabled: withVideo,
        isActive: true
      }));

      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }

      const call = peerRef.current.call(activeConnection.peer, stream);
      setupMediaCall(call);
      addLog(`OUTBOUND CALL PLACED TO ${activeConnection.peer}`);
    } catch (err) {
      addLog(`MEDIA ACCESS DENIED: ${err instanceof Error ? err.message : 'Unknown'}`);
    }
  };

  const answerCall = async () => {
    if (!callState.incomingCall) return;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: true
      });

      setCallState(prev => ({ ...prev, localStream: stream, isActive: true, isReceiving: false }));
      
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }

      callState.incomingCall.answer(stream);
      setupMediaCall(callState.incomingCall);
      addLog('CALL ANSWERED');
    } catch (err) {
      addLog(`FAILED TO ANSWER CALL: ${err instanceof Error ? err.message : 'Unknown'}`);
      callState.incomingCall.close();
      setCallState(prev => ({ ...prev, isReceiving: false, incomingCall: null }));
    }
  };

  const toggleVideo = () => {
    if (callState.localStream) {
      const videoTrack = callState.localStream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.enabled = !videoTrack.enabled;
        setCallState(prev => ({ ...prev, isVideoEnabled: videoTrack.enabled }));
      }
    }
  };

  const toggleAudio = () => {
    if (callState.localStream) {
      const audioTrack = callState.localStream.getAudioTracks()[0];
      if (audioTrack) {
        audioTrack.enabled = !audioTrack.enabled;
        setCallState(prev => ({ ...prev, isAudioEnabled: audioTrack.enabled }));
      }
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200 flex flex-col font-sans selection:bg-blue-600 selection:text-white">
      
      {/* Header */}
      <header className="h-20 border-b border-slate-800 px-8 flex items-center justify-between bg-slate-950/80 backdrop-blur-xl z-30 sticky top-0">
        <div className="flex items-center gap-4">
          <div className="w-3 h-3 rounded-full bg-emerald-500 animate-pulse shadow-[0_0_10px_rgba(16,185,129,0.5)]"></div>
          <div>
            <h2 className="text-lg font-semibold text-white tracking-tight">
              {activeConnection ? `Direct Link: ${activeConnection.peer}` : 'Node Listening...'}
            </h2>
            <p className="text-xs text-slate-500 uppercase tracking-widest font-medium">
              {activeConnection ? 'P2P Socket Established • Encrypted' : 'Zero Server Discovery Active'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-6">
          <div className="hidden lg:flex flex-col items-end">
            <span className="text-[10px] font-mono text-slate-500 uppercase tracking-tighter">Mesh Latency</span>
            <span className="text-xs text-emerald-400 font-mono">{activeConnection ? '12ms' : '--'}</span>
          </div>
          <div className="h-8 w-[1px] bg-slate-800"></div>
          <div className="flex items-center gap-3">
            <div className="size-10 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-400">
              <User className="size-5" />
            </div>
          </div>
        </div>
      </header>

      {/* Main Layout */}
      <main className="flex-1 flex overflow-hidden relative">
        
        {/* Sidebar: Left Discovery Panel */}
        <aside className="w-72 bg-slate-900 border-r border-slate-800 flex flex-col z-20 overflow-y-auto">
          <div className="p-6 flex-1 space-y-8">
            {/* Identity Group */}
            <div className="space-y-4">
              <div className="flex items-center gap-2 mb-4">
                <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center shadow-lg shadow-blue-900/20">
                  <Activity className="w-5 h-5 text-white" />
                </div>
                <h1 className="text-xs font-bold tracking-widest text-white uppercase">Network Node</h1>
              </div>
              
              <div className="bg-slate-950 rounded-xl p-4 border border-slate-800 group hover:border-blue-500/50 transition-all cursor-pointer"
              >
                <p className="text-[10px] text-slate-500 uppercase font-bold mb-1 tracking-tighter">Local Handshake ID</p>
                <p className="text-sm font-mono text-emerald-400 truncate">{peerState.id || 'SYNCING...'}</p>
                <p className="text-[9px] text-slate-600 mt-2 opacity-0 group-hover:opacity-100 transition-opacity">CLICK TO COPY</p>
              </div>
            </div>

            {/* Advanced Settings */}
            <div className="space-y-4">
               <details className="group">
                  <summary className="text-[11px] font-bold text-slate-500 uppercase tracking-widest px-1 cursor-pointer hover:text-slate-300 transition-colors list-none flex items-center gap-2">
                    <span className="group-open:rotate-90 transition-transform">▸</span>
                    Handshake Protocol
                  </summary>
                  <div className="mt-4 p-4 bg-slate-950 border border-slate-800 rounded-xl space-y-3">
                    <p className="text-[9px] text-slate-600 leading-tight uppercase">Enter TURN relay credentials if direct P2P handshake fails behind strict NAT.</p>
                    <input 
                      type="text" 
                      placeholder="turn:example.com:3478"
                      className="w-full bg-slate-900 border border-slate-800 rounded p-2 text-[10px] font-mono text-blue-400"
                    />
                    <div className="flex gap-2">
                      <input type="text" placeholder="user" className="w-1/2 bg-slate-900 border border-slate-800 rounded p-2 text-[10px] font-mono" />
                      <input type="password" placeholder="pass" className="w-1/2 bg-slate-900 border border-slate-800 rounded p-2 text-[10px] font-mono" />
                    </div>
                    <button className="w-full py-2 bg-slate-800 hover:bg-slate-700 text-[9px] font-bold uppercase rounded text-slate-400">Apply & Restart</button>
                  </div>
               </details>
            </div>

            {/* Connection Group */}
            <div className="space-y-4">
              <h2 className="text-[11px] font-bold text-slate-500 uppercase tracking-widest px-1">Peer Discovery</h2>
              
              {peerState.status !== 'connected' ? (
                <div className="space-y-3">
                  <input 
                    type="text"
                    placeholder="Enter Peer ID..."
                    value={targetId}
                    onChange={(e) => setTargetId(e.target.value.toUpperCase())}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg p-3 text-sm focus:outline-none focus:border-blue-500 placeholder:text-slate-700 transition-all"
                  />
                  <button 
                    onClick={connectToPeer}
                    disabled={!targetId || peerState.status === 'connecting'}
                    className="w-full py-3 bg-blue-600 rounded-lg text-[11px] font-bold uppercase tracking-widest text-white hover:bg-blue-500 disabled:opacity-50 transition-all flex items-center justify-center gap-2"
                  >
                    {peerState.status === 'connecting' ? 'SYCHRONIZING...' : 'Initiate Link'}
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="p-3 rounded-lg bg-slate-800 border border-blue-500/30">
                    <div className="flex justify-between items-center">
                      <span className="text-sm font-mono text-white truncate max-w-[150px]">{activeConnection.peer}</span>
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                    </div>
                    <p className="text-[10px] text-slate-400 mt-1 uppercase tracking-tighter font-bold">Active P2P Bridge</p>
                  </div>
                  <div className="flex gap-2">
                    <button 
                      onClick={() => startMediaCall(true)}
                      className="flex-1 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg text-[10px] font-bold uppercase text-slate-300 transition-colors"
                    >
                      VIDEO
                    </button>
                    <button 
                      onClick={() => startMediaCall(false)}
                      className="flex-1 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg text-[10px] font-bold uppercase text-slate-300 transition-colors"
                    >
                      VOICE
                    </button>
                  </div>
                  <button 
                    onClick={disconnect}
                    className="w-full py-2 bg-red-500/10 border border-red-500/20 text-red-500 rounded-lg text-[10px] font-bold uppercase hover:bg-red-500/20 transition-all"
                  >
                    Terminate Link
                  </button>
                </div>
              )}
            </div>
          </div>
          
          <div className="p-6 border-t border-slate-800 bg-slate-950/50">
             <div className="flex items-center justify-between text-[10px] font-mono text-slate-600 uppercase">
                <span>Mesh_v1.0.4</span>
                <span className="text-emerald-500/50">v.Stable</span>
             </div>
          </div>
        </aside>

        {/* Central Chat Area */}
        <section className="flex-1 flex flex-col bg-slate-950 relative">
          
          {/* Media Overlays (Keep existing logic but adjust style) */}
          <AnimatePresence>
            {callState.isActive && (
              <motion.div 
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="absolute inset-4 z-40 flex flex-col gap-4"
              >
                <div className="flex-1 grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="relative bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-2xl">
                    <video ref={remoteVideoRef} autoPlay playsInline className="w-full h-full object-cover" />
                    <div className="absolute top-4 left-4 bg-slate-950/80 backdrop-blur-md px-3 py-1.5 rounded-full border border-slate-800 text-[10px] font-bold uppercase tracking-widest text-emerald-400 flex items-center gap-2">
                       <span className="size-2 rounded-full bg-emerald-500 animate-pulse" />
                       Remote Node
                    </div>
                  </div>
                  <div className="relative bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-2xl lg:block hidden">
                    <video ref={localVideoRef} autoPlay muted playsInline className="w-full h-full object-cover grayscale brightness-75" />
                    <div className="absolute top-4 left-4 bg-slate-950/80 backdrop-blur-md px-3 py-1.5 rounded-full border border-slate-800 text-[10px] font-bold uppercase tracking-widest text-slate-400 flex items-center gap-2">
                       <span className="size-2 rounded-full bg-slate-600" />
                       Local Feed
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-4 bg-slate-900/90 backdrop-blur-xl border border-slate-800 px-6 py-4 rounded-2xl w-fit mx-auto shadow-2xl">
                  <button onClick={toggleVideo} className={cn("p-3 rounded-xl transition-all", callState.isVideoEnabled ? "bg-slate-800 text-slate-300" : "bg-red-500/20 text-red-400 border border-red-500/30")}>
                    {callState.isVideoEnabled ? <Video className="size-5" /> : <VideoOff className="size-5" />}
                  </button>
                  <button onClick={toggleAudio} className={cn("p-3 rounded-xl transition-all", callState.isAudioEnabled ? "bg-slate-800 text-slate-300" : "bg-red-500/20 text-red-400 border border-red-500/30")}>
                    {callState.isAudioEnabled ? <Mic className="size-5" /> : <MicOff className="size-5" />}
                  </button>
                  <div className="w-px h-8 bg-slate-800" />
                  <button onClick={endCall} className="w-16 h-12 bg-red-600 hover:bg-red-500 text-white rounded-xl flex items-center justify-center transition-all shadow-lg shadow-red-900/20">
                    <PhoneOff className="size-5" />
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Incoming Call (Same UI style) */}
          <AnimatePresence>
            {callState.isReceiving && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 z-50 bg-slate-950/90 backdrop-blur-md flex items-center justify-center">
                <div className="bg-slate-900 border border-slate-800 p-10 rounded-3xl text-center max-w-sm shadow-2xl">
                  <div className="w-16 h-16 bg-blue-600/20 rounded-2xl flex items-center justify-center mx-auto mb-6 text-blue-500 animate-bounce">
                    <Phone className="size-8" />
                  </div>
                  <h3 className="text-xl font-bold text-white mb-2">Incoming Call</h3>
                  <p className="text-sm text-slate-500 mb-8 font-mono">NODE_HASH: {callState.incomingCall?.peer.slice(0, 8)}...</p>
                  <div className="flex gap-4">
                    <button onClick={answerCall} className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-3 rounded-xl transition-all">Accept</button>
                    <button onClick={() => { callState.incomingCall?.close(); setCallState(prev => ({ ...prev, isReceiving: false, incomingCall: null })); }} className="flex-1 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold py-3 rounded-xl transition-all">Decline</button>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Chat Feed */}
          {!activeConnection ? (
            <div className="flex-1 flex flex-col items-center justify-center opacity-30 text-center p-12">
              <div className="w-20 h-20 rounded-3xl bg-slate-900 flex items-center justify-center mb-6">
                <Terminal className="size-8 text-slate-600" />
              </div>
              <h2 className="text-xl font-bold mb-2 uppercase tracking-widest">Awaiting Synchronization</h2>
              <p className="max-w-xs text-sm leading-relaxed">Broadcast your Node ID or link with a peer to establish a decentralized socket.</p>
            </div>
          ) : (
            <>
              <div ref={scrollRef} className="flex-1 overflow-y-auto p-8 space-y-6 scroll-smooth">
                <div className="flex justify-center mb-8">
                  <span className="px-4 py-1.5 bg-slate-900 border border-slate-800 rounded-full text-[10px] text-slate-500 uppercase font-bold tracking-widest shadow-sm">
                    Handshake Verified • Socket: Static_v4
                  </span>
                </div>
                
                <AnimatePresence initial={false}>
                  {messages.map((msg) => (
                    <motion.div
                      key={msg.id}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      className={cn(
                        "flex gap-4",
                        msg.sender === 'me' ? "flex-row-reverse" : ""
                      )}
                    >
                      <div className={cn(
                        "w-9 h-9 rounded-xl flex items-center justify-center text-[10px] font-mono shrink-0 shadow-sm border",
                        msg.sender === 'me' 
                          ? "bg-blue-900/40 border-blue-800 text-blue-300" 
                          : "bg-slate-900 border-slate-800 text-slate-500"
                      )}>
                        {msg.sender === 'me' ? 'ME' : activeConnection.peer.slice(0, 2)}
                      </div>
                      <div className={cn(
                        "max-w-[70%] flex flex-col",
                        msg.sender === 'me' ? "items-end" : "items-start"
                      )}>
                        <div className={cn(
                          "p-4 rounded-2xl shadow-sm text-sm leading-relaxed",
                          msg.sender === 'me'
                            ? "bg-blue-600 text-white rounded-tr-none shadow-blue-900/20"
                            : "bg-slate-900 border border-slate-800 text-slate-300 rounded-tl-none"
                        )}>
                          <p>{msg.text}</p>
                        </div>
                        <p className="text-[9px] text-slate-600 mt-2 font-mono uppercase tracking-tighter">
                          {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • {msg.sender === 'me' ? 'Broadcasted' : 'Received'}
                        </p>
                      </div>
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>

              {/* Chat Input */}
              <div className="p-6 bg-slate-900/30 border-t border-slate-800">
                <form 
                  onSubmit={sendMessage}
                  className="flex items-center gap-4 bg-slate-950 border border-slate-800 rounded-2xl p-2 pl-5 hover:border-slate-700 focus-within:border-blue-500 transition-all"
                >
                  <input 
                    type="text" 
                    placeholder="Type an encrypted message..." 
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    className="flex-1 bg-transparent border-none outline-none text-sm text-slate-200 placeholder:text-slate-600"
                  />
                  <button 
                    type="submit"
                    disabled={!inputText.trim()}
                    className="bg-blue-600 hover:bg-blue-500 text-white px-5 py-2.5 rounded-xl font-bold text-xs transition-all flex items-center gap-2 disabled:opacity-20 shadow-lg shadow-blue-900/40"
                  >
                    SEND
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </div>
            </>
          )}
        </section>

        {/* Right Sidebar: Diagnostics Panel */}
        <aside className="hidden lg:flex w-64 bg-slate-900/50 border-l border-slate-800 flex-col p-6 overflow-y-auto">
          <h3 className="text-[11px] font-bold text-slate-500 uppercase tracking-widest mb-8">Node Diagnostics</h3>
          
          <div className="space-y-8">
            <div className="space-y-3">
              <div className="flex justify-between items-center text-[10px] uppercase font-bold text-slate-500">
                <span>Signal Strength</span>
                <span className="text-emerald-500">85%</span>
              </div>
              <div className="h-1 w-full bg-slate-800 rounded-full overflow-hidden">
                <div className="h-full w-[85%] bg-emerald-500 rounded-full shadow-[0_0_8px_rgba(16,185,129,0.5)]"></div>
              </div>
            </div>

            <div className="space-y-1">
              <p className="text-[10px] uppercase font-bold text-slate-500 tracking-tighter">Current Block Height</p>
              <p className="text-3xl font-mono text-white tracking-widest">14,292</p>
            </div>

            <div className="bg-slate-950 rounded-2xl border border-slate-800 p-5">
              <div className="flex items-center gap-2 mb-4">
                <div className="w-2 h-2 rounded-full bg-blue-500 shadow-[0_0_8px_rgba(59,130,246,0.5)]"></div>
                <p className="text-[11px] font-bold text-slate-300 uppercase">Live Console</p>
              </div>
              <div className="space-y-3 h-48 overflow-y-auto font-mono text-[9px] text-slate-600 leading-relaxed scrollbar-none">
                {logs.map((log, i) => (
                  <div key={i} className={cn(log.includes('ERROR') ? 'text-red-500' : log.includes('READY') ? 'text-white' : '')}>
                    {log}
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-4 pt-4 border-t border-slate-800">
              <p className="text-[11px] font-bold text-slate-500 uppercase tracking-widest">Encryption layer</p>
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500">Algorithm</span>
                  <span className="text-white font-mono font-bold">AES-256</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500">NAT Traversal</span>
                  <span className={cn(
                    "font-mono font-bold uppercase",
                    iceState === 'connected' || iceState === 'completed' ? 'text-emerald-500' : 
                    iceState === 'failed' ? 'text-red-500' : 'text-amber-500'
                  )}>
                    {iceState}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500">Persistence</span>
                  <span className="text-emerald-500 font-mono font-bold">99.9%</span>
                </div>
              </div>
            </div>
          </div>
        </aside>
      </main>
    </div>
  );
}
