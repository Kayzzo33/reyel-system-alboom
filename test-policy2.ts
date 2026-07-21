import { createClient } from '@supabase/supabase-js';

const URL = 'https://asfqluyekvureosyhlgg.supabase.co';
const KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFzZnFsdXlla3Z1cmVvc3lobGdnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjY0MjMyMTAsImV4cCI6MjA4MTk5OTIxMH0.JEvFj5suvt1jGQivHMOClHJ0bXSl1MkaRcdV4LpA1KY';
const supabase = createClient(URL, KEY);

async function run() {
  const { data: album } = await supabase.from('albums').select('id').limit(1).single();
  const { data: client } = await supabase.from('clients').select('id').limit(1).single();
  
  const res = await supabase.from('selections').insert({
    album_id: album.id,
    client_id: client.id,
    photo_id: '00000000-0000-0000-0000-000000000000'
  });
  console.log("Insert unknown photo:", res.error?.message || "Success");
}
run();
