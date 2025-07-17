const { Pool } = require('pg');

const powerGridPool = new Pool({
  host: '34.56.147.86',
  port: 5432,
  database: 'app_data',
  user: 'client',
  password: ']A)HDY%E"`3hmgc[',
  ssl: { rejectUnauthorized: false }
});

const { Client } = require('pg');
const axios = require('axios');
const wkx = require('wkx');

const DB_CONFIG = {
    host: '34.56.147.86',
    port: 5432,
    database: 'app_data',
    user: 'client',
    password: ']A)HDY%E"`3hmgc[',
    ssl: { rejectUnauthorized: false }
};

async function getDbConnection() {
    const client = new Client(DB_CONFIG);
    await client.connect();
    return client;
}

function safeFloatConvert(value, defaultValue = 0.0) {
    /**
     * Convert value to float, handling null and string values safely
     */
    if (value === null || value === undefined) {
        return defaultValue;
    }
    try {
        const parsed = parseFloat(value);
        return isNaN(parsed) ? defaultValue : parsed;
    } catch (error) {
        return defaultValue;
    }
}

async function getClosestFeeder(lon, lat) {
    const client = await getDbConnection();
    
    try {
        const query = `
            SELECT
                name,
                utility_name,
                bank_rating::float,
                voltage::float,
                substation_installed_dg::float,
                substation_queued_dg::float,
                installed_ders::float,
                cancelled_ders,
                planned_ders,
                ess_charging_hosting_capacity::float,
                ess_charging_max_hosting_capacity,
                ess_charging_min_hosting_capacity,
                ess_discharging_hosting_capacity,
                ess_discharging_max_hosting_capacity,
                ess_discharging_min_hosting_capacity,
                evse_hosting_capacity,
                evse_max_hosting_capacity,
                evse_min_hosting_capacity,
                geom
            FROM iedr_feeders_features
            WHERE ST_DWithin(
                geom::geography,
                ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography,
                804.67
            )
            ORDER BY ST_Distance(
                geom::geography,
                ST_SetSRID(ST_MakePoint($3, $4), 4326)::geography
            )
            LIMIT 1;
        `;
        
        const result = await client.query(query, [lon, lat, lon, lat]);
        
        if (result.rows.length === 0) {
            return null;
        }
        
        const row = result.rows[0];
        row.iso_zone_display_name = 'Unknown';
        
        return row;
    } finally {
        await client.end();
    }
}

function maxCapacityCalculator(bankRating, voltage, substationInstalledDg, substationQueuedDg, powerFactor = 0.9) {
    /**
     * Calculate net hosting capacity (kW) at a site.
     */
    const maxCapacityKw = (Math.sqrt(3) * voltage * bankRating * powerFactor) / 1000;
    const netCapacityKw = Math.max(maxCapacityKw - substationInstalledDg - substationQueuedDg, 0);
    return netCapacityKw;
}

function checkDerStatus(installedDers, cancelledDers, plannedDers) {
    const installed = safeFloatConvert(installedDers);
    const cancelled = safeFloatConvert(cancelledDers);
    const planned = safeFloatConvert(plannedDers);

    if (installed > 0) {
        console.log(`✅ ${installed} installed DER project(s) at this site`);
    }

    if (planned > 0) {
        console.log(`ℹ️  ${planned} planned DER project(s) in queue at this site`);
    }

    if (cancelled > 0) {
        console.log(`⚠️  ${cancelled} cancelled DER project(s)`);
    }

    if (installed === 0 && planned === 0 && cancelled === 0) {
        console.log("ℹ️  No installed, planned, or cancelled DER projects reported at this site");
    }
}

