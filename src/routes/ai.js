/**
 * AI Routes
 * 
 * Endpoints for AI-powered features using Gemini:
 * - POST /api/ai/guide - Get AI guide response
 * - POST /api/ai/recommendations - Get personalized recommendations
 * - POST /api/ai/optimize-itinerary - Optimize an itinerary
 */

const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/auth');
const { AppError } = require('../middleware/errorHandler');
const gemini = require('../services/gemini');
const { supabase } = require('../services/supabase');
const logger = require('../utils/logger');

/**
 * POST /api/ai/guide
 * Get AI guide response for monument questions
 */
router.post('/guide', authenticate, async (req, res, next) => {
  try {
    const {
      monument_name,
      query,
      context = {},
      conversation = []
    } = req.body;

    if (!query) {
      throw new AppError('Query is required', 400, 'MISSING_QUERY');
    }

    logger.info(`AI Guide request from user ${req.userId}: ${query}`);

    // Get AI response
    const response = await gemini.getMonumentGuide(
      monument_name || 'Agra monuments',
      query,
      context
    );

    // Generate follow-up suggestions
    let suggestions = [];
    try {
      suggestions = await gemini.getFollowUpSuggestions([
        ...conversation,
        { role: 'user', content: query },
        { role: 'assistant', content: response }
      ]);
    } catch (err) {
      logger.error('Failed to generate suggestions:', err);
      suggestions = [];
    }

    // Log activity
    try {
      await supabase.from('activity_logs').insert({
        user_id: req.userId,
        action: 'ai_guide_query',
        metadata: { query, monument_name }
      });
    } catch (err) {
      logger.error('Failed to log activity:', err);
    }

    res.json({
      success: true,
      data: {
        response,
        suggestions,
        timestamp: new Date().toISOString()
      }
    });
  } catch (error) {
    logger.error('AI guide error:', error);
    
    if (error.message.includes('not configured')) {
      next(new AppError('AI service temporarily unavailable', 503, 'SERVICE_UNAVAILABLE'));
    } else {
      next(error);
    }
  }
});

/**
 * POST /api/ai/recommendations
 * Get personalized monument recommendations
 */
router.post('/recommendations', authenticate, async (req, res, next) => {
  try {
    const { context = {} } = req.body;

    // Get user profile
    const { data: user } = await supabase
      .from('users')
      .select('preferences, created_at')
      .eq('id', req.userId)
      .single();

    // Get user's recent activity
    const { data: recentActivity } = await supabase
      .from('activity_logs')
      .select('action, metadata')
      .eq('user_id', req.userId)
      .order('created_at', { ascending: false })
      .limit(10);

    // Build user profile for AI
    const userProfile = {
      interests: user?.preferences?.interests || [],
      previousVisits: recentActivity
        ?.filter(a => a.action === 'view_monument')
        .map(a => a.metadata?.monument_name) || [],
      timeAvailable: context.time_available || 'flexible'
    };

    logger.info(`Getting recommendations for user ${req.userId}`);

    // Get AI recommendations
    const recommendations = await gemini.getRecommendations(userProfile, context);

    // Log activity
    await supabase.from('activity_logs').insert({
      user_id: req.userId,
      action: 'ai_recommendations',
      metadata: { context }
    }).catch(err => logger.error('Failed to log activity:', err));

    res.json({
      success: true,
      data: {
        recommendations,
        personalized: true
      }
    });
  } catch (error) {
    logger.error('AI recommendations error:', error);
    next(error);
  }
});

/**
 * POST /api/ai/optimize-itinerary
 * Optimize an itinerary using AI
 */
router.post('/optimize-itinerary', authenticate, async (req, res, next) => {
  try {
    const {
      itinerary,
      constraints = {}
    } = req.body;

    if (!itinerary || !itinerary.items || itinerary.items.length === 0) {
      throw new AppError('Valid itinerary with items is required', 400, 'INVALID_ITINERARY');
    }

    logger.info(`Optimizing itinerary for user ${req.userId}`);

    // Get optimized itinerary from AI
    const optimized = await gemini.optimizeItinerary(itinerary, constraints);

    // Log activity
    await supabase.from('activity_logs').insert({
      user_id: req.userId,
      action: 'ai_optimize_itinerary',
      metadata: { 
        original_items: itinerary.items.length,
        constraints 
      }
    }).catch(err => logger.error('Failed to log activity:', err));

    res.json({
      success: true,
      data: optimized
    });
  } catch (error) {
    logger.error('AI itinerary optimization error:', error);
    next(error);
  }
});

module.exports = router;
