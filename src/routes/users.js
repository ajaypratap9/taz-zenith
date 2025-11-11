/**
 * Users Routes
 * 
 * Endpoints for user profile management:
 * - GET /api/users/profile - Get current user profile
 * - PATCH /api/users/profile - Update user profile
 * - GET /api/users/activity - Get user activity log
 * - DELETE /api/users/account - Delete user account
 */

const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/auth');
const { supabase } = require('../services/supabase');
const { AppError } = require('../middleware/errorHandler');
const logger = require('../utils/logger');

/**
 * GET /api/users/profile
 * Get current user's profile
 */
router.get('/profile', authenticate, async (req, res, next) => {
  try {
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .eq('id', req.userId)
      .single();

    if (error) {
      logger.error('Error fetching user profile:', error);
      throw new AppError('Failed to fetch profile', 500, 'DB_ERROR');
    }

    // Get badges/achievements
    const { data: badges } = await supabase
      .from('user_badges')
      .select('badge:badges(*), earned_at')
      .eq('user_id', req.userId)
      .order('earned_at', { ascending: false });

    res.json({
      success: true,
      data: {
        ...data,
        badges: badges || []
      }
    });
  } catch (error) {
    next(error);
  }
});

/**
 * PATCH /api/users/profile
 * Update user profile
 */
router.patch('/profile', authenticate, async (req, res, next) => {
  try {
    const { name, preferences, avatar_url } = req.body;

    const updates = { updated_at: new Date().toISOString() };
    
    if (name !== undefined) updates.name = name;
    if (preferences !== undefined) updates.preferences = preferences;
    if (avatar_url !== undefined) updates.avatar_url = avatar_url;

    const { data, error } = await supabase
      .from('users')
      .update(updates)
      .eq('id', req.userId)
      .select()
      .single();

    if (error) {
      logger.error('Error updating profile:', error);
      throw new AppError('Failed to update profile', 500, 'DB_ERROR');
    }

    res.json({
      success: true,
      message: 'Profile updated successfully',
      data
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/users/activity
 * Get user's activity log
 */
router.get('/activity', authenticate, async (req, res, next) => {
  try {
    const { limit = 50, offset = 0, action } = req.query;

    let query = supabase
      .from('activity_logs')
      .select('*', { count: 'exact' })
      .eq('user_id', req.userId);

    if (action) {
      query = query.eq('action', action);
    }

    query = query
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);

    const { data, error, count } = await query;

    if (error) {
      logger.error('Error fetching activity:', error);
      throw new AppError('Failed to fetch activity', 500, 'DB_ERROR');
    }

    res.json({
      success: true,
      data: {
        activities: data || [],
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
 * DELETE /api/users/account
 * Delete user account (requires confirmation)
 */
router.delete('/account', authenticate, async (req, res, next) => {
  try {
    const { confirm } = req.body;

    if (confirm !== 'DELETE') {
      throw new AppError(
        'Account deletion requires confirmation. Send { "confirm": "DELETE" }',
        400,
        'CONFIRMATION_REQUIRED'
      );
    }

    // Delete user data (cascading deletes handled by DB)
    const { error: deleteError } = await supabase
      .from('users')
      .delete()
      .eq('id', req.userId);

    if (deleteError) {
      logger.error('Error deleting account:', deleteError);
      throw new AppError('Failed to delete account', 500, 'DB_ERROR');
    }

    // Delete auth user
    const { error: authError } = await supabase.auth.admin.deleteUser(req.userId);

    if (authError) {
      logger.error('Error deleting auth user:', authError);
      // Continue even if auth delete fails
    }

    logger.info(`User account deleted: ${req.userId}`);

    res.json({
      success: true,
      message: 'Account deleted successfully'
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
