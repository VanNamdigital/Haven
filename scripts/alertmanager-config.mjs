import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import * as yaml from 'js-yaml';
const c=JSON.parse(await readFile(process.argv[2]??'infrastructure/release/alerts.example.json','utf8'));const url=new URL(c.webhookUrl);
if(!/^[a-z][a-z0-9_-]{0,62}$/.test(c.receiverName??'')||url.protocol!=='https:'||url.username||url.password||url.search||url.hash||c.credentialFile!=='/run/secrets/alert_receiver_token')throw new Error('Configure HTTPS contact endpoint and /run/secrets/alert_receiver_token mounted by the monitoring overlay; no inline secret URL.');
const config={global:{resolve_timeout:'5m'},route:{receiver:c.receiverName,group_by:['alertname','job','instance'],group_wait:'30s',group_interval:'5m',repeat_interval:'4h',routes:[{matchers:['severity="critical"'],receiver:c.receiverName,repeat_interval:'15m'}]},receivers:[{name:c.receiverName,webhook_configs:[{url:url.href,send_resolved:true,http_config:{authorization:{type:'Bearer',credentials_file:c.credentialFile}}}]}]};
const target=path.resolve(c.report);await mkdir(path.dirname(target),{recursive:true});await writeFile(target,yaml.dump(config));process.stdout.write('Prepared Alertmanager routing configuration. No notification sent.\n');
