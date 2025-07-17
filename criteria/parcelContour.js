const { Pool } = require('pg');
// No static require for node-fetch; use dynamic import below

const parcelContourPool = new Pool({
  host: '34.56.147.86',
  port: 5432,
  database: 'app_data', // FIXED: use the correct database for parcels
  user: 'client',
  password: ']A)HDY%E"`3hmgc[',
  ssl: { rejectUnauthorized: false }
});

/**
 * Get parcel geometry from database
 */
async function getParcelGeometry(lat, lon) {
  const query = `
    SELECT ST_AsGeoJSON(geom) AS geometry 
    FROM public.parcels 
    WHERE ST_Contains(geom, ST_SetSRID(ST_MakePoint($1, $2), 4326)) 
    LIMIT 1;
  `;
  try {
    const result = await parcelContourPool.query(query, [lon, lat]);
    if (result.rows.length === 0) {
      throw new Error('No parcel found at the specified coordinates');
    }
    return JSON.parse(result.rows[0].geometry);
  } catch (error) {
    console.error('Error fetching parcel geometry:', error);
    throw error;
  }
}

/**
 * Generate sample points within parcel geometry (Polygon or MultiPolygon)
 */
function generateSamplePoints(geometry, gridSpacingMeters = 100) {
  let polygons = [];
  if (geometry.type === 'Polygon') {
    polygons = [geometry.coordinates[0]];
  } else if (geometry.type === 'MultiPolygon') {
    polygons = geometry.coordinates.map(poly => poly[0]); // Take outer ring of each polygon
  } else {
    throw new Error('Unsupported geometry type: ' + geometry.type);
  }

  const samplePoints = [];

  for (const coords of polygons) {
    // Get bounding box
    const lats = coords.map(c => c[1]);
    const lons = coords.map(c => c[0]);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLon = Math.min(...lons);
    const maxLon = Math.max(...lons);

    // Convert grid spacing to degrees (approximate)
    const centerLat = (minLat + maxLat) / 2;
    const latSpacing = gridSpacingMeters / 111111; // 1 degree ≈ 111,111 meters
    const lonSpacing = gridSpacingMeters / (111111 * Math.cos(centerLat * Math.PI / 180));

    // Generate grid points
    for (let lat = minLat; lat <= maxLat; lat += latSpacing) {
      for (let lon = minLon; lon <= maxLon; lon += lonSpacing) {
        // Simple point-in-polygon check (ray casting algorithm)
        if (isPointInPolygon([lon, lat], coords)) {
          samplePoints.push({ lat, lon });
        }
      }
    }
  }

  return samplePoints;
}

/**
 * Point-in-polygon test using ray casting algorithm
 */
