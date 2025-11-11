/**
 * RapidAPI Google Places Service
 * 
 * Integration with Google Places via RapidAPI
 */

const axios = require('axios');
const logger = require('../utils/logger');

const RAPIDAPI_KEY = process.env.RAPIDAPI_KEY;
const RAPIDAPI_HOST = process.env.RAPIDAPI_HOST || 'google-map-places-new-v2.p.rapidapi.com';

// Agra coordinates and bounds
const AGRA_CENTER = { latitude: 27.1751, longitude: 78.0421 };
const AGRA_RADIUS = 20000; // 20km radius

/**
 * Search for places using RapidAPI Google Places
 */
const searchPlaces = async (input, latitude = AGRA_CENTER.latitude, longitude = AGRA_CENTER.longitude, radius = 10000) => {
  if (!RAPIDAPI_KEY) {
    logger.warn('RapidAPI key not configured');
    return [];
  }

  try {
    const options = {
      method: 'POST',
      url: 'https://google-map-places-new-v2.p.rapidapi.com/v1/places:autocomplete',
      headers: {
        'x-rapidapi-key': RAPIDAPI_KEY,
        'x-rapidapi-host': RAPIDAPI_HOST,
        'Content-Type': 'application/json',
        'X-Goog-FieldMask': '*'
      },
      data: {
        input: input,
        locationBias: {
          circle: {
            center: {
              latitude: latitude,
              longitude: longitude
            },
            radius: radius
          }
        },
        includedPrimaryTypes: [],
        includedRegionCodes: ['IN'],
        languageCode: 'en',
        regionCode: 'IN',
        origin: {
          latitude: latitude,
          longitude: longitude
        },
        inputOffset: 0,
        includeQueryPredictions: true,
        sessionToken: Date.now().toString()
      }
    };

    const response = await axios.request(options);
    logger.info(`RapidAPI Places search: ${input} - Found ${response.data?.suggestions?.length || 0} results`);
    
    return response.data?.suggestions || [];
  } catch (error) {
    logger.error('RapidAPI Places search error:', error.message);
    return [];
  }
};

/**
 * Search for nearby vendors in Agra
 */
const searchNearbyVendors = async (type = 'restaurant', latitude = AGRA_CENTER.latitude, longitude = AGRA_CENTER.longitude) => {
  try {
    const results = await searchPlaces(type, latitude, longitude, 15000);
    
    return results.map(place => {
      const placePrediction = place.placePrediction || {};
      return {
        place_id: placePrediction.placeId || `rapid_${Date.now()}_${Math.random()}`,
        name: placePrediction.text?.text || placePrediction.structuredFormat?.mainText?.text || 'Unknown',
        description: placePrediction.structuredFormat?.secondaryText?.text || '',
        types: placePrediction.types || [type],
        location: {
          // Note: Autocomplete doesn't return exact coordinates
          // Would need to call Place Details API for exact location
          lat: latitude,
          lng: longitude
        }
      };
    });
  } catch (error) {
    logger.error('Error searching nearby vendors:', error);
    return [];
  }
};

/**
 * Get popular Agra vendors with coordinates
 */
const getAgraVendors = () => {
  return [
    {
      place_id: 'agra_pind_balluchi',
      name: 'Pind Balluchi Restaurant',
      description: 'Fatehabad Road, Agra',
      types: ['restaurant', 'food'],
      rating: 4.2,
      user_ratings_total: 1250,
      location: { lat: 27.1766, lng: 78.0463 },
      price_level: 2,
      opening_hours: { open_now: true }
    },
    {
      place_id: 'agra_dasaprakash',
      name: 'Dasaprakash Restaurant',
      description: 'Meher Theatre Complex, Gwalior Road',
      types: ['restaurant', 'vegetarian'],
      rating: 4.0,
      user_ratings_total: 980,
      location: { lat: 27.1835, lng: 78.0082 },
      price_level: 2,
      opening_hours: { open_now: true }
    },
    {
      place_id: 'agra_taj_cafe',
      name: 'Taj Café',
      description: 'Near East Gate, Taj Mahal',
      types: ['cafe', 'bakery'],
      rating: 4.3,
      user_ratings_total: 450,
      location: { lat: 27.1752, lng: 78.0432 },
      price_level: 1,
      opening_hours: { open_now: true }
    },
    {
      place_id: 'agra_shilpgram',
      name: 'Shilpgram Handicrafts',
      description: 'Taj East Gate Road',
      types: ['shopping_mall', 'store'],
      rating: 4.1,
      user_ratings_total: 320,
      location: { lat: 27.1748, lng: 78.0428 },
      price_level: 2,
      opening_hours: { open_now: true }
    },
    {
      place_id: 'agra_sadar_bazaar',
      name: 'Sadar Bazaar',
      description: 'Sadar Bazar, Agra',
      types: ['shopping_mall', 'market'],
      rating: 3.9,
      user_ratings_total: 2100,
      location: { lat: 27.1833, lng: 78.0143 },
      price_level: 1,
      opening_hours: { open_now: true }
    },
    {
      place_id: 'agra_joney_place',
      name: 'Joney\'s Place',
      description: 'Taj Ganj, Near South Gate',
      types: ['restaurant', 'cafe'],
      rating: 4.5,
      user_ratings_total: 780,
      location: { lat: 27.1730, lng: 78.0412 },
      price_level: 2,
      opening_hours: { open_now: true }
    },
    {
      place_id: 'agra_mama_chicken',
      name: 'Mama Chicken Restaurant',
      description: 'Taj Ganj Area',
      types: ['restaurant', 'food'],
      rating: 4.1,
      user_ratings_total: 890,
      location: { lat: 27.1741, lng: 78.0419 },
      price_level: 2,
      opening_hours: { open_now: true }
    },
    {
      place_id: 'agra_oberoi',
      name: 'Oberoi Amarvilas',
      description: 'Taj East Gate Road',
      types: ['hotel', 'lodging'],
      rating: 4.8,
      user_ratings_total: 1500,
      location: { lat: 27.1745, lng: 78.0426 },
      price_level: 4,
      opening_hours: { open_now: true }
    },
    {
      place_id: 'agra_pinch_of_spice',
      name: 'Pinch of Spice',
      description: 'Fatehabad Road',
      types: ['restaurant', 'food'],
      rating: 4.3,
      user_ratings_total: 1120,
      location: { lat: 27.1798, lng: 78.0445 },
      price_level: 2,
      opening_hours: { open_now: true }
    },
    {
      place_id: 'agra_taj_plaza',
      name: 'Taj Plaza',
      description: 'Shopping Complex, Fatehabad Road',
      types: ['shopping_mall', 'store'],
      rating: 4.0,
      user_ratings_total: 560,
      location: { lat: 27.1780, lng: 78.0450 },
      price_level: 2,
      opening_hours: { open_now: true }
    }
  ];
};

module.exports = {
  searchPlaces,
  searchNearbyVendors,
  getAgraVendors,
  AGRA_CENTER,
  AGRA_RADIUS
};
