-- Maliyet hesap sistemi şeması
-- Supabase > SQL Editor içinde çalıştırın (tekrar çalıştırılabilir).
--
-- Tüm tablolar ayrı bir "calculate" şemasındadır; böylece aynı Supabase projesindeki
-- başka bir uygulamanın tablolarıyla karışmaz. Çalıştırdıktan sonra:
--   Project Settings > Data API > Exposed schemas listesine "calculate" ekleyin.
--
-- Kullanıcılar (Authentication) projedeki diğer uygulamayla ortaktır. Bu yüzden verilere
-- yalnızca e-postası @calculate.local ile biten hesaplar erişebilir (calculate.is_member).

create schema if not exists calculate;

-- Calculate kullanıcısı mı? (e-posta @calculate.local ile bitiyor)
create or replace function calculate.is_member() returns boolean
language sql stable as $$
  select coalesce(auth.jwt() ->> 'email', '') like '%@calculate.local'
$$;

-- Malzemeler: yoğunluk (g/cm³) ve kg fiyatı
create table if not exists calculate.materials (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  aliases text[] not null default '{}',
  density numeric not null default 0,
  price_per_kg numeric not null default 0,
  currency text not null default 'TRY' check (currency in ('TRY', 'USD', 'EUR')),
  price_updated_at timestamptz,
  notes text,
  created_at timestamptz not null default now()
);

