import { useCallback, useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
type Case = { id: string; kind: string; status: string; snapshot_sha256: string; snapshot?: unknown; decision?: string };
const labels = {
  'vi-VN': ['Đối soát lịch sử', 'Chụp quota', 'Kiểm tra audit', 'Làm mới', 'Xem bằng chứng', 'Ghi nhận ngoại lệ', 'Duyệt sửa quota', 'Áp dụng quota đã duyệt', 'Ghi chú review (ít nhất 10 ký tự)', 'Một Super Admin khác phải review snapshot. Dừng writes/worker trước khi áp dụng quota.'],
  en: ['Historical reconciliation', 'Capture quota', 'Inspect audit', 'Refresh', 'View evidence', 'Acknowledge exception', 'Approve quota repair', 'Apply approved quota', 'Review note (at least 10 characters)', 'A different Super Admin must review the snapshot. Stop writes/workers before applying quota.'],
  ru: ['Проверка истории', 'Снимок квоты', 'Проверить аудит', 'Обновить', 'Просмотреть данные', 'Признать исключение', 'Одобрить исправление квоты', 'Применить квоту', 'Комментарий (не менее 10 символов)', 'Другой Super Admin должен проверить снимок. Остановите запись и workers перед применением.'],
  'zh-CN': ['历史核对', '创建配额快照', '检查审计', '刷新', '查看证据', '记录例外', '批准修复配额', '应用已批准配额', '审核备注（至少10个字符）', '须由另一位Super Admin审核快照。应用配额前停止写入和worker。'],
};
export function ReconciliationPanel(): JSX.Element {
  const { locale } = useI18n(); const l=labels[locale]; const [items,setItems]=useState<Case[]>([]); const [selected,setSelected]=useState<Case|null>(null); const [note,setNote]=useState(''); const [busy,setBusy]=useState(false); const [error,setError]=useState('');
  const load=useCallback(async()=>{const {data}=await api.get('/admin/reconciliation');setItems(data);},[]);
  const action=async(fn:()=>Promise<unknown>)=>{setBusy(true);setError('');try{await fn();await load();}catch(err){setError(err instanceof Error?err.message:String(err));}finally{setBusy(false);}};
  useEffect(()=>{let active=true;load().catch(err=>{if(active)setError(String(err.message));});return()=>{active=false;};},[load]);
  const decide=(decision:string)=>action(async()=>{if(!selected) return;await api.post(`/admin/reconciliation/${selected.id}/decide`,{decision,sha256:selected.snapshot_sha256,note});setSelected(null);setNote('');});
  return <section className="mb-4 space-y-3 rounded border p-3" data-testid="reconciliation-panel">
    <h3 className="font-semibold">{l[0]}</h3><p className="text-sm">{l[9]}</p>{error&&<p role="alert" className="text-red-700">{error}</p>}
    <div className="flex flex-wrap gap-2">{['QUOTA','AUDIT'].map((kind,index)=><button key={kind} disabled={busy} className="dms-button-secondary" onClick={()=>void action(()=>api.post('/admin/reconciliation/capture',{kind}))}>{l[index+1]}</button>)}<button disabled={busy} className="dms-button-secondary" onClick={()=>void action(load)}>{l[3]}</button></div>
    {items.map(item=><div key={item.id} className="flex flex-wrap items-center gap-3 text-sm"><span>{item.kind} · {item.status} · {item.id}</span><button disabled={busy} className="dms-button-secondary" onClick={()=>void action(async()=>{const {data}=await api.get(`/admin/reconciliation/${item.id}`);setSelected(data);setNote('');})}>{l[4]}</button>{item.status==='APPROVED'&&<button disabled={busy} className="dms-button-secondary" onClick={()=>{if(window.confirm(l[9]))void action(()=>api.post(`/admin/reconciliation/${item.id}/apply`));}}>{l[7]}</button>}</div>)}
    {selected&&<div className="space-y-2"><p className="break-all text-xs">SHA-256: {selected.snapshot_sha256}</p><pre className="max-h-64 overflow-auto text-xs">{JSON.stringify(selected.snapshot,null,2)}</pre>{selected.status==='OPEN'&&<><textarea aria-label={l[8]} placeholder={l[8]} maxLength={2000} value={note} onChange={event=>setNote(event.target.value)} className="w-full rounded border p-2"/><button disabled={busy||note.trim().length<10} className="dms-button-secondary" onClick={()=>void decide('ACKNOWLEDGE_EXCEPTION')}>{l[5]}</button>{selected.kind==='QUOTA'&&<button disabled={busy||note.trim().length<10} className="dms-button-secondary" onClick={()=>void decide('REPAIR_QUOTA')}>{l[6]}</button>}</>}</div>}
  </section>;
}
