import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bot,
  Send,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Plus,
  Trash2,
  History,
  MessageSquare,
  Sparkles,
  AlertCircle,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import {
  sendAssistantMessage,
  fetchAssistantHistory,
  fetchAssistantConversation,
  deleteAssistantConversation,
  clearAllAssistantHistory,
} from '../services/assistantService';
import ConfirmDialog from '../components/ConfirmDialog';
import LoadingSpinner from '../components/LoadingSpinner';

const WELCOME_MESSAGE =
  "Hello! I'm your MediTrack AI Assistant. I can help you understand your saved medicine schedule, track your doses, check upcoming reminders, and review your medication records. How can I help you today?";

const QUICK_SUGGESTIONS = [
  'My medicines for today',
  'My next medicine',
  "Tonight's medicine schedule",
  'Show my missed doses',
  'My weekly adherence',
  'Medicine stock status',
];

const VOICE_LANGUAGES = [
  { code: 'en-US', label: 'English' },
  { code: 'te-IN', label: 'Telugu (Beta)', upcoming: false },
  { code: 'ta-IN', label: 'Tamil (Beta)', upcoming: false },
];

export default function AIAssistantPage() {
  const { user, userProfile } = useAuth();
  const { medicines, reminders, doseRecords } = useData();
  const toast = useToast();

  const [conversations, setConversations] = useState([]);
  const [activeConversationId, setActiveConversationId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [loadingConversation, setLoadingConversation] = useState(false);

  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [errorBanner, setErrorBanner] = useState('');
  const [historyDrawerOpen, setHistoryDrawerOpen] = useState(false);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [clearing, setClearing] = useState(false);

  // Voice & TTS state
  const SpeechRecognition =
    typeof window !== 'undefined'
      ? window.SpeechRecognition || window.webkitSpeechRecognition
      : null;
  const speechSupported = Boolean(SpeechRecognition);
  const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  const [listening, setListening] = useState(false);
  const [voiceLang, setVoiceLang] = useState('en-US');
  const [autoSpeak, setAutoSpeak] = useState(false);
  const recognitionRef = useRef(null);
  const messagesEndRef = useRef(null);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, sending, scrollToBottom]);

  const loadHistory = useCallback(async () => {
    if (!user) return;
    setLoadingHistory(true);
    try {
      const res = await fetchAssistantHistory();
      setConversations(res.conversations || []);
    } catch (err) {
      setErrorBanner(err.message || 'Could not load chat history.');
    } finally {
      setLoadingHistory(false);
    }
  }, [user]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      if (ttsSupported) {
        window.speechSynthesis.cancel();
      }
    };
  }, [ttsSupported]);

  const speakText = useCallback(
    (text) => {
      if (!ttsSupported || !text) return;
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = voiceLang;
      utterance.rate = 1;
      window.speechSynthesis.speak(utterance);
    },
    [ttsSupported, voiceLang]
  );

  const handleSelectConversation = async (conversationId) => {
    setLoadingConversation(true);
    setErrorBanner('');
    try {
      const res = await fetchAssistantConversation(conversationId);
      setActiveConversationId(conversationId);
      setMessages(res.messages || []);
      setHistoryDrawerOpen(false);
    } catch (err) {
      toast.error(err.message || 'Could not load conversation.');
    } finally {
      setLoadingConversation(false);
    }
  };

  const handleNewConversation = () => {
    setActiveConversationId(null);
    setMessages([]);
    setErrorBanner('');
    setHistoryDrawerOpen(false);
  };

  const handleDeleteConversation = async (e, conversationId) => {
    e.stopPropagation();
    try {
      await deleteAssistantConversation(conversationId);
      if (activeConversationId === conversationId) {
        setActiveConversationId(null);
        setMessages([]);
      }
      await loadHistory();
      toast.success('Conversation deleted.');
    } catch (err) {
      toast.error(err.message || 'Failed to delete conversation.');
    }
  };

  const handleClearAllHistory = async () => {
    setClearing(true);
    try {
      await clearAllAssistantHistory();
      setConversations([]);
      setActiveConversationId(null);
      setMessages([]);
      setClearConfirmOpen(false);
      toast.success('Chat history cleared.');
    } catch (err) {
      toast.error(err.message || 'Failed to clear chat history.');
    } finally {
      setClearing(false);
    }
  };

  const submitQuestion = async (rawText) => {
    const text = String(rawText || '').trim();
    if (!text) {
      toast.warning('Please enter a question first.');
      return;
    }
    if (sending) return;

    setErrorBanner('');
    setInput('');
    setSending(true);

    const optimisticId = `temp_${Date.now()}`;
    const optimisticUserMsg = {
      message_id: optimisticId,
      sender: 'user',
      message_content: text,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUserMsg]);

    try {
      const res = await sendAssistantMessage({
        conversationId: activeConversationId,
        message: text,
        clientSnapshot: {
          patientName: userProfile?.fullName || user?.displayName || 'Patient',
          timezone: userProfile?.timezone || 'UTC',
          medicines,
          reminders,
          doseRecords,
        },
      });

      setActiveConversationId(res.conversation.conversation_id);
      setMessages((prev) => [
        ...prev.filter((m) => m.message_id !== optimisticId),
        res.userMessage,
        res.assistantMessage,
      ]);

      setConversations((prev) => {
        const filtered = prev.filter(
          (c) => c.conversation_id !== res.conversation.conversation_id
        );
        return [res.conversation, ...filtered];
      });

      if (autoSpeak && res.assistantMessage?.message_content) {
        speakText(res.assistantMessage.message_content);
      }
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.message_id !== optimisticId));
      setInput(text);
      const friendly = err.message || 'Failed to get a response from MediTrack AI Assistant.';
      setErrorBanner(friendly);
      toast.error(friendly);
    } finally {
      setSending(false);
    }
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    submitQuestion(input);
  };

  const toggleVoiceInput = () => {
    if (!SpeechRecognition) {
      toast.warning('Voice input is not supported in this browser. You can type your question.');
      return;
    }

    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = voiceLang;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => setListening(true);
    recognition.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((r) => r[0].transcript)
        .join(' ');
      // Display recognized speech in input field for user review before sending
      setInput(transcript);
    };
    recognition.onerror = (event) => {
      setListening(false);
      if (event.error !== 'aborted') {
        toast.error('Could not capture voice input. Please try typing instead.');
      }
    };
    recognition.onend = () => setListening(false);

    recognitionRef.current = recognition;
    recognition.start();
  };

  const HistoryList = () => (
    <div className="flex flex-col h-full">
      <div className="p-4 border-b border-slate-100 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-sky-600" />
          <h2 className="text-sm font-bold text-slate-900">Chat History</h2>
        </div>
        <button
          type="button"
          onClick={handleNewConversation}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 text-xs font-semibold transition"
        >
          <Plus className="h-3.5 w-3.5" /> New
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
        {loadingHistory ? (
          <LoadingSpinner label="Loading history..." />
        ) : conversations.length === 0 ? (
          <div className="text-center py-8 px-3">
            <MessageSquare className="h-7 w-7 text-slate-300 mx-auto mb-2" />
            <p className="text-xs text-slate-500">No saved conversations yet.</p>
          </div>
        ) : (
          conversations.map((conv) => {
            const active = conv.conversation_id === activeConversationId;
            return (
              <div
                key={conv.conversation_id}
                onClick={() => handleSelectConversation(conv.conversation_id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSelectConversation(conv.conversation_id);
                }}
                className={`group flex items-center justify-between gap-2 p-2.5 rounded-xl cursor-pointer transition text-left ${
                  active
                    ? 'bg-sky-50 border border-sky-200 text-sky-900'
                    : 'hover:bg-slate-50 text-slate-700 border border-transparent'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold truncate">{conv.title}</p>
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    {new Date(conv.updated_at).toLocaleDateString()}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={(e) => handleDeleteConversation(e, conv.conversation_id)}
                  className="opacity-70 group-hover:opacity-100 p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                  aria-label="Delete conversation"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>

      {conversations.length > 0 && (
        <div className="p-3 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setClearConfirmOpen(true)}
            className="w-full py-2 px-3 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 border border-rose-100 transition flex items-center justify-center gap-1.5"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Clear All History</span>
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className="h-[calc(100vh-8rem)] min-h-[540px] flex gap-4 relative">
      {/* Desktop Chat History Sidebar */}
      <aside className="hidden lg:flex w-72 shrink-0 flex-col bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
        <HistoryList />
      </aside>

      {/* Mobile History Drawer */}
      {historyDrawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            onClick={() => setHistoryDrawerOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] h-full bg-white z-10 shadow-xl flex flex-col">
            <div className="flex items-center justify-end p-2 border-b border-slate-100">
              <button
                type="button"
                onClick={() => setHistoryDrawerOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <HistoryList />
          </div>
        </div>
      )}

      {/* Main Chat Container */}
      <section className="flex-1 flex flex-col bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden min-w-0">
        {/* Chat Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-slate-100 bg-gradient-to-r from-sky-50/80 via-white to-sky-50/40 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-2xl bg-gradient-to-br from-sky-600 to-blue-700 text-white flex items-center justify-center shadow-sm">
              <Bot className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-bold text-slate-900">
                  MediTrack AI Assistant
                </h1>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-700">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  Online
                </span>
              </div>
              <p className="text-xs text-slate-500">Your personal medication companion</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setHistoryDrawerOpen(true)}
              className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <History className="h-3.5 w-3.5 text-sky-600" />
              <span>History</span>
            </button>

            {ttsSupported && (
              <button
                type="button"
                onClick={() => {
                  if (autoSpeak) window.speechSynthesis.cancel();
                  setAutoSpeak((prev) => !prev);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition ${
                  autoSpeak
                    ? 'bg-sky-50 border-sky-200 text-sky-700'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
                title="Toggle voice read-aloud for AI replies"
              >
                {autoSpeak ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                <span className="hidden sm:inline">{autoSpeak ? 'Voice On' : 'Read Aloud'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleNewConversation}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
            >
              <Plus className="h-3.5 w-3.5 text-sky-600" />
              <span>New Chat</span>
            </button>
          </div>
        </div>

        {/* Messages Area */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 bg-gradient-to-b from-sky-50/40 via-white to-slate-50/40">
          {loadingConversation ? (
            <LoadingSpinner label="Loading conversation..." />
          ) : (
            <>
              {/* Welcome Bubble */}
              <div className="flex items-start gap-3 max-w-3xl">
                <div className="h-8 w-8 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0 mt-1 shadow-xs">
                  <Sparkles className="h-4 w-4" />
                </div>
                <div className="rounded-2xl rounded-tl-sm bg-white border border-sky-100 shadow-xs px-4 py-3 text-sm text-slate-700 leading-relaxed">
                  {WELCOME_MESSAGE}
                </div>
              </div>

              {messages.map((msg) => {
                const isUser = msg.sender === 'user';
                return (
                  <div
                    key={msg.message_id}
                    className={`flex items-start gap-3 ${
                      isUser ? 'justify-end' : 'justify-start max-w-3xl'
                    }`}
                  >
                    {!isUser && (
                      <div className="h-8 w-8 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0 mt-1 shadow-xs">
                        <Bot className="h-4 w-4" />
                      </div>
                    )}

                    <div
                      className={`rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-xs ${
                        isUser
                          ? 'bg-gradient-to-r from-sky-600 to-blue-600 text-white rounded-tr-sm max-w-[85%] sm:max-w-xl'
                          : 'bg-white border border-sky-100 text-slate-800 rounded-tl-sm'
                      }`}
                    >
                      <p className="whitespace-pre-line">{msg.message_content}</p>
                      <div
                        className={`mt-1.5 flex items-center gap-3 text-[10px] ${
                          isUser ? 'text-sky-100 justify-end' : 'text-slate-400'
                        }`}
                      >
                        <span>
                          {new Date(msg.created_at).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                        {!isUser && ttsSupported && (
                          <button
                            type="button"
                            onClick={() => speakText(msg.message_content)}
                            className="inline-flex items-center gap-1 text-sky-600 hover:text-sky-700 font-medium"
                          >
                            <Volume2 className="h-3 w-3" /> Listen
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}

              {sending && (
                <div className="flex items-start gap-3 max-w-md">
                  <div className="h-8 w-8 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0 mt-1">
                    <Bot className="h-4 w-4" />
                  </div>
                  <div className="rounded-2xl rounded-tl-sm bg-white border border-sky-100 px-4 py-3 shadow-xs flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-sky-500 animate-bounce" />
                    <span className="h-2 w-2 rounded-full bg-sky-500 animate-bounce [animation-delay:150ms]" />
                    <span className="h-2 w-2 rounded-full bg-sky-500 animate-bounce [animation-delay:300ms]" />
                    <span className="text-xs text-slate-500 ml-1.5">Checking your records...</span>
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </>
          )}
        </div>

        {/* Error Banner */}
        {errorBanner && (
          <div className="mx-4 sm:mx-6 mt-2 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700 flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {errorBanner}
            </span>
            <button type="button" onClick={() => setErrorBanner('')} className="text-rose-500">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Quick Question Suggestions */}
        <div className="px-4 sm:px-6 pt-3 pb-2 border-t border-slate-100 bg-white">
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {QUICK_SUGGESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={sending}
                onClick={() => submitQuestion(q)}
                className="shrink-0 px-3 py-1.5 rounded-full bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200/80 text-xs font-medium transition disabled:opacity-50"
              >
                {q}
              </button>
            ))}
          </div>
        </div>

        {/* Input Bar */}
        <form onSubmit={handleFormSubmit} className="px-4 sm:px-6 pb-4 pt-2 bg-white space-y-2.5">
          <div className="flex items-center gap-2">
            {speechSupported && (
              <>
                <select
                  value={voiceLang}
                  onChange={(e) => setVoiceLang(e.target.value)}
                  aria-label="Voice input language"
                  className="hidden sm:block px-2.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700 outline-none"
                >
                  {VOICE_LANGUAGES.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={toggleVoiceInput}
                  className={`p-2.5 rounded-xl border transition shrink-0 ${
                    listening
                      ? 'bg-rose-50 border-rose-300 text-rose-600 animate-pulse'
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                  title={listening ? 'Stop voice recognition' : 'Speak your question'}
                  aria-label={listening ? 'Stop voice recognition' : 'Start voice input'}
                >
                  {listening ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
                </button>
              </>
            )}

            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                listening
                  ? 'Listening... speak clearly and review text before sending'
                  : 'Ask about your medicines, schedule, missed doses, or stock...'
              }
              className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 text-sm outline-none transition"
            />

            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-sky-600 to-blue-600 hover:from-sky-700 hover:to-blue-700 text-white text-sm font-semibold flex items-center gap-2 shadow-sm transition disabled:opacity-50 shrink-0"
            >
              <Send className="h-4 w-4" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </div>

          <p className="text-[11px] text-slate-400 text-center">
            Medication information is based on your saved records. Always follow your verified
            prescription and consult your healthcare professional for medical advice.
          </p>
        </form>
      </section>

      <ConfirmDialog
        open={clearConfirmOpen}
        title="Clear All Chat History"
        message="This will permanently delete all of your saved AI Medicine Assistant conversations. Your medicine and dose records will not be affected."
        confirmLabel="Clear History"
        loading={clearing}
        onConfirm={handleClearAllHistory}
        onCancel={() => setClearConfirmOpen(false)}
      />
    </div>
  );
}
