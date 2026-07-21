import { AwsClient } from "aws4fetch";
const r2Client = new AwsClient({
  accessKeyId: '2d10557ff928a1f20025056e4f7cf500',
  secretAccessKey: 'a59dea3487858f532016d0f33de3307e1328d7b50ec3ebd95b734e3c29d45caa',
  service: 's3',
  region: 'auto',
});
async function run() {
  const url = `https://62b6d9afa718591cb73da40f3baf5080.r2.cloudflarestorage.com/galeria-cliente?prefix=albums/abe51637-0fce-4771-a819-6c4ea3f33779/thumbs/&max-keys=5`;
  const response = await r2Client.fetch(url, { method: 'GET' });
  console.log(response.status);
  console.log(await response.text());
}
run();
