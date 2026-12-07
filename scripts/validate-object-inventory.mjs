import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
const input=process.argv[2];if(!input)throw new Error('Inventory path required.');let header;let footer;let count=0;
for await(const line of createInterface({input:createReadStream(input),crlfDelay:Infinity})){
  const row=JSON.parse(line);if(footer)throw new Error('Unexpected bytes after inventory footer.');
  if(!header){if(row.kind!=='header'||row.formatVersion!==1||row.quiesced!==true)throw new Error('Invalid inventory header.');header=row;continue;}
  if(row.kind==='footer'){footer=row;continue;}
  if(!['original','temp','quarantine','processed'].includes(row.area)||typeof row.objectKey!=='string'||!/^[a-f0-9]{64}$/.test(row.sha256)||!/^\d+$/.test(row.sizeBytes))throw new Error('Invalid inventory entry.');count++;
}
if(!header||footer?.status!=='PASSED'||footer.checkedReferences!==count)throw new Error('Failed/incomplete inventory cannot be used as backup evidence.');
process.stdout.write(`Complete PASSED object inventory (${count} references).\n`);
