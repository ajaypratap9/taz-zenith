/**
 * Admin Routes
 * 
 * Admin-only endpoints for moderation and management:
 * - GET /api/admin/reports - List all reports
 * - PATCH /api/admin/reports/:id/verify - Verify a report and award Taj Coins
 * - PATCH /api/admin/reports/:id/status - Update report status
 * - POST /api/admin/vendors/sync - Sync vendors from Google Places
 * - PATCH /api/admin/vendors/:place_id/verify - Verify a vendor
 * - GET /api/admin/analytics - Get analytics dashboard data
 * - POST /api/admin/campaigns - Create a new campaign
 * - GET /api/admin/users - List users
 */

const express = require('express');
const router = express.Router();
const { authenticate, requireAdmin } = require('../middleware/auth');
const { supabase, updateUserCoins } = require('../services/supabase');
const { AppError } = require('../middleware/errorHandler');
const googlePlaces = require('../services/googlePlaces');
const logger = require('../utils/logger');

// All admin routes require authentication and admin role
router.use(authenticate);
router.use(requireAdmin);

/**
 * GET /api/admin/reports
 * List all reports for moderation
 */
router.get('/reports', async (req, res, next) => {
  try {
    const {
      status,
      category,
      limit = 50,
      offset = 0,
      sort = 'created_at',
      order = 'desc'
    } = req.query;

    let query = supabase
      .from('reports')
      .select(`
        *,
        user:users(id, name, email),
        verified_by_user:users!verified_by(id, name),
        votes:report_votes(count)
      `, { count: 'exact' });

    if (status) {
      query = query.eq('status', status);
    }

    if (category) {
      query = query.eq('category', category);
    }

    query = query
      .order(sort, { ascending: order === 'asc' })
      .range(offset, offset + limit - 1);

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
 * PATCH /api/admin/reports/:id/verify
 * Verify a report and award Taj Coins to reporter
 */
router.patch('/reports/:id/verify', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { taj_coins_awarded } = req.body;

    // Default Taj Coins for verified reports
    const coinsToAward = taj_coins_awarded || 
      parseInt(process.env.TAJ_COIN_REPORT_VERIFIED) || 50;

    // Get report
    const { data: report, error: reportError } = await supabase
      .from('reports')
      .select('*, user:users(id, name)')
      .eq('id', id)
      .single();

    if (reportError || !report) {
      throw new AppError('Report not found', 404, 'NOT_FOUND');
    }

    if (report.status === 'verified') {
      throw new AppError('Report already verified', 400, 'ALREADY_VERIFIED');
    }

    // Update report status
    const { error: updateError } = await supabase
      .from('reports')
      .update({
        status: 'verified',
        verified_by: req.userId,
        verified_at: new Date().toISOString()
      })
      .eq('id', id);

    if (updateError) {
      logger.error('Error updating report:', updateError);
      throw new AppError('Failed to verify report', 500, 'DB_ERROR');
    }

    // Award Taj Coins to reporter
    await updateUserCoins(report.user_id, coinsToAward, 'add');

    // Record Taj Coin transaction
    await supabase.from('taj_coin_transactions').insert({
      user_id: report.user_id,
      amount: coinsToAward,
      type: 'earn',
      source: 'reports_verified',
      reference_id: id,
      description: `Report verified: ${report.category}`,
      created_at: new Date().toISOString()
    });

    // Log activity
    await supabase.from('activity_logs').insert({
      user_id: report.user_id,
      action: 'report_verified',
      metadata: {
        report_id: id,
        verified_by: req.userId,
        taj_coins_awarded: coinsToAward
      }
    });

    logger.info(`Report ${id} verified by admin ${req.userId}. Awarded ${coinsToAward} Taj Coins to user ${report.user_id}`);

    res.json({
      success: true,
      message: `Report verified. ${coinsToAward} Taj Coins awarded to ${report.user.name}.`,
      data: {
        report_id: id,
        taj_coins_awarded: coinsToAward,
        reporter: report.user
      }
    });
  } catch (error) {
    next(error);
  }
});

/**
 * PATCH /api/admin/reports/:id/status
 * Update report status (open, under_review, verified, closed)
 */
router.patch('/reports/:id/status', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status, admin_notes } = req.body;

    const validStatuses = ['open', 'under_review', 'verified', 'closed'];
    
    if (!status || !validStatuses.includes(status)) {
      throw new AppError('Valid status required', 400, 'INVALID_STATUS');
    }

    const updates = { 
      status,
      updated_at: new Date().toISOString()
    };

    if (admin_notes) {
      updates.admin_notes = admin_notes;
    }

    if (status === 'closed') {
      updates.closed_at = new Date().toISOString();
      updates.closed_by = req.userId;
    }

    const { data, error } = await supabase
      .from('reports')
      .update(updates)
      .eq('id', id)
      .select()
      .single();

    if (error) {
      logger.error('Error updating report status:', error);
      throw new AppError('Failed to update status', 500, 'DB_ERROR');
    }

    res.json({
      success: true,
      message: 'Report status updated',
      data
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/admin/vendors/sync
 * Sync vendors from Google Places for a geographic area
 */
router.post('/vendors/sync', async (req, res, next) => {
  try {
    const { bounds, types } = req.body;

    if (!bounds || !bounds.north || !bounds.south || !bounds.east || !bounds.west) {
      throw new AppError('Valid bounds required (north, south, east, west)', 400, 'INVALID_BOUNDS');
    }

    logger.info(`Admin ${req.userId} initiating vendor sync for bounds`, bounds);

    // Sync vendors (this is a long-running operation)
    const vendors = await googlePlaces.syncVendorsInArea(bounds, types);

    res.json({
      success: true,
      message: `Successfully synced ${vendors.length} vendors`,
      data: {
        synced_count: vendors.length,
        vendors: vendors.slice(0, 10) // Return first 10 as preview
      }
    });
  } catch (error) {
    logger.error('Vendor sync error:', error);
    next(error);
  }
});

/**
 * PATCH /api/admin/vendors/:place_id/verify
 * Mark a vendor as verified/trusted
 */
router.patch('/vendors/:place_id/verify', async (req, res, next) => {
  try {
    const { place_id } = req.params;
    const { verified = true, notes } = req.body;

    const { data, error } = await supabase
      .from('vendors_cache')
      .update({
        is_verified: verified,
        verified_by: req.userId,
        verified_at: new Date().toISOString(),
        verification_notes: notes
      })
      .eq('place_id', place_id)
      .select()
      .single();

    if (error) {
      logger.error('Error verifying vendor:', error);
      throw new AppError('Failed to verify vendor', 500, 'DB_ERROR');
    }

    res.json({
      success: true,
      message: verified ? 'Vendor verified' : 'Vendor verification removed',
      data
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/admin/analytics
 * Get analytics dashboard data
 */
router.get('/analytics', async (req, res, next) => {
  try {
    const { period = '30d' } = req.query;

    // Calculate date range
    const daysMap = { '7d': 7, '30d': 30, '90d': 90 };
    const days = daysMap[period] || 30;
    const startDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

    // Fetch analytics data in parallel
    const [
      { count: totalUsers },
      { count: newUsers },
      { count: totalReports },
      { count: verifiedReports },
      { count: openReports },
      { data: tajCoinDistribution }
    ] = await Promise.all([
      supabase.from('users').select('*', { count: 'exact', head: true }),
      supabase.from('users').select('*', { count: 'exact', head: true }).gte('created_at', startDate),
      supabase.from('reports').select('*', { count: 'exact', head: true }),
      supabase.from('reports').select('*', { count: 'exact', head: true }).eq('status', 'verified'),
      supabase.from('reports').select('*', { count: 'exact', head: true }).eq('status', 'open'),
      supabase.from('users').select('taj_coins')
    ]);

    // Calculate Taj Coin stats
    const totalTajCoins = tajCoinDistribution?.reduce((sum, u) => sum + (u.taj_coins || 0), 0) || 0;
    const avgTajCoins = totalUsers > 0 ? Math.round(totalTajCoins / totalUsers) : 0;

    // Get report breakdown by category
    const { data: reportsByCategory } = await supabase
      .from('reports')
      .select('category')
      .gte('created_at', startDate);

    const categoryBreakdown = {};
    reportsByCategory?.forEach(r => {
      categoryBreakdown[r.category] = (categoryBreakdown[r.category] || 0) + 1;
    });

    // Get daily report trends
    const { data: dailyReports } = await supabase.rpc('get_daily_report_counts', {
      start_date: startDate
    }).catch(() => ({ data: [] }));

    res.json({
      success: true,
      data: {
        users: {
          total: totalUsers,
          new_in_period: newUsers
        },
        reports: {
          total: totalReports,
          verified: verifiedReports,
          open: openReports,
          by_category: categoryBreakdown
        },
        taj_coins: {
          total_distributed: totalTajCoins,
          average_per_user: avgTajCoins
        },
        trends: {
          daily_reports: dailyReports || []
        },
        period
      }
    });
  } catch (error) {
    logger.error('Analytics error:', error);
    next(error);
  }
});

/**
 * POST /api/admin/campaigns
 * Create a new cleanup campaign
 */
router.post('/campaigns', async (req, res, next) => {
  try {
    const {
      name,
      description,
      type = 'cleanup',
      event_date,
      location,
      max_participants,
      taj_coins_reward
    } = req.body;

    if (!name || !description || !event_date || !location) {
      throw new AppError('Name, description, event_date, and location are required', 400, 'MISSING_FIELDS');
    }

    const { data, error } = await supabase
      .from('campaigns')
      .insert({
        name,
        description,
        type,
        event_date,
        location,
        max_participants,
        taj_coins_reward: taj_coins_reward || parseInt(process.env.TAJ_COIN_CAMPAIGN_PARTICIPATION) || 100,
        created_by: req.userId,
        created_at: new Date().toISOString()
      })
      .select()
      .single();

    if (error) {
      logger.error('Error creating campaign:', error);
      throw new AppError('Failed to create campaign', 500, 'DB_ERROR');
    }

    logger.info(`Campaign created: ${data.id} by admin ${req.userId}`);

    res.status(201).json({
      success: true,
      message: 'Campaign created successfully',
      data
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/admin/users
 * List users with filters
 */
router.get('/users', async (req, res, next) => {
  try {
    const {
      search,
      min_coins,
      limit = 50,
      offset = 0,
      sort = 'created_at',
      order = 'desc'
    } = req.query;

    let query = supabase
      .from('users')
      .select('id, email, name, taj_coins, created_at, updated_at', { count: 'exact' });

    if (search) {
      query = query.or(`name.ilike.%${search}%,email.ilike.%${search}%`);
    }

    if (min_coins) {
      query = query.gte('taj_coins', parseInt(min_coins));
    }

    query = query
      .order(sort, { ascending: order === 'asc' })
      .range(offset, offset + limit - 1);

    const { data, error, count } = await query;

    if (error) {
      logger.error('Error fetching users:', error);
      throw new AppError('Failed to fetch users', 500, 'DB_ERROR');
    }

    res.json({
      success: true,
      data: {
        users: data || [],
        count,
        limit: parseInt(limit),
        offset: parseInt(offset)
      }
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
