/**
 * Crowd Routes
 * 
 * Endpoints for crowd density data:
 * - GET /api/crowd/summary - Get overall crowd summary
 * - GET /api/crowd/heatmap - Get heatmap data for map display
 * - GET /api/crowd/monument/:id - Get crowd data for specific monument
 */

const express = require('express');
const router = express.Router();
const { supabase } = require('../services/supabase');
const { AppError } = require('../middleware/errorHandler');
const logger = require('../utils/logger');

/**
 * GET /api/crowd/summary
 * Get overall crowd summary across monuments
 */
router.get('/summary', async (req, res, next) => {
  try {
    // Get recent crowd data (last hour)
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();

    const { data, error } = await supabase
      .from('crowd_events')
      .select(`
        monument_id,
        density_score,
        timestamp,
        monument:monuments(id, name, slug)
      `)
      .gte('timestamp', oneHourAgo)
      .order('timestamp', { ascending: false });

    if (error) {
      logger.error('Error fetching crowd data:', error);
      throw new AppError('Failed to fetch crowd data', 500, 'DB_ERROR');
    }

    // Group by monument and get latest
    const monumentMap = new Map();
    
    data?.forEach(event => {
      if (!monumentMap.has(event.monument_id)) {
        monumentMap.set(event.monument_id, {
          monument: event.monument,
          density: event.density_score,
          status: getCrowdStatus(event.density_score),
          last_updated: event.timestamp
        });
      }
    });

    const summary = Array.from(monumentMap.values());

    res.json({
      success: true,
      data: {
        monuments: summary,
        overall_status: getOverallStatus(summary)
      }
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/crowd/heatmap
 * Get heatmap data for map visualization
 */
router.get('/heatmap', async (req, res, next) => {
  try {
    const { bounds } = req.query; // Optional: "north,south,east,west"

    // Get recent crowd events
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();

    let query = supabase
      .from('crowd_events')
      .select(`
        monument_id,
        density_score,
        timestamp,
        monument:monuments(id, name, coords)
      `)
      .gte('timestamp', oneHourAgo);

    const { data, error } = await query;

    if (error) {
      logger.error('Error fetching heatmap data:', error);
      throw new AppError('Failed to fetch heatmap data', 500, 'DB_ERROR');
    }

    // Convert to GeoJSON for heatmap
    const features = data?.map(event => ({
      type: 'Feature',
      geometry: event.monument?.coords,
      properties: {
        monument_id: event.monument_id,
        monument_name: event.monument?.name,
        density: event.density_score,
        weight: event.density_score / 100, // Normalize to 0-1
        timestamp: event.timestamp
      }
    })) || [];

    const geojson = {
      type: 'FeatureCollection',
      features
    };

    res.json({
      success: true,
      data: geojson
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/crowd/monument/:id
 * Get crowd data for a specific monument
 */
router.get('/monument/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { hours = 24 } = req.query;

    const startTime = new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();

    const { data, error } = await supabase
      .from('crowd_events')
      .select('*')
      .eq('monument_id', id)
      .gte('timestamp', startTime)
      .order('timestamp', { ascending: true });

    if (error) {
      logger.error('Error fetching monument crowd data:', error);
      throw new AppError('Failed to fetch crowd data', 500, 'DB_ERROR');
    }

    // Calculate statistics
    const densities = data?.map(e => e.density_score) || [];
    const current = densities[densities.length - 1] || 0;
    const avg = densities.length > 0 
      ? densities.reduce((a, b) => a + b, 0) / densities.length 
      : 0;
    const max = Math.max(...densities, 0);
    const min = Math.min(...densities, 100);

    // Find best time to visit (lowest density in the period)
    const bestTimeEntry = data?.reduce((min, entry) => 
      entry.density_score < min.density_score ? entry : min
    , data[0]);

    res.json({
      success: true,
      data: {
        monument_id: id,
        current_density: current,
        current_status: getCrowdStatus(current),
        statistics: {
          average: Math.round(avg),
          max,
          min
        },
        best_time: bestTimeEntry ? {
          time: new Date(bestTimeEntry.timestamp).toLocaleTimeString('en-US', {
            hour: '2-digit',
            minute: '2-digit'
          }),
          density: bestTimeEntry.density_score
        } : null,
        history: data || []
      }
    });
  } catch (error) {
    next(error);
  }
});

/**
 * Helper: Get crowd status label
 */
function getCrowdStatus(density) {
  if (density < 30) return 'quiet';
  if (density < 60) return 'moderate';
  if (density < 85) return 'busy';
  return 'very_busy';
}

/**
 * Helper: Get overall status
 */
function getOverallStatus(monuments) {
  if (monuments.length === 0) return 'unknown';
  
  const avgDensity = monuments.reduce((sum, m) => sum + m.density, 0) / monuments.length;
  return getCrowdStatus(avgDensity);
}

module.exports = router;
