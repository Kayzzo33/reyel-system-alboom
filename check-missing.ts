import { createClient } from '@supabase/supabase-js';
import { AwsClient } from "aws4fetch";

const URL = 'https://asfqluyekvureosyhlgg.supabase.co';
const KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFzZnFsdXlla3Z1cmVvc3lobGdnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjY0MjMyMTAsImV4cCI6MjA4MTk5OTIxMH0.JEvFj5suvt1jGQivHMOClHJ0bXSl1MkaRcdV4LpA1KY';

const supabase = createClient(URL, KEY);

const r2Client = new AwsClient({
  accessKeyId: 'e2de216216b266c0b8839fc3796e4098',
  secretAccessKey: '8d9e514a7ff5bc56ce6f8a609d79a497571c75ee79e4910146edf16d0cbc3c50',
  service: 's3',
  region: 'auto',
});

async function run() {
  const { data: albums } = await supabase.from('albums').select('id, nome_galeria').order('created_at', { ascending: false }).limit(2);
  
  if (!albums) return;
  
  for (const album of albums) {
    console.log(`Album: ${album.nome_galeria} (${album.id})`);
    
    const { data: photos } = await supabase.from('photos').select('id, r2_key_original, r2_key_thumbnail').eq('album_id', album.id).limit(2);
    
    if (photos) {
      for (const photo of photos) {
        const url = `https://62b6d9afa718591cb73da40f3baf5080.r2.cloudflarestorage.com/galeria-cliente/${photo.r2_key_original}`;
        const res = await r2Client.fetch(url, { method: 'HEAD' });
        console.log(`  Photo Original: ${photo.r2_key_original} - HTTP ${res.status}`);
        
        const urlThumb = `https://62b6d9afa718591cb73da40f3baf5080.r2.cloudflarestorage.com/galeria-cliente/${photo.r2_key_thumbnail}`;
        const resThumb = await r2Client.fetch(urlThumb, { method: 'HEAD' });
        console.log(`  Photo Thumb: ${photo.r2_key_thumbnail} - HTTP ${resThumb.status}`);
      }
    }
  }
}

run();
