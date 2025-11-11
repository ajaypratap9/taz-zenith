/**
 * Taj Zenith Backend Server
 * 
 * Main entry point for the Express API server.
 * Handles all backend operations including:
 * - Monument and vendor data management
 * - Report submission and verification
 * - AI guide integration (Gemini)
 * - Weather data proxy
 * - Taj Coin rewards system
 * - Admin moderation
 * 
 * All Gemini API calls are server-side only for security.
 */

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const morgan = require('morgan');

const logger = require('./src/utils/logger');
const { errorHandler } = require('./src/middleware/errorHandler');
const rateLimiter = require('./src/middleware/rateLimiter');

// Import routes
const monumentsRoutes = require('./src/routes/monuments');
const vendorsRoutes = require('./src/routes/vendors');
const reportsRoutes = require('./src/routes/reports');
const aiRoutes = require('./src/routes/ai');
const weatherRoutes = require('./src/routes/weather');
const rewardsRoutes = require('./src/routes/rewards');
const itinerariesRoutes = require('./src/routes/itineraries');
const campaignsRoutes = require('./src/routes/campaigns');
const crowdRoutes = require('./src/routes/crowd');
const adminRoutes = require('./src/routes/admin');
const usersRoutes = require('./src/routes/users');

const app = express();
const PORT = process.env.PORT || 5000;

// ================================
// Middleware
// ================================

// Security headers
app.use(helmet());

// CORS configuration
const corsOptions = {
  origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : '*',
  credentials: true,
  optionsSuccessStatus: 200
};
app.use(cors(corsOptions));

// Body parsing
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Compression
app.use(compression());

// Logging
if (process.env.NODE_ENV === 'development') {
  app.use(morgan('dev'));
} else {
  app.use(morgan('combined', { stream: logger.stream }));
}

// Rate limiting
if (process.env.ENABLE_RATE_LIMIT === 'true') {
  app.use('/api/', rateLimiter);
}

// ================================
// Health Check
// ================================

app.get('/health', (req, res) => {
  res.json({
    success: true,
    message: 'Taj Zenith API is running',
    timestamp: new Date().toISOString(),
    version: process.env.API_VERSION || 'v1'
  });
});

app.get('/', (req, res) => {
  res.json({
    success: true,
    message: 'Welcome to Taj Zenith API',
    version: process.env.API_VERSION || 'v1',
    docs: '/api/docs'
  });
});

// ================================
// API Routes
// ================================

const API_PREFIX = '/api';

app.use(`${API_PREFIX}/monuments`, monumentsRoutes);
app.use(`${API_PREFIX}/vendors`, vendorsRoutes);
app.use(`${API_PREFIX}/reports`, reportsRoutes);
app.use(`${API_PREFIX}/ai`, aiRoutes);
app.use(`${API_PREFIX}/weather`, weatherRoutes);
app.use(`${API_PREFIX}/rewards`, rewardsRoutes);
app.use(`${API_PREFIX}/itineraries`, itinerariesRoutes);
app.use(`${API_PREFIX}/campaigns`, campaignsRoutes);
app.use(`${API_PREFIX}/crowd`, crowdRoutes);
app.use(`${API_PREFIX}/admin`, adminRoutes);
app.use(`${API_PREFIX}/users`, usersRoutes);

// ================================
// 404 Handler
// ================================

app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: {
      code: 'NOT_FOUND',
      message: 'The requested endpoint does not exist'
    }
  });
});

// ================================
// Error Handler
// ================================

app.use(errorHandler);

// ================================
// Start Server
// ================================

app.listen(PORT, () => {
  logger.info(`🕌 Taj Zenith API server running on port ${PORT}`);
  logger.info(`📍 Environment: ${process.env.NODE_ENV || 'development'}`);
  logger.info(`🔗 Health check: http://localhost:${PORT}/health`);
});

// Graceful shutdown
process.on('SIGTERM', () => {
  logger.info('SIGTERM signal received: closing HTTP server');
  process.exit(0);
});

process.on('SIGINT', () => {
  logger.info('SIGINT signal received: closing HTTP server');
  process.exit(0);
});

module.exports = app;
