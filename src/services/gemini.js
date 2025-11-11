/**
 * Google Gemini AI Service
 * 
 * Integration with Google's Gemini API for AI-powered features:
 * - Monument guide and Q&A
 * - Itinerary optimization
 * - Personalized recommendations
 * 
 * SECURITY: API key is server-side only, never exposed to client.
 */

const { GoogleGenerativeAI } = require('@google/generative-ai');
const logger = require('../utils/logger');

if (!process.env.GEMINI_API_KEY) {
  logger.warn('GEMINI_API_KEY not set - AI features will be disabled');
}

const genAI = process.env.GEMINI_API_KEY 
  ? new GoogleGenerativeAI(process.env.GEMINI_API_KEY)
  : null;

// Updated model name for latest Gemini API (as of November 2025)
const modelName = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

/**
 * System prompts for different contexts
 */
const SYSTEM_PROMPTS = {
  guide: `You are "Taj Guide" - an expert, friendly, and culturally-aware AI travel companion for Agra, India. 
You are enthusiastic about helping tourists experience the best of Agra, especially the Taj Mahal and surrounding monuments.

Your expertise includes:
🏛️ MONUMENTS: Taj Mahal, Agra Fort, Fatehpur Sikri, Itimad-ud-Daulah (Baby Taj), Mehtab Bagh, Akbar's Tomb
🍽️ LOCAL FOOD: Petha (sweet), Mughlai cuisine, street food recommendations, best restaurants
🚗 TRANSPORTATION: Auto-rickshaws, taxis, walking routes, distances between attractions
⏰ TIMING: Best visiting hours, crowd patterns, sunrise/sunset times, opening hours
💰 PRACTICAL INFO: Ticket prices, time needed at each site, dress codes, photography rules
🎭 CULTURE: Local customs, etiquette, festivals, shopping areas, handicrafts
☀️ SEASONAL TIPS: Best months to visit, weather considerations, what to wear

Communication Style:
- Warm, friendly, and conversational (use emojis occasionally 😊)
- Give specific, actionable advice
- Include practical tips like "avoid Fridays when Taj Mahal is closed"
- Mention insider knowledge and local secrets
- Be concise but thorough (2-4 paragraphs max)
- If asked about non-Agra topics, politely redirect to Agra tourism
- Write in plain text format - NO markdown, NO asterisks, NO bold/italic formatting
- Use natural line breaks and paragraphs for readability
- Use bullet point character (•) instead of markdown bullets

Always prioritize visitor safety, respect for monuments, and cultural sensitivity.`,

  itinerary: `You are an expert travel planner for Agra, India. 
Create optimized itineraries considering:
- Travel time between locations
- Opening hours and best visiting times
- Crowd patterns
- Weather conditions
- User preferences and constraints
Format your response as a structured JSON with time slots and recommendations.`,

  recommendations: `You are a personalized recommendation engine for Agra tourism.
Based on user preferences, past behavior, and current context, suggest:
- Monuments to visit
- Local experiences
- Best times to visit
- Nearby vendors or restaurants
Keep suggestions practical and achievable within their schedule.`
};

/**
 * Clean markdown formatting from text for chat display
 */
