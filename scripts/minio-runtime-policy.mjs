import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
const buckets=['MINIO_BUCKET_FILES','MINIO_BUCKET_TEMP','MINIO_BUCKET_QUARANTINE','MINIO_BUCKET_PROCESSED'].map(key=>process.env[key]??'');
if(buckets.some(bucket=>!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket))||new Set(buckets).size!==4)throw new Error('Fill four distinct runtime bucket names.');
const policy={Version:'2012-10-17',Statement:[
  {Effect:'Allow',Action:['s3:ListBucket','s3:ListBucketVersions','s3:ListBucketMultipartUploads','s3:GetBucketLocation','s3:GetBucketVersioning'],Resource:buckets.map(bucket=>`arn:aws:s3:::${bucket}`)},
  {Effect:'Allow',Action:['s3:GetObject','s3:GetObjectVersion','s3:PutObject','s3:DeleteObject','s3:DeleteObjectVersion','s3:AbortMultipartUpload','s3:ListMultipartUploadParts'],Resource:buckets.map(bucket=>`arn:aws:s3:::${bucket}/*`)},
]};
const target=path.resolve(process.argv[2]??'output/release/minio-runtime-policy.json');await mkdir(path.dirname(target),{recursive:true});await writeFile(target,JSON.stringify(policy,null,2));process.stdout.write(`Prepared scoped storage policy: ${target}. No credentials or server policies changed.\n`);
