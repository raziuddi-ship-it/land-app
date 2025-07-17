import math
import binascii
from shapely.geometry import MultiLineString, Point
from shapely import wkt, wkb
from geopy.geocoders import Nominatim
from geopy.exc import GeocoderTimedOut, GeocoderServiceError
import psycopg2
import time
import sys

DB_CONFIG = {
    'host': '34.56.147.86',
    'port': 5432,
    'database': 'app_data',
    'user': 'client',
    'password': ']A)HDY%E"`3hmgc[',
    'sslmode': 'require'
}

def get_db_connection():
    conn = psycopg2.connect(**DB_CONFIG)
    return conn

def safe_float_convert(value, default=0.0):
    """Convert value to float, handling None and string values safely"""
    if value is None:
        return default
    try:
        return float(value)
    except (ValueError, TypeError):
        return default

def get_closest_feeder(lon, lat):
    conn = get_db_connection()
    cur = conn.cursor()
    
    cur.execute("""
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
            ST_SetSRID(ST_MakePoint(%s, %s), 4326)::geography,
            804.67
        )
        ORDER BY ST_Distance(
            geom::geography,
            ST_SetSRID(ST_MakePoint(%s, %s), 4326)::geography
        )
        LIMIT 1;
    """, (lon, lat, lon, lat))

    row = cur.fetchone()
    
    if not row:
        cur.close()
        conn.close()
        return None

    columns = [desc[0] for desc in cur.description]
    cur.close()
    conn.close()
    
    result = dict(zip(columns, row))
    result['iso_zone_display_name'] = 'Unknown'
    
    return result

def max_capacity_calculator(bank_rating, voltage, substation_installed_dg, substation_queued_dg, power_factor=0.9):
    """Calculate net hosting capacity (kW) at a site."""
    max_capacity_kw = (math.sqrt(3) * voltage * bank_rating * power_factor) / 1000
    net_capacity_kw = max_capacity_kw - substation_installed_dg - substation_queued_dg
    net_capacity_kw = max(net_capacity_kw, 0)
    return net_capacity_kw

def check_der_status(installed_ders, cancelled_ders, planned_ders):
    installed_ders = safe_float_convert(installed_ders)
    cancelled_ders = safe_float_convert(cancelled_ders)
    planned_ders = safe_float_convert(planned_ders)

    if installed_ders and installed_ders > 0:
        print(f"✅ {installed_ders} installed DER project(s) at this site")

    if planned_ders and planned_ders > 0:
        print(f"ℹ️  {planned_ders} planned DER project(s) in queue at this site")

    if cancelled_ders and cancelled_ders > 0:
        print(f"⚠️  {cancelled_ders} cancelled DER project(s)")

    if (
        (not installed_ders or installed_ders == 0) and
        (not planned_ders or planned_ders == 0) and
        (not cancelled_ders or cancelled_ders == 0)
    ):
        print("ℹ️  No installed, planned, or cancelled DER projects reported at this site")

def ess_hosting_capacity_assessment(
    ess_charging_hosting_capacity,
    ess_charging_max_hosting_capacity,
    ess_charging_min_hosting_capacity,
    ess_discharging_hosting_capacity,
    ess_discharging_max_hosting_capacity,
    ess_discharging_min_hosting_capacity,
    charging_min_threshold=300,
    discharging_min_threshold=600
):
    """Evaluate ESS charging and discharging hosting capacities."""
    ess_charging_hosting_capacity = safe_float_convert(ess_charging_hosting_capacity)
    ess_charging_max_hosting_capacity = safe_float_convert(ess_charging_max_hosting_capacity)
    ess_charging_min_hosting_capacity = safe_float_convert(ess_charging_min_hosting_capacity)
    ess_discharging_hosting_capacity = safe_float_convert(ess_discharging_hosting_capacity)
    ess_discharging_max_hosting_capacity = safe_float_convert(ess_discharging_max_hosting_capacity)
    ess_discharging_min_hosting_capacity = safe_float_convert(ess_discharging_min_hosting_capacity)
    result = {}

    charging_nominal_ok = ess_charging_hosting_capacity and ess_charging_hosting_capacity > charging_min_threshold
    result['charging_nominal_ok'] = charging_nominal_ok

    charging_min_ok = ess_charging_min_hosting_capacity and ess_charging_min_hosting_capacity >= charging_min_threshold
    result['charging_min_ok'] = charging_min_ok

    charging_expansion = max(ess_charging_max_hosting_capacity - charging_min_threshold, 0) if ess_charging_max_hosting_capacity else 0
    result['charging_expansion_potential'] = charging_expansion

    discharging_nominal_ok = ess_discharging_hosting_capacity and ess_discharging_hosting_capacity > discharging_min_threshold
    result['discharging_nominal_ok'] = discharging_nominal_ok

    discharging_min_ok = ess_discharging_min_hosting_capacity and ess_discharging_min_hosting_capacity >= discharging_min_threshold
    result['discharging_min_ok'] = discharging_min_ok

    discharging_expansion = max(ess_discharging_max_hosting_capacity - discharging_min_threshold, 0) if ess_discharging_max_hosting_capacity else 0
    result['discharging_expansion_potential'] = discharging_expansion

    return result

