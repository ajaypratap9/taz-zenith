/**
 * Reports Routes
 * 
 * Endpoints for civic reporting:
 * - POST /api/reports - Create a new report
 * - GET /api/reports - List reports (with filters)
 * - GET /api/reports/:id - Get report details
 * - PATCH /api/reports/:id/vote - Upvote a report
 */

const express = require('express');
const router = express.Router();
const { authenticate, optionalAuth } = require('../middleware/auth');
const { supabase } = require('../services/supabase');
const { AppError } = require('../middleware/errorHandler');
const logger = require('../utils/logger');

/**
 * POST /api/reports
 * Create a new report (requires authentication)
 */
router.post('/', authenticate, async (req, res, next) => {
  try {
    const {
      category,
      remarks,
      media_urls, // Array of URLs (uploaded to Supabase Storage by client)
      location // { lat, lng, address }
    } = req.body;

    // Validation
    if (!category || !location) {
      throw new AppError('Category and location are required', 400, 'MISSING_FIELDS');
    }

    if (!location.lat || !location.lng) {
      throw new AppError('Valid coordinates required', 400, 'INVALID_LOCATION');
    }

    const validCategories = [
      'litter',
      'vandalism',
      'unsafe',
      'water_pollution',
      'traffic',
      'infrastructure',
      'other'
    ];

    if (!validCategories.includes(category.toLowerCase())) {
      throw new AppError('Invalid category', 400, 'INVALID_CATEGORY');
    }

    // Create PostGIS point
    const point = `POINT(${location.lng} ${location.lat})`;

    // Insert report
    const { data, error } = await supabase
      .from('reports')
      .insert({
        user_id: req.userId,
        category: category.toLowerCase(),
        remarks: remarks || '',
        media_urls: media_urls || [],
        geom: point,
        location_address: location.address,
        status: 'open',
        created_at: new Date().toISOString()
      })
      .select()
      .single();

    if (error) {
      logger.error('Error creating report:', error);
      throw new AppError('Failed to create report', 500, 'DB_ERROR');
    }

    // Log activity
    try {
      await supabase.from('activity_logs').insert({
        user_id: req.userId,
        action: 'create_report',
        metadata: { report_id: data.id, category }
      });
    } catch (activityError) {
      logger.error('Failed to log activity:', activityError);
    }

    logger.info(`Report created: ${data.id} by user ${req.userId}`);

    res.status(201).json({
      success: true,
      message: 'Report submitted successfully. It will be reviewed by our team.',
      data: data
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/reports/my
 * Get current user's reports
 */
router.get('/my', authenticate, async (req, res, next) => {
  try {
    const { data, error } = await supabase
      .from('reports')
      .select('*')
      .eq('user_id', req.userId)
      .order('created_at', { ascending: false });

    if (error) {
      logger.error('Error fetching user reports:', error);
      throw new AppError('Failed to fetch reports', 500, 'DB_ERROR');
    }

    res.json({
      success: true,
      data: {
        reports: data || [],
        count: data?.length || 0
      }
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/reports
 * List reports with filters
 */
router.get('/', optionalAuth, async (req, res, next) => {
  try {
    const {
      status,
      category,
      user_id,
      near, // "lat,lng"
      radius = 10, // km
      limit = 20,
      offset = 0,
      sort = 'created_at',
      order = 'desc'
    } = req.query;

    // If filtering by location
    if (near) {
      const [lat, lng] = near.split(',').map(Number);
      
      if (isNaN(lat) || isNaN(lng)) {
        throw new AppError('Invalid coordinates format', 400, 'INVALID_COORDS');
      }

      const { data, error } = await supabase.rpc('get_nearby_reports', {
        lat,
        lng,
        radius_km: parseFloat(radius),
        report_status: status || null,
        report_category: category || null,
        limit_count: parseInt(limit),
        offset_count: parseInt(offset)
      });

      if (error) throw error;

      return res.json({
        success: true,
        data: {
          reports: data || [],
          count: data?.length || 0
        }
      });
    }

    // Standard query
    let query = supabase
      .from('reports')
      .select(`
        *,
        user:users(id, name, email),
        votes:report_votes(count)
      `, { count: 'exact' });

    // Apply filters
    if (status) {
      query = query.eq('status', status);
    }

    if (category) {
      query = query.eq('category', category);
    }

    if (user_id) {
      query = query.eq('user_id', user_id);
    }

    // Sorting
    query = query.order(sort, { ascending: order === 'asc' });

    // Pagination
    query = query.range(offset, offset + limit - 1);

    const { data, error, count } = await query;

    if (error) {
      logger.error('Error fetching reports:', error);
      throw new AppError('Failed to fetch reports', 500, 'DB_ERROR');
    }

    res.json({
      success: true,
      data: {
        reports: data || [],
        count,
        limit: parseInt(limit),
        offset: parseInt(offset)
      }
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/reports/:id
 * Get report details
 */
router.get('/:id', optionalAuth, async (req, res, next) => {
  try {
    const { id } = req.params;

    const { data, error } = await supabase
      .from('reports')
      .select(`
        *,
        user:users(id, name, email),
        verified_by_user:users!verified_by(id, name),
        votes:report_votes(count)
      `)
      .eq('id', id)
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        throw new AppError('Report not found', 404, 'NOT_FOUND');
      }
      throw error;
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
 * PATCH /api/reports/:id/vote
 * Upvote a report (requires authentication)
 */
router.patch('/:id/vote', authenticate, async (req, res, next) => {
  try {
    const { id } = req.params;

    // Check if report exists
    const { data: report, error: reportError } = await supabase
      .from('reports')
      .select('id')
      .eq('id', id)
      .single();

    if (reportError || !report) {
      throw new AppError('Report not found', 404, 'NOT_FOUND');
    }

    // Check if user already voted
    const { data: existingVote } = await supabase
      .from('report_votes')
      .select('id')
      .eq('report_id', id)
      .eq('user_id', req.userId)
      .single();

    if (existingVote) {
      // Remove vote (toggle)
      await supabase
        .from('report_votes')
        .delete()
        .eq('id', existingVote.id);

      return res.json({
        success: true,
        message: 'Vote removed',
        voted: false
      });
    }

    // Add vote
    const { error: voteError } = await supabase
      .from('report_votes')
      .insert({
        report_id: id,
        user_id: req.userId,
        created_at: new Date().toISOString()
      });

    if (voteError) {
      logger.error('Error voting on report:', voteError);
      throw new AppError('Failed to vote', 500, 'DB_ERROR');
    }

    res.json({
      success: true,
      message: 'Vote recorded',
      voted: true
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
