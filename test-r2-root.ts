import { AwsClient } from "aws4fetch";
const r2Client = new AwsClient({
  accessKeyId: 'e2de216216b266c0b8839fc3796e4098',
  secretAccessKey: '8d9e514a7ff5bc56ce6f8a609d79a497571c75ee79e4910146edf16d0cbc3c50',
  service: 's3',
  region: 'auto',
});
async function run() {
  const url = `https://62b6d9afa718591cb73da40f3baf5080.r2.cloudflarestorage.com/galeria-cliente?delimiter=/`;
  const response = await r2Client.fetch(url, { method: 'GET' });
  console.log(await response.text());
}
run();