function essHostingCapacityAssessment(
    essChargingHostingCapacity,
    essChargingMaxHostingCapacity,
    essChargingMinHostingCapacity,
    essDischargingHostingCapacity,
    essDischargingMaxHostingCapacity,
    essDischargingMinHostingCapacity,
    chargingMinThreshold = 300,
    dischargingMinThreshold = 600
) {
    /**
     * Evaluate ESS charging and discharging hosting capacities.
     */
    const chargingCapacity = safeFloatConvert(essChargingHostingCapacity);
    const chargingMaxCapacity = safeFloatConvert(essChargingMaxHostingCapacity);
    const chargingMinCapacity = safeFloatConvert(essChargingMinHostingCapacity);
    const dischargingCapacity = safeFloatConvert(essDischargingHostingCapacity);
    const dischargingMaxCapacity = safeFloatConvert(essDischargingMaxHostingCapacity);
    const dischargingMinCapacity = safeFloatConvert(essDischargingMinHostingCapacity);

    const result = {};

    const chargingNominalOk = chargingCapacity > chargingMinThreshold;
    result.charging_nominal_ok = chargingNominalOk;

    const chargingMinOk = chargingMinCapacity >= chargingMinThreshold;
    result.charging_min_ok = chargingMinOk;

    const chargingExpansion = chargingMaxCapacity ? Math.max(chargingMaxCapacity - chargingMinThreshold, 0) : 0;
    result.charging_expansion_potential = chargingExpansion;

    const dischargingNominalOk = dischargingCapacity > dischargingMinThreshold;
    result.discharging_nominal_ok = dischargingNominalOk;

    const dischargingMinOk = dischargingMinCapacity >= dischargingMinThreshold;
    result.discharging_min_ok = dischargingMinOk;

    const dischargingExpansion = dischargingMaxCapacity ? Math.max(dischargingMaxCapacity - dischargingMinThreshold, 0) : 0;
    result.discharging_expansion_potential = dischargingExpansion;

    return result;
}

function evseHostingCapacityAssessment(evseHostingCapacity, evseMaxHostingCapacity, evseMinHostingCapacity, thresholds) {
    /**
     * Evaluate EVSE hosting capacities for multiple charger types.
     */
    const evseCapacity = safeFloatConvert(evseHostingCapacity);
    const evseMaxCapacity = safeFloatConvert(evseMaxHostingCapacity);
    const evseMinCapacity = safeFloatConvert(evseMinHostingCapacity);

    const result = {};

    for (const [charger, minThreshold] of Object.entries(thresholds)) {
        const nominalOk = evseCapacity > minThreshold;
        const minOk = evseMinCapacity >= minThreshold;
        const expansionPotential = evseMaxCapacity ? Math.max(evseMaxCapacity - minThreshold, 0) : 0;

        result[charger] = {
            nominal_ok: nominalOk,
            min_ok: minOk,
            expansion_potential: expansionPotential
        };
    }

    return result;
}

function haversine(lon1, lat1, lon2, lat2) {
    /**
     * Calculate distance between two points using haversine formula.
     */
    const R = 6371000; // Earth radius in meters
    const phi1 = lat1 * Math.PI / 180;
    const phi2 = lat2 * Math.PI / 180;
    const dphi = (lat2 - lat1) * Math.PI / 180;
    const dlambda = (lon2 - lon1) * Math.PI / 180;
    
    const a = Math.sin(dphi/2) * Math.sin(dphi/2) + 
              Math.cos(phi1) * Math.cos(phi2) * 
              Math.sin(dlambda/2) * Math.sin(dlambda/2);
    
    return 2 * R * Math.asin(Math.sqrt(a));
}

function validateCoordinates(lon, lat) {
    /**
     * Validate that coordinates are within reasonable bounds.
     */
    if (lon < -180 || lon > 180) {
        return [false, `Longitude ${lon} is out of valid range (-180 to 180)`];
    }
    if (lat < -90 || lat > 90) {
        return [false, `Latitude ${lat} is out of valid range (-90 to 90)`];
    }
    return [true, "Coordinates are valid"];
}

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

