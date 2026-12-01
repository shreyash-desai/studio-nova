// Utility script to clear test transactions and audit logs
const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error("Missing credentials in .env");
  console.error("Run with: node --env-file=.env reset_data.cjs");
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

async function resetInputs() {
  console.log("Deleting all transactions...");
  const { error: err1 } = await supabase.from('transactions').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  if (err1) console.error("Error deleting transactions:", err1);
  else console.log("Transactions cleared.");

  console.log("Deleting all audit logs...");
  const { error: err2 } = await supabase.from('audit_log').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  if (err2) console.error("Error deleting audit logs:", err2);
  else console.log("Audit logs cleared.");

  console.log("Reset complete. The dashboard should now show all zeros.");
}

resetInputs();
