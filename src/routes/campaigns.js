/**
 * Campaigns Routes
 * 
 * Endpoints for cleanup campaigns and events:
 * - GET /api/campaigns - List active campaigns
 * - GET /api/campaigns/:id - Get campaign details
 * - POST /api/campaigns/:id/rsvp - RSVP to a campaign
 */

const express = require('express');
const router = express.Router();
const { authenticate, optionalAuth } = require('../middleware/auth');
const { supabase } = require('../services/supabase');
const { AppError } = require('../middleware/errorHandler');
const logger = require('../utils/logger');

/**
 * GET /api/campaigns
 * List campaigns
 */
router.get('/', optionalAuth, async (req, res, next) => {
  try {
    const {
      status = 'active',
      type,
      limit = 20,
      offset = 0
    } = req.query;

    let query = supabase
      .from('campaigns')
      .select(`
        *,
        rsvps:campaign_rsvps(count)
      `, { count: 'exact' });

    if (status === 'active') {
      query = query.gte('event_date', new Date().toISOString());
    } else if (status === 'past') {
      query = query.lt('event_date', new Date().toISOString());
    }

    if (type) {
      query = query.eq('type', type);
    }

    query = query
      .order('event_date', { ascending: status === 'active' })
      .range(offset, offset + limit - 1);

    const { data, error, count } = await query;

    if (error) {
      logger.error('Error fetching campaigns:', error);
      throw new AppError('Failed to fetch campaigns', 500, 'DB_ERROR');
    }

    res.json({
      success: true,
      data: {
        campaigns: data || [],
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
 * GET /api/campaigns/:id
 * Get campaign details
 */
router.get('/:id', optionalAuth, async (req, res, next) => {
  try {
    const { id } = req.params;

    const { data, error } = await supabase
      .from('campaigns')
      .select(`
        *,
        rsvps:campaign_rsvps(
          user:users(id, name),
          created_at
        )
      `)
      .eq('id', id)
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        throw new AppError('Campaign not found', 404, 'NOT_FOUND');
      }
      throw error;
    }

    // Check if current user has RSVPed
    let userRsvp = false;
    if (req.userId) {
      const { data: rsvpData } = await supabase
        .from('campaign_rsvps')
        .select('id')
        .eq('campaign_id', id)
        .eq('user_id', req.userId)
        .single();
      
      userRsvp = !!rsvpData;
    }

    res.json({
      success: true,
      data: {
        ...data,
        user_rsvped: userRsvp
      }
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/campaigns/:id/rsvp
 * RSVP to a campaign
 */
router.post('/:id/rsvp', authenticate, async (req, res, next) => {
  try {
    const { id } = req.params;

    // Check if campaign exists and is active
    const { data: campaign, error: campaignError } = await supabase
      .from('campaigns')
      .select('*')
      .eq('id', id)
      .single();

    if (campaignError || !campaign) {
      throw new AppError('Campaign not found', 404, 'NOT_FOUND');
    }

    if (new Date(campaign.event_date) < new Date()) {
      throw new AppError('Campaign has already ended', 400, 'CAMPAIGN_ENDED');
    }

    // Check if user already RSVPed
    const { data: existing } = await supabase
      .from('campaign_rsvps')
      .select('id')
      .eq('campaign_id', id)
      .eq('user_id', req.userId)
      .single();

    if (existing) {
      // Cancel RSVP (toggle)
      await supabase
        .from('campaign_rsvps')
        .delete()
        .eq('id', existing.id);

      return res.json({
        success: true,
        message: 'RSVP cancelled',
        rsvped: false
      });
    }

    // Create RSVP
    const { error: rsvpError } = await supabase
      .from('campaign_rsvps')
      .insert({
        campaign_id: id,
        user_id: req.userId,
        created_at: new Date().toISOString()
      });

    if (rsvpError) {
      logger.error('Error creating RSVP:', rsvpError);
      throw new AppError('Failed to RSVP', 500, 'DB_ERROR');
    }

    // Log activity
    await supabase.from('activity_logs').insert({
      user_id: req.userId,
      action: 'campaign_rsvp',
      metadata: { campaign_id: id, campaign_name: campaign.name }
    });

    logger.info(`User ${req.userId} RSVPed to campaign ${id}`);

    res.json({
      success: true,
      message: 'RSVP confirmed! See you at the event.',
      rsvped: true
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