def evse_hosting_capacity_assessment(evse_hosting_capacity, evse_max_hosting_capacity, evse_min_hosting_capacity, thresholds):
    """Evaluate EVSE hosting capacities for multiple charger types."""
    evse_hosting_capacity = safe_float_convert(evse_hosting_capacity)
    evse_max_hosting_capacity = safe_float_convert(evse_max_hosting_capacity)
    evse_min_hosting_capacity = safe_float_convert(evse_min_hosting_capacity)
    result = {}

    for charger, min_threshold in thresholds.items():
        nominal_ok = evse_hosting_capacity and evse_hosting_capacity > min_threshold
        min_ok = evse_min_hosting_capacity and evse_min_hosting_capacity >= min_threshold
        expansion_potential = max(evse_max_hosting_capacity - min_threshold, 0) if evse_max_hosting_capacity else 0

        result[charger] = {
            'nominal_ok': nominal_ok,
            'min_ok': min_ok,
            'expansion_potential': expansion_potential,
        }

    return result

def haversine(lon1, lat1, lon2, lat2):
    """Calculate distance between two points using haversine formula."""
    R = 6371000  # Earth radius in meters
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi/2)**2 + math.cos(phi1)*math.cos(phi2)*math.sin(dlambda/2)**2
    return 2 * R * math.asin(math.sqrt(a))

def validate_coordinates(lon, lat):
    """Validate that coordinates are within reasonable bounds."""
    if not (-180 <= lon <= 180):
        return False, f"Longitude {lon} is out of valid range (-180 to 180)"
    if not (-90 <= lat <= 90):
        return False, f"Latitude {lat} is out of valid range (-90 to 90)"
    return True, "Coordinates are valid"

