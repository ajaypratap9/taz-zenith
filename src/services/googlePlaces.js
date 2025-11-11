/**
 * Google Places API Service
 * 
 * Integration with Google Places API for vendor discovery:
 * - Search nearby vendors (restaurants, shops, artisans)
 * - Get place details
 * - Cache results in Supabase for faster access
 * 
 * SECURITY: Server-side API key only with IP restrictions
 */

const { Client } = require('@googlemaps/google-maps-services-js');
const { supabase } = require('./supabase');
const logger = require('../utils/logger');

if (!process.env.GOOGLE_MAPS_API_KEY) {
  logger.warn('GOOGLE_MAPS_API_KEY not set - vendor features will be limited');
}

const client = new Client({});
const apiKey = process.env.GOOGLE_MAPS_API_KEY;

/**
 * Vendor types to search for
 */
const VENDOR_TYPES = [
  'restaurant',
  'cafe',
  'store',
  'clothing_store',
  'jewelry_store',
  'art_gallery',
  'souvenir_shop',
  'handicraft',
  'shopping_mall'
];

/**
 * Generate mock vendor data for Agra (fallback when API is unavailable)
 */
const getMockVendorsForAgra = (lat, lng) => {
  // Famous places around Taj Mahal, Agra
  const mockVendors = [
    {
      place_id: 'mock_pind_balluchi',
      name: 'Pind Balluchi Restaurant',
      types: ['restaurant', 'food'],
      rating: 4.2,
      user_ratings_total: 1250,
      vicinity: 'Fatehabad Road, Agra',
      geometry: { location: { lat: 27.1766, lng: 78.0463 } },
      photos: [],
      opening_hours: { open_now: true },
      price_level: 2
    },
    {
      place_id: 'mock_dasaprakash',
      name: 'Dasaprakash Restaurant',
      types: ['restaurant', 'vegetarian'],
      rating: 4.0,
      user_ratings_total: 980,
      vicinity: 'Meher Theatre Complex, Gwalior Road',
      geometry: { location: { lat: 27.1835, lng: 78.0082 } },
      photos: [],
      opening_hours: { open_now: true },
      price_level: 2
    },
    {
      place_id: 'mock_taj_cafe',
      name: 'Taj Café',
      types: ['cafe', 'bakery'],
      rating: 4.3,
      user_ratings_total: 450,
      vicinity: 'Near East Gate, Taj Mahal',
      geometry: { location: { lat: 27.1752, lng: 78.0432 } },
      photos: [],
      opening_hours: { open_now: true },
      price_level: 1
    },
    {
      place_id: 'mock_shilpgram',
      name: 'Shilpgram Handicrafts',
      types: ['shopping_mall', 'store'],
      rating: 4.1,
      user_ratings_total: 320,
      vicinity: 'Taj East Gate Road',
      geometry: { location: { lat: 27.1748, lng: 78.0428 } },
      photos: [],
      opening_hours: { open_now: true },
      price_level: 2
    },
    {
      place_id: 'mock_sadar_bazaar',
      name: 'Sadar Bazaar',
      types: ['shopping_mall', 'market'],
      rating: 3.9,
      user_ratings_total: 2100,
      vicinity: 'Sadar Bazar, Agra',
      geometry: { location: { lat: 27.1833, lng: 78.0143 } },
      photos: [],
      opening_hours: { open_now: true },
      price_level: 1
    },
    {
      place_id: 'mock_joney_place',
      name: 'Joney\'s Place',
      types: ['restaurant', 'cafe'],
      rating: 4.5,
      user_ratings_total: 780,
      vicinity: 'Taj Ganj, Near South Gate',
      geometry: { location: { lat: 27.1730, lng: 78.0412 } },
      photos: [],
      opening_hours: { open_now: true },
      price_level: 2
    },
    {
      place_id: 'mock_mama_chicken',
      name: 'Mama Chicken Restaurant',
      types: ['restaurant', 'food'],
      rating: 4.1,
      user_ratings_total: 890,
      vicinity: 'Taj Ganj Area',
      geometry: { location: { lat: 27.1741, lng: 78.0419 } },
      photos: [],
      opening_hours: { open_now: true },
      price_level: 2
    },
    {
      place_id: 'mock_oberoi_amarvilas',
      name: 'Oberoi Amarvilas',
      types: ['hotel', 'lodging'],
      rating: 4.8,
      user_ratings_total: 1500,
      vicinity: 'Taj East Gate Road',
      geometry: { location: { lat: 27.1745, lng: 78.0426 } },
      photos: [],
      opening_hours: { open_now: true },
      price_level: 4
    }
  ];

  return mockVendors.map(place => ({
    place_id: place.place_id,
    name: place.name,
    types: place.types,
    rating: place.rating,
    user_ratings_total: place.user_ratings_total,
    vicinity: place.vicinity,
    geometry: place.geometry,
    photos: place.photos?.map(p => p.photo_reference) || [],
    opening_hours: place.opening_hours,
    price_level: place.price_level
  }));
};