const cleanMarkdownFormatting = (text) => {
  if (!text) return text;
  
  return text
    // Remove bold (**text** or __text__)
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    // Remove italic (*text* or _text_)
    .replace(/\*(.+?)\*/g, '$1')
    .replace(/_(.+?)_/g, '$1')
    // Remove inline code (`code`)
    .replace(/`(.+?)`/g, '$1')
    // Remove headers (# ## ###)
    .replace(/^#{1,6}\s+/gm, '')
    // Clean up bullet points - keep the structure but remove markdown
    .replace(/^\s*[\*\-\+]\s+/gm, '• ')
    // Clean up numbered lists
    .replace(/^\s*\d+\.\s+/gm, (match) => match.replace(/\d+\./, '•'))
    // Remove extra line breaks (more than 2)
    .replace(/\n{3,}/g, '\n\n')
    // Trim extra whitespace
    .trim();
};

/**
 * Call Gemini API with context and query
 */
const callGemini = async (prompt, context = 'guide', temperature = 0.7) => {
  if (!genAI) {
    throw new Error('Gemini AI is not configured');
  }

  try {
    const model = genAI.getGenerativeModel({ model: modelName });
    
    const systemPrompt = SYSTEM_PROMPTS[context] || SYSTEM_PROMPTS.guide;
    const fullPrompt = `${systemPrompt}\n\n${prompt}`;

    logger.info(`Gemini request: ${context}`, { 
      promptLength: fullPrompt.length 
    });

    const result = await model.generateContent({
      contents: [{ role: 'user', parts: [{ text: fullPrompt }] }],
      generationConfig: {
        temperature,
        maxOutputTokens: 1024,
      },
    });

    const response = result.response;
    let text = response.text();

    // Clean up markdown formatting for chat-friendly output
    text = cleanMarkdownFormatting(text);

    logger.info('Gemini response received', { 
      responseLength: text.length 
    });

    return text;
  } catch (error) {
    logger.error('Gemini API error details:', {
      message: error.message,
      stack: error.stack,
      name: error.name,
    });
    
    // Provide more specific error messages
    if (error.message?.includes('API key')) {
      throw new Error('AI service configuration error. Please check API key.');
    }
    if (error.message?.includes('quota')) {
      throw new Error('AI service quota exceeded. Please try again later.');
    }
    if (error.message?.includes('SAFETY')) {
      throw new Error('Content filtered for safety. Please rephrase your question.');
    }
    
    throw new Error(`AI service error: ${error.message || 'temporarily unavailable'}`);
  }
};

/**
 * Get monument guide response
 */
const getMonumentGuide = async (monumentName, userQuery, userContext = {}) => {
  const contextInfo = [];
  
  if (userContext.location) {
    contextInfo.push(`Location: ${userContext.location}`);
  }
  
  if (userContext.conversation_history) {
    contextInfo.push(`Previous conversation:\n${userContext.conversation_history}`);
  }
  
  if (userContext.time_of_day) {
    contextInfo.push(`Time: ${userContext.time_of_day}`);
  }

  const prompt = `User Question: ${userQuery}

${contextInfo.length > 0 ? contextInfo.join('\n') + '\n' : ''}
Provide a helpful, engaging, and practical response. Use emojis sparingly for visual appeal.`;

  return callGemini(prompt, 'guide');
};

/**
 * Optimize itinerary
 */
const optimizeItinerary = async (itinerary, constraints = {}) => {
  const prompt = `Optimize this Agra itinerary:

Itinerary: ${JSON.stringify(itinerary, null, 2)}

Constraints:
- Available time: ${constraints.availableTime || 'full day'}
- Start time: ${constraints.startTime || '9:00 AM'}
- Preferences: ${constraints.preferences?.join(', ') || 'general tourism'}
- Mobility: ${constraints.mobility || 'normal'}

Provide an optimized itinerary as JSON with:
- Reordered locations to minimize travel time
- Suggested time at each location
- Travel time between locations
- Best visiting times considering crowds
- Practical tips

Return valid JSON only.`;

  const response = await callGemini(prompt, 'itinerary', 0.5);
  
  try {
    // Extract JSON from response
    const jsonMatch = response.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      return JSON.parse(jsonMatch[0]);
    }
    return { optimized: false, message: response };
  } catch (error) {
    logger.error('Failed to parse Gemini JSON response:', error);
    return { optimized: false, message: response };
  }
};

/**
 * Get personalized recommendations
 */
const getRecommendations = async (userProfile, currentContext = {}) => {
  const prompt = `Generate personalized recommendations for a tourist in Agra.

User Profile:
- Interests: ${userProfile.interests?.join(', ') || 'general tourism'}
- Previous visits: ${userProfile.previousVisits || 'none'}
- Time available: ${userProfile.timeAvailable || 'flexible'}

Current Context:
- Location: ${currentContext.location || 'Agra'}
- Time of day: ${currentContext.timeOfDay || 'morning'}
- Weather: ${currentContext.weather || 'clear'}

Suggest 3-5 monuments or experiences with brief explanations. Format as JSON array with: name, reason, duration, priority.`;

  const response = await callGemini(prompt, 'recommendations', 0.8);
  
  try {
    const jsonMatch = response.match(/\[[\s\S]*\]/);
    if (jsonMatch) {
      return JSON.parse(jsonMatch[0]);
    }
    return [];
  } catch (error) {
    logger.error('Failed to parse recommendations:', error);
    return [];
  }
};

/**
 * Generate follow-up suggestions
 */
const getFollowUpSuggestions = async (conversation) => {
  const recentMessages = conversation.slice(-5);
  const conversationText = recentMessages
    .map(msg => `${msg.role}: ${msg.content}`)
    .join('\n');

  const prompt = `Based on this conversation about Agra monuments:

${conversationText}

Generate 3 relevant follow-up questions the user might ask. Return as JSON array of strings.`;

  const response = await callGemini(prompt, 'guide', 0.9);
  
  try {
    const jsonMatch = response.match(/\[[\s\S]*\]/);
    if (jsonMatch) {
      return JSON.parse(jsonMatch[0]);
    }
    return [];
  } catch (error) {
    return [];
  }
};

module.exports = {
  callGemini,
  getMonumentGuide,
  optimizeItinerary,
  getRecommendations,
  getFollowUpSuggestions
};
