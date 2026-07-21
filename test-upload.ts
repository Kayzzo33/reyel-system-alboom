import { AwsClient } from "aws4fetch";

const r2Client = new AwsClient({
  accessKeyId: '2d10557ff928a1f20025056e4f7cf500',
  secretAccessKey: 'a59dea3487858f532016d0f33de3307e1328d7b50ec3ebd95b734e3c29d45caa',
  service: 's3',
  region: 'auto',
});

async function run() {
  const url = `https://62b6d9afa718591cb73da40f3baf5080.r2.cloudflarestorage.com/galeria-cliente/test-123.txt`;
  try {
    const response = await r2Client.fetch(url, {
      method: 'PUT',
      body: 'Hello World',
      headers: { 'Content-Type': 'text/plain' }
    });
    console.log("Upload:", response.status, await response.text());
    
    const fetchRes = await fetch('https://pub-9082650379b84bf7a848577262e60686.r2.dev/test-123.txt');
    console.log("Fetch Public:", fetchRes.status, await fetchRes.text());
  } catch (err) {
    console.error(err);
  }
}
run();