def geocode_address_robust(address, max_retries=3, timeout=15):
    """
    Robust geocoding with validation, retries, and detailed feedback.
    
    Args:
        address (str): Address to geocode
        max_retries (int): Maximum number of retry attempts
        timeout (int): Timeout in seconds for each attempt
        
    Returns:
        tuple: (longitude, latitude, detailed_result) or (None, None, error_info)
    """
    print(f"🔍 Geocoding address: '{address}'")
    
    # Create a fresh geocoder instance each time to avoid caching
    geolocator = Nominatim(
        user_agent=f"feeder_locator_{int(time.time())}",  # Unique user agent
        timeout=timeout
    )
    
    for attempt in range(max_retries):
        try:
            print(f"   Attempt {attempt + 1}/{max_retries}...")
            
            # Get the geocoding result
            location = geolocator.geocode(
                address, 
                exactly_one=True,  # Get only the best match
                timeout=timeout,
                addressdetails=True  # Get detailed address components
            )
            
            if location is None:
                print(f"   ❌ No results found for '{address}'")
                if attempt < max_retries - 1:
                    print(f"   ⏳ Waiting 2 seconds before retry...")
                    time.sleep(2)
                continue
            
            # Extract coordinates
            lon, lat = location.longitude, location.latitude
            
            # Validate coordinates
            is_valid, validation_msg = validate_coordinates(lon, lat)
            if not is_valid:
                print(f"   ❌ Invalid coordinates: {validation_msg}")
                if attempt < max_retries - 1:
                    print(f"   ⏳ Waiting 2 seconds before retry...")
                    time.sleep(2)
                continue
            
            # Get additional details
            detailed_result = {
                'input_address': address,
                'matched_address': location.address,
                'longitude': lon,
                'latitude': lat,
                'display_name': location.address,
                'raw_response': location.raw,
                'attempt_number': attempt + 1,
                'geocoder_confidence': 'high' if location.raw.get('importance', 0) > 0.5 else 'medium'
            }
            
            print(f"   ✅ Successfully geocoded!")
            print(f"   📍 Coordinates: {lon:.6f}, {lat:.6f}")
            print(f"   🏠 Matched address: {location.address}")
            print(f"   📊 Confidence: {detailed_result['geocoder_confidence']}")
            
            # Check if this looks like a reasonable US address (optional validation)
            if 'United States' not in location.address and 'USA' not in location.address:
                print(f"   ⚠️  Warning: Address may not be in the United States")
            
            return lon, lat, detailed_result
            
        except GeocoderTimedOut:
            print(f"   ⏱️  Timeout on attempt {attempt + 1}")
            if attempt < max_retries - 1:
                print(f"   ⏳ Waiting 3 seconds before retry...")
                time.sleep(3)
        except GeocoderServiceError as e:
            print(f"   🚫 Service error on attempt {attempt + 1}: {e}")
            if attempt < max_retries - 1:
                print(f"   ⏳ Waiting 5 seconds before retry...")
                time.sleep(5)
        except Exception as e:
            print(f"   💥 Unexpected error on attempt {attempt + 1}: {e}")
            if attempt < max_retries - 1:
                print(f"   ⏳ Waiting 2 seconds before retry...")
                time.sleep(2)
    
    print(f"   ❌ Failed to geocode after {max_retries} attempts")
    return None, None, {'error': 'Failed to geocode after multiple attempts', 'input_address': address}

def test_geocoder_consistency(address, num_tests=3):
    """Test if geocoder returns consistent results."""
    print(f"\n🧪 Testing geocoder consistency for: '{address}'")
    results = []
    
    for i in range(num_tests):
        print(f"\n--- Test {i+1}/{num_tests} ---")
        lon, lat, details = geocode_address_robust(address)
        if lon is not None and lat is not None:
            results.append((lon, lat, details.get('matched_address', 'Unknown')))
        else:
            results.append((None, None, 'Failed'))
        time.sleep(1)  # Small delay between tests
    
    # Analyze consistency
    print(f"\n📊 Consistency Analysis:")
    for i, (lon, lat, addr) in enumerate(results):
        if lon is not None:
            print(f"   Test {i+1}: {lon:.6f}, {lat:.6f} - {addr}")
        else:
            print(f"   Test {i+1}: FAILED")
    
    # Check if coordinates are consistent (within 0.001 degrees ~ 100m)
    valid_results = [(lon, lat) for lon, lat, _ in results if lon is not None]
    if len(valid_results) > 1:
        max_lon_diff = max(coords[0] for coords in valid_results) - min(coords[0] for coords in valid_results)
        max_lat_diff = max(coords[1] for coords in valid_results) - min(coords[1] for coords in valid_results)
        
        if max_lon_diff < 0.001 and max_lat_diff < 0.001:
            print(f"   ✅ Results are consistent (max diff: {max_lon_diff:.6f}°, {max_lat_diff:.6f}°)")
        else:
            print(f"   ⚠️  Results vary significantly (max diff: {max_lon_diff:.6f}°, {max_lat_diff:.6f}°)")
    
    return results