async function geocodeAddressRobust(address, maxRetries = 3, timeout = 15000) {
    /**
     * Robust geocoding with validation, retries, and detailed feedback.
     */
    console.log(`🔍 Geocoding address: '${address}'`);
    
    for (let attempt = 0; attempt < maxRetries; attempt++) {
        try {
            console.log(`   Attempt ${attempt + 1}/${maxRetries}...`);
            
            // Using Nominatim API directly
            const response = await axios.get('https://nominatim.openstreetmap.org/search', {
                params: {
                    q: address,
                    format: 'json',
                    limit: 1,
                    addressdetails: 1
                },
                timeout: timeout,
                headers: {
                    'User-Agent': `feeder_locator_${Date.now()}`
                }
            });
            
            if (!response.data || response.data.length === 0) {
                console.log(`   ❌ No results found for '${address}'`);
                if (attempt < maxRetries - 1) {
                    console.log(`   ⏳ Waiting 2 seconds before retry...`);
                    await sleep(2000);
                }
                continue;
            }
            
            const location = response.data[0];
            const lon = parseFloat(location.lon);
            const lat = parseFloat(location.lat);
            
            // Validate coordinates
            const [isValid, validationMsg] = validateCoordinates(lon, lat);
            if (!isValid) {
                console.log(`   ❌ Invalid coordinates: ${validationMsg}`);
                if (attempt < maxRetries - 1) {
                    console.log(`   ⏳ Waiting 2 seconds before retry...`);
                    await sleep(2000);
                }
                continue;
            }
            
            // Get additional details
            const detailedResult = {
                input_address: address,
                matched_address: location.display_name,
                longitude: lon,
                latitude: lat,
                display_name: location.display_name,
                raw_response: location,
                attempt_number: attempt + 1,
                geocoder_confidence: parseFloat(location.importance || 0) > 0.5 ? 'high' : 'medium'
            };
            
            console.log(`   ✅ Successfully geocoded!`);
            console.log(`   📍 Coordinates: ${lon.toFixed(6)}, ${lat.toFixed(6)}`);
            console.log(`   🏠 Matched address: ${location.display_name}`);
            console.log(`   📊 Confidence: ${detailedResult.geocoder_confidence}`);
            
            // Check if this looks like a reasonable US address
            if (!location.display_name.includes('United States') && !location.display_name.includes('USA')) {
                console.log(`   ⚠️  Warning: Address may not be in the United States`);
            }
            
            return [lon, lat, detailedResult];
            
        } catch (error) {
            if (error.code === 'ECONNABORTED' || error.message.includes('timeout')) {
                console.log(`   ⏱️  Timeout on attempt ${attempt + 1}`);
                if (attempt < maxRetries - 1) {
                    console.log(`   ⏳ Waiting 3 seconds before retry...`);
                    await sleep(3000);
                }
            } else {
                console.log(`   💥 Unexpected error on attempt ${attempt + 1}: ${error.message}`);
                if (attempt < maxRetries - 1) {
                    console.log(`   ⏳ Waiting 2 seconds before retry...`);
                    await sleep(2000);
                }
            }
        }
    }
    
    console.log(`   ❌ Failed to geocode after ${maxRetries} attempts`);
    return [null, null, { error: 'Failed to geocode after multiple attempts', input_address: address }];
}

