import { createClient } from '@supabase/supabase-js';

const URL = 'https://asfqluyekvureosyhlgg.supabase.co';
const KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFzZnFsdXlla3Z1cmVvc3lobGdnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjY0MjMyMTAsImV4cCI6MjA4MTk5OTIxMH0.JEvFj5suvt1jGQivHMOClHJ0bXSl1MkaRcdV4LpA1KY';
const supabase = createClient(URL, KEY);

async function run() {
  const { data: album } = await supabase.from('albums').select('id').limit(1).single();
  const { data: client } = await supabase.from('clients').select('id').limit(1).single();
  const { data: photo } = await supabase.from('photos').select('id').limit(1).single();
  
  // Insert some test data
  await supabase.from('selections').insert({ album_id: album.id, client_id: client.id, photo_id: photo.id, is_paid: false });
  
  const { data: before } = await supabase.from('selections').select('id, is_paid').eq('album_id', album.id).eq('client_id', client.id);
  console.log("Before del:", before);
  
  // Try to delete using .is()
  await supabase.from('selections').delete().eq('album_id', album.id).eq('client_id', client.id).is('is_paid', false);
  
  const { data: after } = await supabase.from('selections').select('id, is_paid').eq('album_id', album.id).eq('client_id', client.id);
  console.log("After del with .is(false):", after);
}
run();
