/**
 * Weather Routes
 * 
 * Proxy for weather data:
 * - GET /api/weather - Get current weather for coordinates
 * - GET /api/weather/forecast - Get weather forecast
 */

const express = require('express');
const router = express.Router();
const { AppError } = require('../middleware/errorHandler');
const weatherService = require('../services/weather');
const logger = require('../utils/logger');

/**
 * GET /api/weather
 * Get current weather for coordinates
 */
router.get('/', async (req, res, next) => {
  try {
    const { lat, lon } = req.query;

    if (!lat || !lon) {
      throw new AppError('Latitude and longitude are required', 400, 'MISSING_COORDS');
    }

    const latitude = parseFloat(lat);
    const longitude = parseFloat(lon);

    if (isNaN(latitude) || isNaN(longitude)) {
      throw new AppError('Invalid coordinates', 400, 'INVALID_COORDS');
    }

    logger.info(`Weather request for ${latitude},${longitude}`);

    const weather = await weatherService.getCurrentWeather(latitude, longitude);
    const conditions = weatherService.getVisitingConditions(weather);

    res.json({
      success: true,
      data: {
        current: weather,
        visiting_conditions: conditions,
        icon_url: weatherService.getWeatherIconUrl(weather.icon)
      }
    });
  } catch (error) {
    logger.error('Weather error:', error);
    next(error);
  }
});

/**
 * GET /api/weather/forecast
 * Get weather forecast
 */
router.get('/forecast', async (req, res, next) => {
  try {
    const { lat, lon, days = 3 } = req.query;

    if (!lat || !lon) {
      throw new AppError('Latitude and longitude are required', 400, 'MISSING_COORDS');
    }

    const latitude = parseFloat(lat);
    const longitude = parseFloat(lon);
    const forecastDays = Math.min(parseInt(days), 5); // Max 5 days

    if (isNaN(latitude) || isNaN(longitude)) {
      throw new AppError('Invalid coordinates', 400, 'INVALID_COORDS');
    }

    const forecast = await weatherService.getWeatherForecast(latitude, longitude, forecastDays);

    // Enhance with icon URLs
    const enhancedForecast = forecast.forecast.map(item => ({
      ...item,
      icon_url: weatherService.getWeatherIconUrl(item.icon)
    }));

    res.json({
      success: true,
      data: {
        ...forecast,
        forecast: enhancedForecast
      }
    });
  } catch (error) {
    logger.error('Forecast error:', error);
    next(error);
  }
});

module.exports = router;
