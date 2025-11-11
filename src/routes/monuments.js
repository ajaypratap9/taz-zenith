/**
 * Monuments Routes
 * 
 * Endpoints for monument data:
 * - GET /api/monuments - List all monuments (with filtering, near location)
 * - GET /api/monuments/:id - Get monument details
 */

const express = require('express');
const router = express.Router();
const { supabase } = require('../services/supabase');
const { optionalAuth } = require('../middleware/auth');
const { AppError } = require('../middleware/errorHandler');
const logger = require('../utils/logger');

/**
 * GET /api/monuments
 * List monuments with optional filters
 */
router.get('/', optionalAuth, async (req, res, next) => {
  try {
    const {
      near, // Format: "lat,lng"
      radius = 50, // km
      category,
      limit = 20,
      offset = 0
    } = req.query;

    let query = supabase.from('monuments').select('*');

    // Filter by location if provided
    if (near) {
      const [lat, lng] = near.split(',').map(Number);
      
      if (isNaN(lat) || isNaN(lng)) {
        throw new AppError('Invalid coordinates format', 400, 'INVALID_COORDS');
      }

      // Use PostGIS function to filter by distance
      const { data, error } = await supabase.rpc('get_nearby_monuments', {
        lat,
        lng,
        radius_km: parseFloat(radius)
      });

      if (error) throw error;

      return res.json({
        success: true,
        data: {
          monuments: data,
          count: data.length
        }
      });
    }

    // Category filter
    if (category) {
      query = query.contains('categories', [category]);
    }

    // Pagination
    query = query.range(offset, offset + limit - 1).order('name');

    const { data, error, count } = await query;

    if (error) {
      logger.error('Error fetching monuments:', error);
      throw new AppError('Failed to fetch monuments', 500, 'DB_ERROR');
    }

    res.json({
      success: true,
      data: {
        monuments: data || [],
        count: count || data?.length || 0,
        limit,
        offset
      }
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/monuments/:id
 * Get monument details by ID or slug
 */
router.get('/:id', optionalAuth, async (req, res, next) => {
  try {
    const { id } = req.params;

    // Try to fetch by UUID first, then by slug
    let query = supabase.from('monuments').select('*');
    
    // Check if ID is a UUID
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
    
    if (isUuid) {
      query = query.eq('id', id);
    } else {
      query = query.eq('slug', id);
    }

    const { data, error } = await query.single();

    if (error) {
      if (error.code === 'PGRST116') {
        throw new AppError('Monument not found', 404, 'NOT_FOUND');
      }
      throw error;
    }

    // Log activity if user is authenticated
    if (req.userId) {
      await supabase.from('activity_logs').insert({
        user_id: req.userId,
        action: 'view_monument',
        metadata: { monument_id: data.id, monument_name: data.name }
      }).catch(err => logger.error('Failed to log activity:', err));
    }

    res.json({
      success: true,
      data: data
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