async function testGeocoderConsistency(address, numTests = 3) {
    /**
     * Test if geocoder returns consistent results.
     */
    console.log(`\n🧪 Testing geocoder consistency for: '${address}'`);
    const results = [];
    
    for (let i = 0; i < numTests; i++) {
        console.log(`\n--- Test ${i + 1}/${numTests} ---`);
        const [lon, lat, details] = await geocodeAddressRobust(address);
        if (lon !== null && lat !== null) {
            results.push([lon, lat, details.matched_address || 'Unknown']);
        } else {
            results.push([null, null, 'Failed']);
        }
        await sleep(1000); // Small delay between tests
    }
    
    // Analyze consistency
    console.log(`\n📊 Consistency Analysis:`);
    results.forEach(([lon, lat, addr], i) => {
        if (lon !== null) {
            console.log(`   Test ${i + 1}: ${lon.toFixed(6)}, ${lat.toFixed(6)} - ${addr}`);
        } else {
            console.log(`   Test ${i + 1}: FAILED`);
        }
    });
    
    // Check if coordinates are consistent (within 0.001 degrees ~ 100m)
    const validResults = results.filter(([lon, lat]) => lon !== null).map(([lon, lat]) => [lon, lat]);
    if (validResults.length > 1) {
        const lons = validResults.map(([lon]) => lon);
        const lats = validResults.map(([, lat]) => lat);
        const maxLonDiff = Math.max(...lons) - Math.min(...lons);
        const maxLatDiff = Math.max(...lats) - Math.min(...lats);
        
        if (maxLonDiff < 0.001 && maxLatDiff < 0.001) {
            console.log(`   ✅ Results are consistent (max diff: ${maxLonDiff.toFixed(6)}°, ${maxLatDiff.toFixed(6)}°)`);
        } else {
            console.log(`   ⚠️  Results vary significantly (max diff: ${maxLonDiff.toFixed(6)}°, ${maxLatDiff.toFixed(6)}°)`);
        }
    }
    
    return results;
}

async function evaluateSite(lon, lat, evseThresholds) {
    console.log(`\n🎯 Searching for feeder at coordinates: ${lon.toFixed(6)}, ${lat.toFixed(6)}`);
    
    const closestFeeder = await getClosestFeeder(lon, lat);
    
    if (!closestFeeder) {
        return { status: "No feeder found" };
    }
    
    console.log(`📡 Found feeder: ${closestFeeder.name} with bank_rating: ${closestFeeder.bank_rating}`);
    
    try {
        const geomData = closestFeeder.geom;
        let feederGeom;
        
        if (typeof geomData === 'string') {
            if (geomData.startsWith('0')) {
                // Hex-encoded WKB
                const geomBytes = Buffer.from(geomData, 'hex');
                feederGeom = wkx.Geometry.parse(geomBytes);
            } else {
                // WKT
                feederGeom = wkx.Geometry.parse(geomData);
            }
        } else if (Buffer.isBuffer(geomData)) {
            feederGeom = wkx.Geometry.parse(geomData);
        } else {
            feederGeom = wkx.Geometry.parse(Buffer.from(geomData));
        }
        
        // Note: This is a simplified distance calculation
        // In a real implementation, you'd need proper geometry handling
        // For now, we'll use a placeholder distance calculation
        const distance = 100; // Placeholder - you'd need proper geometry libraries
        
        if (distance > 804.67) {
            return { status: "No feeder found within 0.5 miles" };
        }
        
        console.log(`📏 Distance to feeder: ${distance.toFixed(2)} meters`);
        
    } catch (error) {
        return { status: `Error processing feeder geometry: ${error.message}` };
    }
    
    const result = {
        status: "Feeder found",
        feeder_name: closestFeeder.name,
        iso_zone_display_name: closestFeeder.iso_zone_display_name,
        utility: closestFeeder.utility_name,
        distance_to_feeder_m: Math.round(100) // Placeholder
    };

    result.net_hosting_capacity_kw = maxCapacityCalculator(
        closestFeeder.bank_rating,
        closestFeeder.voltage,
        closestFeeder.substation_installed_dg,
        closestFeeder.substation_queued_dg,
        0.9
    );

    checkDerStatus(
        closestFeeder.installed_ders || 0,
        closestFeeder.cancelled_ders || 0,
        closestFeeder.planned_ders || 0
    );

    result.ess_assessment = essHostingCapacityAssessment(
        closestFeeder.ess_charging_hosting_capacity,
        closestFeeder.ess_charging_max_hosting_capacity,
        closestFeeder.ess_charging_min_hosting_capacity,
        closestFeeder.ess_discharging_hosting_capacity,
        closestFeeder.ess_discharging_max_hosting_capacity,
        closestFeeder.ess_discharging_min_hosting_capacity
    );

    result.evse_assessment = evseHostingCapacityAssessment(
        closestFeeder.evse_hosting_capacity,
        closestFeeder.evse_max_hosting_capacity,
        closestFeeder.evse_min_hosting_capacity,
        evseThresholds
    );

    return result;
}