-- Projeler (her biri bir BOM / maliyet listesi)
create table if not exists calculate.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  vat_rate numeric not null default 20,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Parçalar
-- methods: [{ "method": "Lazer", "unit_price": 120, "currency": "TRY", "lead_time": "5 gün", "supplier": "..." }]
-- dims:    şekle göre ölçüler (mm), örn. blok { "a": 50, "b": 180, "c": 355 }
create table if not exists calculate.parts (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references calculate.projects (id) on delete cascade,
  position integer not null default 0,
  name text not null default '',
  qty numeric,
  series_qty numeric,
  material_id uuid references calculate.materials (id) on delete set null,
  material_text text,
  unit text not null default 'Adet',
  in_stock text,
  production_data text,
  raw_size text,
  shape text not null default 'none',
  dims jsonb not null default '{}'::jsonb,
  material_cost numeric not null default 0,
  material_cost_auto boolean not null default true,
  methods jsonb not null default '[]'::jsonb,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists parts_project_idx on calculate.parts (project_id, position);

-- Bağlantı elemanı / genel stok (Excel Sayfa2)
create table if not exists calculate.stock_items (
  id uuid primary key default gen_random_uuid(),
  type text not null default '',
  size text not null default '',
  qty numeric not null default 0,
  grade text,
  coating text,
  created_at timestamptz not null default now()
);

-- updated_at tetikleyicisi
create or replace function calculate.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists parts_touch on calculate.parts;
create trigger parts_touch before update on calculate.parts
  for each row execute function calculate.touch_updated_at();
drop trigger if exists projects_touch on calculate.projects;
create trigger projects_touch before update on calculate.projects
  for each row execute function calculate.touch_updated_at();

-- Güvenlik: yalnızca giriş yapmış Calculate kullanıcıları okuyup yazabilir
alter table calculate.materials enable row level security;
alter table calculate.projects enable row level security;
alter table calculate.parts enable row level security;
alter table calculate.stock_items enable row level security;

do $$
declare t text;
begin
  foreach t in array array['materials', 'projects', 'parts', 'stock_items'] loop
    execute format('drop policy if exists "auth_all" on calculate.%I', t);
    execute format(
      'create policy "auth_all" on calculate.%I for all to authenticated using (calculate.is_member()) with check (calculate.is_member())', t);
  end loop;
end $$;

-- Başlangıç malzemeleri (kg fiyatlarını sonra Malzemeler ekranından girin)
insert into calculate.materials (name, aliases, density) values
  ('ST37',          array['ST37', 'S235', 'S235JR'],                                   7.85),
  ('ST52',          array['ST52', 'S355', 'S355JR'],                                   7.85),
  ('Paslanmaz',     array['Paslanmaz', 'Stainless Steel', 'Stainless', 'AISI304', '304', 'Inox'], 7.93),
  ('AL6061',        array['AL6061', '6061'],                                           2.70),
  ('AL7075',        array['AL7075', '7075'],                                           2.81),
  ('Alüminyum',     array['Alüminyum', 'Aluminyum', 'Aluminium', 'Aluminum'],          2.70),
  ('Kestamit',      array['Kestamit', 'PA6', 'Poliamid'],                              1.15),
  ('4140',          array['4140', '42CrMo4'],                                          7.85),
  ('Krom-Silisyum', array['Krom-Silisyum', 'CrSi'],                                    7.85),
  ('Kauçuk',        array['Kauçuk', 'Rubber'],                                         1.20),
  ('Plastik',       array['Plastik', 'Plastic'],                                       0.95),
  ('Ahşap',         array['Ahşap', 'Wood'],                                            0.60),
  ('XP Köpük',      array['XP', 'XPS', 'Köpük'],                                       0.035)
on conflict (name) do nothing;

-- ============================================================
-- 2. aşama: Lazer kesim (bu dosyanın tamamı tekrar çalıştırılabilir)
-- ============================================================

-- Malzemenin lazer kesim grubu (Çelik / Paslanmaz / Alüminyum)
alter table calculate.materials add column if not exists laser_group text;
update calculate.materials set laser_group = 'Çelik'
  where laser_group is null and name in ('ST37', 'ST52', '4140');
update calculate.materials set laser_group = 'Paslanmaz' where laser_group is null and name = 'Paslanmaz';
update calculate.materials set laser_group = 'Alüminyum'
  where laser_group is null and name in ('AL6061', 'AL7075', 'Alüminyum');

-- Kalınlığa göre kesim hızı (mm/dk) ve delme süresi (sn)
create table if not exists calculate.laser_params (
  id uuid primary key default gen_random_uuid(),
  grp text not null,
  thickness numeric not null,
  speed numeric not null,
  pierce_s numeric not null default 0.5,
  gas text,
  unique (grp, thickness)
);

-- Genel ayarlar (anahtar → JSON)
create table if not exists calculate.app_settings (
  key text primary key,
  value jsonb not null
);

-- Kayıtlı lazer hesapları
-- items:    [{ id, name, qty, excluded_layers, part_id }]
-- geometry: { [item id]: [{ pts: [[x,y],...], closed, layer }] }
create table if not exists calculate.laser_jobs (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Lazer hesabı',
  material_id uuid references calculate.materials (id) on delete set null,
  thickness numeric,
  plate_w numeric not null default 2000,
  plate_h numeric not null default 1000,
  settings jsonb not null default '{}'::jsonb,
  items jsonb not null default '[]'::jsonb,
  geometry jsonb not null default '{}'::jsonb,
  project_id uuid references calculate.projects (id) on delete set null,
  totals jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists laser_jobs_touch on calculate.laser_jobs;
create trigger laser_jobs_touch before update on calculate.laser_jobs
  for each row execute function calculate.touch_updated_at();

alter table calculate.laser_params enable row level security;
alter table calculate.app_settings enable row level security;
alter table calculate.laser_jobs enable row level security;

do $$
declare t text;
begin
  foreach t in array array['laser_params', 'app_settings', 'laser_jobs'] loop
    execute format('drop policy if exists "auth_all" on calculate.%I', t);
    execute format(
      'create policy "auth_all" on calculate.%I for all to authenticated using (calculate.is_member()) with check (calculate.is_member())', t);
  end loop;
end $$;

-- Tipik başlangıç değerleri: ~3 kW fiber lazer. Kendi makinenize göre Lazer > Ayarlar'dan düzeltin.
insert into calculate.laser_params (grp, thickness, speed, pierce_s, gas) values
  ('Çelik', 1, 28000, 0.1, 'Azot/Hava'),
  ('Çelik', 2, 10000, 0.2, 'Azot/Hava'),
  ('Çelik', 3, 4200, 0.4, 'Oksijen'),
  ('Çelik', 4, 3200, 0.5, 'Oksijen'),
  ('Çelik', 5, 2800, 0.7, 'Oksijen'),
  ('Çelik', 6, 2300, 0.9, 'Oksijen'),
  ('Çelik', 8, 1700, 1.3, 'Oksijen'),
  ('Çelik', 10, 1200, 2.0, 'Oksijen'),
  ('Çelik', 12, 950, 2.8, 'Oksijen'),
  ('Çelik', 15, 750, 4.0, 'Oksijen'),
  ('Çelik', 20, 550, 6.0, 'Oksijen'),
  ('Paslanmaz', 1, 25000, 0.1, 'Azot'),
  ('Paslanmaz', 2, 9000, 0.2, 'Azot'),
  ('Paslanmaz', 3, 4500, 0.3, 'Azot'),
  ('Paslanmaz', 4, 2600, 0.5, 'Azot'),
  ('Paslanmaz', 5, 1600, 0.7, 'Azot'),
  ('Paslanmaz', 6, 1100, 1.0, 'Azot'),
  ('Paslanmaz', 8, 600, 1.6, 'Azot'),
  ('Paslanmaz', 10, 350, 2.5, 'Azot'),
  ('Alüminyum', 1, 20000, 0.1, 'Azot'),
  ('Alüminyum', 2, 7000, 0.2, 'Azot'),
  ('Alüminyum', 3, 3200, 0.4, 'Azot'),
  ('Alüminyum', 4, 1900, 0.6, 'Azot'),
  ('Alüminyum', 5, 1200, 0.8, 'Azot'),
  ('Alüminyum', 6, 800, 1.1, 'Azot'),
  ('Alüminyum', 8, 450, 1.8, 'Azot'),
  ('Alüminyum', 10, 250, 2.8, 'Azot')
on conflict (grp, thickness) do nothing;

insert into calculate.app_settings (key, value) values
  ('laser', '{"hourly_rate": 3000, "corner_factor": 1.15, "rapid_speed": 30000, "plate_load_min": 3,
              "gap": 5, "margin": 10, "fire_pct": 20, "setup_fee": 0, "material_mode": "net",
              "min_piece_price": 0}'::jsonb)
on conflict (key) do nothing;

-- ============================================================
-- Tablo izinleri: yeni Supabase projelerinde SQL ile açılan tablolar API'ye
-- kendiliğinden açılmaz ("permission denied for table ..." hatası). Yalnızca
-- giriş yapmış kullanıcıya izin verilir; anonim (anon) erişim yoktur.
-- ============================================================
grant usage on schema calculate to authenticated;
grant execute on function calculate.is_member() to authenticated;
grant select, insert, update, delete on table
  calculate.materials, calculate.projects, calculate.parts, calculate.stock_items,
  calculate.laser_params, calculate.app_settings, calculate.laser_jobs
  to authenticated;
revoke all on table
  calculate.materials, calculate.projects, calculate.parts, calculate.stock_items,
  calculate.laser_params, calculate.app_settings, calculate.laser_jobs
  from anon;
