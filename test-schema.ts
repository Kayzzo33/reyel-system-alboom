import { createClient } from '@supabase/supabase-js';

const URL = 'https://asfqluyekvureosyhlgg.supabase.co';
const KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFzZnFsdXlla3Z1cmVvc3lobGdnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjY0MjMyMTAsImV4cCI6MjA4MTk5OTIxMH0.JEvFj5suvt1jGQivHMOClHJ0bXSl1MkaRcdV4LpA1KY';
const supabase = createClient(URL, KEY);

async function run() {
  const { data: c } = await supabase.from('clients').select('*').limit(1);
  console.log("Clients:", Object.keys(c[0]));
  const { data: a } = await supabase.from('albums').select('*').limit(1);
  console.log("Albums:", Object.keys(a[0]));
  const { data: p } = await supabase.from('photos').select('*').limit(1);
  console.log("Photos:", Object.keys(p[0]));
  const { data: s } = await supabase.from('selections').select('*').limit(1);
  console.log("Selections:", Object.keys(s[0]));
  const { data: o } = await supabase.from('order_status').select('*').limit(1);
  console.log("OrderStatus:", Object.keys(o[0]));
}
run();
