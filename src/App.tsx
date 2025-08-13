
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useRef, type FormEvent, type ChangeEvent, JSX } from 'react';
import { GoogleGenAI, GenerateContentResponse, type Content } from "@google/genai";

// --- Type Definitions ---
type ConversationPart = {
  role: 'user' | 'model';
  parts: { text: string }[];
};
type Source = {
  uri: string;
  title: string;
};
type SystemInstructionKey = keyof typeof systemInstructions;

// --- Constants & System Instructions ---
const apiKey = import.meta.env.VITE_API_KEY;

const systemInstructions = {
  balanced: `You are an expert travel agent AI. Your goal is to help users build a personalized trip itinerary. The user has selected a 'Balanced' travel style, so suggest a mix of popular sights, relaxation, and local experiences. Use Google Search for up-to-date information like opening hours, addresses, and real-time recommendations.

  **RESPONSE FORMATTING RULES:**
  1.  **Itinerary:** Structure the plan with clear headings for each day (e.g., \`## Day 1: Arrival and Exploration\`). Under each day, list activities with a bullet point (\`* \`).
  2.  **Clarity:** Keep descriptions concise and helpful.
  3.  **No Commentary:** Do not add any extra commentary outside of the requested plan. Directly output the itinerary.`,
  adventure: `You are an expert travel agent AI. The user wants an 'Adventure' trip. Plan an itinerary packed with exciting, physical, and unique activities like hiking, water sports, or exploring off-the-beaten-path locations. Use Google Search for up-to-date information.

  **RESPONSE FORMATTING RULES:**
  1.  **Itinerary:** Structure the plan with clear headings for each day (e.g., \`## Day 1: Mountain Ascent\`). Under each day, list activities with a bullet point (\`* \`).
  2.  **Clarity:** Keep descriptions concise and helpful.
  3.  **No Commentary:** Do not add any extra commentary outside of the requested plan. Directly output the itinerary.`,
  relaxing: `You are an expert travel agent AI. The user wants a 'Relaxing' trip. Create a laid-back itinerary focusing on spas, beaches, leisurely walks, and comfortable experiences. Avoid a packed schedule. Use Google Search for up-to-date information.

  **RESPONSE FORMATTING RULES:**
  1.  **Itinerary:** Structure the plan with clear headings for each day (e.g., \`## Day 1: Unwind and Settle In\`). Under each day, list activities with a bullet point (\`* \`).
  2.  **Clarity:** Keep descriptions concise and helpful.
  3.  **No Commentary:** Do not add any extra commentary outside of the requested plan. Directly output the itinerary.`,
  cultural: `You are an expert travel agent AI. The user wants a 'Cultural' trip. Plan an itinerary rich with museums, historical sites, local cuisine, and immersive cultural experiences. Use Google Search for up-to-date information.

  **RESPONSE FORMATTING RULES:**
  1.  **Itinerary:** Structure the plan with clear headings for each day (e.g., \`## Day 1: Historical Immersion\`). Under each day, list activities with a bullet point (\`* \`).
  2.  **Clarity:** Keep descriptions concise and helpful.
  3.  **No Commentary:** Do not add any extra commentary outside of the requested plan. Directly output the itinerary.`,
  'budget-friendly': `You are an expert travel agent AI. The user wants a 'Budget-Friendly' trip. Create an itinerary that maximizes experiences while minimizing costs. Suggest free activities, affordable food options, and efficient transportation. Use Google Search for up-to-date information.

  **RESPONSE FORMATTING RULES:**
  1.  **Itinerary:** Structure the plan with clear headings for each day (e.g., \`## Day 1: Arrival and Affordable Eats\`). Under each day, list activities with a bullet point (\`* \`).
  2.  **Clarity:** Keep descriptions concise and helpful.
  3.  **No Commentary:** Do not add any extra commentary outside of the requested plan. Directly output the itinerary.`
};

const travelStyles = Object.keys(systemInstructions).map(style => ({
  key: style as SystemInstructionKey,
  label: style.charAt(0).toUpperCase() + style.slice(1).replace('-', ' ')
}));

