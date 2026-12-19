export const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
export const supabaseKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
export const supabaseConfigured = Boolean(supabaseUrl && supabaseKey);

// Tablolar ayrı şemada (supabase/schema.sql); aynı Supabase projesi başka bir uygulamayla paylaşılabilir.
export const supabaseSchema = "calculate";

// Kullanıcılar Supabase projesinde ortak olabilir; Calculate'e yalnızca bu alan adındaki hesaplar girer.
export const USERNAME_DOMAIN = "calculate.local";
export const isMemberEmail = (email: string | null | undefined) =>
  Boolean(email && email.toLowerCase().endsWith(`@${USERNAME_DOMAIN}`));
