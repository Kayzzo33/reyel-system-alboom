import { createClient } from '@supabase/supabase-js';

const URL = 'https://asfqluyekvureosyhlgg.supabase.co';
const KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFzZnFsdXlla3Z1cmVvc3lobGdnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjY0MjMyMTAsImV4cCI6MjA4MTk5OTIxMH0.JEvFj5suvt1jGQivHMOClHJ0bXSl1MkaRcdV4LpA1KY';
const supabase = createClient(URL, KEY);

async function run() {
  const { data: album } = await supabase.from('albums').select('id').limit(1).single();
  const { data: client } = await supabase.from('clients').select('id').limit(1).single();
  
  const { data: before } = await supabase.from('selections').select('id, is_paid').eq('album_id', album.id).eq('client_id', client.id);
  console.log("Before del:", before);
  
  const res = await supabase.from('selections').delete().eq('album_id', album.id).eq('client_id', client.id).eq('is_paid', false);
  console.log("Del error?", res.error);

  const { data: after } = await supabase.from('selections').select('id, is_paid').eq('album_id', album.id).eq('client_id', client.id);
  console.log("After del with .eq(false):", after);
}
run();
