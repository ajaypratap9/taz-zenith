/**
 * Rewards Routes
 * 
 * Taj Coin reward system endpoints:
 * - GET /api/rewards/catalog - Get available rewards
 * - POST /api/rewards/redeem - Redeem a reward
 * - GET /api/rewards/history - Get user's reward history
 * - GET /api/rewards/balance - Get user's Taj Coin balance
 */

const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/auth');
const { supabase, updateUserCoins } = require('../services/supabase');
const { AppError } = require('../middleware/errorHandler');
const logger = require('../utils/logger');

/**
 * GET /api/rewards/catalog
 * Get available rewards for redemption
 */
router.get('/catalog', authenticate, async (req, res, next) => {
  try {
    const { category, min_points, max_points } = req.query;

    let query = supabase
      .from('reward_catalog')
      .select('*')
      .eq('is_active', true)
      .order('points_required', { ascending: true });

    if (category) {
      query = query.eq('category', category);
    }

    if (min_points) {
      query = query.gte('points_required', parseInt(min_points));
    }

    if (max_points) {
      query = query.lte('points_required', parseInt(max_points));
    }

    const { data, error } = await query;

    if (error) {
      logger.error('Error fetching reward catalog:', error);
      throw new AppError('Failed to fetch rewards', 500, 'DB_ERROR');
    }

    // Get user's current balance
    const { data: user } = await supabase
      .from('users')
      .select('taj_coins')
      .eq('id', req.userId)
      .single();

    res.json({
      success: true,
      data: {
        rewards: data || [],
        user_balance: user?.taj_coins || 0
      }
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/rewards/redeem
 * Redeem a reward using Taj Coins
 */
router.post('/redeem', authenticate, async (req, res, next) => {
  try {
    const { reward_id } = req.body;

    if (!reward_id) {
      throw new AppError('Reward ID is required', 400, 'MISSING_REWARD_ID');
    }

    // Get reward details
    const { data: reward, error: rewardError } = await supabase
      .from('reward_catalog')
      .select('*')
      .eq('id', reward_id)
      .eq('is_active', true)
      .single();

    if (rewardError || !reward) {
      throw new AppError('Reward not found or inactive', 404, 'REWARD_NOT_FOUND');
    }

    // Get user's balance
    const { data: user } = await supabase
      .from('users')
      .select('taj_coins')
      .eq('id', req.userId)
      .single();

    const currentBalance = user?.taj_coins || 0;

    // Check if user has enough coins
    if (currentBalance < reward.points_required) {
      throw new AppError(
        `Insufficient Taj Coins. Required: ${reward.points_required}, Available: ${currentBalance}`,
        400,
        'INSUFFICIENT_COINS'
      );
    }

    // Check stock if applicable
    if (reward.stock_limit !== null && reward.stock_remaining <= 0) {
      throw new AppError('Reward out of stock', 400, 'OUT_OF_STOCK');
    }

    // Deduct coins
    await updateUserCoins(req.userId, reward.points_required, 'subtract');

    // Generate redemption code
    const redemptionCode = `TAJ-${Date.now()}-${Math.random().toString(36).substring(7).toUpperCase()}`;

    // Create redemption record
    const { data: redemption, error: redemptionError } = await supabase
      .from('reward_redemptions')
      .insert({
        user_id: req.userId,
        reward_id,
        points_spent: reward.points_required,
        redemption_code: redemptionCode,
        status: 'pending',
        created_at: new Date().toISOString()
      })
      .select()
      .single();

    if (redemptionError) {
      // Rollback coins
      await updateUserCoins(req.userId, reward.points_required, 'add');
      throw new AppError('Failed to redeem reward', 500, 'REDEMPTION_FAILED');
    }

    // Update stock
    if (reward.stock_limit !== null) {
      await supabase
        .from('reward_catalog')
        .update({ stock_remaining: reward.stock_remaining - 1 })
        .eq('id', reward_id);
    }

    // Log activity
    await supabase.from('activity_logs').insert({
      user_id: req.userId,
      action: 'redeem_reward',
      metadata: { 
        reward_id, 
        reward_name: reward.name,
        points_spent: reward.points_required,
        redemption_code: redemptionCode
      }
    });

    logger.info(`User ${req.userId} redeemed reward ${reward_id}`);

    res.json({
      success: true,
      message: 'Reward redeemed successfully!',
      data: {
        redemption_code: redemptionCode,
        reward: {
          name: reward.name,
          description: reward.description,
          points_spent: reward.points_required
        },
        new_balance: currentBalance - reward.points_required
      }
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/rewards/history
 * Get user's reward redemption history
 */
router.get('/history', authenticate, async (req, res, next) => {
  try {
    const { limit = 20, offset = 0 } = req.query;

    const { data, error } = await supabase
      .from('reward_redemptions')
      .select(`
        *,
        reward:reward_catalog(name, description, category)
      `)
      .eq('user_id', req.userId)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);

    if (error) {
      logger.error('Error fetching reward history:', error);
      throw new AppError('Failed to fetch history', 500, 'DB_ERROR');
    }

    res.json({
      success: true,
      data: {
        redemptions: data || [],
        count: data?.length || 0
      }
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/rewards/balance
 * Get user's Taj Coin balance and earning breakdown
 */
router.get('/balance', authenticate, async (req, res, next) => {
  try {
    // Get current balance
    const { data: user } = await supabase
      .from('users')
      .select('taj_coins, created_at')
      .eq('id', req.userId)
      .single();

    // Get earning history
    const { data: earnings } = await supabase
      .from('taj_coin_transactions')
      .select('*')
      .eq('user_id', req.userId)
      .eq('type', 'earn')
      .order('created_at', { ascending: false })
      .limit(10);

    // Calculate breakdown by source
    const breakdown = {
      reports_verified: 0,
      campaigns: 0,
      referrals: 0,
      reviews: 0,
      other: 0
    };

    earnings?.forEach(t => {
      const source = t.source || 'other';
      breakdown[source] = (breakdown[source] || 0) + t.amount;
    });

    res.json({
      success: true,
      data: {
        balance: user?.taj_coins || 0,
        breakdown,
        recent_earnings: earnings || [],
        member_since: user?.created_at
      }
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