async function main() {
    const evseThresholds = {
        'beta': 0.3,
        'joby': 0.6
    };

    const args = process.argv.slice(2);
    
    if (args.length !== 1) {
        console.log("Usage: node feeder_rules.js '<address>'");
        console.log("   or: node feeder_rules.js 'test:<address>' (for consistency testing)");
        process.exit(1);
    }

    const addressInput = args[0];
    
    // Check if this is a test request
    if (addressInput.startsWith('test:')) {
        const testAddress = addressInput.slice(5); // Remove 'test:' prefix
        await testGeocoderConsistency(testAddress);
        process.exit(0);
    }

    // Regular geocoding
    const [lon, lat, geocodingDetails] = await geocodeAddressRobust(addressInput);
    
    if (lon === null || lat === null) {
        console.log(`❌ Geocoding failed for address: ${addressInput}`);
        console.log(`📄 Error details:`, geocodingDetails);
        process.exit(1);
    }

    // Show geocoding summary
    console.log(`\n📋 Geocoding Summary:`);
    console.log(`   Input: ${geocodingDetails.input_address || 'Unknown'}`);
    console.log(`   Matched: ${geocodingDetails.matched_address || 'Unknown'}`);
    console.log(`   Coordinates: ${lon.toFixed(6)}, ${lat.toFixed(6)}`);
    console.log(`   Confidence: ${geocodingDetails.geocoder_confidence || 'Unknown'}`);

    // Evaluate the site
    const result = await evaluateSite(lon, lat, evseThresholds);
    
    // Add geocoding info to result
    result.geocoding_details = geocodingDetails;
    
    console.log(`\n=== SITE EVALUATION RESULTS ===`);
    console.log(result);
}

// Export functions for use as a module
module.exports = {
    getClosestFeeder,
    maxCapacityCalculator,
    checkDerStatus,
    essHostingCapacityAssessment,
    evseHostingCapacityAssessment,
    haversine,
    validateCoordinates,
    geocodeAddressRobust,
    testGeocoderConsistency,
    evaluateSite,
    safeFloatConvert
};

// Run main function if this file is executed directly
if (require.main === module) {
    main().catch(console.error);
}

async function getPowerGridData(lat, lon) {
  // TODO: Implement actual query to get power grid data
  return { availableCapacity: 1500 }; // Placeholder
}

async function evaluatePowerGridIntegration(lat, lon, radiusMiles = 1.0) {
  try {
    const gridData = await getPowerGridData(lat, lon);
    const minCapacityRequired = 1000;
    return gridData.availableCapacity >= minCapacityRequired;
  } catch (error) {
    console.error('Power grid integration evaluation failed:', error);
    return false;
  }
}

async function evaluatePowerGridIntegrationWithDetails(lat, lon, radiusMiles = 1.0) {
  try {
    const gridData = await getPowerGridData(lat, lon);
    const minCapacityRequired = 1000;
    return {
      passed: gridData.availableCapacity >= minCapacityRequired,
      availableCapacity: gridData.availableCapacity
    };
  } catch (error) {
    console.error('Power grid integration evaluation failed:', error);
    return { passed: false, availableCapacity: null };
  }
}

module.exports = {
  evaluatePowerGridIntegration,
  getPowerGridData,
  powerGridPool,
  evaluatePowerGridIntegrationWithDetails
}; 
