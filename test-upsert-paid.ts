import { createClient } from '@supabase/supabase-js';

const URL = 'https://asfqluyekvureosyhlgg.supabase.co';
const KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFzZnFsdXlla3Z1cmVvc3lobGdnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjY0MjMyMTAsImV4cCI6MjA4MTk5OTIxMH0.JEvFj5suvt1jGQivHMOClHJ0bXSl1MkaRcdV4LpA1KY';
const supabase = createClient(URL, KEY);

async function run() {
  const { data: album } = await supabase.from('albums').select('id').limit(1).single();
  const { data: client } = await supabase.from('clients').select('id').limit(1).single();
  const { data: selection } = await supabase.from('selections').select('photo_id, is_paid').eq('album_id', album.id).eq('client_id', client.id).limit(1).single();
  
  if (selection) {
    const { error } = await supabase.from('selections').upsert({
      album_id: album.id,
      client_id: client.id,
      photo_id: selection.photo_id,
      is_paid: false
    }, { onConflict: 'album_id,photo_id,client_id' });
    console.log("Upsert on existing:", error?.message || "Success");
  } else {
    console.log("No selection found to test upsert");
  }
}
run();
