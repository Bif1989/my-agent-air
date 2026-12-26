// Isolated real Postgres engine (PGlite). No production data or paid calls.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
const root = path.resolve(__dirname, '../..');
const file = fs.readdirSync(path.join(root, 'supabase/migrations')).find(n => n.endsWith('_geo_tender_region_integrity.sql'));
const migration = fs.readFileSync(path.join(root, 'supabase/migrations', file), 'utf8');
const uid = n => '00000000-0000-0000-0000-' + String(n).padStart(12,'0');
(async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role; create schema app_private;
      create table public.uz_locations(region text not null, locality text not null, primary key(region,locality));
      insert into public.uz_locations values
        ('Namangan viloyati','Chust tumani'),('Namangan viloyati','Namangan shahri'),
        ('Namangan viloyati','Namangan tumani'),('Buxoro viloyati','Buxoro shahri'),
        ('Samarqand viloyati','Samarqand shahri'),('Samarqand viloyati','Samarqand tumani'),
        ('Toshkent shahri','Toshkent shahri'),('Toshkent viloyati','Toshkent tumani'),
        ('Xorazm viloyati','Urganch shahri');
      create table public.profiles(id uuid primary key,city text,region text,is_verified boolean default true,is_active boolean default true,registration_status text default 'active');
      create table public.requests(id uuid primary key,created_by uuid not null,category text not null,destination text,
        destination_lat double precision,destination_lng double precision,adults integer default 1,children integer default 0,infants integer default 0,
        budget numeric,currency text,distribution_mode text not null default 'targeted',status text not null default 'open',travel_date date,created_at timestamptz default now());
      grant select on public.requests to authenticated;
      grant insert(id,created_by,category,destination,distribution_mode) on public.requests to authenticated;
      grant update(category,destination) on public.requests to authenticated;
      create table public.supplier_capabilities(id uuid primary key default gen_random_uuid(), profile_id uuid not null,
        capability_type text not null,city text,region text,district text,latitude double precision,longitude double precision,
        capacity integer,min_price numeric,currency text,onboarding_status text default 'in_progress',is_active boolean default true,
        details jsonb default '{}',updated_at timestamptz default now(),unique(profile_id,capability_type));
      create table public.profile_trust_stats(user_id uuid primary key,trust_score integer,review_count integer,rating_average numeric,completed_deals integer);
      create table public.request_targets(request_id uuid,profile_id uuid,capability_id uuid,match_score integer,distance_km numeric,match_reason jsonb,status text,updated_at timestamptz default now(),primary key(request_id,profile_id));
    `);
    const fixture = [
      [1,'Chust tumani','Namangan viloyati'],
      [2,'Chust tumani','Namangan viloyati'],
      [3,'Buxoro shahri','Buxoro viloyati'],
      [4,'Chust tumani','Namangan viloyati'],
      [5,'Samarqand shahri','Samarqand viloyati'],
      [6,'Toshkent shahri','Toshkent shahri'],
      [7,'Toshkent tumani','Toshkent viloyati'],
      [8,'Buxoro shahri','Buxoro viloyati'],
      [9,null,null],[10,'Chust tumani','Namangan viloyati'],
    ];
    for (const [id,city,region] of fixture) await db.query('insert into public.profiles(id,city,region) values($1,$2,$3)',[uid(id),city,region]);
    for (const [id,city,region,type,capacity,areas] of [
      [2,'Chust',null,'hotel',20,[]],[3,'Buxoro shahri',null,'hotel',20,[]],
      [4,'Chust tumani',null,'hotel',2,[]],[5,'Samarkand',null,'guide',null,[]],
      [6,'Tashkent',null,'transport',10,[]],[7,'Toshkent tumani',null,'transport',10,[]],
      [8,'Buxoro shahri','Buxoro','guide',null,['Chust tumani']],
      [9,'Toshkent',null,'transport',10,[]],[10,'Chust','unmapped foreign zone','hotel',20,[]],
    ]) await db.query('insert into public.supplier_capabilities(profile_id,city,region,capability_type,capacity,details,onboarding_status) values($1,$2,$3,$4,$5,$6::jsonb,$7)',[uid(id),city,region,type,capacity,JSON.stringify({service_areas:areas}),id===9?'complete':'in_progress']);
    await db.query("insert into public.requests(id,created_by,category,destination,adults,travel_date) values($1,$2,'Mehmonxona','Chust',5,current_date+10)",[uid(100),uid(1)]);
    await db.query("insert into public.request_targets(request_id,profile_id,status,match_score,match_reason) values($1,$2,'viewed',10,'{}')",[uid(100),uid(3)]);
    await db.exec(migration);
    const regions = (await db.query('select profile_id,city,region,onboarding_status from public.supplier_capabilities order by profile_id')).rows;
    const get = n => regions.find(r => r.profile_id===uid(n));
    assert.equal(get(2).region,'Namangan viloyati');
    assert.equal(get(2).city,'Chust'); // user-entered spelling preserved
    assert.equal(get(5).region,'Samarqand viloyati');
    assert.equal(get(6).region,'Toshkent shahri');
    assert.equal(get(7).region,'Toshkent viloyati');
    assert.equal(get(8).region,'Buxoro viloyati');
    assert.equal(get(9).region,null); // ambiguous bare city and no canonical profile
    assert.equal(get(9).onboarding_status,'in_progress');
    assert.equal(get(10).region,'unmapped foreign zone');
    assert.equal((await db.query("select status from public.request_targets where request_id=$1 and profile_id=$2",[uid(100),uid(3)])).rows[0].status,'viewed');
    assert((await db.query("select * from public.request_targets where request_id=$1 and profile_id=$2",[uid(100),uid(2)])).rows.length);
    async function request(id,category,destination,region,adults=1,mode='targeted') {
      await db.query("insert into public.requests(id,created_by,category,destination,geo_region,adults,travel_date,distribution_mode) values($1,$2,$3,$4,$5,$6,current_date+10,$7)",[uid(id),uid(1),category,destination,region,adults,mode]);
      return (await db.query("select profile_id,match_reason from public.request_targets where request_id=$1 order by profile_id",[uid(id)])).rows;
    }
    let matches=await request(101,'Mehmonxona','Chust','Namangan viloyati',5);
    assert.deepEqual(matches.map(r=>r.profile_id),[uid(2)]);
    assert.equal(matches[0].match_reason.scope_region,'Namangan viloyati');
    assert.deepEqual(await request(102,'Mehmonxona','Urganch','Xorazm viloyati',5),[]);
    assert.deepEqual((await request(103,'Gid','Chust','Namangan viloyati')).map(r=>r.profile_id),[uid(8)]); // declared extra coverage
    assert.deepEqual((await request(104,'Transfer','Toshkent','Toshkent shahri')).map(r=>r.profile_id),[uid(6)]);
    assert.deepEqual((await request(105,'Transfer','Toshkent tumani','Toshkent viloyati')).map(r=>r.profile_id),[uid(7)]);
    await assert.rejects(request(106,'Gid','Chust','Invalid'),/requests_geo_region_check/);
    await assert.rejects(request(107,'Gid','Chust','Namangan viloyati',1,'broadcast'),/requests_geo_region_check/);
    assert((await request(108,'Mehmonxona','Chust',null,5)).length>1); // legacy non-strict remains compatible
    const permissions=(await db.query("select has_column_privilege('authenticated','public.requests','geo_region','INSERT') as can_insert,has_column_privilege('authenticated','public.requests','geo_region','UPDATE') as can_update,has_function_privilege('authenticated','app_private.refresh_request_targets_internal(uuid,integer)','EXECUTE') as can_internal")).rows[0];
    assert.deepEqual(permissions,{can_insert:true,can_update:false,can_internal:false});
    await db.query("insert into public.supplier_capabilities(profile_id,city,capability_type,onboarding_status) values($1,'Unknown city','other','complete')",[uid(1)]);
    assert.equal((await db.query("select onboarding_status from public.supplier_capabilities where profile_id=$1",[uid(1)])).rows[0].onboarding_status,'in_progress');
    // Refresh existing request after a new eligible supplier appears. Previous
    // engagement survives; no new out-of-region candidates are introduced.
    await db.query("insert into public.supplier_capabilities(profile_id,city,region,capability_type,capacity) values($1,'Chust tumani','Namangan','hotel',20)",[uid(8)]);
    await db.query("select app_private.refresh_request_targets_internal($1,20)",[uid(101)]);
    assert.deepEqual((await db.query("select profile_id from public.request_targets where request_id=$1 order by profile_id",[uid(101)])).rows.map(r=>r.profile_id),[uid(2),uid(8)]);
    console.log('SQL PASS: canonical region backfill, strict geography, extra service areas, zero-match fail-closed, city/province distinction, history, legacy mode and grants');
  } finally { await db.close(); }
})().catch(e=>{console.error(e);process.exit(1)});
