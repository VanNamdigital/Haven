import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
const groups={identity:['KEYCLOAK_ISSUER','KEYCLOAK_INTROSPECTION_CLIENT_ID','KEYCLOAK_INTROSPECTION_CLIENT_SECRET'],storage:['MINIO_RUNTIME_ACCESS_KEY','MINIO_RUNTIME_SECRET_KEY'],signing:['DOCUSIGN_BASE_URL','DOCUSIGN_ACCOUNT_ID','DOCUSIGN_ACCESS_TOKEN','DOCUSIGN_CONNECT_HMAC_SECRET','DOCUSIGN_CALLBACK_URL'],monitoring:['METRICS_BEARER_TOKEN_FILE','ALERTMANAGER_CONFIG_FILE','ALERT_RECEIVER_TOKEN_FILE'],backup:['DR_OFFSITE_TARGET','DR_RPO_SECONDS','DR_RTO_SECONDS'],builder:['HAVEN_BUILDER_IMAGE','HAVEN_RELEASE_API','HAVEN_RELEASE_TOKEN','HAVEN_RELEASE_REPO']};
const configuration=Object.fromEntries(Object.entries(groups).map(([group,keys])=>[group,keys.map(key=>({key,configured:Boolean(process.env[key]?.trim())}))]));
configuration.email=[{key:'SMTP_HOST or EMAIL_WEBHOOK_URL + EMAIL_WEBHOOK_HEALTH_URL',configured:Boolean(process.env.SMTP_HOST||(process.env.EMAIL_WEBHOOK_URL&&process.env.EMAIL_WEBHOOK_HEALTH_URL))}];
let source;try{source=JSON.parse(await readFile('output/release/source-manifest.json','utf8'));}catch{}
const checks={sourceBuilt:Boolean(source),sourceClean:source?.workingTreeDirty===false,configurationComplete:Object.values(configuration).flat().every(item=>item.configured)};
const report={formatVersion:1,status:Object.values(checks).every(Boolean)?'CONFIGURATION_PREFLIGHT_PASSED':'PENDING_CONFIGURATION_OR_RELEASE',checks,configuration,revision:source?.revision??null,observedAt:new Date().toISOString(),credentialsExposed:false,deployed:false};
const target=path.resolve(process.argv[2]??'output/release/preflight.json');await mkdir(path.dirname(target),{recursive:true});await writeFile(target,JSON.stringify(report,null,2));process.stdout.write(`Preflight: ${report.status}; required variable names/presence only. No services changed.\n`);
if(report.status!=='CONFIGURATION_PREFLIGHT_PASSED')process.exitCode=2;