/**
 * Search nearby places using Google Places API
 */
const searchNearbyVendors = async (lat, lng, radius = 5000, type = null) => {
  if (!apiKey) {
    logger.warn('Google Places API not configured - using mock data');
    return getMockVendorsForAgra(lat, lng);
  }

  try {
    logger.info(`Searching places near ${lat},${lng} radius ${radius}m`);

    const params = {
      location: { lat, lng },
      radius,
      key: apiKey
    };

    if (type) {
      params.type = type;
    }

    const response = await client.placesNearby({ params });

    if (response.data.status === 'REQUEST_DENIED' || response.data.status === 'OVER_QUERY_LIMIT') {
      logger.warn(`Google Places API error: ${response.data.status} - falling back to mock data`);
      return getMockVendorsForAgra(lat, lng);
    }

    if (response.data.status !== 'OK' && response.data.status !== 'ZERO_RESULTS') {
      logger.error('Places API error:', response.data);
      return getMockVendorsForAgra(lat, lng);
    }

    const places = response.data.results || [];
    
    logger.info(`Found ${places.length} places`);

    return places.map(place => ({
      place_id: place.place_id,
      name: place.name,
      types: place.types,
      rating: place.rating,
      user_ratings_total: place.user_ratings_total,
      vicinity: place.vicinity,
      geometry: place.geometry,
      photos: place.photos?.map(p => p.photo_reference) || [],
      opening_hours: place.opening_hours,
      price_level: place.price_level
    }));
  } catch (error) {
    logger.error('Error searching places:', error);
    logger.info('Falling back to mock vendor data');
    return getMockVendorsForAgra(lat, lng);
  }
};

/**
 * Get detailed information about a place
 */
const getPlaceDetails = async (placeId) => {
  if (!apiKey) {
    throw new Error('Google Places API not configured');
  }

  try {
    logger.info(`Fetching details for place: ${placeId}`);

    const response = await client.placeDetails({
      params: {
        place_id: placeId,
        key: apiKey,
        fields: [
          'name',
          'formatted_address',
          'formatted_phone_number',
          'geometry',
          'opening_hours',
          'photos',
          'rating',
          'reviews',
          'types',
          'user_ratings_total',
          'website',
          'price_level',
          'url'
        ].join(',')
      }
    });

    if (response.data.status !== 'OK') {
      throw new Error(`Places API error: ${response.data.status}`);
    }

    const place = response.data.result;

    return {
      place_id: placeId,
      name: place.name,
      address: place.formatted_address,
      phone: place.formatted_phone_number,
      website: place.website,
      url: place.url,
      location: place.geometry?.location,
      rating: place.rating,
      user_ratings_total: place.user_ratings_total,
      price_level: place.price_level,
      types: place.types,
      opening_hours: place.opening_hours,
      photos: place.photos?.map(p => p.photo_reference) || [],
      reviews: place.reviews?.slice(0, 5) || [] // Top 5 reviews
    };
  } catch (error) {
    logger.error('Error fetching place details:', error);
    throw error;
  }
};

/**
 * Get photo URL for a photo reference
 */
const getPhotoUrl = (photoReference, maxWidth = 400) => {
  if (!photoReference || !apiKey) return null;
  
  return `https://maps.googleapis.com/maps/api/place/photo?maxwidth=${maxWidth}&photo_reference=${photoReference}&key=${apiKey}`;
};

/**
 * Cache vendor data in Supabase
 */
const cacheVendor = async (placeData) => {
  try {
    const cacheData = {
      place_id: placeData.place_id,
      name: placeData.name,
      lat: placeData.location?.lat || placeData.geometry?.location?.lat,
      lng: placeData.location?.lng || placeData.geometry?.location?.lng,
      raw_json: placeData,
      last_synced: new Date().toISOString()
    };

    const { data, error } = await supabase
      .from('vendors_cache')
      .upsert(cacheData, { onConflict: 'place_id' })
      .select()
      .single();

    if (error) throw error;

    logger.info(`Cached vendor: ${placeData.name}`);
    return data;
  } catch (error) {
    logger.error('Error caching vendor:', error);
    throw error;
  }
};

