-- Cuba Burger: Supabase schema. Safe to run more than once.
create table if not exists cuba_orders (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists cuba_orders_created on cuba_orders (created_at desc);
create index if not exists cuba_orders_code on cuba_orders ((data->>'trackCode'));
create index if not exists cuba_orders_token on cuba_orders ((data->>'trackToken'));

create table if not exists cuba_settings (
  key text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists cuba_customers (
  phone text primary key,
  name text,
  address text,
  orders_count int not null default 0,
  total_spent numeric not null default 0,
  first_order_at timestamptz,
  last_order_at timestamptz,
  last_order_id text
);

create table if not exists cuba_menu (
  id text primary key,
  category text,
  name text not null,
  description text,
  price numeric,
  price_m numeric,
  price_l numeric,
  available boolean not null default true,
  updated_at timestamptz not null default now()
);

-- Only the server (service role key) touches these. No public access.
alter table cuba_orders enable row level security;
alter table cuba_settings enable row level security;
alter table cuba_customers enable row level security;
alter table cuba_menu enable row level security;

grant usage on schema public to service_role;
grant all on cuba_orders, cuba_settings, cuba_customers, cuba_menu to service_role;

insert into cuba_menu (id,category,name,description,price,price_m,price_l) values
('classic-beef','beef','كلاسيك برجر','قطعة برجر + صوص شيم + مايونيز + خس + طماطم + بصل',100,null,null),
('mexican','beef','ميكسيكان هالبينو برجر','قطعة برجر + مكس تشيز + هالبينو + صوص شيم + باربيكيو صوص + خس + طماطم + بصل',125,null,null),
('cuba-beef','beef','كوبا برجر','قطعة برجر + صوص شيم + سموك تركي + موتزاريلا ستكس + تيستي صوص + خس + طماطم + بصل',135,null,null),
('hawaii','beef','هاواي تشيز برجر','قطعة برجر + أناناس مشوي + صوص شيم + سموك بيف + باربيكيو صوص + خس + طماطم + بصل',130,null,null),
('mega','beef','ميجا برجر','قطعة برجر + صوص شيم + مشروم + مايونيز + موتزاريلا ستكس + حلقات بصل + تيستي صوص',140,null,null),
('juicy-lucy','beef','جوسي لوسي برجر','قطعة برجر محشو ميكس تشيز + صوص شيم + سموك تركي + مايونيز + خس + طماطم + بصل',125,null,null),
('cheese-burger','beef','تشيز برجر','قطعة برجر + أمريكان تشيز + مايونيز + خس + طماطم + بصل',125,null,null),
('country-club','beef','كانتري كلوب برجر','قطعة برجر + صوص شيم + حلقات بصل + سموك بيف + تيستي صوص + مايونيز + خس + طماطم',130,null,null),
('cuba-chicken','chicken','كوبا تشيكن','قطعة فراخ كرسبي + صوص شيم + سموك تركي + موتزاريلا ستكس + مايونيز + خس + طماطم + بصل',115,null,null),
('cuba-chicken-ranch','chicken','كوبا تشيكن رانش','قطعة فراخ كرسبي + صوص شيم + رانش صوص + سموك تركي + موتزاريلا ستكس + مايونيز + خس + طماطم + بصل',125,null,null),
('classic-crispy','chicken','كلاسيك كرسبي','قطعة فراخ كرسبي + صوص شيم + مايونيز + خس + طماطم + بصل',90,null,null),
('noodles-chicken','noodles','نودلز دجاج',null,null,85,115),
('noodles-shrimp','noodles','نودلز جمبري',null,null,null,null),
('noodles-beef','noodles','نودلز لحمة',null,null,95,125),
('noodles-sausage','noodles','نودلز سجق',null,null,100,125),
('noodles-veg','noodles','نودلز خضروات',null,null,70,95),
('fries','extras','فرايز',null,20,null,null),
('cheese-fries','extras','شيز فرايز',null,40,null,null),
('jalapeno-fries','extras','شيز هالبينو فرايز',null,45,null,null),
('mozzarella-sticks','extras','٣ موتزاريلا ستيكس',null,40,null,null),
('cheese-bites','extras','٣ شيز بايتس',null,40,null,null),
('combo-addon-item','extras','إضافة كومبو',null,45,null,null),
('jalapeno-bites','extras','٣ هالبينو بايتس',null,45,null,null),
('onion-rings','extras','٣ حلقات بصل',null,35,null,null),
('potato-corners','extras','٣ كورنر بطاطس',null,40,null,null),
('soft-drink','extras','سوفت درينك',null,25,null,null),
('sauce-cheddar','sauces','صوص شيدر',null,15,null,null),
('sauce-ranch','sauces','صوص رانش',null,20,null,null),
('sauce-bbq','sauces','صوص باربيكيو',null,20,null,null),
('sauce-tasty','sauces','صوص تيستي',null,20,null,null),
('sauce-buffalo','sauces','صوص بافلو',null,20,null,null),
('sauce-mix','sauces','مكس صوصات',null,80,null,null)
on conflict (id) do nothing;
