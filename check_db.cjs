// Utility script to verify live Supabase connectivity and counts
const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env");
  console.error("Run with: node --env-file=.env check_db.cjs");
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

async function check() {
  console.log("Checking Supabase tables...");
  const tables = ['operators', 'products', 'materials', 'channels', 'customers', 'transactions', 'audit_log'];
  
  for (const table of tables) {
    const { count, error } = await supabase.from(table).select('*', { count: 'exact', head: true });
    if (error) {
      console.error(`❌ ${table}:`, error.message);
    } else {
      console.log(`✅ ${table}: ${count} rows`);
    }
  }
}

check();