function isPointInPolygon(point, polygon) {
  const [x, y] = point;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * Get elevation data from USGS Elevation API
 */
async function getElevationForPoints(points) {
  const elevations = [];
  // Dynamically import fetch for ESM compatibility
  const fetch = (...args) => import('node-fetch').then(({default: fetch}) => fetch(...args));

  // Process points in batches to avoid overwhelming the server
  const batchSize = 64; // Increased batch size for speed
  const delay = 0;      // No delay for speed

  // Helper for fetch with timeout
  async function fetchWithTimeout(url, ms = 2000) {
    return Promise.race([
      fetch(url),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout')), ms))
    ]);
  }

  for (let i = 0; i < points.length; i += batchSize) {
    const batch = points.slice(i, i + batchSize);

    const promises = batch.map(async (point) => {
      try {
        // USGS API URL - Note: x=longitude, y=latitude
        const url = `https://epqs.nationalmap.gov/v1/json?x=${point.lon}&y=${point.lat}&units=Meters&output=json`;

        const response = await fetchWithTimeout(url, 2000); // 2s timeout

        if (!response.ok) {
          console.warn(`USGS API error for point (${point.lat}, ${point.lon}): HTTP ${response.status}`);
          return null;
        }

        const data = await response.json();

        // New USGS API: elevation is in 'value' field (string or number)
        if (typeof data.value === 'string' || typeof data.value === 'number') {
          const elevation = Number(data.value);
          return isNaN(elevation) ? null : elevation;
        }

        return null;

      } catch (error) {
        console.warn(`Error fetching elevation for point (${point.lat}, ${point.lon}):`, error.message);
        return null;
      }
    });

    const batchResults = await Promise.all(promises);
    elevations.push(...batchResults);

    // Add delay between batches to be respectful to the server
    if (i + batchSize < points.length) {
      await new Promise(resolve => setTimeout(resolve, delay));
    }

    // Progress logging
    if (points.length > 50) {
      const completed = Math.min(i + batchSize, points.length);
      console.log(`Elevation lookup progress: ${completed}/${points.length} points`);
    }
  }

  return elevations;
}

/**
 * Calculate levelness score from elevation data
 */
function calculateLevelnessScore(elevations) {
  if (!elevations || elevations.length < 2) {
    return 0;
  }
  // Filter out null/undefined values
  const validElevations = elevations.filter(e => e !== null && e !== undefined);
  if (validElevations.length < 2) {
    return 0;
  }
  // Calculate statistics
  const minElevation = Math.min(...validElevations);
  const maxElevation = Math.max(...validElevations);
  const elevationRange = maxElevation - minElevation;
  // Calculate standard deviation
  const mean = validElevations.reduce((sum, e) => sum + e, 0) / validElevations.length;
  const variance = validElevations.reduce((sum, e) => sum + Math.pow(e - mean, 2), 0) / validElevations.length;
  const stdDev = Math.sqrt(variance);
  // Calculate levelness score (0-100)
  // Based on both elevation range and standard deviation
  // Perfect level land would have 0 range and 0 std dev
  // Range penalty (0-5m range = good, >20m = very bad)
  const rangePenalty = Math.min(elevationRange * 5, 50); // Max 50 point penalty
  // Standard deviation penalty (0-2m std = good, >10m = very bad)
  const stdDevPenalty = Math.min(stdDev * 5, 40); // Max 40 point penalty
  // Additional penalty for very rough terrain
  const roughnessPenalty = elevationRange > 10 ? Math.min((elevationRange - 10) * 2, 20) : 0;
  // Calculate final score
  let score = 100 - rangePenalty - stdDevPenalty - roughnessPenalty;
  // Ensure score is between 0 and 100
  score = Math.max(0, Math.min(100, score));
  return Math.round(score);
}

/**
 * Get elevation data with enhanced analysis
 * For large parcels, find the best (flattest) subregion and use its score.
 */
async function getElevationData(lat, lon, radiusMiles = 1.0) {
  try {
    // Get parcel geometry
    const geometry = await getParcelGeometry(lat, lon);
    const gridSpacingMeters = 100;
    const samplePoints = generateSamplePoints(geometry, gridSpacingMeters);
    if (samplePoints.length < 3) {
      throw new Error('Insufficient sample points for analysis');
    }
    const elevations = await getElevationForPoints(samplePoints);

    // Map points to a 2D grid
    const lats = [...new Set(samplePoints.map(p => p.lat))].sort((a, b) => a - b);
    const lons = [...new Set(samplePoints.map(p => p.lon))].sort((a, b) => a - b);
    const gridWidth = lons.length;
    const gridHeight = lats.length;
    const grid = Array.from({ length: gridHeight }, () => Array(gridWidth).fill(null));
    for (let i = 0; i < samplePoints.length; i++) {
      const latIdx = lats.indexOf(samplePoints[i].lat);
      const lonIdx = lons.indexOf(samplePoints[i].lon);
      if (latIdx !== -1 && lonIdx !== -1) {
        grid[latIdx][lonIdx] = elevations[i];
      }
    }

    // Helper to get best score for a given window size (in points)
    function bestScoreForWindow(windowSide) {
      let bestLevelnessScore = null;
      let bestStats = null;
      for (let row = 0; row <= gridHeight - windowSide; row++) {
        for (let col = 0; col <= gridWidth - windowSide; col++) {
          let windowElevations = [];
          for (let i = 0; i < windowSide; i++) {
            for (let j = 0; j < windowSide; j++) {
              const val = grid[row + i][col + j];
              if (val !== null && val !== undefined) windowElevations.push(val);
            }
          }
          if (windowElevations.length < 2) continue;
          const minElevation = Math.min(...windowElevations);
          const maxElevation = Math.max(...windowElevations);
          const elevationRange = maxElevation - minElevation;
          const mean = windowElevations.reduce((sum, e) => sum + e, 0) / windowElevations.length;
          const variance = windowElevations.reduce((sum, e) => sum + Math.pow(e - mean, 2), 0) / windowElevations.length;
          const stdDev = Math.sqrt(variance);
          const averageSlope = (elevationRange / gridSpacingMeters) * 100;
          const levelnessScore = calculateLevelnessScore(windowElevations);
          if (bestLevelnessScore === null || levelnessScore > bestLevelnessScore) {
            bestLevelnessScore = levelnessScore;
            bestStats = {
              averageSlope,
              levelnessScore,
              elevationRange,
              standardDeviation: stdDev,
              meanElevation: mean,
              minElevation,
              maxElevation,
              samplePointsCount: windowSide * windowSide,
              validElevationsCount: windowElevations.length,
              dataQuality: (windowElevations.length / (windowSide * windowSide)) * 100
            };
          }
        }
      }
      // Fallback: best window of N points in 1D
      if (!bestStats) {
        for (let i = 0; i < elevations.length - (windowSide * windowSide) + 1; i++) {
          const windowElevations = elevations.slice(i, i + windowSide * windowSide).filter(e => e !== null && e !== undefined);
          if (windowElevations.length < 2) continue;
          const minElevation = Math.min(...windowElevations);
          const maxElevation = Math.max(...windowElevations);
          const elevationRange = maxElevation - minElevation;
          const mean = windowElevations.reduce((sum, e) => sum + e, 0) / windowElevations.length;
          const variance = windowElevations.reduce((sum, e) => sum + Math.pow(e - mean, 2), 0) / windowElevations.length;
          const stdDev = Math.sqrt(variance);
          const averageSlope = (elevationRange / gridSpacingMeters) * 100;
          const levelnessScore = calculateLevelnessScore(windowElevations);
          if (bestLevelnessScore === null || levelnessScore > bestLevelnessScore) {
            bestLevelnessScore = levelnessScore;
            bestStats = {
              averageSlope,
              levelnessScore,
              elevationRange,
              standardDeviation: stdDev,
              meanElevation: mean,
              minElevation,
              maxElevation,
              samplePointsCount: windowSide * windowSide,
              validElevationsCount: windowElevations.length,
              dataQuality: (windowElevations.length / (windowSide * windowSide)) * 100
            };
          }
        }
      }
      return bestLevelnessScore !== null ? bestLevelnessScore : 0;
    }

    // Calculate window size in points for each acreage
    function pointsPerAcre(acres) {
      const areaM2 = acres * 4046.86;
      const points = Math.max(2, Math.round(Math.sqrt(areaM2) / gridSpacingMeters));
      return points;
    }
    const oneAcreSide = pointsPerAcre(1);
    const twoAcreSide = pointsPerAcre(2);
    const fourAcreSide = pointsPerAcre(4);
    const sevenAcreSide = pointsPerAcre(7);

    const oneAcreScore = bestScoreForWindow(oneAcreSide);
    const twoAcreScore = bestScoreForWindow(twoAcreSide);
    const fourAcreScore = bestScoreForWindow(fourAcreSide);
    const sevenAcreScore = bestScoreForWindow(sevenAcreSide);

    // For compatibility, use the 2-acre score as the main score
    return {
      averageSlope: null, // Not used for display, but could be added
      levelnessScore: twoAcreScore,
      oneAcreScore,
      twoAcreScore,
      fourAcreScore,
      sevenAcreScore,
      samplePointsCount: samplePoints.length,
      validElevationsCount: elevations.filter(e => e !== null && e !== undefined).length,
      dataQuality: (elevations.filter(e => e !== null && e !== undefined).length / samplePoints.length) * 100
    };
  } catch (error) {
    console.error('Error in getElevationData:', error);
    throw error;
  }
}

/**
 * Evaluate parcel contour with enhanced scoring
 */
async function evaluateParcelContour(lat, lon, radiusMiles = 1.0) {
  try {
    const elevationData = await getElevationData(lat, lon);
    const maxSlopeAllowed = 15;
    const minLevelnessScore = 50; // Minimum acceptable levelness score
    return elevationData.averageSlope <= maxSlopeAllowed && 
           elevationData.levelnessScore >= minLevelnessScore;
  } catch (error) {
    console.error('Parcel contour evaluation failed:', error);
    return false;
  }
}

/**
 * Evaluate parcel contour with detailed results
 */
async function evaluateParcelContourWithDetails(lat, lon, radiusMiles = 1.0) {
  try {
    const elevationData = await getElevationData(lat, lon);
    const maxSlopeAllowed = 15;
    const minLevelnessScore = 50;
    const slopePassed = elevationData.averageSlope <= maxSlopeAllowed;
    const levelnessPassed = elevationData.levelnessScore >= minLevelnessScore;
    return {
      passed: slopePassed && levelnessPassed,
      averageSlope: elevationData.averageSlope,
      levelnessScore: elevationData.levelnessScore,
      elevationRange: elevationData.elevationRange,
      standardDeviation: elevationData.standardDeviation,
      meanElevation: elevationData.meanElevation,
      minElevation: elevationData.minElevation,
      maxElevation: elevationData.maxElevation,
      samplePointsCount: elevationData.samplePointsCount,
      validElevationsCount: elevationData.validElevationsCount,
      dataQuality: elevationData.dataQuality,
      slopePassed,
      levelnessPassed,
      analysis: {
        suitabilityForVertiport: getSuitabilityRating(elevationData.levelnessScore),
        recommendation: getRecommendation(elevationData.levelnessScore, elevationData.averageSlope)
      }
    };
  } catch (error) {
    console.error('Parcel contour evaluation failed:', error);
    return { 
      passed: false, 
      averageSlope: null, 
      levelnessScore: 0,
      error: error.message 
    };
  }
}

/**
 * Get suitability rating based on levelness score
 */
function getSuitabilityRating(levelnessScore) {
  if (levelnessScore >= 90) return 'Excellent';
  if (levelnessScore >= 75) return 'Very Good';
  if (levelnessScore >= 60) return 'Good';
  if (levelnessScore >= 40) return 'Fair';
  if (levelnessScore >= 20) return 'Poor';
  return 'Unsuitable';
}

/**
 * Get recommendation based on analysis
 */
function getRecommendation(levelnessScore, averageSlope) {
  if (levelnessScore >= 80 && averageSlope <= 5) {
    return 'Ideal for vertiport construction with minimal site preparation';
  }
  if (levelnessScore >= 60 && averageSlope <= 10) {
    return 'Suitable for vertiport with moderate site preparation';
  }
  if (levelnessScore >= 40 && averageSlope <= 15) {
    return 'Possible vertiport location with significant site preparation required';
  }
  return 'Not recommended for vertiport construction';
}

module.exports = {
  evaluateParcelContour,
  getElevationData,
  parcelContourPool,
  evaluateParcelContourWithDetails,
  calculateLevelnessScore,
  getParcelGeometry,
  generateSamplePoints,
  getElevationForPoints
};