import { createClient } from '@supabase/supabase-js';

const URL = 'https://asfqluyekvureosyhlgg.supabase.co';
const KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFzZnFsdXlla3Z1cmVvc3lobGdnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjY0MjMyMTAsImV4cCI6MjA4MTk5OTIxMH0.JEvFj5suvt1jGQivHMOClHJ0bXSl1MkaRcdV4LpA1KY';
const supabase = createClient(URL, KEY);

async function run() {
  const { data: album } = await supabase.from('albums').select('id').limit(1).single();
  const { data: client } = await supabase.from('clients').select('id').limit(1).single();
  
  // Insert
  const { data: inserted, error: insertErr } = await supabase.from('selections').insert({
    album_id: album.id,
    client_id: client.id,
    photo_id: '11111111-1111-1111-1111-111111111111',
    is_paid: false
  }).select();
  console.log("Insert anon:", insertErr?.message || inserted);
  
  // Delete
  const { data: deleted, error: delErr } = await supabase.from('selections').delete().eq('photo_id', '11111111-1111-1111-1111-111111111111').select();
  console.log("Delete anon:", delErr?.message || deleted);
}
run();
