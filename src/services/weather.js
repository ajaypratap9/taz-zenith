/**
 * Weather Service
 * 
 * Proxy for OpenWeatherMap API.
 * Provides current weather and forecast data for Agra.
 */

const axios = require('axios');
const logger = require('../utils/logger');

if (!process.env.OPENWEATHER_API_KEY) {
  logger.warn('OPENWEATHER_API_KEY not set - weather features will be disabled');
}

const API_KEY = process.env.OPENWEATHER_API_KEY;
const BASE_URL = process.env.WEATHER_API_URL || 'https://api.openweathermap.org/data/2.5';

// Cache weather data to reduce API calls
const weatherCache = new Map();
const CACHE_DURATION = 10 * 60 * 1000; // 10 minutes

/**
 * Get current weather for coordinates
 */
const getCurrentWeather = async (lat, lng) => {
  if (!API_KEY) {
    return getMockWeather(lat, lng);
  }

  const cacheKey = `current_${lat}_${lng}`;
  const cached = weatherCache.get(cacheKey);

  if (cached && Date.now() - cached.timestamp < CACHE_DURATION) {
    logger.info('Returning cached weather data');
    return cached.data;
  }

  try {
    logger.info(`Fetching weather for ${lat},${lng}`);

    const response = await axios.get(`${BASE_URL}/weather`, {
      params: {
        lat,
        lon: lng,
        appid: API_KEY,
        units: 'metric' // Celsius
      }
    });

    const data = {
      temperature: Math.round(response.data.main.temp),
      feels_like: Math.round(response.data.main.feels_like),
      humidity: response.data.main.humidity,
      description: response.data.weather[0].description,
      icon: response.data.weather[0].icon,
      wind_speed: response.data.wind.speed,
      visibility: response.data.visibility,
      timestamp: Date.now()
    };

    // Cache the result
    weatherCache.set(cacheKey, { data, timestamp: Date.now() });

    return data;
  } catch (error) {
    logger.error('Error fetching weather:', error.message);
    
    // Return cached data if available, even if expired
    if (cached) {
      logger.warn('Returning expired cached weather data');
      return cached.data;
    }

    // Return mock data as fallback
    return getMockWeather(lat, lng);
  }
};

/**
 * Get weather forecast (5 day / 3 hour)
 */
const getWeatherForecast = async (lat, lng, days = 3) => {
  if (!API_KEY) {
    return getMockForecast(lat, lng, days);
  }

  const cacheKey = `forecast_${lat}_${lng}_${days}`;
  const cached = weatherCache.get(cacheKey);

  if (cached && Date.now() - cached.timestamp < CACHE_DURATION) {
    return cached.data;
  }

  try {
    const response = await axios.get(`${BASE_URL}/forecast`, {
      params: {
        lat,
        lon: lng,
        appid: API_KEY,
        units: 'metric',
        cnt: days * 8 // 8 data points per day (3-hour intervals)
      }
    });

    const forecast = response.data.list.map(item => ({
      timestamp: item.dt * 1000,
      temperature: Math.round(item.main.temp),
      description: item.weather[0].description,
      icon: item.weather[0].icon,
      humidity: item.main.humidity,
      wind_speed: item.wind.speed,
      pop: Math.round(item.pop * 100) // Probability of precipitation
    }));

    const data = {
      forecast,
      city: response.data.city.name
    };

    weatherCache.set(cacheKey, { data, timestamp: Date.now() });

    return data;
  } catch (error) {
    logger.error('Error fetching forecast:', error.message);
    
    if (cached) {
      return cached.data;
    }

    return getMockForecast(lat, lng, days);
  }
};

/**
 * Get weather icon URL
 */
const getWeatherIconUrl = (iconCode) => {
  return `https://openweathermap.org/img/wn/${iconCode}@2x.png`;
};

/**
 * Get weather conditions suitable for visiting
 */
const getVisitingConditions = (weatherData) => {
  const temp = weatherData.temperature;
  const desc = weatherData.description.toLowerCase();

  let suitability = 'good';
  let advice = 'Great weather for visiting monuments!';

  if (temp > 40) {
    suitability = 'poor';
    advice = 'Very hot! Visit early morning or late evening. Stay hydrated.';
  } else if (temp > 35) {
    suitability = 'fair';
    advice = 'Hot weather. Carry water and wear sun protection.';
  } else if (temp < 10) {
    suitability = 'fair';
    advice = 'Cool weather. Bring warm clothing for evening visits.';
  } else if (desc.includes('rain') || desc.includes('storm')) {
    suitability = 'poor';
    advice = 'Rainy weather. Indoor attractions recommended.';
  } else if (desc.includes('fog') || desc.includes('haze')) {
    suitability = 'fair';
    advice = 'Visibility may be reduced. Photography might be affected.';
  }

  return {
    suitability,
    advice,
    best_time: getBestVisitTime(temp, desc)
  };
};

/**
 * Determine best visit time based on weather
 */
const getBestVisitTime = (temp, description) => {
  if (temp > 35) {
    return 'sunrise (6:00 AM - 9:00 AM)';
  } else if (temp > 30) {
    return 'early morning or late afternoon';
  } else if (description.includes('rain')) {
    return 'wait for weather to clear';
  } else {
    return 'anytime during opening hours';
  }
};

/**
 * Mock weather data (fallback)
 */
const getMockWeather = (lat, lng) => {
  logger.warn('Using mock weather data');
  
  return {
    temperature: 28,
    feels_like: 30,
    humidity: 45,
    description: 'partly cloudy',
    icon: '02d',
    wind_speed: 3.5,
    visibility: 10000,
    timestamp: Date.now(),
    _mock: true
  };
};

/**
 * Mock forecast data (fallback)
 */
const getMockForecast = (lat, lng, days) => {
  const forecast = [];
  const now = Date.now();

  for (let i = 0; i < days * 8; i++) {
    forecast.push({
      timestamp: now + (i * 3 * 60 * 60 * 1000),
      temperature: 25 + Math.random() * 10,
      description: 'partly cloudy',
      icon: '02d',
      humidity: 40 + Math.random() * 30,
      wind_speed: 2 + Math.random() * 3,
      pop: Math.random() * 20
    });
  }

  return {
    forecast,
    city: 'Agra',
    _mock: true
  };
};

module.exports = {
  getCurrentWeather,
  getWeatherForecast,
  getWeatherIconUrl,
  getVisitingConditions
};