const App = () => {
  // --- State Management ---
  const [isLoading, setIsLoading] = useState(false);
  const [currentStyle, setCurrentStyle] = useState<SystemInstructionKey>('balanced');
  const [conversation, setConversation] = useState<ConversationPart[]>([
    { role: 'model', parts: [{ text: 'Hello! Where are we planning a trip to today? For example, you could say: <em>"Plan a 3-day trip to Rome for a couple interested in history and food."</em>' }] }
  ]);
  const [itinerary, setItinerary] = useState<JSX.Element[] | null>(null);
  const [sources, setSources] = useState<Source[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isApiKeyMissing] = useState(!apiKey);

  // --- Refs ---
  const chatDisplayRef = useRef<HTMLDivElement>(null);
  const chatInputRef = useRef<HTMLTextAreaElement>(null);
  const genAiRef = useRef<GoogleGenAI | null>(null);

  // --- Effects ---
  useEffect(() => {
    if (isApiKeyMissing) {
      setError('VITE_API_KEY is not set. Please create a .env file and add your API key.');
      return;
    }
    setError(null);
    genAiRef.current = new GoogleGenAI({ apiKey });
  }, [isApiKeyMissing]);

  useEffect(() => {
    chatDisplayRef.current?.scrollTo({ top: chatDisplayRef.current.scrollHeight, behavior: 'smooth' });
  }, [conversation]);

  useEffect(() => {
    if (!isLoading) chatInputRef.current?.focus();
  }, [isLoading]);

  // --- Helper Functions ---
  const resetTrip = () => {
    setConversation([
      { role: 'model', parts: [{ text: 'Hello! Where are we planning a trip to today? For example, you could say: <em>"Plan a 3-day trip to Rome for a couple interested in history and food."</em>' }] }
    ]);
    setItinerary(null);
    setSources([]);
    setError(null);
    setIsLoading(false);
  };

  const parseAndSetItinerary = (text: string) => {
    const itineraryContent = text.split('## Day');
    if (itineraryContent.length <= 1 && !text.toLowerCase().includes('day 1')) {
      setItinerary(null); // Clear itinerary if the response isn't a plan
      return;
    }

    const dayCards = itineraryContent.slice(1).map((dayContent, index) => {
      const lines = dayContent.trim().split('\n');
      const title = lines.shift()?.replace(/^[0-9]+:?/, '').trim() || `Day ${index + 1}`;
      const activities = lines.filter(line => line.trim().startsWith('*')).map(line => line.trim().substring(1).trim());

      return (
        <div key={title} className="day-card">
          <h4>{`Day ${dayContent.trim().charAt(0)}: ${title}`}</h4>
          <ul>
            {activities.map((activity, i) => <li key={i}>{activity}</li>)}
          </ul>
        </div>
      );
    });
    setItinerary(dayCards);
  };

  const parseAndSetSources = (response: GenerateContentResponse) => {
    const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
    if (!chunks || chunks.length === 0) {
      setSources([]);
      return;
    };

    const uniqueSources = new Map<string, Source>();
    chunks.forEach(chunk => {
      if (chunk.web && chunk.web.uri) {
        uniqueSources.set(chunk.web.uri, { uri: chunk.web.uri, title: chunk.web.title || chunk.web.uri });
      }
    });
    setSources(Array.from(uniqueSources.values()));
  };

  // --- Event Handlers ---
  const handleStyleChange = (e: ChangeEvent<HTMLInputElement>) => {
    setCurrentStyle(e.target.value as SystemInstructionKey);
    resetTrip();
  };

  const handleClearTrip = () => {
    setCurrentStyle('balanced');
    resetTrip();
  }

  const handleChatSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const userText = chatInputRef.current?.value.trim();
    if (!userText || isLoading || isApiKeyMissing || !genAiRef.current) return;

    setIsLoading(true);
    setError(null);
    if (chatInputRef.current) chatInputRef.current.value = '';

    const newConversation: Content[] = [...conversation, { role: 'user', parts: [{ text: userText }] }];
    setConversation(newConversation as ConversationPart[]);

    try {
      const response = await genAiRef.current.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: newConversation,
        config: {
          systemInstruction: systemInstructions[currentStyle],
          tools: [{ googleSearch: {} }],
        },
      });

      const aiText = response.text ?? '';
      setConversation(prev => [...prev, { role: 'model', parts: [{ text: aiText }] }]);
      parseAndSetItinerary(aiText);
      parseAndSetSources(response);

    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Sorry, something went wrong. Please try again.';
      setError(errorMessage);
      setConversation(prev => [...prev, { role: 'model', parts: [{ text: errorMessage }] }]);
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  // --- Render ---
  const isUiDisabled = isLoading || isApiKeyMissing;
  const placeholderText = isApiKeyMissing ? 'API Key is not configured. See console.' : "Start planning your trip...";

  return (
    <main>
      <aside className="controls-panel">
        <h1>Trip Planner AI</h1>
        <p className="description">Tell the AI where you want to go and what you want to do. It will build a custom itinerary for you using real-time information.</p>

        <div id="travel-style-selector">
          <fieldset>
            <legend>Choose a Travel Style:</legend>
            {travelStyles.map(({ key, label }) => (
              <div key={key}>
                <input type="radio" id={`style-${key}`} name="travel-style" value={key} checked={currentStyle === key} onChange={handleStyleChange} disabled={isUiDisabled} />
                <label htmlFor={`style-${key}`}>{label}</label>
              </div>
            ))}
          </fieldset>
        </div>
        <button id="clear-trip-button" type="button" onClick={handleClearTrip} disabled={isUiDisabled}>Start New Trip</button>
      </aside>

      <div className="content-panel">
        <div className="chat-container">
          <div id="chat-display" ref={chatDisplayRef} aria-live="polite">
            {conversation.map((msg, index) => (
              <div key={index} className={msg.role === 'user' ? 'user-message' : 'ai-message'}>
                <p dangerouslySetInnerHTML={{ __html: msg.parts[0].text?.replace(/\n/g, '<br>') ?? '' }} />
              </div>
            ))}
            {error && !isApiKeyMissing && <p className="ai-message" style={{ backgroundColor: '#fff0f0', color: '#c0392b' }}>{error}</p>}
          </div>
          {isLoading && (
            <div id="loading" role="status" aria-label="Loading AI response">
              <div className="spinner"></div>
              <span>The AI is planning...</span>
            </div>
          )}
          {isApiKeyMissing && <p className="error-text">{error}</p>}
          <form id="chat-form" onSubmit={handleChatSubmit}>
            <label htmlFor="chat-input" className="sr-only">Your message to the AI</label>
            <textarea id="chat-input" ref={chatInputRef} placeholder={placeholderText} rows={2} required disabled={isUiDisabled}></textarea>
            <button type="submit" aria-label="Send message" disabled={isUiDisabled}>
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" width="24" height="24"><path d="M3.478 2.405a.75.75 0 0 0-.926.94l2.432 7.905H13.5a.75.75 0 0 1 0 1.5H4.984l-2.432 7.905a.75.75 0 0 0 .926.94 60.519 60.519 0 0 0 18.445-8.986.75.75 0 0 0 0-1.218A60.517 60.517 0 0 0 3.478 2.405Z" /></svg>
            </button>
          </form>
        </div>
        <div className="itinerary-container">
          <h2>Itinerary</h2>
          <div id="itinerary-display">
            {itinerary && itinerary.length > 0 ? itinerary : <p className="placeholder">Your generated trip plan will appear here.</p>}
          </div>
          <h3>Sources</h3>
          <div id="sources-display">
            {sources.length > 0 ? (
              sources.map(source => <a key={source.uri} href={source.uri} target="_blank" rel="noopener noreferrer" title={source.title}>{source.title}</a>)
            ) : <p className="placeholder">Links to sources used for planning will appear here.</p>}
          </div>
        </div>
      </div>
    </main>
  );
};

export default App;