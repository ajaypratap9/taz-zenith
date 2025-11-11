/**
 * Supabase Client Service
 * 
 * Centralized Supabase client for database operations.
 * Uses service role key for server-side operations.
 */

const { createClient } = require('@supabase/supabase-js');
const logger = require('../utils/logger');

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
  logger.error('Missing Supabase credentials in environment variables');
  throw new Error('Supabase configuration missing');
}

// Create Supabase client with service role key (bypasses RLS)
const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  }
);

// Create client with anon key (respects RLS) for user-level operations
// Only create if anon key is provided
const supabaseAnon = process.env.SUPABASE_ANON_KEY ? createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_ANON_KEY
) : null;

/**
 * Execute query with error handling
 */
const executeQuery = async (queryFn) => {
  try {
    const result = await queryFn();
    
    if (result.error) {
      logger.error('Supabase query error:', result.error);
      throw result.error;
    }
    
    return result.data;
  } catch (error) {
    logger.error('Database operation failed:', error);
    throw error;
  }
};

/**
 * Get user profile
 */
const getUserProfile = async (userId) => {
  return executeQuery(() =>
    supabase
      .from('users')
      .select('*')
      .eq('id', userId)
      .single()
  );
};

/**
 * Update user Taj Coins
 */
const updateUserCoins = async (userId, amount, operation = 'add') => {
  const { data: user } = await supabase
    .from('users')
    .select('taj_coins')
    .eq('id', userId)
    .single();

  const newAmount = operation === 'add' 
    ? (user.taj_coins || 0) + amount
    : (user.taj_coins || 0) - amount;

  return executeQuery(() =>
    supabase
      .from('users')
      .update({ taj_coins: Math.max(0, newAmount) })
      .eq('id', userId)
      .select()
      .single()
  );
};

/**
 * Create activity log entry
 */
const logActivity = async (userId, action, metadata = {}) => {
  return executeQuery(() =>
    supabase
      .from('activity_logs')
      .insert({
        user_id: userId,
        action,
        metadata,
        created_at: new Date().toISOString()
      })
  );
};

module.exports = {
  supabase,
  supabaseAnon,
  executeQuery,
  getUserProfile,
  updateUserCoins,
  logActivity
};
