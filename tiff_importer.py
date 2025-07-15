import os
import json
import re
import psycopg2
from dotenv import load_dotenv
from psycopg2.extras import execute_values
import rasterio
from rasterio.warp import calculate_default_transform, reproject, Resampling
import subprocess
import time

load_dotenv()

def sanitize_column_name(name):
    name = name.replace('@', 'at_').replace(':', '_')
    name = re.sub(r'[^\w]', '_', name)
    return name

def reproject_tiff_to_epsg4326(src_path, dst_path):
    with rasterio.open(src_path) as src:
        dst_crs = 'EPSG:4326'
        transform, width, height = calculate_default_transform(
            src.crs, dst_crs, src.width, src.height, *src.bounds)
        kwargs = src.meta.copy()
        kwargs.update({
            'crs': dst_crs,
            'transform': transform,
            'width': width,
            'height': height
        })
        with rasterio.open(dst_path, 'w', **kwargs) as dst:
            for i in range(1, src.count + 1):
                reproject(
                    source=rasterio.band(src, i),
                    destination=rasterio.band(dst, i),
                    src_transform=src.transform,
                    src_crs=src.crs,
                    dst_transform=transform,
                    dst_crs=dst_crs,
                    resampling=Resampling.nearest)

def import_raster_to_postgis(raster_path, table_name, conn):
    cur = conn.cursor()
    cur.execute("CREATE EXTENSION IF NOT EXISTS postgis_raster;")
    conn.commit()
    cur.execute(f"DROP TABLE IF EXISTS {table_name};")
    conn.commit()
    raster2pgsql_cmd = [
        'raster2pgsql', '-s', '4326', '-I', '-C', '-M', raster_path, table_name
    ]
    proc = subprocess.Popen(raster2pgsql_cmd, stdout=subprocess.PIPE)
    sql, _ = proc.communicate()
    cur.execute(sql.decode('utf-8'))
    conn.commit()
    print(f"Imported raster to table '{table_name}'")
    cur.close()

def import_geojson_to_postgis(file_path, table_name, conn):
    cur = conn.cursor()
    cur.execute("CREATE EXTENSION IF NOT EXISTS postgis;")
    conn.commit()
    with open(file_path) as f:
        geojson = json.load(f)
    if geojson.get('type') != 'FeatureCollection':
        print(f"Skipping {file_path}: not a FeatureCollection")
        return
    features = geojson.get('features', [])
    if not features:
        print(f"No features found in {file_path}")
        return
    all_keys = set()
    for feat in features:
        all_keys.update(feat.get('properties', {}).keys())
    all_keys.discard('id')
    key_map = {k: sanitize_column_name(k) for k in all_keys}
    sanitized_columns = sorted(set(key_map.values()))
    column_defs = ", ".join(f"{col} TEXT" for col in sanitized_columns)
    create_table_sql = f"""
        CREATE TABLE {table_name} (
            id SERIAL PRIMARY KEY,
            {column_defs},
            geom geometry
        );
    """
    cur.execute(f"DROP TABLE IF EXISTS {table_name};")
    cur.execute(create_table_sql)
    conn.commit()
    rows = []
    for feat in features:
        props = feat.get('properties', {})
        geom_obj = feat.get('geometry')
        if not geom_obj:
            continue
        geom_json = json.dumps(geom_obj)
        sanitized_props = {key_map[k]: props.get(k) for k in props if k in key_map}
        values = [sanitized_props.get(col, None) for col in sanitized_columns]
        values.append(geom_json)
        rows.append(values)
    if not rows:
        print(f"No valid features with geometry to insert for {file_path}")
        return
    insert_sql = f"""
        INSERT INTO {table_name} ({', '.join(sanitized_columns)}, geom)
        VALUES %s
        RETURNING id;
    """
    # Convert GeoJSON to geometry in SQL
    def adapt_row(row):
        *props, geom_json = row
        return props + [f"ST_SetSRID(ST_GeomFromGeoJSON('{geom_json}'),4326)"]
    adapted_rows = [adapt_row(r) for r in rows]
    execute_values(cur, insert_sql, adapted_rows, page_size=100)
    conn.commit()
    cur.execute(f"CREATE INDEX {table_name}_geom_idx ON {table_name} USING GIST (geom);")
    conn.commit()
    print(f"Inserted {len(rows)} features into '{table_name}'")
    cur.close()

def main():
    conn = psycopg2.connect(
        dbname=os.getenv('PG_DBNAME', 'source_data'),
        user=os.getenv('PG_USER'),
        password=os.getenv('PG_PASSWORD'),
        host=os.getenv('PG_HOST'),
        port=os.getenv('PG_PORT'),
        sslmode='require'
    )
    base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    folder_path = os.path.join(base_dir, 'data', 'data_for_postgres')
    for filename in os.listdir(folder_path):
        file_path = os.path.join(folder_path, filename)
        if filename.endswith('.geojson'):
            table_name = os.path.splitext(filename)[0].lower() + "_features"
            print(f"Processing vector: {file_path}")
            import_geojson_to_postgis(file_path, table_name, conn)
        elif filename.endswith('.tif') or filename.endswith('.tiff'):
            table_name = os.path.splitext(filename)[0].lower() + "_raster"
            print(f"Processing raster: {file_path}")
            reprojected_path = file_path.replace('.tif', '_epsg4326.tif').replace('.tiff', '_epsg4326.tiff')
            reproject_tiff_to_epsg4326(file_path, reprojected_path)
            import_raster_to_postgis(reprojected_path, table_name, conn)
    conn.close()

if __name__ == "__main__":
    main()