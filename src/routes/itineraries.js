/**
 * Itineraries Routes
 * 
 * Endpoints for itinerary management:
 * - GET /api/itineraries - List user's itineraries
 * - POST /api/itineraries - Create new itinerary
 * - GET /api/itineraries/:id - Get itinerary details
 * - PATCH /api/itineraries/:id - Update itinerary
 * - DELETE /api/itineraries/:id - Delete itinerary
 * - GET /api/itineraries/shared/:token - Get shared itinerary
 */

const express = require('express');
const router = express.Router();
const { authenticate, optionalAuth } = require('../middleware/auth');
const { supabase } = require('../services/supabase');
const { AppError } = require('../middleware/errorHandler');
const { v4: uuidv4 } = require('uuid');
const logger = require('../utils/logger');

/**
 * GET /api/itineraries/my
 * List user's itineraries (alias)
 */
router.get('/my', authenticate, async (req, res, next) => {
  try {
    const { limit = 20, offset = 0 } = req.query;

    const { data, error } = await supabase
      .from('itineraries')
      .select('*')
      .eq('user_id', req.userId)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);

    if (error) {
      logger.error('Error fetching itineraries:', error);
      throw new AppError('Failed to fetch itineraries', 500, 'DB_ERROR');
    }

    res.json({
      success: true,
      data: {
        itineraries: data || [],
        count: data?.length || 0
      }
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/itineraries
 * List user's itineraries
 */
router.get('/', authenticate, async (req, res, next) => {
  try {
    const { limit = 20, offset = 0 } = req.query;

    const { data, error } = await supabase
      .from('itineraries')
      .select('*')
      .eq('user_id', req.userId)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);

    if (error) {
      logger.error('Error fetching itineraries:', error);
      throw new AppError('Failed to fetch itineraries', 500, 'DB_ERROR');
    }

    res.json({
      success: true,
      data: {
        itineraries: data || [],
        count: data?.length || 0
      }
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/itineraries
 * Create new itinerary
 */
router.post('/', authenticate, async (req, res, next) => {
  try {
    const { title, items, date, notes } = req.body;

    if (!title || !items || !Array.isArray(items)) {
      throw new AppError('Title and items array are required', 400, 'MISSING_FIELDS');
    }

    // Generate share token
    const shareToken = uuidv4().substring(0, 8);

    const { data, error } = await supabase
      .from('itineraries')
      .insert({
        user_id: req.userId,
        title,
        items,
        date,
        notes,
        share_token: shareToken,
        created_at: new Date().toISOString()
      })
      .select()
      .single();

    if (error) {
      logger.error('Error creating itinerary:', error);
      throw new AppError('Failed to create itinerary', 500, 'DB_ERROR');
    }

    logger.info(`Itinerary created: ${data.id} by user ${req.userId}`);

    res.status(201).json({
      success: true,
      message: 'Itinerary created successfully',
      data
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/itineraries/:id
 * Get itinerary details
 */
router.get('/:id', authenticate, async (req, res, next) => {
  try {
    const { id } = req.params;

    const { data, error } = await supabase
      .from('itineraries')
      .select('*')
      .eq('id', id)
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        throw new AppError('Itinerary not found', 404, 'NOT_FOUND');
      }
      throw error;
    }

    // Check ownership
    if (data.user_id !== req.userId) {
      throw new AppError('Access denied', 403, 'FORBIDDEN');
    }

    res.json({
      success: true,
      data
    });
  } catch (error) {
    next(error);
  }
});

/**
 * PATCH /api/itineraries/:id
 * Update itinerary
 */
router.patch('/:id', authenticate, async (req, res, next) => {
  try {
    const { id } = req.params;
    const { title, items, date, notes } = req.body;

    // Check ownership
    const { data: existing } = await supabase
      .from('itineraries')
      .select('user_id')
      .eq('id', id)
      .single();

    if (!existing) {
      throw new AppError('Itinerary not found', 404, 'NOT_FOUND');
    }

    if (existing.user_id !== req.userId) {
      throw new AppError('Access denied', 403, 'FORBIDDEN');
    }

    // Build update object
    const updates = {};
    if (title !== undefined) updates.title = title;
    if (items !== undefined) updates.items = items;
    if (date !== undefined) updates.date = date;
    if (notes !== undefined) updates.notes = notes;
    updates.updated_at = new Date().toISOString();

    const { data, error } = await supabase
      .from('itineraries')
      .update(updates)
      .eq('id', id)
      .select()
      .single();

    if (error) {
      logger.error('Error updating itinerary:', error);
      throw new AppError('Failed to update itinerary', 500, 'DB_ERROR');
    }

    res.json({
      success: true,
      message: 'Itinerary updated successfully',
      data
    });
  } catch (error) {
    next(error);
  }
});

/**
 * DELETE /api/itineraries/:id
 * Delete itinerary
 */
router.delete('/:id', authenticate, async (req, res, next) => {
  try {
    const { id } = req.params;

    // Check ownership
    const { data: existing } = await supabase
      .from('itineraries')
      .select('user_id')
      .eq('id', id)
      .single();

    if (!existing) {
      throw new AppError('Itinerary not found', 404, 'NOT_FOUND');
    }

    if (existing.user_id !== req.userId) {
      throw new AppError('Access denied', 403, 'FORBIDDEN');
    }

    const { error } = await supabase
      .from('itineraries')
      .delete()
      .eq('id', id);

    if (error) {
      logger.error('Error deleting itinerary:', error);
      throw new AppError('Failed to delete itinerary', 500, 'DB_ERROR');
    }

    res.json({
      success: true,
      message: 'Itinerary deleted successfully'
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/itineraries/shared/:token
 * Get shared itinerary (public access)
 */
router.get('/shared/:token', optionalAuth, async (req, res, next) => {
  try {
    const { token } = req.params;

    const { data, error } = await supabase
      .from('itineraries')
      .select(`
        id,
        title,
        items,
        date,
        notes,
        created_at,
        user:users(name)
      `)
      .eq('share_token', token)
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        throw new AppError('Shared itinerary not found', 404, 'NOT_FOUND');
      }
      throw error;
    }

    res.json({
      success: true,
      data: {
        ...data,
        shared: true
      }
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
