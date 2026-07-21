import { createClient } from '@supabase/supabase-js';

const URL = 'https://asfqluyekvureosyhlgg.supabase.co';
const KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFzZnFsdXlla3Z1cmVvc3lobGdnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjY0MjMyMTAsImV4cCI6MjA4MTk5OTIxMH0.JEvFj5suvt1jGQivHMOClHJ0bXSl1MkaRcdV4LpA1KY';
const supabase = createClient(URL, KEY);

async function run() {
  const { data, error } = await supabase.rpc('get_policies'); // or whatever, we can't inspect easily
  // Let's just try to insert a duplicate to see the error message
  const { data: s } = await supabase.from('selections').select('*').limit(1).single();
  if (s) {
    const { error } = await supabase.from('selections').insert({
      album_id: s.album_id,
      client_id: s.client_id,
      photo_id: s.photo_id,
      is_paid: false
    });
    console.log(error);
  }
}
run();
