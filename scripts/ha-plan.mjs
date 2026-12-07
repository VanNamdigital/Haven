import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
const config=JSON.parse(await readFile(process.argv[2]??'infrastructure/release/ha.example.json','utf8'));
const name=/^[a-z][a-z0-9-]{0,62}$/;const services=['api','worker','frontend'];
if(!name.test(config.namespace??'')||!name.test(config.runtimeSecret??'')||!name.test(config.backupStatusClaim??'')||services.some(service=>!/^.+@sha256:[a-f0-9]{64}$/.test(config.images?.[service])))throw new Error('Fill namespace, external service secret, shared backup-status claim and immutable images.');
for(const key of ['API_BASE_URL','KEYCLOAK_URL']){const url=new URL(config.frontend?.[key]??'');if(url.protocol!=='https:'||url.username||url.password)throw new Error('Frontend public URLs must use HTTPS.');}
for(const key of ['KEYCLOAK_REALM','KEYCLOAK_CLIENT_ID'])if(!/^[\w.-]+$/.test(config.frontend?.[key]??''))throw new Error('Fill safe identity realm/client names.');
const items=[{apiVersion:'v1',kind:'Namespace',metadata:{name:config.namespace}}];
for (const key of ['redisTlsSecret','databaseTlsSecret']) if (config[key] && !name.test(config[key])) throw new Error(`Invalid ${key}.`);
const tlsMounts=['redis','database'].filter(kind=>config[`${kind}TlsSecret`]).map(kind=>({name:`${kind}-tls`,mountPath:`/etc/haven/${kind}-tls`,readOnly:true}));
const tlsVolumes=['redis','database'].filter(kind=>config[`${kind}TlsSecret`]).map(kind=>({name:`${kind}-tls`,secret:{secretName:config[`${kind}TlsSecret`],items:[{key:'ca.crt',path:'ca.crt'}]}}));
const tlsEnv=['redis','database'].filter(kind=>config[`${kind}TlsSecret`]).map(kind=>({name:kind==='redis'?'REDIS_TLS_CA_FILE':'DATABASE_CA_FILE',value:`/etc/haven/${kind}-tls/ca.crt`}));
const metadata=(service,suffix='')=>({name:`haven-${service}${suffix}`,namespace:config.namespace});
for(const service of services){
  const worker=service==='worker';const frontend=service==='frontend';const port=frontend?80:3000;
  const container={name:service,image:config.images[service],imagePullPolicy:'IfNotPresent',...(worker?{command:['node','dist/worker.js']}:{}),
    env:frontend?Object.entries(config.frontend).map(([name,value])=>({name,value})): [{name:'NODE_ENV',value:'production'},{name:'JOB_WORKER_ENABLED',value:String(worker)},{name:'BACKUP_STATUS_FILE',value:'/backup-status/backup-status.json'},...tlsEnv],
    ...(!frontend?{envFrom:[{secretRef:{name:config.runtimeSecret}}]}:{}),
    ...(!worker?{ports:[{containerPort:port}]}:{}),
    resources:{requests:{cpu:frontend?'100m':worker?'1000m':'500m',memory:frontend?'128Mi':worker?'2Gi':'1Gi'},limits:{cpu:frontend?'1':worker?'4':'2',memory:frontend?'512Mi':worker?'4Gi':'2Gi'}},
    securityContext:{allowPrivilegeEscalation:false,...(!frontend?{readOnlyRootFilesystem:true,runAsNonRoot:true,capabilities:{drop:['ALL']}}:{capabilities:{drop:['ALL'],add:['NET_BIND_SERVICE']}})},
    volumeMounts:!frontend?[{name:'tmp',mountPath:'/tmp'},...(!worker?[{name:'backup-status',mountPath:'/backup-status',readOnly:true}]:[]),...tlsMounts]:[],
    ...(worker?{readinessProbe:{exec:{command:['node','dist/worker-health.js']},initialDelaySeconds:30,periodSeconds:10,timeoutSeconds:6},livenessProbe:{exec:{command:['node','dist/worker-health.js']},initialDelaySeconds:60,periodSeconds:20,timeoutSeconds:6,failureThreshold:6}}:
      {readinessProbe:{httpGet:{path:frontend?'/index.html':'/health/ready',port},initialDelaySeconds:20,periodSeconds:15,timeoutSeconds:10},livenessProbe:{httpGet:{path:frontend?'/index.html':'/health/live',port},initialDelaySeconds:30,periodSeconds:20,timeoutSeconds:5}})};
  const labels={app:`haven-${service}`};
  items.push({apiVersion:'apps/v1',kind:'Deployment',metadata:metadata(service),spec:{replicas:2,strategy:{type:'RollingUpdate',rollingUpdate:{maxUnavailable:0,maxSurge:1}},selector:{matchLabels:labels},template:{metadata:{labels},spec:{automountServiceAccountToken:false,terminationGracePeriodSeconds:worker?300:60,securityContext:{seccompProfile:{type:'RuntimeDefault'}},topologySpreadConstraints:[{maxSkew:1,topologyKey:'kubernetes.io/hostname',whenUnsatisfiable:'DoNotSchedule',labelSelector:{matchLabels:labels}}],containers:[container],volumes:!frontend?[{name:'tmp',emptyDir:{sizeLimit:worker?'2Gi':'512Mi'}},...(!worker?[{name:'backup-status',persistentVolumeClaim:{claimName:config.backupStatusClaim,readOnly:true}}]:[]),...tlsVolumes]:[]}}}});
  items.push({apiVersion:'policy/v1',kind:'PodDisruptionBudget',metadata:metadata(service,'-availability'),spec:{minAvailable:1,selector:{matchLabels:labels}}});
  items.push({apiVersion:'autoscaling/v2',kind:'HorizontalPodAutoscaler',metadata:metadata(service),spec:{scaleTargetRef:{apiVersion:'apps/v1',kind:'Deployment',name:`haven-${service}`},minReplicas:2,maxReplicas:worker?10:frontend?4:10,metrics:[{type:'Resource',resource:{name:'cpu',target:{type:'Utilization',averageUtilization:70}}}],behavior:{scaleDown:{stabilizationWindowSeconds:300}}}});
  if(!worker)items.push({apiVersion:'v1',kind:'Service',metadata:metadata(service),spec:{selector:labels,ports:[{port:80,targetPort:port}]}});
}
const target=path.resolve(config.report??'output/release/ha-plan.json');await mkdir(path.dirname(target),{recursive:true});await writeFile(target,JSON.stringify({apiVersion:'v1',kind:'List',items},null,2));process.stdout.write(`Prepared HA workload manifest: ${target}. No cluster changes applied.\n`);