/**
 * Get vendors from cache
 */
const getCachedVendors = async (lat, lng, radiusKm = 5) => {
  try {
    // Use PostGIS to find vendors within radius
    const { data, error } = await supabase.rpc('get_nearby_vendors', {
      lat,
      lng,
      radius_km: radiusKm
    });

    if (error) {
      logger.warn('Error fetching cached vendors:', error);
      return [];
    }

    return data || [];
  } catch (error) {
    logger.error('Error getting cached vendors:', error);
    return [];
  }
};

/**
 * Search and cache vendors (hybrid approach)
 */
const searchAndCacheVendors = async (lat, lng, radius = 5000, forceRefresh = false) => {
  try {
    // First, try to get from cache if not forcing refresh
    if (!forceRefresh) {
      const cached = await getCachedVendors(lat, lng, radius / 1000);
      
      // If we have recent cached data (less than 7 days old), use it
      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      const recentCached = cached.filter(v => 
        new Date(v.last_synced) > sevenDaysAgo
      );

      if (recentCached.length > 0) {
        logger.info(`Using ${recentCached.length} cached vendors`);
        return recentCached;
      }
    }

    // Fetch fresh data from Google Places
    logger.info('Fetching fresh vendor data from Google Places');
    const places = await searchNearbyVendors(lat, lng, radius);

    // If no API key or API failed, return mock data directly
    if (!places || places.length === 0 || places[0].place_id?.startsWith('mock_')) {
      logger.info('Using mock vendor data');
      return places;
    }

    // Cache each place (only for real Google Places data)
    const cachedPromises = places.map(place => 
      cacheVendor(place).catch(err => {
        logger.warn(`Failed to cache ${place.name}`);
        return place; // Return the original place data even if caching fails
      })
    );

    const cached = await Promise.all(cachedPromises);
    const successful = cached.filter(c => c !== null);

    logger.info(`Processed ${successful.length} vendors`);
    return successful;
  } catch (error) {
    logger.warn('Error in searchAndCacheVendors, using fallback');
    
    // Try cache first
    try {
      const cached = await getCachedVendors(lat, lng, radius / 1000);
      if (cached && cached.length > 0) {
        return cached;
      }
    } catch (cacheError) {
      logger.warn('Cache also failed');
    }
    
    // Final fallback to mock data
    logger.info('Using mock vendor data as final fallback');
    return getMockVendorsForAgra(lat, lng);
  }
};

/**
 * Sync vendors for a bounding box (admin operation)
 */
const syncVendorsInArea = async (bounds, types = null) => {
  try {
    const { north, south, east, west } = bounds;
    const centerLat = (north + south) / 2;
    const centerLng = (east + west) / 2;

    // Calculate radius from bounds (approximate)
    const radius = Math.min(
      calculateDistance(north, centerLng, south, centerLng) * 1000 / 2,
      50000 // Max 50km radius
    );

    const typesToSearch = types || VENDOR_TYPES;
    let allVendors = [];

    // Search for each type
    for (const type of typesToSearch) {
      try {
        const vendors = await searchNearbyVendors(centerLat, centerLng, radius, type);
        allVendors = allVendors.concat(vendors);
        
        // Rate limiting - wait between requests
        await new Promise(resolve => setTimeout(resolve, 200));
      } catch (error) {
        logger.error(`Error searching type ${type}:`, error);
      }
    }

    // Remove duplicates by place_id
    const uniqueVendors = Array.from(
      new Map(allVendors.map(v => [v.place_id, v])).values()
    );

    // Cache all vendors
    const cachePromises = uniqueVendors.map(v => cacheVendor(v));
    await Promise.all(cachePromises);

    logger.info(`Synced ${uniqueVendors.length} unique vendors in area`);
    return uniqueVendors;
  } catch (error) {
    logger.error('Error syncing vendors:', error);
    throw error;
  }
};

/**
 * Calculate distance between two coordinates (Haversine formula)
 */
const calculateDistance = (lat1, lon1, lat2, lon2) => {
  const R = 6371; // Earth's radius in km
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  
  const a = 
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
};

const toRad = (deg) => deg * (Math.PI / 180);

module.exports = {
  searchNearbyVendors,
  getPlaceDetails,
  getPhotoUrl,
  cacheVendor,
  getCachedVendors,
  searchAndCacheVendors,
  syncVendorsInArea,
  getMockVendors: getMockVendorsForAgra
};