def evaluate_site(lon, lat, evse_thresholds):
    print(f"\n🎯 Searching for feeder at coordinates: {lon:.6f}, {lat:.6f}")
    
    closest_feeder = get_closest_feeder(lon, lat)
    
    if not closest_feeder:
        return {"status": "No feeder found"}
    
    print(f"📡 Found feeder: {closest_feeder.get('name')} with bank_rating: {closest_feeder.get('bank_rating')}")
    
    try:
        geom_data = closest_feeder['geom']
        
        if isinstance(geom_data, str):
            if geom_data.startswith('0'):
                geom_bytes = binascii.unhexlify(geom_data)
                feeder_geom = wkb.loads(geom_bytes)
            else:
                feeder_geom = wkt.loads(geom_data)
        elif isinstance(geom_data, bytes):
            feeder_geom = wkb.loads(geom_data)
        else:
            feeder_geom = wkb.loads(bytes(geom_data))
        
        if not isinstance(feeder_geom, MultiLineString):
            return {"status": "Feeder geometry not valid"}

        site_point = Point(lon, lat)
        closest_point = feeder_geom.interpolate(feeder_geom.project(site_point))
        distance = haversine(lon, lat, closest_point.x, closest_point.y)

        if distance > 804.67:
            return {"status": "No feeder found within 0.5 miles"}
            
        print(f"📏 Distance to feeder: {distance:.2f} meters")
        
    except Exception as e:
        return {"status": f"Error processing feeder geometry: {e}"}
    
    result = {
        "status": "Feeder found",
        "feeder_name": closest_feeder.get("name"),
        "iso_zone_display_name": closest_feeder.get("iso_zone_display_name"),
        "utility": closest_feeder.get("utility"),
        "distance_to_feeder_m": round(distance, 2)
    }

    result["net_hosting_capacity_kw"] = max_capacity_calculator(
        bank_rating=closest_feeder["bank_rating"],
        voltage=closest_feeder["voltage"],
        substation_installed_dg=closest_feeder["substation_installed_dg"],
        substation_queued_dg=closest_feeder["substation_queued_dg"],
        power_factor=closest_feeder.get("power_factor", 0.9),
    )

    check_der_status(
        installed_ders=closest_feeder.get("installed_ders", 0),
        cancelled_ders=closest_feeder.get("cancelled_ders", 0),
        planned_ders=closest_feeder.get("planned_ders", 0)
    )

    result["ess_assessment"] = ess_hosting_capacity_assessment(
        ess_charging_hosting_capacity=closest_feeder["ess_charging_hosting_capacity"],
        ess_charging_max_hosting_capacity=closest_feeder["ess_charging_max_hosting_capacity"],
        ess_charging_min_hosting_capacity=closest_feeder["ess_charging_min_hosting_capacity"],
        ess_discharging_hosting_capacity=closest_feeder["ess_discharging_hosting_capacity"],
        ess_discharging_max_hosting_capacity=closest_feeder["ess_discharging_max_hosting_capacity"],
        ess_discharging_min_hosting_capacity=closest_feeder["ess_discharging_min_hosting_capacity"]
    )

    result["evse_assessment"] = evse_hosting_capacity_assessment(
        evse_hosting_capacity=closest_feeder["evse_hosting_capacity"],
        evse_max_hosting_capacity=closest_feeder["evse_max_hosting_capacity"],
        evse_min_hosting_capacity=closest_feeder["evse_min_hosting_capacity"],
        thresholds=evse_thresholds
    )

    return result

if __name__ == "__main__":
    evse_thresholds = {
        'beta': 0.3,
        'joby': 0.6
    }

    if len(sys.argv) != 2:
        print("Usage: python feeder_rules.py '<address>'")
        print("   or: python feeder_rules.py 'test:<address>' (for consistency testing)")
        sys.exit(1)

    address_input = sys.argv[1]
    
    # Check if this is a test request
    if address_input.startswith('test:'):
        test_address = address_input[5:]  # Remove 'test:' prefix
        test_geocoder_consistency(test_address)
        sys.exit(0)

    # Regular geocoding
    lon, lat, geocoding_details = geocode_address_robust(address_input)
    
    if lon is None or lat is None:
        print(f"❌ Geocoding failed for address: {address_input}")
        print(f"📄 Error details: {geocoding_details}")
        sys.exit(1)

    # Show geocoding summary
    print(f"\n📋 Geocoding Summary:")
    print(f"   Input: {geocoding_details.get('input_address', 'Unknown')}")
    print(f"   Matched: {geocoding_details.get('matched_address', 'Unknown')}")
    print(f"   Coordinates: {lon:.6f}, {lat:.6f}")
    print(f"   Confidence: {geocoding_details.get('geocoder_confidence', 'Unknown')}")

    # Evaluate the site
    result = evaluate_site(lon, lat, evse_thresholds)
    
    # Add geocoding info to result
    result['geocoding_details'] = geocoding_details
    
    print(f"\n=== SITE EVALUATION RESULTS ===")
    print(result)