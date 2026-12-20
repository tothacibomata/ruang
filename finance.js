'use strict';
// Personal finance records reside in the existing encrypted Ruang vault.
// No salary, budget, or household identity is included in this public source.
const FIN_GROUPS=['self','partner','shared'];
const FIN_TYPES={income:'Pemasukan',expense:'Pengeluaran',debt:'Cicilan utang',saving:'Alokasi tabungan',reserve:'Dana cadangan'};
const FIN_CATS={
 income:['Gaji','SPPD','Bonus / THR','Pendapatan tambahan','Penggantian biaya','Lainnya'],
 expense:['Makan & minum','Kebutuhan rumah tangga','Transfer orang tua / keluarga','Sewa / kontrakan','Listrik','Air / PDAM / IPL','Galon','Laundry','Perawatan diri','Pulsa & internet','Transportasi / BBM','Parkir / tol','Servis kendaraan','Kesehatan','Pendidikan','Ibadah / sedekah','Hiburan / rekreasi','Belanja pribadi','Perabot / perlengkapan','Asuransi','Pajak / administrasi','Perjalanan','Biaya tak terduga','Anggaran belum dirinci','Lainnya'],
 debt:['Cicilan utang','Pinjaman kendaraan','Pinjaman rumah','Cicilan lainnya'],
 saving:['Tabungan','Dana darurat','Tabungan tujuan','Lainnya'],
 reserve:['Dana cadangan bersama','Dana cadangan pribadi','Lainnya']
};
const FIN_DEFAULT_LABELS={self:'Saya',partner:'Pasangan',shared:'Bersama'};
let finPeriod='',finTab='overview',finFilterGroup='all',finFilterType='all',finFilterStatus='all';
function finValidDate(v){return /^\d{4}-\d{2}-\d{2}$/.test(v||'')&&!isNaN(dateObj(v))&&dkey(dateObj(v))===v}
function finValidCycle(v){return /^\d{4}-\d{2}$/.test(v||'')&&finValidDate(v+'-25')}
function finShift(c,delta){if(!finValidCycle(c))throw Error('Periode tidak valid.');let [y,m]=c.split('-').map(Number);return dkey(new Date(y,m-1+delta,25,12)).slice(0,7)}
function finCycle(date=today()){if(!finValidDate(date))throw Error('Tanggal tidak valid.');let c=date.slice(0,7);return +date.slice(8,10)>=25?c:finShift(c,-1)}
function finStart(c){return c+'-25'}
function finEnd(c){return finShift(c,1)+'-24'}
function finLabel(c){return fmt(finStart(c),{day:'numeric',month:'short',year:'numeric'})+' – '+fmt(finEnd(c),{day:'numeric',month:'short',year:'numeric'})}
function finMonthOffset(a,b){let [ay,am]=a.split('-').map(Number),[by,bm]=b.split('-').map(Number);return (by-ay)*12+bm-am}
function finNames(){const x=r3get('financeconfig','rf-config');return Object.fromEntries(FIN_GROUPS.map(g=>[g,typeof x?.labels?.[g]==='string'&&x.labels[g].trim()?x.labels[g]:FIN_DEFAULT_LABELS[g]]))}
function finName(g){return finNames()[g]||FIN_DEFAULT_LABELS[g]||'Lainnya'}
function finMoney(v){const n=Number(v)||0;return (n<0?'−':'')+'Rp '+Math.abs(n).toLocaleString('id-ID',{maximumFractionDigits:0})}
function finPositive(n){if(!Number.isSafeInteger(n)||n<=0||n>1e12)throw Error('Nominal harus bilangan rupiah positif, maksimal Rp 1 triliun per isian.');return n}
function finTxt(x,limit=250,req=false){if(typeof x!=='string'||x.length>limit||req&&!x.trim())throw Error('Isian teks tidak valid.');return x.trim()}
function finGroup(g){if(!FIN_GROUPS.includes(g))throw Error('Kelompok tidak valid.');return g}
function finType(t,tx=false){if(!Object.hasOwn(FIN_TYPES,t)||tx&&t==='reserve')throw Error('Jenis tidak valid.');return t}
function finList(kind){return r3list('finance'+kind,false)}
function finRecord(kind,id){return r3get('finance'+kind,id)}
function finPut(kind,id,data){putR3('finance'+kind,id,'personal','Keuangan · '+(data.label||data.category||'Pengaturan'),data)}
function finDel(kind,id){delR3('finance'+kind,id)}
function finUnlocked(){return mode==='cloud'||mode==='local'}
function finRequire(){if(!finUnlocked())throw Error('Buka vault terenkripsi sebelum menggunakan Keuangan.')}
function finCurrent(){if(!finValidCycle(finPeriod))finPeriod=finCycle();return finPeriod}
function finBudgets(c=finCurrent()){return finList('budget').filter(x=>x.cycle===c)}
function finTxs(c=finCurrent()){return finList('tx').filter(x=>finValidDate(x.date)&&finCycle(x.date)===c).sort((a,b)=>b.date.localeCompare(a.date)||b.updated.localeCompare(a.updated))}
function finPosted(c){return finTxs(c).filter(x=>x.state==='posted')}
function finDebtActive(d,c){const i=finMonthOffset(d.startCycle,c);return i>=0&&i<d.months}
function finDebts(c){return finList('debt').filter(d=>finValidCycle(d.startCycle)&&Number.isInteger(d.months)&&finDebtActive(d,c))}
function finPlanned(c){return [...finBudgets(c),...finDebts(c).map(d=>({id:d.id,cycle:c,group:d.group,type:'debt',category:'Cicilan utang',label:d.label,amount:d.amount,note:'Jadwal cicilan '+(finMonthOffset(d.startCycle,c)+1)+' / '+d.months,auto:true}))]}
function finTotals(rows){let z={income:0,expense:0,debt:0,saving:0,reserve:0};for(const r of rows)if(Object.hasOwn(z,r.type)&&Number.isSafeInteger(r.amount)&&r.amount>0)z[r.type]+=r.amount;return z}
function finBalance(t){return t.income-t.expense-t.debt-t.saving}
function finCalc(c){const p=finTotals(finPlanned(c)),a=finTotals(finPosted(c)),pending=finTotals(finTxs(c).filter(x=>x.state==='pending'));return {p,a,pending,afterLiving:p.income-p.expense,afterDebt:p.income-p.expense-p.debt,balance:finBalance(p),free:finBalance(p)-p.reserve,actual:finBalance(a)}}
function finGroups(c){const pr=finPlanned(c),ar=finPosted(c);return FIN_GROUPS.map(group=>{const p=finTotals(pr.filter(x=>x.group===group)),a=finTotals(ar.filter(x=>x.group===group));return {group,budget:p.expense+p.reserve,actual:a.expense,p,a}})}
function finOpened(c){finPeriod=c;finTab='overview';finFilterGroup='all';finFilterType='all';finFilterStatus='all';render()}
function finPeriodMove(n){finPeriod=finShift(finCurrent(),n);render()}
function finSetPeriod(v){if(finValidCycle(v)){finPeriod=v;render()}}
function finSetTab(t){finTab=t;finFilterGroup='all';finFilterType='all';finFilterStatus='all';render()}
function finSelect(name,arr,val,extra=''){return '<select name="'+name+'" id="f-'+name+'" '+extra+'>'+options(arr,val)+'</select>'}
function finOwnerField(val='shared'){return '<label>Kelompok / untuk siapa</label>'+finSelect('group',FIN_GROUPS.map(g=>[g,finName(g)]),val)}
function finTypeField(val,tx=false){return '<label>Jenis</label>'+finSelect('type',Object.entries(FIN_TYPES).filter(([k])=>!tx||k!=='reserve'),val,'onchange="finChangeType(this.value,'+(tx?'true':'false')+')"')}
function finCatField(type,cat='',custom=''){const list=FIN_CATS[type]||['Lainnya'],selected=list.includes(cat)?cat:cat?'__custom':list[0];return '<label>Kategori</label>'+finSelect('category',list.map(x=>[x,x]).concat([['__custom','＋ Kategori sendiri']]),selected,'onchange="finCustomCategory(this.value)"')+'<div id="fin-custom" '+(selected==='__custom'?'':'hidden')+'>'+field('Nama kategori sendiri','customCategory',selected==='__custom'?cat:custom)+'</div>'}
function finCustomCategory(v){const el=$('#fin-custom');if(el)el.hidden=v!=='__custom'}
function finChangeType(t,tx){const box=$('#fin-category-box');if(box)box.innerHTML=finCatField(t);if(tx){const d=$('#fin-linkdebt');if(d)d.hidden=t!=='debt';const s=$('#fin-sharedapproval');if(s)s.hidden=t!=='expense'||$('#f-group').value!=='shared'}}
function finChangeGroup(t){const s=$('#fin-sharedapproval');if(s)s.hidden=t!=='shared'||$('#f-type').value!=='expense'}
function finFormCat(f){return finTxt(f.category==='__custom'?f.customCategory||'':f.category,100,true)}
function finAmtField(val=''){return '<label for="f-amount">Nominal (Rp)</label><input id="f-amount" name="amount" type="number" inputmode="numeric" min="1" max="1000000000000" step="1" value="'+esc(val||'')+'" required><div class="small" id="fin-amount-format"></div>'}
function finActionButtons(deleteFn,saveText='Simpan'){return '<div class="sheet-actions">'+(deleteFn?'<button type="button" class="secondary danger" onclick="'+deleteFn+'">Hapus</button>':'')+'<button class="primary" type="submit">'+saveText+'</button></div>'}
function finFormSetup(){const amount=$('#f-amount'),label=$('#fin-amount-format');if(amount&&label){const show=()=>label.textContent=amount.value?finMoney(Number(amount.value)):'';amount.oninput=show;show()}}
function finTabButtons(){return '<div class="fin-tabs">'+[['overview','Ringkasan'],['budget','Anggaran'],['tx','Transaksi'],['debt','Cicilan']].map(([k,t])=>'<button class="'+(finTab===k?'active':'')+'" onclick="finSetTab(\''+k+'\')">'+t+'</button>').join('')+'</div>'}
function finance(){
 if(!finUnlocked())return heading('Keuangan','Vault pribadi')+'<div class="panel fin-pad">'+empty('Buka vault terenkripsi','Gunakan Private Sync atau vault lokal terenkripsi sebelum mencatat informasi keuangan. Data tidak akan disimpan ke ruang lama tanpa enkripsi.')+'<button class="primary full" onclick="openCloud()">Buka Private Sync</button></div>';
 const c=finCurrent(),local=mode==='local';
 return '<div class="page-head"><div><h1>Keuangan</h1><p class="sub">Siklus gajian · tanggal 25–24</p></div><button class="secondary" onclick="finSettings()">Pengaturan</button></div>'+
 '<div class="fin-period panel"><button class="iconbtn" aria-label="Periode sebelumnya" onclick="finPeriodMove(-1)">‹</button><div><b>'+esc(finLabel(c))+'</b><label class="fin-month-label">Pilih bulan mulai <input type="month" value="'+c+'" onchange="finSetPeriod(this.value)" aria-label="Bulan awal siklus"></label></div><button class="iconbtn" aria-label="Periode berikutnya" onclick="finPeriodMove(1)">›</button></div>'+
 (c!==finCycle()?'<button class="link fin-current" onclick="finOpened(finCycle())">Kembali ke periode berjalan</button>':'')+
 (local?'<p class="fin-local">Vault lokal: belum disinkronkan ke perangkat lain.</p>':'')+
 finTabButtons()+({overview:finOverview,budget:finBudgetPage,tx:finTxPage,debt:finDebtPage}[finTab]||finOverview)(c)
}
function finLine(label,a,b='',cls=''){return '<div class="fin-line '+cls+'"><span>'+esc(label)+'</span><b>'+esc(a)+'</b>'+(b!==''?'<span>'+esc(b)+'</span>':'')+'</div>'}
function finProgress(actual,budget){const pct=budget?Math.round(actual/budget*100):0;return '<div class="fin-progress"><i class="'+(actual>budget?'over':'')+'" style="width:'+Math.min(100,Math.max(0,pct))+'%"></i></div>'}
function finOverview(c){
 const {p,a,pending,afterLiving,afterDebt,balance,free,actual}=finCalc(c);
 const group=finGroups(c).map(g=>'<div class="fin-group"><div class="fin-group-head"><b>'+esc(finName(g.group))+'</b><span>'+finMoney(g.actual)+' / '+finMoney(g.budget)+'</span></div>'+finProgress(g.actual,g.budget)+'<div class="fin-group-foot"><span>Realisasi pengeluaran</span><b class="'+(g.budget-g.actual<0?'fin-neg':'')+'">Sisa '+finMoney(g.budget-g.actual)+'</b></div></div>').join('');
 const costs=finPosted(c).filter(x=>x.type==='expense'),cat=new Map;for(const x of costs)cat.set(x.category,(cat.get(x.category)||0)+x.amount);
 const cats=[...cat.entries()].sort((x,y)=>y[1]-x[1]).slice(0,6).map(([k,v])=>'<div class="fin-category-row"><div class="fin-group-head"><span>'+esc(k)+'</span><b>'+finMoney(v)+'</b></div>'+finProgress(v,a.expense)+'</div>').join('');
 return '<div class="fin-hero"><div class="eyebrow">Saldo realisasi siklus</div><h1>'+finMoney(actual)+'</h1><p>Arus kas tercatat, bukan saldo rekening</p><div class="fin-hero-pair"><div><span>Uang masuk aktual</span><strong>'+finMoney(a.income)+'</strong></div><div><span>Uang keluar & alokasi aktual</span><strong>'+finMoney(a.expense+a.debt+a.saving)+'</strong></div></div></div>'+
 '<div class="button-row"><button class="primary" onclick="finEditTx(null,\'income\')">＋ Pemasukan</button><button class="secondary" onclick="finEditTx(null,\'expense\')">＋ Pengeluaran</button></div>'+
 '<section class="section"><div class="section-head"><h2>Rencana vs realisasi</h2><button class="link" onclick="finSetTab(\'budget\')">Atur anggaran ›</button></div><div class="panel fin-table fin-pad"><div class="fin-line fin-table-head"><span>Komponen</span><span>Rencana</span><span>Aktual</span></div>'+
 finLine('Pemasukan',finMoney(p.income),finMoney(a.income))+
 finLine('Pengeluaran hidup',finMoney(p.expense),finMoney(a.expense))+
 finLine('Sisa setelah biaya hidup',finMoney(afterLiving),finMoney(a.income-a.expense),'fin-subtotal')+
 finLine('Cicilan utang',finMoney(p.debt),finMoney(a.debt))+
 finLine('Sisa setelah cicilan',finMoney(afterDebt),finMoney(a.income-a.expense-a.debt),'fin-subtotal')+
 finLine('Alokasi tabungan',finMoney(p.saving),finMoney(a.saving))+
 finLine('Saldo setelah tabungan',finMoney(balance),finMoney(actual),'fin-subtotal')+
 finLine('Cadangan direncanakan',finMoney(p.reserve),'—')+
 finLine('Belum dialokasikan',finMoney(free),'—','fin-total '+(free<0?'fin-neg':''))+
 '<p class="small">Cadangan adalah batas alokasi, bukan pengeluaran. Tabungan mengurangi kas yang tersedia untuk dibelanjakan, bukan biaya konsumsi.</p></div></section>'+
 '<section class="section"><div class="section-head"><h2>Anggaran per kelompok</h2></div><div class="panel fin-pad">'+group+'<p class="small">Perbandingan biaya hidup dan cadangan. Cicilan dan tabungan dilaporkan terpisah.</p></div></section>'+
 (pending.expense?'<div class="panel fin-alert fin-pad"><b>Belum direalisasikan: '+finMoney(pending.expense)+'</b><p class="small">Pengeluaran pending belum masuk saldo aktual.</p><button class="link" onclick="finSetTab(\'tx\');finFilterStatus=\'pending\';render()">Lihat permintaan / rencana ›</button></div>':'')+
 '<section class="section"><div class="section-head"><h2>Pengeluaran aktual terbesar</h2><button class="link" onclick="finSetTab(\'tx\')">Lihat transaksi ›</button></div><div class="panel fin-pad">'+(cats||empty('Belum ada pengeluaran','Tambahkan transaksi setelah pembayaran benar-benar terjadi.'))+'</div></section>'+
 '<div class="button-row"><button class="secondary" onclick="finSetTab(\'debt\')">Cicilan & komitmen</button><button class="secondary" onclick="finSettings()">Impor rencana / pengaturan</button></div>'
}
function finFilterButtons(includeStatus=false){return '<div class="fin-filters"><label>Kelompok<select onchange="finFilterGroup=this.value;render()">'+options([['all','Semua kelompok'],...FIN_GROUPS.map(g=>[g,finName(g)])],finFilterGroup)+'</select></label><label>Jenis<select onchange="finFilterType=this.value;render()">'+options([['all','Semua jenis'],...Object.entries(FIN_TYPES).filter(([k])=>!includeStatus||k!=='reserve')],finFilterType)+'</select></label>'+(includeStatus?'<label>Status<select onchange="finFilterStatus=this.value;render()">'+options([['all','Semua'],['posted','Realisasi'],['pending','Pending']],finFilterStatus)+'</select></label>':'')+'</div>'}
function finFilterRows(rows){return rows.filter(x=>(finFilterGroup==='all'||x.group===finFilterGroup)&&(finFilterType==='all'||x.type===finFilterType)&&(finFilterStatus==='all'||x.state===finFilterStatus))}
function finBudgetPage(c){
 const all=finPlanned(c),rows=finFilterRows(all),tot=finTotals(rows);return '<div class="button-row"><button class="primary" onclick="finEditBudget()">＋ Anggaran</button><button class="secondary" onclick="finCopyPrevious()">Salin periode sebelumnya</button></div>'+
 '<p class="sub">Anggaran hanya untuk periode ini. Cicilan terjadwal muncul otomatis selama durasinya; salinan bulanan tidak menyalin transaksi.</p>'+finFilterButtons()+
 '<div class="panel fin-pad"><div class="fin-group-head"><b>'+rows.length+' alokasi</b><span>Keluar & cadangan '+finMoney(tot.expense+tot.debt+tot.saving+tot.reserve)+'</span></div></div>'+
 Object.entries(FIN_TYPES).map(([type,title])=>{const rs=rows.filter(x=>x.type===type);if(!rs.length)return '';return '<section class="section"><div class="section-head"><h2>'+title+'</h2><b>'+finMoney(rs.reduce((n,x)=>n+x.amount,0))+'</b></div><div class="panel">'+rs.map(x=>'<button class="fin-row" onclick="'+(x.auto?'finEditDebt(\''+x.id+'\')':'finEditBudget(\''+x.id+'\')')+'"><div class="fin-row-main"><b>'+esc(x.label||x.category)+'</b><span>'+esc(finName(x.group))+' · '+esc(x.category)+(x.auto?' · Terjadwal':'')+'</span>'+(x.note?'<span>'+esc(x.note)+'</span>':'')+'</div><strong>'+finMoney(x.amount)+'</strong><span class="fin-chevron">›</span></button>').join('')+'</div></section>'}).join('')+
 (rows.length?'':'<div class="panel fin-pad">'+empty('Belum ada anggaran','Tambah anggaran, impor rencana pribadi atau salin periode sebelumnya.')+'</div>')+
 '<section class="section"><div class="section-head"><h2>Perbandingan kategori</h2></div>'+finCategoryCompare(c)+'</section>'
}
function finCategoryCompare(c){
 const g=finFilterGroup,pr=finPlanned(c).filter(x=>x.type==='expense'&&(g==='all'||x.group===g)),ar=finPosted(c).filter(x=>x.type==='expense'&&(g==='all'||x.group===g));let m=new Map;for(const [rows,k] of [[pr,'budget'],[ar,'actual']])for(const r of rows){if(!m.has(r.category))m.set(r.category,{budget:0,actual:0});m.get(r.category)[k]+=r.amount}
 return '<div class="panel fin-pad fin-table"><div class="fin-line fin-table-head"><span>Kategori biaya hidup</span><span>Rencana</span><span>Aktual</span></div>'+([...m.entries()].sort((a,b)=>b[1].budget-a[1].budget||b[1].actual-a[1].actual).map(([k,v])=>finLine(k,finMoney(v.budget),finMoney(v.actual),v.actual>v.budget?'fin-neg':'')).join('')||'<p class="small">Belum ada data kategori.</p>')+'<p class="small">Kategori tanpa rincian anggaran dapat terlihat melebihi rencana. Periksa juga total kelompok.</p></div>'
}
function finEditBudget(id=null){
 finRequire();const x=id?finRecord('budget',id):null;if(id&&!x)return;
 const p=x||{cycle:finCurrent(),type:'expense',group:'self',category:'Makan & minum',label:'',amount:'',note:''};
 openSheet(x?'Edit anggaran':'Tambah anggaran','<form id="editform">'+field('Judul / rincian','label',p.label,'text',true)+finTypeField(p.type)+finOwnerField(p.group)+'<div id="fin-category-box">'+finCatField(p.type,p.category)+'</div>'+finAmtField(p.amount)+area('Catatan','note',p.note)+'<p class="small">Periode: '+esc(finLabel(p.cycle))+'</p>'+finActionButtons(x?'finDelete(\'budget\',\''+x.id+'\')':null,'Simpan anggaran')+'</form>'+(x&&x.type!=='reserve'?'<button class="secondary full" onclick="finTxFromBudget(\''+x.id+'\')">Catat realisasi dari anggaran ini</button>':''));
 finFormSetup();r3submit(async f=>{finRequire();const row={cycle:p.cycle,type:finType(f.type),group:finGroup(f.group),category:finFormCat(f),label:finTxt(f.label,180,true),amount:finPositive(Number(f.amount)),note:finTxt(f.note||'',1500),origin:p.origin||''};finPut('budget',x?.id||'rfb-'+uid(),row);await saveR3('Anggaran disimpan')})
}
async function finCopyPrevious(){
 finRequire();const c=finCurrent(),prev=finShift(c,-1),rows=finBudgets(prev);
 if(!rows.length){alert('Tidak ada anggaran manual pada periode sebelumnya.');return}
 if(finBudgets(c).length){alert('Periode ini sudah memiliki anggaran. Untuk menghindari penggandaan, salin hanya ke periode yang masih kosong.');return}
 if(!confirm('Salin '+rows.length+' alokasi dari '+finLabel(prev)+' ke '+finLabel(c)+' sebagai rencana yang dapat diedit? Transaksi dan cicilan otomatis tidak disalin.'))return;
 for(const x of rows){const origin=x.origin||x.id;const id='rfb-copy-'+c+'-'+origin;finPut('budget',id,{cycle:c,type:x.type,group:x.group,category:x.category,label:x.label,amount:x.amount,note:x.note||'',origin})}
 await saveR3('Rencana disalin',false)
}
function finTxPage(c){
 const all=finTxs(c),rows=finFilterRows(all);const t=finTotals(rows.filter(x=>x.state==='posted'));
 return '<div class="button-row"><button class="primary" onclick="finEditTx(null,\'income\')">＋ Pemasukan</button><button class="secondary" onclick="finEditTx(null,\'expense\')">＋ Pengeluaran</button><button class="secondary" onclick="finEditTx(null,\'saving\')">＋ Tabungan</button><button class="secondary" onclick="finEditTx(null,\'debt\')">＋ Cicilan</button></div>'+finFilterButtons(true)+
 '<div class="panel fin-pad"><div class="fin-group-head"><b>'+rows.length+' transaksi</b><span>Arus kas '+finMoney(finBalance(t))+'</span></div><p class="small">Ringkasan hanya dari transaksi realisasi yang sedang difilter.</p></div>'+
 '<section class="section"><div class="section-head"><h2>Riwayat</h2></div><div class="panel">'+(rows.length?rows.map(x=>'<button class="fin-row" onclick="finEditTx(\''+x.id+'\')"><div class="fin-row-main"><b>'+esc(x.label||x.category)+'</b><span>'+esc(fmt(x.date))+' · '+esc(finName(x.group))+' · '+esc(x.category)+'</span><span class="'+(x.state==='pending'?'fin-pending':'')+'">'+(x.state==='pending'?'Pending':'Realisasi')+(x.group==='shared'&&x.type==='expense'?' · Persetujuan '+((x.approvalSelf?1:0)+(x.approvalPartner?1:0))+'/2':'')+'</span></div><strong class="'+(x.type==='income'?'fin-pos':x.state==='pending'?'fin-muted':'')+'">'+(x.type==='income'?'+':'−')+finMoney(x.amount)+'</strong><span class="fin-chevron">›</span></button>').join(''):empty('Belum ada transaksi','Tambahkan pemasukan, pengeluaran, cicilan atau alokasi tabungan.'))+'</div></section>'
}
function finTxFromBudget(id){const b=finRecord('budget',id);if(b&&b.type!=='reserve')finEditTx(null,b.type,'',b)}
function finEditTx(id=null,type='expense',debtId='',preset=null){
 finRequire();const x=id?finRecord('tx',id):null;if(id&&!x)return;const d=debtId?finRecord('debt',debtId):null,c=finCurrent();
 const p=x||{type,group:preset?.group||d?.group||'self',date:c===finCycle()?today():finStart(c),category:preset?.category||FIN_CATS[type][0],label:preset?.label||d?.label||'',amount:preset?.amount||d?.amount||'',note:preset?.note||'',state:preset?.group==='shared'&&type==='expense'?'pending':'posted',approvalSelf:false,approvalPartner:false,debtId:d?.id||''};
 const debts=finList('debt');
 openSheet(x?'Edit transaksi':'Tambah transaksi','<form id="editform">'+field('Keterangan','label',p.label,'text',true)+finTypeField(p.type,true)+'<label>Kelompok / untuk siapa</label>'+finSelect('group',FIN_GROUPS.map(g=>[g,finName(g)]),p.group,'onchange="finChangeGroup(this.value)"')+'<div id="fin-category-box">'+finCatField(p.type,p.category)+'</div>'+field('Tanggal transaksi / rencana','date',p.date,'date',true)+finAmtField(p.amount)+'<label>Status</label>'+finSelect('state',[['posted','Realisasi (sudah terjadi)'],['pending','Pending (belum terjadi)']],p.state)+'<div id="fin-linkdebt" '+(p.type==='debt'?'':'hidden')+'><label>Hubungkan dengan jadwal cicilan (opsional)</label>'+finSelect('debtId',[['','Tidak ditautkan'],...debts.map(z=>[z.id,z.label])],p.debtId||'')+'</div>'+
 '<div id="fin-sharedapproval" class="fin-approval" '+(p.group==='shared'&&p.type==='expense'?'':'hidden')+'><b>Persetujuan pengeluaran bersama</b><label class="checklabel"><input type="checkbox" name="approvalSelf" '+(p.approvalSelf?'checked':'')+'> '+esc(finName('self'))+' menyetujui</label><label class="checklabel"><input type="checkbox" name="approvalPartner" '+(p.approvalPartner?'checked':'')+'> '+esc(finName('partner'))+' menyetujui</label><p class="small">Centang setelah komunikasi bersama. Ini pencatatan manual, bukan persetujuan akun kedua; jika belum sepakat, simpan sebagai Pending.</p></div>'+area('Catatan','note',p.note)+finActionButtons(x?'finDelete(\'tx\',\''+x.id+'\')':null,'Simpan transaksi')+'</form>');
 finFormSetup();r3submit(async f=>{finRequire();const t=finType(f.type,true),g=finGroup(f.group);if(!finValidDate(f.date))throw Error('Tanggal tidak valid.');if(!['posted','pending'].includes(f.state))throw Error('Status tidak valid.');const shared=g==='shared'&&t==='expense',ap1=shared&&f.approvalSelf==='on',ap2=shared&&f.approvalPartner==='on';if(shared&&f.state==='posted'&&(!ap1||!ap2))throw Error('Pengeluaran bersama harus disetujui kedua pihak sebelum dicatat sebagai realisasi (atau simpan Pending).');let link=t==='debt'?f.debtId||'':'';if(link&&!finRecord('debt',link))throw Error('Jadwal cicilan tidak ditemukan.');finPut('tx',x?.id||'rft-'+uid(),{type:t,group:g,date:f.date,category:finFormCat(f),label:finTxt(f.label,180,true),amount:finPositive(Number(f.amount)),note:finTxt(f.note||'',1500),state:f.state,approvalSelf:ap1,approvalPartner:ap2,debtId:link});finPeriod=finCycle(f.date);await saveR3('Transaksi disimpan')})
}
function finDebtProgress(d){const rows=finList('tx').filter(x=>x.type==='debt'&&x.state==='posted'&&x.debtId===d.id),by=new Map;for(const x of rows){const c=finCycle(x.date);if(finDebtActive(d,c))by.set(c,(by.get(c)||0)+x.amount)}const full=[...by.values()].filter(n=>n>=d.amount).length;return {paid:rows.reduce((n,x)=>n+x.amount,0),full,total:d.amount*d.months}}
function finDebtPage(c){
 const all=finList('debt');return '<div class="button-row"><button class="primary" onclick="finEditDebt()">＋ Jadwal cicilan</button><button class="secondary" onclick="finEditTx(null,\'debt\')">＋ Catat pembayaran</button></div><p class="sub">Jadwal tetap masuk anggaran pada siklus aktif. Catat realisasi secara manual dan tautkan transaksi ke jadwalnya.</p>'+
 (all.length?all.map(d=>{const p=finDebtProgress(d),i=finMonthOffset(d.startCycle,c),active=finDebtActive(d,c),pay=finPosted(c).filter(x=>x.type==='debt'&&x.debtId===d.id).reduce((s,x)=>s+x.amount,0);return '<article class="panel fin-pad fin-debt-card"><div class="fin-group-head"><h2>'+esc(d.label)+'</h2><button class="link" onclick="finEditDebt(\''+d.id+'\')">Edit</button></div><p class="sub">'+esc(finName(d.group))+' · '+esc(finLabel(d.startCycle))+' hingga '+esc(finLabel(finShift(d.startCycle,d.months-1)))+'</p><div class="fin-debt-amount"><b>'+finMoney(d.amount)+'</b><span>/ siklus</span></div>'+finProgress(p.full,d.months)+'<div class="fin-group-foot"><span>'+p.full+' / '+d.months+' siklus terbayar penuh</span><b>'+finMoney(p.paid)+' tercatat</b></div><div class="fin-debt-detail">'+finLine('Total jadwal pembayaran',finMoney(p.total))+finLine('Sisa jadwal nominal',finMoney(Math.max(0,p.total-p.paid)))+finLine('Siklus ini',active?'Siklus '+(i+1)+' / '+d.months:i<0?'Belum mulai':'Jadwal berakhir')+finLine('Realisasi siklus ini',finMoney(pay))+'</div>'+(d.note?'<p class="small">'+esc(d.note)+'</p>':'')+'<button class="secondary full" onclick="finEditTx(null,\'debt\',\''+d.id+'\')">Catat pembayaran</button><p class="small">Nominal jadwal, bukan sisa pokok pinjaman. Bunga/biaya tidak dihitung otomatis.</p></article>'}).join(''):'<div class="panel fin-pad">'+empty('Belum ada jadwal cicilan','Tambah nominal per siklus, tanggal awal, dan jumlah siklus pembayaran.')+'</div>')
}
function finEditDebt(id=null){
 finRequire();const x=id?finRecord('debt',id):null;if(id&&!x)return;const p=x||{label:'',group:'shared',startCycle:finCurrent(),amount:'',months:12,note:''};
 openSheet(x?'Edit jadwal cicilan':'Jadwal cicilan baru','<form id="editform">'+field('Nama cicilan','label',p.label,'text',true)+finOwnerField(p.group)+'<label>Bulan mulai (tgl 25)</label><input type="month" name="startCycle" value="'+esc(p.startCycle)+'" required>'+finAmtField(p.amount)+'<label>Jumlah siklus / bulan</label><input name="months" type="number" inputmode="numeric" min="1" max="360" value="'+p.months+'" required>'+area('Catatan','note',p.note)+'<p class="small">Perubahan jadwal memengaruhi anggaran seluruh periode terkait; transaksi pembayaran yang sudah tercatat tetap ada. Hapus hanya jika belum ada transaksi tertaut.</p>'+finActionButtons(x?'finDelete(\'debt\',\''+x.id+'\')':null,'Simpan jadwal')+'</form>');
 finFormSetup();r3submit(async f=>{finRequire();const months=Number(f.months);if(!finValidCycle(f.startCycle)||!Number.isInteger(months)||months<1||months>360)throw Error('Bulan mulai atau durasi tidak valid.');finPut('debt',x?.id||'rfd-'+uid(),{label:finTxt(f.label,180,true),group:finGroup(f.group),startCycle:f.startCycle,amount:finPositive(Number(f.amount)),months,note:finTxt(f.note||'',1500)});await saveR3('Jadwal disimpan')})
}
async function finDelete(kind,id){finRequire();if(!['budget','tx','debt'].includes(kind)||!finRecord(kind,id))return;if(kind==='debt'&&finList('tx').some(x=>x.debtId===id)){alert('Tidak dapat menghapus jadwal yang sudah memiliki transaksi terkait. Edit jadwal atau lepaskan tautan transaksi terlebih dahulu.');return}if(!confirm('Hapus isian ini? Data keuangan lain tidak ikut dihapus.'))return;finDel(kind,id);await saveR3('Isian dihapus')}
function finSettings(){
 finRequire();const lab=finNames();openSheet('Pengaturan keuangan','<form id="editform">'+field('Nama kelompok 1','self',lab.self,'text',true)+field('Nama kelompok 2','partner',lab.partner,'text',true)+field('Nama kelompok bersama','shared',lab.shared,'text',true)+'<p class="small">Siklus selalu dimulai tanggal 25 dan berakhir tanggal 24 bulan berikutnya. Semua isian keuangan ada di ruang Pribadi dan vault yang sama.</p><button type="submit" class="primary full">Simpan nama kelompok</button></form><div class="fin-import"><h3>Impor rencana anggaran pribadi</h3><p class="sub">Pilih file JSON rencana Ruang Finance dari perangkat. File diproses lokal; tidak diunggah ke GitHub. Impor hanya ke periode tanpa anggaran manual dan tanpa jadwal cicilan aktif, untuk menghindari tumpang tindih.</p><input type="file" id="fin-import-file" accept=".json,application/json" onchange="finImportFile(this)"><p class="small">File rencana merupakan data pribadi (plain JSON). Setelah impor ke vault, jangan simpan salinan di lokasi publik.</p></div>');
 r3submit(async f=>{finRequire();finPut('config','rf-config',{labels:Object.fromEntries(FIN_GROUPS.map(g=>[g,finTxt(f[g],45,true)]))});await saveR3('Nama kelompok disimpan')})
}
function finParseTemplate(raw){
 if(!raw||raw.format!=='ruang-finance-plan-v1'||!finValidCycle(raw.cycle)||!Array.isArray(raw.budgets)||raw.budgets.length<1||raw.budgets.length>120||!Array.isArray(raw.debts)||raw.debts.length>20)throw Error('Format rencana keuangan tidak valid.');
 const labels=Object.fromEntries(FIN_GROUPS.map(g=>[g,finTxt(raw.labels?.[g]||FIN_DEFAULT_LABELS[g],45,true)]));
 const budgets=raw.budgets.map(x=>({cycle:raw.cycle,type:finType(x.type),group:finGroup(x.group),category:finTxt(x.category,100,true),label:finTxt(x.label,180,true),amount:finPositive(x.amount),note:finTxt(x.note||'',1500)}));
 const debts=raw.debts.map(x=>{if(!finValidCycle(x.startCycle)||!Number.isInteger(x.months)||x.months<1||x.months>360)throw Error('Jadwal cicilan dalam file tidak valid.');return {label:finTxt(x.label,180,true),group:finGroup(x.group),startCycle:x.startCycle,amount:finPositive(x.amount),months:x.months,note:finTxt(x.note||'',1500)}});
 return {cycle:raw.cycle,labels,budgets,debts}
}
async function finImportTemplate(raw){
 finRequire();const d=finParseTemplate(raw);
 if(finBudgets(d.cycle).length||finDebts(d.cycle).length||d.debts.length&&finList('debt').length)throw Error('Sudah ada anggaran atau jadwal cicilan yang dapat tumpang tindih. Impor dibatalkan tanpa perubahan. Gunakan penambahan/edit manual.');
 const totals=finTotals([...d.budgets,...d.debts.filter(x=>finDebtActive(x,d.cycle)).map(x=>({...x,type:'debt'}))]);
 if(!confirm('Impor rencana '+finLabel(d.cycle)+'?\nPemasukan '+finMoney(totals.income)+'\nBiaya hidup '+finMoney(totals.expense)+'\nCicilan '+finMoney(totals.debt)+'\nTabungan '+finMoney(totals.saving)+'\nCadangan '+finMoney(totals.reserve)+'\nTidak ada transaksi aktual yang akan dibuat.'))return false;
 if(!finRecord('config','rf-config'))finPut('config','rf-config',{labels:d.labels});
 // Deterministic keys avoid duplicate imports of the same plan on two devices.
 for(let i=0;i<d.budgets.length;i++)finPut('budget','rfb-import-'+d.cycle+'-'+i,d.budgets[i]);
 for(let i=0;i<d.debts.length;i++)finPut('debt','rfd-import-'+d.cycle+'-'+i,d.debts[i]);
 finPeriod=d.cycle;finTab='overview';finFilterGroup='all';finFilterType='all';finFilterStatus='all';return await saveR3('Rencana pribadi diimpor')
}
async function finImportFile(input){try{finRequire();const f=input.files?.[0];if(!f)return;if(f.size>150000)throw Error('File rencana terlalu besar.');const raw=JSON.parse(await f.text());await finImportTemplate(raw)}catch(e){alert(e.message||'Impor gagal.')}finally{input.value=''}}
Object.assign(icons,{finance:'<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 9h20m-5 5h2"/><circle cx="17.5" cy="14" r=".5"/>'});
