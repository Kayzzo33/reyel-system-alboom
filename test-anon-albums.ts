import { createClient } from '@supabase/supabase-js';

const URL = 'https://asfqluyekvureosyhlgg.supabase.co';
const KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFzZnFsdXlla3Z1cmVvc3lobGdnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjY0MjMyMTAsImV4cCI6MjA4MTk5OTIxMH0.JEvFj5suvt1jGQivHMOClHJ0bXSl1MkaRcdV4LpA1KY';
const supabase = createClient(URL, KEY);

async function run() {
  const { data: album } = await supabase.from('albums').select('id').limit(1).single();
  if (album) {
    const { error } = await supabase.from('albums').delete().eq('id', 'non-existent-id');
    console.log("Delete album error:", error?.message || "Success");
    const { error: err2 } = await supabase.from('albums').insert({ id: '11111111-1111-1111-1111-111111111111', photographer_id: '11111111-1111-1111-1111-111111111111', name: 'hack' }).catch(e => ({error: e}));
    console.log("Insert album error:", err2?.message || "Success");
  }
}
run();
