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
  const { data, error } = await supabase.from('shopdetails').select('*').limit(1);
  console.log('shopdetails:', data ? 'Exists' : error);
  const { data: d2, error: e2 } = await supabase.from('profiles').select('*').limit(1);
  console.log('profiles:', d2 ? 'Exists' : e2);
}
run();
