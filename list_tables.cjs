const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const envStr = fs.readFileSync('.env', 'utf8');
const lines = envStr.split('\n');
let url = '', key = '';
lines.forEach(l => {
  if(l.startsWith('VITE_SUPABASE_URL=')) url = l.split('=')[1].trim();
  if(l.startsWith('VITE_SUPABASE_ANON_KEY=')) key = l.split('=')[1].trim();
});
const supabase = createClient(url, key);
async function run() {
  const { data, error } = await supabase.from('information_schema.tables').select('table_name').eq('table_schema', 'public');
  if(error) {
    console.log("Could not query information_schema. Make sure you're using service role key, or it's just RLS blocked.");
  } else {
    console.log(data);
  }
}
run();
