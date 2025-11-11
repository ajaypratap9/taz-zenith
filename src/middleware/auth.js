/**
 * Authentication Middleware
 * 
 * Verifies Supabase JWT tokens and extracts user information.
 * Protects routes that require authentication.
 */

const { createClient } = require('@supabase/supabase-js');
const { AppError } = require('./errorHandler');
const logger = require('../utils/logger');

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

/**
 * Middleware to verify JWT token and attach user to request
 */
const authenticate = async (req, res, next) => {
  try {
    // Get token from Authorization header
    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError('No token provided', 401, 'NO_TOKEN');
    }

    const token = authHeader.split(' ')[1];

    // Verify token with Supabase
    const { data: { user }, error } = await supabase.auth.getUser(token);

    if (error || !user) {
      throw new AppError('Invalid or expired token', 401, 'INVALID_TOKEN');
    }

    // Attach user to request
    req.user = user;
    req.userId = user.id;

    next();
  } catch (error) {
    if (error.isOperational) {
      next(error);
    } else {
      logger.error('Auth middleware error:', error);
      next(new AppError('Authentication failed', 401, 'AUTH_FAILED'));
    }
  }
};

/**
 * Middleware to check if user is admin
 */
const requireAdmin = async (req, res, next) => {
  try {
    if (!req.user) {
      throw new AppError('Authentication required', 401, 'AUTH_REQUIRED');
    }

    // Check if user email is in admin list
    const adminEmails = process.env.ADMIN_EMAILS 
      ? process.env.ADMIN_EMAILS.split(',').map(e => e.trim()) 
      : [];

    // Also check admin_users table
    const { data: adminUser, error } = await supabase
      .from('admin_users')
      .select('id, role')
      .eq('user_id', req.userId)
      .eq('is_active', true)
      .single();

    const isAdmin = adminEmails.includes(req.user.email) || adminUser;

    if (!isAdmin) {
      throw new AppError('Admin access required', 403, 'FORBIDDEN');
    }

    req.adminRole = adminUser?.role || 'admin';
    next();
  } catch (error) {
    if (error.isOperational) {
      next(error);
    } else {
      logger.error('Admin check error:', error);
      next(new AppError('Authorization failed', 403, 'AUTH_FAILED'));
    }
  }
};

/**
 * Optional auth - doesn't fail if no token, but attaches user if present
 */
const optionalAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.split(' ')[1];
      const { data: { user } } = await supabase.auth.getUser(token);
      
      if (user) {
        req.user = user;
        req.userId = user.id;
      }
    }
    
    next();
  } catch (error) {
    // Don't fail, just continue without user
    next();
  }
};

module.exports = {
  authenticate,
  requireAdmin,
  optionalAuth
};
