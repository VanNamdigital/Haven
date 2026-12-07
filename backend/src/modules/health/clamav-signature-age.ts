/** VERSION uses the daemon's local timezone; operators must specify its offset. */
export function clamavSignatureAgeSeconds(response: string, offset: string, now = Date.now()): number {
  const match = /^ClamAV\s+[^/]+\/\d+\/\w{3}\s+(\w{3})\s+(\d{1,2})\s+(\d{2}):(\d{2}):(\d{2})\s+(\d{4})\s*$/.exec(response.replace(/\0/g, '').trim());
  const zone = /^([+-])(\d{2}):(\d{2})$/.exec(offset);
  if (!match || !zone) return NaN;
  const month = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'].indexOf(match[1]);
  const [day,hour,minute,second,year] = match.slice(2).map(Number);
  const zoneMinutes = Number(zone[2])*60+Number(zone[3]);
  if (month<0 || zoneMinutes>840 || Number(zone[3])>59) return NaN;
  const local = new Date(Date.UTC(year,month,day,hour,minute,second));
  if(local.getUTCFullYear()!==year||local.getUTCMonth()!==month||local.getUTCDate()!==day||local.getUTCHours()!==hour||local.getUTCMinutes()!==minute||local.getUTCSeconds()!==second)return NaN;
  const timestamp=local.getTime()-(zone[1]==='+'?1:-1)*zoneMinutes*60000;
  const age=(now-timestamp)/1000;
  return Number.isFinite(age)&&age>=-300?Math.max(0,age):NaN;
}
