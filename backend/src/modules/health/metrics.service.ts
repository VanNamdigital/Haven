import { Injectable } from '@nestjs/common';

@Injectable()
export class MetricsService {
  private requestTotal = 0;
  private errorTotal = 0;
  private authErrorTotal = 0;
  private latencyBuckets = new Map<number, number>([
    [0.05, 0],
    [0.1, 0],
    [0.25, 0],
    [0.5, 0],
    [1, 0],
    [2.5, 0],
    [5, 0],
  ]);
  private latencySum = 0;
  private routes = new Map<string, { count: number; errors: number; sum: number; buckets: Map<number, number> }>();

  recordRequest(durationSeconds: number, statusCode: number, route?: string, method = 'GET'): void {
    this.requestTotal += 1;
    if (statusCode === 401 || statusCode === 403) this.authErrorTotal++;
    this.latencySum += durationSeconds;
    if (statusCode >= 500) {
      this.errorTotal += 1;
    }
    for (const bucket of this.latencyBuckets.keys()) {
      if (durationSeconds <= bucket) {
        this.latencyBuckets.set(bucket, (this.latencyBuckets.get(bucket) ?? 0) + 1);
      }
    }
    if (route && route.length<=160 && /^[A-Z]+$/.test(method)) {
      const key=JSON.stringify({route,method});
      if (!this.routes.has(key) && this.routes.size<512) this.routes.set(key,{count:0,errors:0,sum:0,buckets:new Map([...this.latencyBuckets.keys()].map(value=>[value,0]))});
      const metric=this.routes.get(key);
      if(metric){metric.count++;metric.sum+=durationSeconds;if(statusCode>=500)metric.errors++;for(const bucket of metric.buckets.keys())if(durationSeconds<=bucket)metric.buckets.set(bucket,metric.buckets.get(bucket)!+1);}
    }
  }

  render(): string[] {
    const lines = [
      '# HELP dms_http_requests_total Total HTTP requests observed by the API',
      '# TYPE dms_http_requests_total counter',
      `dms_http_requests_total ${this.requestTotal}`,
      '# HELP dms_http_errors_total Total HTTP 5xx responses observed by the API',
      '# TYPE dms_http_errors_total counter',
      `dms_http_errors_total ${this.errorTotal}`,
      `dms_http_auth_errors_total ${this.authErrorTotal}`,
      '# HELP dms_http_request_duration_seconds HTTP request duration histogram',
      '# TYPE dms_http_request_duration_seconds histogram',
    ];
    for (const [bucket, count] of this.latencyBuckets) {
      lines.push(`dms_http_request_duration_seconds_bucket{le="${bucket}"} ${count}`);
    }
    lines.push(`dms_http_request_duration_seconds_bucket{le="+Inf"} ${this.requestTotal}`);
    lines.push(`dms_http_request_duration_seconds_sum ${this.latencySum.toFixed(6)}`);
    lines.push(`dms_http_request_duration_seconds_count ${this.requestTotal}`);
    for(const [key,metric] of this.routes){const labels=JSON.parse(key);const label=`route=${JSON.stringify(labels.route)},method=${JSON.stringify(labels.method)}`;lines.push(`dms_route_requests_total{${label}} ${metric.count}`,`dms_route_errors_total{${label}} ${metric.errors}`);for(const [bucket,count] of metric.buckets)lines.push(`dms_route_duration_seconds_bucket{${label},le="${bucket}"} ${count}`);lines.push(`dms_route_duration_seconds_bucket{${label},le="+Inf"} ${metric.count}`,`dms_route_duration_seconds_sum{${label}} ${metric.sum}`,`dms_route_duration_seconds_count{${label}} ${metric.count}`);}
    return lines;
  }
}
