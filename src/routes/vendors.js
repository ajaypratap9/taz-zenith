/**
 * Vendors Routes
 * 
 * Endpoints for vendor discovery and details:
 * - GET /api/vendors - Search vendors near location (uses Google Places + cache)
 * - GET /api/vendors/:place_id - Get vendor details
 */

const express = require('express');
const router = express.Router();
const { optionalAuth } = require('../middleware/auth');
const { AppError } = require('../middleware/errorHandler');
const googlePlaces = require('../services/googlePlaces');
const rapidApiPlaces = require('../services/rapidApiPlaces');
const logger = require('../utils/logger');

/**
 * GET /api/vendors
 * Search vendors near a location
 */
router.get('/', optionalAuth, async (req, res, next) => {
  try {
    const {
      near, // Format: "lat,lng"
      radius = 5, // km
      type,
      refresh = 'false'
    } = req.query;

    if (!near) {
      throw new AppError('Location parameter (near) is required', 400, 'MISSING_LOCATION');
    }

    const [lat, lng] = near.split(',').map(Number);
    
    if (isNaN(lat) || isNaN(lng)) {
      throw new AppError('Invalid coordinates format', 400, 'INVALID_COORDS');
    }

    const radiusMeters = parseFloat(radius) * 1000;
    const forceRefresh = refresh === 'true';

    logger.info(`Searching vendors near ${lat},${lng} with radius ${radiusMeters}m`);

    // Use Agra vendors from RapidAPI
    let vendors = rapidApiPlaces.getAgraVendors();
    
    // Filter vendors within the requested radius
    vendors = vendors.filter(vendor => {
      const distance = calculateDistance(lat, lng, vendor.location.lat, vendor.location.lng);
      return distance <= (radiusMeters / 1000); // Convert meters to km
    });
    
    logger.info(`Found ${vendors.length} vendors in Agra within ${radiusMeters}m`);

    // Filter by type if provided
    let filteredVendors = vendors;
    if (type) {
      filteredVendors = vendors.filter(v => 
        (v.raw_json?.types?.includes(type) || v.types?.includes(type))
      );
    }

    // Enhance with photo URLs
    const enhancedVendors = filteredVendors.map(vendor => {
      const rawData = vendor.raw_json || vendor;
      const photos = rawData.photos || [];
      const lat = vendor.location?.lat || vendor.lat || rawData.geometry?.location?.lat;
      const lng = vendor.location?.lng || vendor.lng || rawData.geometry?.location?.lng;
      
      return {
        place_id: vendor.place_id,
        name: vendor.name || rawData.name,
        location: {
          lat: lat,
          lng: lng,
          coordinates: [lng, lat]
        },
        rating: vendor.rating || rawData.rating,
        user_ratings_total: vendor.user_ratings_total || rawData.user_ratings_total,
        vicinity: vendor.description || rawData.vicinity,
        types: vendor.types || rawData.types || [],
        photos: photos.slice(0, 3).map(ref => googlePlaces.getPhotoUrl(ref)),
        opening_hours: vendor.opening_hours || rawData.opening_hours,
        price_level: vendor.price_level || rawData.price_level,
        last_synced: vendor.last_synced
      };
    });

    res.json({
      success: true,
      data: {
        vendors: enhancedVendors,
        count: enhancedVendors.length,
        cached: !forceRefresh
      }
    });
  } catch (error) {
    logger.error('Error fetching vendors:', error);
    next(error);
  }
});

/**
 * Helper function to calculate distance between two points
 */
function calculateDistance(lat1, lon1, lat2, lon2) {
  const R = 6371; // Earth's radius in km
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  
  const a = 
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function toRad(deg) {
  return deg * (Math.PI / 180);
}

/**
 * GET /api/vendors/:place_id
 * Get detailed vendor information
 */
router.get('/:place_id', optionalAuth, async (req, res, next) => {
  try {
    const { place_id } = req.params;

    logger.info(`Fetching details for vendor: ${place_id}`);

    // Get detailed information from Google Places
    const placeDetails = await googlePlaces.getPlaceDetails(place_id);

    // Enhance with photo URLs
    const photos = placeDetails.photos.map(ref => ({
      url: googlePlaces.getPhotoUrl(ref, 800),
      thumbnail: googlePlaces.getPhotoUrl(ref, 200)
    }));

    const vendor = {
      ...placeDetails,
      photos
    };

    // Cache the detailed information
    await googlePlaces.cacheVendor(vendor).catch(err => 
      logger.error('Failed to cache vendor details:', err)
    );

    res.json({
      success: true,
      data: vendor
    });
  } catch (error) {
    logger.error('Error fetching vendor details:', error);
    
    if (error.message.includes('NOT_FOUND')) {
      next(new AppError('Vendor not found', 404, 'NOT_FOUND'));
    } else {
      next(error);
    }
  }
});

module.exports = router;
