'use strict';
// Structured records use the existing encrypted notes schema. A v2 client preserves the records.
const R3='__ruang3:';
const isR3=n=>typeof n.category==='string'&&n.category.startsWith(R3);
const validId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,150}$/.test(x);
const r3date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&!isNaN(dateObj(x));
function record(kind,id){return db.notes.find(n=>n.id===id&&n.category===R3+kind)}
function parseR3(n){try{const x=JSON.parse(n.body);return x&&typeof x==='object'&&!Array.isArray(x)?{...x,id:n.id,space:n.space,updated:n.updated}:null}catch{return null}}
function r3list(kind,filtered=true){return db.notes.filter(n=>n.category===R3+kind&&(!filtered||scope(n))).map(parseR3).filter(Boolean)}
function r3get(kind,id){return parseR3(record(kind,id)||{})}
function putR3(kind,id,room,title,data){
 if(!validId(id)||!['work','personal'].includes(room))throw Error('Data tidak valid.');
 const n={id,title:'Ruang · '+title,space:room,date:today(),updated:new Date().toISOString(),type:'plain',category:R3+kind,body:JSON.stringify(data),cues:'',summary:''};
 const old=db.notes.findIndex(x=>x.id===id);if(old>=0)db.notes[old]=n;else db.notes.push(n);return n;
}
function delR3(kind,id){db.notes=db.notes.filter(n=>!(n.id===id&&n.category===R3+kind))}
async function saveR3(message='Tersimpan',close=true){
 const ok=await save();if(ok){if(close)closeSheet();render();if(message)toast(message)}else alert('Penyimpanan belum berhasil. Jangan tutup aplikasi.');return ok;
}
function r3room(){return space==='work'?'work':'personal'}
function formRoom(room=r3room()){return '<label for="f-room">Ruang</label><select name="room" id="f-room">'+options([['personal','Pribadi'],['work','Kerja']],room)+'</select>'}
function r3submit(handler){const f=$('#editform');f.onsubmit=async e=>{e.preventDefault();const btn=f.querySelector('button[type=submit]');if(btn.disabled)return;btn.disabled=true;try{await handler(Object.fromEntries(new FormData(f)),f)}catch(err){alert(err.message||'Tidak dapat menyimpan data.')}finally{btn.disabled=false}}}
function gbutton(text,fn,cls='secondary'){return '<button type="button" class="'+cls+'" onclick="'+fn+'">'+text+'</button>'}
Object.assign(icons,{
 more:'<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>',
 habit:'<rect x="4" y="3" width="16" height="18" rx="3"/><path d="m8 12 3 3 5-6M8 7h8"/>',
 knowledge:'<path d="M12 6c-3-3-6-3-10-2v16c4-1 7-1 10 2 3-3 6-3 10-2V4c-4-1-7-1-10 2zm0 0v16"/>',
 travel:'<rect x="4" y="7" width="16" height="14" rx="3"/><path d="M8 7V4h8v3M9 10v8m6-8v8"/>',
 chart:'<path d="M4 20V9m6 11V4m6 16v-7m5 7H2"/>',
 arrow:'<path d="m9 6 6 6-6 6"/>'
});
function moduleTile(page,title,sub,icon,style=''){return '<button class="module-tile '+style+'" onclick="setPage(\''+page+'\')"><i>'+ico(icon)+'</i><div><b>'+title+'</b><span>'+sub+'</span></div><em>›</em></button>'}
function more(){return heading('Lainnya','Kelola rutinitas, pembelajaran, dan perjalanan.')+'<div class="module-stack">'+moduleTile('planner','Planner','Perencanaan harian & mingguan','planner')+moduleTile('habits','Habit Tracker','Rutinitas, streak, konsistensi','habit')+moduleTile('knowledge','Book Insights','Baca, praktikkan, refleksikan','knowledge')+moduleTile('travel','Travel Planner','Itinerary, anggaran, agenda','travel')+moduleTile('finance','Keuangan','Anggaran, arus kas & cicilan','finance')+'</div>'}

// HABIT TRACKER — logs are compact monthly records rather than thousands of notes.
let habitDate=today(), habitHistory=false;
const weekDays=['Min','Sen','Sel','Rab','Kam','Jum','Sab'];
const habitTypes=['Ibadah','Kesehatan','Perawatan diri','Pengembangan diri','Pekerjaan','Keluarga','Lainnya'];
const slots=['Pagi','Siang','Sore','Malam','Fleksibel'];
const starters=[
 ['Sholat dhuha','Ibadah','Pagi','Sesuai waktu dhuha'],
 ['Olahraga','Kesehatan','Pagi','Durasi sesuai rencana pribadi'],
 ['Pakai sunscreen','Perawatan diri','Pagi','Sesuai kebutuhan'],
 ['Sit up','Kesehatan','Sore','Target pribadi'],
 ['Baca buku','Pengembangan diri','Malam','10 menit atau sesuai waktu'],
 ['Refleksi harian','Pengembangan diri','Malam','Apa yang baik dan apa yang perlu diperbaiki?']
];
function getHabit(id){return r3get('habit',id)}
function scheduled(h,d){
 if(!r3date(d)||!r3date(h.start)||d<h.start||(h.archived&&d>=h.archived)||(h.inactiveRanges||[]).some(x=>d>=x.from&&d<x.to))return false;
 const history=Array.isArray(h.schedules)?h.schedules.filter(x=>r3date(x.from)&&x.from<=d&&Array.isArray(x.days)).sort((a,b)=>a.from.localeCompare(b.from)):[];
 const days=history.length?history[history.length-1].days:Array.isArray(h.days)?h.days:[0,1,2,3,4,5,6];return days.includes(dateObj(d).getDay())
}
const monthKey=d=>d.slice(0,7);
function logKey(h,d){return 'rhlog-'+h.id+'-'+monthKey(d)}
function logDays(h,d){const r=r3get('habitlog',logKey(h,d));return r&&Array.isArray(r.days)?r.days.filter(x=>Number.isInteger(x)&&x>=1&&x<=31):[]}
function isDone(h,d){return logDays(h,d).includes(Number(d.slice(8,10)))}
function habitStreak(h,day=today()){
 let count=0, d=day;for(let i=0;i<1096;i++,d=addDay(d,-1)){
  if(d<h.start)break;if(!scheduled(h,d))continue;
  if(isDone(h,d))count++;else if(d===day&&day===today())continue;else break
 }return count
}
function habitStats(d=today()){const hs=r3list('habit').filter(h=>scheduled(h,d)),done=hs.filter(h=>isDone(h,d)).length;return {hs,done,total:hs.length}}
function periodStats(h,d){const start=d.slice(0,7)+'-01';let a=0,b=0;for(let x=start;x<=d;x=addDay(x,1))if(scheduled(h,x)){b++;if(isDone(h,x))a++}return {a,b}}
function habitWeek(d){const start=monday(d);return Array.from({length:7},(_,i)=>{const day=addDay(start,i),s=habitStats(day),future=day>today();return '<button class="habit-day '+(day===d?'selected ':'')+(future?'future':'')+'" onclick="setHabitDate(\''+day+'\')" '+(future?'disabled':'')+'><span>'+weekDays[dateObj(day).getDay()]+'</span><b>'+Number(day.slice(8))+'</b><small>'+(future?'—':s.total?s.done+'/'+s.total:'–')+'</small></button>'}).join('')}
function habitRow(h,d,compact=false){
 const done=isDone(h,d),stat=periodStats(h,d),streak=habitStreak(h,d);
 return '<div class="item habit-row '+(done?'completed':'')+'"><button class="check '+(done?'done':'')+'" aria-label="'+(done?'Batalkan check-in':'Tandai selesai')+'" onclick="toggleHabit(\''+h.id+'\',\''+d+'\')">'+(done?'✓':'')+'</button><button class="item-main" onclick="editHabit(\''+h.id+'\')"><b>'+esc(h.name)+'</b><div class="meta">'+esc(h.slot||'Fleksibel')+' · '+esc(h.type||'Lainnya')+(!compact&&h.target?' · '+esc(h.target):'')+'</div></button><div class="habit-score"><b>'+streak+'</b><small>streak</small>'+(compact?'':'<small>'+stat.a+'/'+stat.b+' bln</small>')+'</div></div>'
}
function setHabitDate(d){if(r3date(d)&&d<=today()){habitDate=d;render()}}
async function toggleHabit(id,d){
 const h=getHabit(id);if(!h||d>today()||!scheduled(h,d))return;const key=logKey(h,d),day=Number(d.slice(8)),set=new Set(logDays(h,d));set.has(day)?set.delete(day):set.add(day);
 // Retaining an empty log keeps the deletion represented for three-way merging.
 putR3('habitlog',key,h.space,'Habit check-in',{habitId:id,month:monthKey(d),days:[...set].sort((a,b)=>a-b)});
 await saveR3('',false)
}
function habits(){
 const d=habitDate>today()?today():habitDate,stat=habitStats(d),hs=[...stat.hs].sort((a,b)=>slots.indexOf(a.slot)-slots.indexOf(b.slot)||a.name.localeCompare(b.name)),all=r3list('habit').filter(h=>!h.archived);
 const pct=stat.total?Math.round(stat.done/stat.total*100):0;
 return heading('Habit Tracker','Rutinitas kecil, konsistensi besar.')+'<div class="hero habit-hero"><div class="eyebrow">'+esc(full(d))+'</div><h1>'+stat.done+' / '+stat.total+'</h1><p>Rutinitas selesai · '+pct+'%</p><div class="progress"><i style="width:'+pct+'%"></i></div></div><div class="date-nav habit-nav"><button class="iconbtn" onclick="setHabitDate(addDay(habitDate,-7))" aria-label="Minggu sebelumnya">‹</button><button class="link" onclick="setHabitDate(today())">Hari ini</button><button class="iconbtn" onclick="setHabitDate(addDay(habitDate,7)>today()?today():addDay(habitDate,7))" aria-label="Minggu berikutnya">›</button></div><div class="habit-week">'+habitWeek(d)+'</div><div class="section"><div class="section-head"><h2>Rutinitas '+(d===today()?'hari ini':fmt(d))+'</h2><button class="primary" onclick="editHabit()">＋ Habit</button></div><div class="panel">'+(hs.length?hs.map(h=>habitRow(h,d)).join(''):empty('Belum ada rutinitas terjadwal','Tambah kebiasaan untuk hari ini.'))+'</div></div>'+(d===today()&&all.length===0?'<button class="secondary full" onclick="addHabitStarters()">Gunakan 6 contoh rutinitas pribadi</button>':'')+'<div class="section"><div class="section-head"><h2>Kelola kebiasaan</h2><button class="link" onclick="habitHistory=!habitHistory;render()">'+(habitHistory?'Aktif saja':'Tampilkan arsip')+'</button></div><div class="panel">'+(r3list('habit').filter(h=>habitHistory||!h.archived).map(h=>'<div class="item"><button class="item-main" onclick="editHabit(\''+h.id+'\')"><b>'+esc(h.name)+'</b><div class="meta">'+esc(h.type)+' · '+esc(h.slot)+' · '+(h.archived?'Diarsipkan':(Array.isArray(h.days)&&h.days.length===7?'Setiap hari':(h.days||[]).map(x=>weekDays[x]).join(', ')))+'</div></button><span class="small">›</span></div>').join('')||empty('Belum ada habit','Contoh tersedia di atas.'))+'</div></div>'
}
function editHabit(id){
 const h=id?getHabit(id):null;if(id&&!h)return;
 const v=h||{name:'',type:'Pengembangan diri',slot:'Pagi',start:today(),days:[0,1,2,3,4,5,6],target:'',space:r3room(),schedules:[]};
 const weekdays=[1,2,3,4,5,6,0].map(x=>'<label class="weekday-check"><input type="checkbox" name="day" value="'+x+'" '+((v.days||[]).includes(x)?'checked':'')+'><span>'+weekDays[x]+'</span></label>').join('');
 openSheet(h?'Edit kebiasaan':'Habit baru','<form id="editform">'+field('Nama kebiasaan','name',v.name,'text',true)+formRoom(v.space)+'<div class="form-row"><div><label>Kategori</label><select name="type">'+options(habitTypes.map(x=>[x,x]),v.type)+'</select></div><div><label>Waktu</label><select name="slot">'+options(slots.map(x=>[x,x]),v.slot)+'</select></div></div>'+field('Target pribadi (opsional)','target',v.target)+(h?'<label>Mulai</label><p class="sub">'+esc(fmt(v.start))+'</p><input type="hidden" name="start" value="'+esc(v.start)+'">':field('Mulai','start',v.start,'date',true))+'<label>Hari berulang</label><div class="weekday-grid">'+weekdays+'</div><p class="small">Perubahan jadwal berlaku mulai hari ini. Riwayat check-in tetap disimpan.</p><div class="sheet-actions">'+(h?'<button type="button" class="secondary" onclick="archiveHabit(\''+h.id+'\')">'+(h.archived?'Aktifkan lagi':'Arsipkan')+'</button>':'')+'<button class="primary" type="submit">Simpan habit</button></div></form>');
 r3submit(async(f,form)=>{
 const name=f.name.trim(),days=[...form.querySelectorAll('input[name=day]:checked')].map(x=>Number(x.value)).sort();if(!name||!days.length||!r3date(f.start))throw Error('Nama, tanggal mulai, dan minimal satu hari diperlukan.');
 let schedules=Array.isArray(v.schedules)?clone(v.schedules):[],changed=!h||!equal(days,h.days);
 if(changed){if(h&&!schedules.length)schedules.push({from:h.start,days:h.days});let at=h?today():f.start;schedules=schedules.filter(x=>x.from!==at);schedules.push({from:at,days})}
 const k=h?.id||'rh-'+uid();putR3('habit',k,f.room,name,{name,type:f.type,slot:f.slot,start:h?h.start:f.start,days,target:f.target.trim(),schedules,archived:h?.archived||'',inactiveRanges:h?.inactiveRanges||[]});
 // Keep monthly logs in the same space if habit was moved.
 for(const n of db.notes.filter(n=>n.category===R3+'habitlog'&&parseR3(n)?.habitId===k))n.space=f.room;
 await saveR3('Habit disimpan')
 })
}
async function archiveHabit(id){const h=getHabit(id);if(!h)return;if(!confirm(h.archived?'Aktifkan lagi kebiasaan ini?':'Arsipkan kebiasaan? Riwayat tidak dihapus.'))return;putR3('habit',id,h.space,h.name,{...h,archived:h.archived?'':today(),inactiveRanges:[...(h.inactiveRanges||[]),...(h.archived?[{from:h.archived,to:today()}]:[])]});await saveR3(h.archived?'Habit aktif':'Habit diarsipkan')}
async function addHabitStarters(){
 if(!confirm('Tambahkan enam contoh kebiasaan pribadi? Semuanya dapat diubah dan diarsipkan.'))return;
 const names=new Set(r3list('habit',false).map(h=>h.name.toLowerCase()));for(const [name,type,slot,target] of starters)if(!names.has(name.toLowerCase())){const id='rh-'+uid(),days=[0,1,2,3,4,5,6];putR3('habit',id,'personal',name,{name,type,slot,target,start:today(),days,schedules:[{from:today(),days}],archived:''})}
 space='personal';await saveR3('Contoh habit ditambahkan',false)
}

// BOOK INSIGHTS — original practical exercises inspired by high-level themes of the books.
const BOOKS=[
 ['managing','Managing Oneself','Peter F. Drucker','Self-management','https://hbr.org/2005/01/managing-oneself',[
  ['Kenali pola kontribusi terbaik','Amati situasi yang membuat kemampuan analitis dan kepemimpinanmu menghasilkan manfaat terbesar.','Catat 3 hasil kerja terbaik, kekuatan yang terlibat, dan buktinya.','work'],
  ['Selaraskan peran dengan nilai','Pilih pekerjaan dan cara berkontribusi yang cocok dengan nilai serta pola belajar sendiri.','Tinjau tanggung jawab minggu ini: satu hal yang perlu didelegasikan dan satu yang ingin dikuasai.','work']]],
 ['ted','Talk Like TED','Carmine Gallo','Komunikasi','https://www.carminegallo.com/books/talk-like-ted/',[
  ['Satu pesan yang jelas','Bangun presentasi berdasarkan satu gagasan utama, bukan kumpulan informasi.','Rekam penjelasan 90 detik tentang satu program distribusi: masalah, bukti, keputusan.','work'],
  ['Cerita menghidupkan data','Gunakan cerita nyata dan visual sederhana untuk membuat angka berarti.','Ubah satu slide laporan menjadi cerita pelanggan atau tim dengan angka pendukung.','work']]],
 ['hyperfocus','Hyperfocus','Chris Bailey','Fokus','https://www.penguinrandomhouse.com/books/562033/hyperfocus-by-chris-bailey/',[
  ['Pilih objek perhatian','Tentukan satu hasil yang ingin diselesaikan sebelum mulai bekerja.','Lakukan satu sesi fokus 35 menit dengan satu dokumen dan notifikasi nonaktif.','work'],
  ['Berikan ruang bagi ide','Waktu tenang tanpa tugas dapat membantu memunculkan hubungan antaride.','Jalan santai tanpa membuka HP selama 10 menit, lalu tulis ide yang muncul.','personal']]],
 ['artwar','The Art of War','Sun Tzu','Strategi','https://www.gutenberg.org/ebooks/66706',[
  ['Pahami situasi sebelum bertindak','Tentukan sasaran, keterbatasan, informasi yang belum diketahui, dan pilihan yang tersedia.','Buat peta risiko satu program: sumber daya, hambatan, alternatif, dan langkah pencegahan.','work'],
  ['Utamakan hasil tanpa konflik','Cari penyelesaian yang mencapai tujuan tanpa memperbesar friksi antarorang.','Siapkan alternatif kesepakatan yang menguntungkan dua pihak sebelum rapat koordinasi.','work']]],
 ['success','The Success Principles','Jack Canfield & Janet Switzer','Self-management','https://jackcanfield.com/blog/ask-for-what-you-want/',[
  ['Fokus pada respons yang bisa dikendalikan','Pisahkan faktor di luar kendali dan tindakan yang dapat diubah tanpa menyalahkan diri.','Pilih satu hambatan; tulis satu tindakan realistis yang dapat dikerjakan hari ini.','personal'],
  ['Target menjadi langkah nyata','Ubah tujuan luas menjadi indikator dan langkah terukur.','Tentukan satu target 90 hari dan aksi pertama dalam 48 jam.','personal']]],
 ['deepwork','Deep Work','Cal Newport','Fokus','https://www.hachettebookgroup.com/titles/cal-newport/deep-work/9781455586660/',[
  ['Lindungi waktu kerja mendalam','Beri tugas berpikir sulit waktu yang jelas tanpa interupsi.','Blok 60 menit untuk analisis sistem atau draft keputusan, tanpa email dan chat.','work'],
  ['Kurangi pekerjaan dangkal','Kelompokkan tugas administratif agar tidak memecah fokus setiap saat.','Jadwalkan dua waktu khusus memeriksa pesan dan rekap tugas administrasi.','work']]],
 ['skill','Skill With People','Les Giblin','Relasi','https://www.skillwithpeople.com/books/skill-with-people',[
  ['Dengarkan untuk memahami','Beri orang kesempatan menjelaskan dan tunjukkan perhatian yang tulus.','Dalam percakapan berikutnya, ajukan satu pertanyaan lanjut dan rangkum jawabannya.','work'],
  ['Apresiasi spesifik','Sampaikan penghargaan terhadap tindakan nyata dan dampaknya, bukan sanjungan kosong.','Berikan satu apresiasi tulus pada rekan kerja atau pasangan hari ini.','personal']]],
 ['thinking','Thinking, Fast and Slow','Daniel Kahneman','Keputusan','https://academic.macmillan.com/academictrade/9780374533557/thinkingfastandslow/',[
  ['Pisahkan intuisi dan analisis','Kesan pertama berguna, tetapi keputusan penting membutuhkan pemeriksaan bukti.','Untuk satu keputusan investasi proyek, catat asumsi, data, alternatif, dan ketidakpastian.','work'],
  ['Cari data yang menentang dugaan','Uji apakah bukti yang tersedia mendukung kesimpulan awal atau hanya membuatnya nyaman.','Tulis dua bukti yang dapat membatalkan rekomendasi awal dan cari datanya.','work']]],
 ['clear','Clear Thinking','Shane Parrish','Keputusan','https://www.penguin.co.uk/books/458508/clear-thinking-by-parrish-shane/9781804947036',[
  ['Jeda sebelum bereaksi','Ketika tekanan atau emosi tinggi, beri ruang agar respons tidak otomatis.','Jika diskusi menjadi menegangkan, catat persoalan dan minta waktu untuk mengecek fakta.','work'],
  ['Ciptakan kondisi keputusan yang baik','Atur proses rutin sebelum keputusan mendesak muncul.','Buat checklist tiga pertanyaan sebelum menyetujui usulan: tujuan, bukti, risiko.','work']]],
 ['talk','How to Talk to Anyone','Leil Lowndes','Komunikasi','https://www.mheducation.com/highered/mhp/product/how-talk-anyone.html',[
  ['Mulai dari konteks bersama','Gunakan lingkungan atau tujuan bersama sebagai pembuka percakapan yang alami.','Siapkan dua pertanyaan terbuka sebelum acara networking atau rapat baru.','work'],
  ['Bangun percakapan timbal balik','Jaga perhatian, beri kesempatan bicara, dan lanjutkan dengan pertanyaan relevan.','Latih percakapan 5 menit dengan bertanya dan mendengarkan tanpa memotong.','personal']]],
 ['essential','Essentialism','Greg McKeown','Fokus','https://gregmckeown.com/books/essentialism/',[
  ['Pilih hal yang benar-benar penting','Bedakan pekerjaan bernilai tinggi dari aktivitas yang hanya membuat sibuk.','Tulis 3 prioritas minggu ini dan 1 tugas yang akan ditunda atau didelegasikan.','work'],
  ['Jaga ruang untuk hal utama','Sisakan waktu dan energi untuk tanggung jawab yang paling bermakna.','Review agenda berikutnya dan blok waktu yang tidak boleh terganggu.','personal']]],
 ['five','Five Stars','Carmine Gallo','Komunikasi','https://www.carminegallo.com/books/five-stars/',[
  ['Hubungkan ide dengan kebutuhan audiens','Komunikasikan manfaat, bukti dan tujuan keputusan secara meyakinkan tanpa manipulasi.','Siapkan proposal singkat: masalah, data, manfaat untuk audiens, permintaan keputusan.','work'],
  ['Latih penyampaian yang mudah diingat','Gunakan bahasa sederhana, visual konkret dan pengulangan pesan utama yang wajar.','Latih presentasi 3 menit lalu minta satu orang memberi masukan.','work']]],
 ['indistractable','Indistractable','Nir Eyal','Fokus','https://www.nirandfar.com/how-to-be-indistractable/',[
  ['Kenali pemicu distraksi','Amati keadaan yang mendorong berpindah dari tugas, termasuk rasa bosan atau tidak nyaman.','Catat tiga momen distraksi beserta pemicunya, lalu pilih satu perubahan lingkungan.','personal'],
  ['Buat waktu bagi hal bermakna','Tetapkan kapan aktivitas penting dilakukan, sebelum distraksi mengambil alih.','Blok waktu keluarga, ibadah, dan pekerjaan utama di planner besok.','personal']]],
 ['human','The Laws of Human Nature','Robert Greene','Relasi','https://www.penguinrandomhouse.com/books/317474/the-laws-of-human-nature-by-robert-greene/',[
  ['Amati pola, jangan menghakimi','Pertimbangkan motivasi dan konteks, tetapi jangan menganggap dugaan sebagai fakta.','Setelah rapat, bedakan perilaku yang benar-benar terlihat dari interpretasi pribadi.','work'],
  ['Kenali reaksi emosional sendiri','Kesadaran terhadap emosi membantu memilih respons yang konstruktif.','Refleksikan satu reaksi emosional: pemicu, kebutuhan, dan respons yang lebih baik.','personal']]],
 ['power','The 48 Laws of Power','Robert Greene','Strategi','https://www.penguinrandomhouse.com/books/330912/the-48-laws-of-power-by-robert-greene/9780670881468/',[
  ['Pahami dinamika pengaruh secara etis','Pelajari kepentingan dan hubungan kuasa agar dapat menjaga integritas dan menghindari manipulasi.','Petakan stakeholder satu program beserta kebutuhan, kewenangan, dan risiko komunikasinya.','work'],
  ['Bangun reputasi lewat konsistensi','Jaga kepercayaan melalui komitmen yang dapat dibuktikan, bukan taktik menipu.','Pilih satu komitmen tim, tentukan bukti hasil dan waktu tindak lanjut yang transparan.','work']]]
];

// v3.1 append-only expansion. Never reorder/remove prior insights: bookTaskId uses index.
const BOOK_ADDITIONS={
  "managing": [
    [
      "Audit prediksi dan hasil",
      "Kekuatan paling mudah terlihat dari hasil nyata, bukan hanya penilaian diri. Bandingkan ekspektasi keputusan dengan apa yang sungguh terjadi.",
      "Sebelum menyetujui satu program, tulis prediksi hasil dan asumsi. Masukkan agenda evaluasi tiga bulan mendatang.",
      "work",
      "Akurasi prediksi dan pola keputusan apa yang mulai terlihat?"
    ],
    [
      "Perkuat kemampuan unggulan",
      "Waktu belajar lebih bernilai jika digunakan untuk mengembangkan kekuatan yang memiliki potensi kontribusi besar.",
      "Pilih satu kemampuan unggulan, misalnya analisis sistem distribusi. Tentukan materi lanjutan dan satu hasil praktik bulan ini.",
      "work",
      "Bukti peningkatan kualitas atau kecepatan apa yang muncul?"
    ],
    [
      "Identifikasi hambatan yang dapat diperbaiki",
      "Kelemahan pengetahuan dan kebiasaan buruk dapat menghalangi kontribusi yang sebenarnya kuat.",
      "Ambil satu pekerjaan yang berulang kali tertunda. Pisahkan hambatan kompetensi, proses dan komunikasi; perbaiki satu penyebab.",
      "work",
      "Apakah hambatan berkurang tanpa mengorbankan kualitas?"
    ],
    [
      "Cara menerima informasi",
      "Orang berbeda dalam cara memahami informasi; baca, dengar dan diskusi dapat menghasilkan pemahaman yang berbeda.",
      "Uji dua cara menerima bahan rapat: membaca memo sebelum rapat dan mendengarkan penjelasan. Bandingkan kualitas pemahaman.",
      "work",
      "Cara mana membuat saya lebih siap menjawab?"
    ],
    [
      "Temukan metode belajar pribadi",
      "Belajar dapat terjadi melalui menulis, berbicara, mengajar maupun mencoba. Kenali metode yang menghasilkan perubahan kemampuan.",
      "Setelah membaca satu topik, jelaskan tanpa melihat catatan dan tulis bagian yang belum dipahami.",
      "personal",
      "Apa yang belum dapat saya jelaskan dengan kata sendiri?"
    ],
    [
      "Posisi pengambil keputusan",
      "Tidak semua orang berkontribusi terbaik dengan peran yang sama. Kemampuan memberi rekomendasi dan memutuskan perlu dipahami secara realistis.",
      "Evaluasi keputusan bulan ini: mana yang saya putuskan, mana yang saya sarankan, dan mana yang perlu persetujuan atasan.",
      "work",
      "Apakah pembagian tanggung jawab dan kewenangan sudah tepat?"
    ],
    [
      "Lingkungan kerja yang sesuai",
      "Kinerja dipengaruhi konteks: ritme, struktur, interaksi tim serta toleransi terhadap ketidakpastian.",
      "Catat dua kondisi terbaik dan dua kondisi terburuk untuk bekerja. Ubah satu kondisi yang berada dalam kendali.",
      "work",
      "Apakah kualitas pekerjaan berubah setelah penyesuaian?"
    ],
    [
      "Definisikan kontribusi",
      "Tentukan kebutuhan situasi, kemampuan yang dapat diberikan dan hasil yang berarti bagi organisasi.",
      "Susun memo satu halaman tentang kontribusi yang ingin dicapai bidang ren sistem dalam enam bulan: hasil, indikator, langkah.",
      "work",
      "Apakah atasan dan tim memahami hasil yang diharapkan?"
    ],
    [
      "Tanggung jawab komunikasi",
      "Memahami cara kerja diri belum cukup; rekan perlu memahami cara kita bekerja, dan sebaliknya.",
      "Tanyakan kepada satu rekan bagaimana ia ingin menerima informasi, lalu sepakati format tindak lanjut yang efektif.",
      "work",
      "Apakah komunikasi menjadi lebih jelas dan sedikit pengulangan?"
    ],
    [
      "Persiapkan tahap karier berikutnya",
      "Perjalanan kerja panjang memerlukan pembaruan kemampuan, minat, dan kesempatan berkontribusi di luar rutinitas sekarang.",
      "Alokasikan satu sesi mingguan untuk calon bidang spesialisasi atau riset S3, dengan hasil yang dapat ditinjau setelah sebulan.",
      "personal",
      "Apakah aktivitas ini memberi energi dan arah jangka panjang?"
    ]
  ],
  "ted": [
    [
      "Temukan alasan yang membuatmu peduli",
      "Energi presentasi terasa lebih alami saat topik terhubung dengan nilai dan pengalaman pembicara.",
      "Tulis mengapa program keandalan jaringan penting bagi pelanggan dan tim; jadikan alasan itu sebagai kalimat pembuka presentasi.",
      "work",
      "Apakah pembuka menjelaskan relevansi, bukan hanya judul?"
    ],
    [
      "Bangkitkan rasa ingin tahu",
      "Informasi baru lebih menarik saat audiens diberi pertanyaan atau kesenjangan pengetahuan untuk diselesaikan.",
      "Mulai paparan dengan satu pertanyaan yang menantang asumsi umum mengenai kondisi jaringan, lalu jawab menggunakan bukti.",
      "work",
      "Apakah peserta ingin mengetahui jawabannya?"
    ],
    [
      "Gunakan cerita yang dapat diverifikasi",
      "Narasi manusia membantu audiens memahami tujuan dan konsekuensi data, asal fakta tetap akurat.",
      "Ceritakan satu kasus gangguan layanan yang terverifikasi dalam pola konteks, hambatan, tindakan dan hasil.",
      "work",
      "Apakah cerita tetap relevan dan tidak melebih-lebihkan?"
    ],
    [
      "Buat angka punya konteks",
      "Angka yang abstrak lebih mudah dipahami bila dikaitkan dengan besaran atau situasi yang familier.",
      "Ubah satu indikator kinerja menjadi perbandingan yang akurat terhadap baseline dan jelaskan implikasinya dalam satu kalimat.",
      "work",
      "Apakah orang nonteknis memahami makna angka?"
    ],
    [
      "Ekspresi yang alami",
      "Nada, jeda dan bahasa tubuh harus membantu pesan, bukan menjadi gerakan yang dibuat-buat.",
      "Rekam presentasi dua menit; tinjau kecepatan, intonasi, jeda dan gerakan yang tidak perlu.",
      "personal",
      "Bagian mana terdengar seperti berbicara dengan manusia?"
    ],
    [
      "Sisipkan kejutan yang relevan",
      "Temuan yang berlawanan dengan dugaan dapat meningkatkan perhatian, tetapi harus benar dan berguna.",
      "Pilih satu temuan analisis yang tidak terduga; tampilkan asumsi awal dan bukti pembanding tanpa sensasionalisme.",
      "work",
      "Apakah audiens memahami mengapa temuan itu penting?"
    ],
    [
      "Gunakan humor dengan wajar",
      "Keluwesan dapat membuat suasana nyaman. Humor sebaiknya tidak merendahkan orang atau mengalihkan substansi.",
      "Temukan satu pengalaman ringan yang relevan, uji kepada rekan, dan gunakan hanya jika terasa natural.",
      "personal",
      "Apakah suasana membaik tanpa mengurangi kredibilitas?"
    ],
    [
      "Batasi beban informasi",
      "Kapasitas perhatian audiens terbatas. Perjelas pesan utama dan potong bahan yang tidak mendukungnya.",
      "Ambil lima slide padat, pindahkan detail ke lampiran dan susun ulang menjadi tiga gagasan inti.",
      "work",
      "Dapatkah audiens mengingat kerangka tanpa membaca ulang?"
    ],
    [
      "Tampilkan visual bermakna",
      "Gambar, diagram dan perbandingan membantu mengkonkretkan ide yang sulit jika digunakan untuk menjelaskan hubungan penting.",
      "Ganti satu paragraf teknis dengan diagram yang menunjukkan hubungan sebab-akibat dan label satuan yang jelas.",
      "work",
      "Apakah visual menjelaskan sesuatu lebih cepat dari teks?"
    ],
    [
      "Latihan menuju keluwesan",
      "Presentasi yang terasa spontan biasanya ditopang penguasaan pesan dan latihan, bukan hafalan kata demi kata.",
      "Latih paparan sesuai batas waktu dua kali, sekali tanpa slide. Minta rekan menuliskan pesan yang ia tangkap.",
      "work",
      "Apakah pesan utama tetap sampai saat tidak membaca slide?"
    ]
  ],
  "hyperfocus": [
    [
      "Kenali kapasitas fokus",
      "Perhatian terbatas; berusaha memantau banyak pekerjaan sekaligus dapat mengganggu pengolahan tugas yang rumit.",
      "Pilih analisis yang sedang dikerjakan; tutup tab yang tidak relevan. Bandingkan tempo kerja dengan sesi multitasking.",
      "work",
      "Berapa kali perhatian berpindah dan bagaimana kualitas hasilnya?"
    ],
    [
      "Tentukan niat pekerjaan",
      "Perhatian lebih terarah jika sebelum bekerja kita mengetahui hasil spesifik yang dituju.",
      "Sebelum membuka laptop, tulis satu output konkret, misalnya menyelesaikan tabel perbandingan proyek.",
      "work",
      "Apakah hasil output tercapai dalam durasi yang direncanakan?"
    ],
    [
      "Kurangi distraksi sebelum mulai",
      "Pengendalian perhatian lebih ringan jika lingkungan tidak terus-menerus menawarkan kegiatan alternatif.",
      "Siapkan meja dan perangkat; titipkan ponsel di tempat aman, nonaktifkan notifikasi tidak penting, pertahankan jalur darurat.",
      "work",
      "Gangguan mana yang hilang tanpa menghambat koordinasi penting?"
    ],
    [
      "Tangkap perhatian yang berpindah",
      "Saat pikiran menyimpang, menyadarinya tanpa menghakimi membantu kembali ke tugas.",
      "Gunakan satu kertas penampung pikiran sampingan. Catat ide atau tugas yang muncul, lalu kembali bekerja.",
      "work",
      "Berapa banyak perpindahan yang berhasil ditunda?"
    ],
    [
      "Kelompokkan pekerjaan otomatis",
      "Tugas rutin dan sederhana dapat dijadwalkan terpisah dari pekerjaan yang banyak membutuhkan perhatian.",
      "Buat slot untuk administrasi, email, approval rutin; jangan isi blok analisis dengan kegiatan ini.",
      "work",
      "Apakah lebih sedikit perpindahan antarjenis pekerjaan?"
    ],
    [
      "Pilih kondisi fokus terbaik",
      "Perhatian dipengaruhi energi, waktu dan lingkungan, sehingga sesi fokus perlu diuji pada ritme sendiri.",
      "Coba sesi fokus di pagi dan sore selama beberapa hari; catat durasi efektif dan kualitas hasil.",
      "personal",
      "Kapan waktu paling produktif bagi tugas sulit?"
    ],
    [
      "Selingi dengan pemulihan",
      "Jeda tanpa input yang berlebihan memberi kesempatan memulihkan perhatian dan menampung ide.",
      "Sesudah sesi fokus, beristirahat 5–10 menit tanpa membuka aplikasi berita atau pesan nonmendesak.",
      "personal",
      "Apakah sesi berikutnya terasa lebih mudah dimulai?"
    ],
    [
      "Scatterfocus dengan tujuan",
      "Membiarkan pikiran mengembara dengan pertanyaan tertentu dapat mendukung eksplorasi alternatif dan kreativitas.",
      "Bawa satu pertanyaan desain program kerja saat berjalan santai, lalu catat tiga kemungkinan ide tanpa menghakimi.",
      "work",
      "Apakah muncul hubungan atau sudut pandang baru?"
    ],
    [
      "Isi pikiran dengan bahan bermutu",
      "Koneksi kreatif membutuhkan materi untuk dihubungkan. Pilih sumber pengetahuan yang beragam dan berguna.",
      "Baca satu sumber teknis dan satu sumber lintas disiplin; tulis satu cara menggabungkan keduanya.",
      "work",
      "Ide baru mana layak diuji?"
    ],
    [
      "Tinjau ritme fokus mingguan",
      "Kesadaran terhadap kebiasaan perhatian membantu memilih strategi fokus yang sesuai.",
      "Pada Jumat, hitung sesi fokus efektif dan pemicu gangguan utama; ubah satu hal untuk minggu depan.",
      "work",
      "Apakah rencana baru menargetkan penyebab gangguan paling nyata?"
    ]
  ],
  "artwar": [
    [
      "Tujuan yang terukur",
      "Strategi memerlukan sasaran dan batas yang jelas agar penggunaan sumber daya tidak melebar tanpa arah.",
      "Nyatakan satu sasaran program distribusi, kriteria berhasil, waktu dan batas anggaran pada satu halaman.",
      "work",
      "Apakah seluruh pihak memahami arti keberhasilan yang sama?"
    ],
    [
      "Kenali kemampuan dan konteks",
      "Penilaian strategi perlu meliputi kemampuan sendiri dan keadaan lingkungan, bukan hanya optimisme.",
      "Catat kekuatan tim, keterbatasan, dukungan unit, hambatan eksternal dan data yang masih perlu dikonfirmasi.",
      "work",
      "Asumsi apa yang dapat mengubah keputusan?"
    ],
    [
      "Bandingkan sebelum berkomitmen",
      "Persiapan dan perhitungan alternatif mengurangi keputusan yang terlalu bergantung pada keberuntungan.",
      "Bandingkan tiga skenario eksekusi investasi menggunakan biaya, manfaat, risiko dan kemampuan pelaksanaan.",
      "work",
      "Pilihan mana paling kuat meski asumsi berubah?"
    ],
    [
      "Pilih medan yang mendukung",
      "Konteks tempat dan waktu dapat menentukan apakah suatu strategi efektif.",
      "Prioritaskan pilot proyek di lokasi dengan data, dukungan, kesiapan personel dan kondisi sistem yang memadai.",
      "work",
      "Apakah lokasi memberi peluang pembelajaran yang realistis?"
    ],
    [
      "Pertahankan kesiapan",
      "Rencana yang baik membutuhkan kesiapan orang, waktu, material, prosedur dan dukungan.",
      "Susun checklist readiness sebelum proyek dimulai; tetapkan penanggung jawab setiap prasyarat.",
      "work",
      "Prasyarat mana yang masih membuat jadwal rentan?"
    ],
    [
      "Fokuskan sumber daya",
      "Membagi kapasitas terlalu tipis dapat mengurangi hasil pada sasaran paling penting.",
      "Pilih dua pekerjaan kritis yang membutuhkan sumber daya terbaik dan kurangi beban kegiatan sekunder.",
      "work",
      "Apakah konsentrasi sumber daya mempercepat hasil utama?"
    ],
    [
      "Hindari konflik yang tidak produktif",
      "Pertentangan berkepanjangan menguras energi; gunakan penyelesaian yang tetap menjaga tujuan sah semua pihak.",
      "Identifikasi satu perselisihan koordinasi dan usulkan batas peran serta jalur eskalasi yang disepakati.",
      "work",
      "Apakah masalah teratasi tanpa merusak hubungan kerja?"
    ],
    [
      "Sesuaikan strategi dengan perubahan",
      "Rencana bukan aturan yang tidak boleh berubah; informasi baru dapat memerlukan pilihan berbeda.",
      "Tentukan tiga sinyal yang memicu perubahan rencana, misalnya keterlambatan material atau perubahan izin.",
      "work",
      "Apakah tim memiliki alternatif sebelum risiko membesar?"
    ],
    [
      "Kejelasan perintah dan koordinasi",
      "Keputusan perlu diterjemahkan ke tanggung jawab yang bisa dijalankan tanpa ambiguitas.",
      "Sesudah rapat, kirim daftar keputusan, PIC, tenggat dan definisi hasil yang diterima semua pihak.",
      "work",
      "Apakah tindak lanjut jelas tanpa perlu rapat ulang?"
    ],
    [
      "Amankan hasil jangka panjang",
      "Keberhasilan tidak hanya dinilai dari penyelesaian awal, tetapi juga dampak, kesinambungan, dan biaya berikutnya.",
      "Buat rencana operasi, pemeliharaan dan monitoring untuk satu proyek setelah serah terima.",
      "work",
      "Apakah hasil proyek tetap bernilai setelah implementasi?"
    ]
  ],
  "success": [
    [
      "Tentukan alasan pribadi",
      "Tujuan yang terkait nilai dan alasan pribadi lebih bermakna dibanding mengejar pengakuan semata.",
      "Tulis satu kalimat tujuan untuk keluarga, pengembangan diri, ibadah dan pekerjaan, lalu pilih fokus kuartal ini.",
      "personal",
      "Apakah sasaran sejalan dengan nilai saya?"
    ],
    [
      "Percaya sambil menguji kemampuan",
      "Keyakinan dapat mendorong tindakan, tetapi perlu dibarengi pembelajaran dan penilaian realitas.",
      "Pilih satu kemampuan yang selama ini dihindari; coba latihan kecil dengan umpan balik yang spesifik.",
      "personal",
      "Apa bukti bahwa kemampuan mulai berkembang?"
    ],
    [
      "Ubah visi menjadi rencana",
      "Tujuan besar perlu diturunkan menjadi tindakan yang dapat dilakukan dan ditinjau.",
      "Bagi satu target karier menjadi hasil tahunan, hasil 90 hari dan aktivitas minggu ini.",
      "work",
      "Apakah tugas minggu ini benar-benar mengarah ke target?"
    ],
    [
      "Mulai sebelum sempurna",
      "Persiapan penting, tetapi kemajuan baru terlihat ketika tindakan menghasilkan informasi baru.",
      "Buat draf pertama proposal dalam satu blok waktu, lalu tentukan bahan yang harus diperkaya.",
      "work",
      "Apa yang saya ketahui sekarang setelah mulai?"
    ],
    [
      "Lakukan tindakan kecil konsisten",
      "Kemajuan besar sering melalui rangkaian pilihan kecil yang berulang dan mudah ditinjau.",
      "Tetapkan kebiasaan kecil terkait satu sasaran dan cek di Habit Tracker selama tujuh hari.",
      "personal",
      "Berapa hari praktik dilakukan dan apa penyebab terlewat?"
    ],
    [
      "Minta bantuan secara jelas",
      "Dukungan lebih mudah diberikan jika kebutuhan, tujuan dan permintaan dijelaskan dengan spesifik.",
      "Hubungi satu mentor atau kolega, ajukan satu pertanyaan dengan konteks dan waktu yang diminta.",
      "work",
      "Apa masukan yang dapat saya tindak lanjuti?"
    ],
    [
      "Terima penolakan dengan sehat",
      "Penolakan menyediakan informasi tentang kecocokan, kesiapan atau waktu; hormati batas dan keputusan orang lain.",
      "Tinjau satu usulan yang tidak diterima. Tanyakan alasannya secara wajar dan pilih apakah perlu revisi atau berhenti.",
      "personal",
      "Apa pelajaran yang dapat dipakai tanpa menyalahkan pihak lain?"
    ],
    [
      "Gunakan umpan balik sebagai navigasi",
      "Umpan balik membantu menyesuaikan jalan menuju tujuan, bukan menetapkan nilai diri.",
      "Minta rekan menilai satu hasil kerja dari aspek jelas, tepat dan bermanfaat; pilih satu perbaikan.",
      "work",
      "Perubahan apa yang memperbaiki output?"
    ],
    [
      "Cari lingkungan pembelajaran",
      "Orang yang mendukung proses belajar dapat memberi perspektif, inspirasi dan akuntabilitas.",
      "Susun daftar tiga orang yang dapat menjadi mitra diskusi berbeda, lalu jadwalkan percakapan pertama.",
      "work",
      "Apakah percakapan menghasilkan langkah yang lebih jelas?"
    ],
    [
      "Rayakan kemajuan secara proporsional",
      "Mengakui progres memelihara motivasi dan membantu melihat apa yang telah berhasil, tanpa mengabaikan tantangan.",
      "Di akhir minggu, catat tiga kemajuan kecil, satu pelajaran dan satu langkah minggu depan.",
      "personal",
      "Kemajuan apa yang layak dipertahankan?"
    ]
  ],
  "deepwork": [
    [
      "Pilih pekerjaan bernilai tinggi",
      "Konsentrasi intens paling bermanfaat ketika digunakan pada kegiatan yang menuntut kemampuan dan menghasilkan nilai nyata.",
      "Pilih satu hasil yang memerlukan penalaran mendalam dan pisahkan dari pekerjaan operasional rutin.",
      "work",
      "Apakah saya memilih tugas yang kontribusinya besar?"
    ],
    [
      "Tentukan ritual mulai",
      "Sesi fokus lebih mudah dilakukan dengan aturan tempat, durasi, peralatan dan hasil yang konsisten.",
      "Buat ritual awal 5 menit: siapkan bahan, tutup distraksi, tulis output dan tetapkan waktu selesai.",
      "work",
      "Berapa kali sesi dimulai tepat waktu?"
    ],
    [
      "Jadwal sesuai realitas pekerjaan",
      "Tidak semua orang dapat menjauh dari interaksi dalam waktu lama. Pilih pola fokus yang kompatibel dengan tanggung jawab.",
      "Cari tiga blok fokus realistis minggu ini, dengan jalur kontak untuk kejadian operasional penting.",
      "work",
      "Berapa blok yang benar-benar terlaksana?"
    ],
    [
      "Latih toleransi terhadap kejenuhan",
      "Kebiasaan mencari rangsangan terus-menerus membuat jeda tenang terasa tidak nyaman dan memecah konsentrasi.",
      "Saat menunggu atau istirahat singkat, tidak membuka HP selama beberapa menit; amati rasa ingin beralih.",
      "personal",
      "Apakah dorongan mengecek perangkat berkurang?"
    ],
    [
      "Batasi pencarian informasi",
      "Riset diperlukan, tetapi menjelajah tanpa batas dapat menjadi pengganti menyelesaikan pekerjaan.",
      "Sebelum mencari data, tulis pertanyaan, sumber yang diizinkan dan batas waktunya. Akhiri dengan kesimpulan sementara.",
      "work",
      "Apakah pencarian menghasilkan bukti untuk keputusan?"
    ],
    [
      "Ukur jam fokus dan output",
      "Aktivitas mendalam sebaiknya dinilai melalui kualitas hasil dan waktu fokus, bukan sekadar jam kerja panjang.",
      "Catat durasi fokus efektif dan hasil konkret tiga sesi, seperti tabel final, memo, atau model yang diuji.",
      "work",
      "Apa rasio waktu terhadap hasil yang bernilai?"
    ],
    [
      "Audit alat digital",
      "Nilai suatu alat dari kontribusi terhadap tujuan dibanding biaya perhatian, bukan popularitasnya.",
      "Tinjau aplikasi yang sering dibuka; nonaktifkan satu yang manfaatnya rendah, pertahankan yang dibutuhkan.",
      "personal",
      "Apakah penggunaan waktu menjadi lebih sesuai tujuan?"
    ],
    [
      "Rencanakan hari secara fleksibel",
      "Membagi waktu menjadi blok membantu memberi tempat untuk prioritas; jadwal dapat direvisi jika keadaan berubah.",
      "Isi Planner besok dengan blok fokus, koordinasi, istirahat dan cadangan untuk pekerjaan mendesak.",
      "work",
      "Berapa banyak prioritas tercapai tanpa memaksakan jadwal?"
    ],
    [
      "Berlatih keterampilan dengan tantangan",
      "Pekerjaan mendalam dapat menumbuhkan penguasaan ketika praktik memiliki sasaran dan umpan balik.",
      "Pilih satu aspek simulasi PSS Sincal atau analisis data yang belum dikuasai; lakukan satu studi kasus kecil.",
      "work",
      "Kesalahan apa yang berhasil dipahami dan diperbaiki?"
    ],
    [
      "Tutup pekerjaan dengan sistem",
      "Menyiapkan kelanjutan pekerjaan mengurangi kebutuhan memikirkan tugas terus-menerus saat waktu pribadi.",
      "Sebelum pulang, pindahkan tugas terbuka ke To-do dengan langkah berikutnya; tetapkan kapan dilanjutkan.",
      "work",
      "Apakah waktu keluarga lebih tenang setelah penutupan?"
    ]
  ],
  "skill": [
    [
      "Berangkat dari kepentingan lawan bicara",
      "Percakapan lebih mudah diterima ketika perhatian diberikan pada kebutuhan dan pengalaman orang lain.",
      "Dalam koordinasi proyek, tanyakan kesulitan utama unit sebelum menjelaskan permintaan bidang.",
      "work",
      "Apakah saya benar-benar memahami kebutuhan mereka?"
    ],
    [
      "Hargai kontribusi orang",
      "Memberi ruang bagi orang lain merasa dihargai dapat memperkuat hubungan jika penghargaan tulus.",
      "Dalam rapat tim, sebutkan kontribusi spesifik staf dan hasil yang dimungkinkan oleh kontribusinya.",
      "work",
      "Apakah penghargaan konkret dan sesuai kenyataan?"
    ],
    [
      "Sepakati titik temu terlebih dahulu",
      "Perbedaan lebih konstruktif ketika pihak-pihak melihat hal yang sudah disepakati tanpa harus menyetujui semuanya.",
      "Saat berbeda pendapat, rangkum satu tujuan bersama sebelum membahas alternatif dan keberatan.",
      "work",
      "Apakah pembicaraan menjadi lebih fokus pada masalah?"
    ],
    [
      "Akui ketika keliru",
      "Mengoreksi pendapat sendiri dapat mengurangi defensif dan membangun rasa percaya.",
      "Jika salah mengutip data, sampaikan koreksi yang jelas dan langkah pencegahan, tanpa membuat alasan berlebihan.",
      "work",
      "Apakah orang lain merasa cukup aman mengoreksi saya?"
    ],
    [
      "Ajukan alasan yang bermakna",
      "Permintaan lebih meyakinkan apabila manfaat dan pertimbangannya jelas bagi penerima, bukan sekadar kehendak pemberi tugas.",
      "Saat mendelegasikan pekerjaan, jelaskan tujuan, kaitannya dengan layanan, kewenangan dan dukungan yang diberikan.",
      "work",
      "Apakah orang memahami alasan serta tanggung jawabnya?"
    ],
    [
      "Bangun suasana percakapan",
      "Sikap awal yang hangat dan profesional dapat memudahkan interaksi selanjutnya.",
      "Awali satu percakapan dengan sapaan, perhatian penuh dan nada yang sesuai konteks.",
      "personal",
      "Apakah saya memberi kesan terbuka tanpa dibuat-buat?"
    ],
    [
      "Sampaikan kritik dengan hormat",
      "Kritik sebaiknya diarahkan pada tindakan yang dapat diperbaiki, bukan harga diri orang.",
      "Pada percakapan empat mata, jelaskan situasi, perilaku, dampak dan sepakati tindakan korektif.",
      "work",
      "Apakah kritik menghasilkan perbaikan yang dapat ditinjau?"
    ],
    [
      "Terima kritik tanpa defensif",
      "Masukan layak didengar dan dipilah; penerimaan tidak mengharuskan semua kritik dianggap benar.",
      "Rangkum kritik seorang kolega, konfirmasi yang dimaksud, lalu minta contoh konkret sebelum merespons.",
      "work",
      "Mana yang perlu saya perbaiki dan mana yang perlu klarifikasi?"
    ],
    [
      "Biasakan terima kasih",
      "Ucapan terima kasih yang jelas mengakui usaha orang lain dan menjaga hubungan.",
      "Sampaikan terima kasih kepada seseorang yang membantu minggu ini dengan menyebut kontribusi nyata.",
      "personal",
      "Apakah apresiasi saya spesifik dan tulus?"
    ],
    [
      "Bicara singkat dengan tujuan",
      "Kemampuan menyampaikan pesan berkembang ketika pembicara memahami audiens dan memilih hal penting.",
      "Sampaikan penjelasan tiga bagian kepada tim: konteks, yang perlu diketahui, dan tindakan berikutnya.",
      "work",
      "Apakah penerima dapat mengulang tindakan yang diminta?"
    ]
  ],
  "thinking": [
    [
      "Periksa substitusi pertanyaan",
      "Saat pertanyaan kompleks sulit, pikiran dapat menjawab pertanyaan yang lebih mudah tanpa menyadarinya.",
      "Untuk penilaian proyek, periksa apakah saya menilai kelayakan sebenarnya atau sekadar kesukaan pada pengusul.",
      "work",
      "Pertanyaan apa yang sesungguhnya harus dijawab?"
    ],
    [
      "Ambil angka dasar",
      "Probabilitas lebih masuk akal jika memperhatikan frekuensi kejadian sebelumnya, bukan hanya kisah yang menonjol.",
      "Saat mengestimasi risiko keterlambatan, lihat riwayat proyek serupa dan bandingkan dengan informasi terbaru.",
      "work",
      "Apakah estimasi berubah setelah menggunakan data pembanding?"
    ],
    [
      "Waspadai anchoring",
      "Angka awal dapat memengaruhi penilaian berikutnya meskipun relevansinya tidak jelas.",
      "Buat estimasi biaya atau waktu independen sebelum membaca perkiraan pihak lain; bandingkan selisihnya.",
      "work",
      "Seberapa besar angka awal memengaruhi kesimpulan?"
    ],
    [
      "Ketersediaan bukan frekuensi",
      "Kejadian yang baru, dramatis atau mudah diingat dapat terasa lebih umum daripada yang sebenarnya.",
      "Sebelum mengubah fokus kinerja akibat satu gangguan besar, lihat tren dan distribusi kejadian beberapa periode.",
      "work",
      "Apakah kesan saya cocok dengan data keseluruhan?"
    ],
    [
      "Ukuran sampel penting",
      "Hasil kelompok kecil lebih mudah berubah karena variasi acak dan tidak selalu mewakili populasi.",
      "Ketika mengevaluasi pilot teknologi, cek jumlah lokasi, variasi beban dan batas generalisasi.",
      "work",
      "Bukti tambahan apa diperlukan sebelum perluasan?"
    ],
    [
      "Koreksi keyakinan berlebihan",
      "Kesan yakin tidak selalu menunjukkan akurasi; asumsi dan ketidakpastian tetap perlu dinyatakan.",
      "Sajikan estimasi sebagai rentang beserta asumsi dan kondisi yang bisa membuatnya meleset.",
      "work",
      "Apakah rentang yang dibuat sesuai bukti?"
    ],
    [
      "Framing dan pilihan",
      "Cara suatu pilihan dijelaskan dapat mengubah preferensi, walau substansi dan hasil sebenarnya identik.",
      "Bandingkan dua versi informasi yang menonjolkan manfaat dan risiko; periksa apakah rekomendasi tetap sama.",
      "work",
      "Apakah keputusan berubah hanya karena bahasa penyajian?"
    ],
    [
      "Kerugian dan keterikatan",
      "Ketidaknyamanan menerima kerugian dan biaya yang sudah dikeluarkan dapat mendorong keputusan lanjutan yang tidak tepat.",
      "Tinjau proyek bermasalah berdasarkan biaya dan manfaat ke depan, bukan hanya pengeluaran masa lalu.",
      "work",
      "Jika proyek baru dimulai sekarang, apakah pilihannya sama?"
    ],
    [
      "Lihat dari luar rencana",
      "Perkiraan internal mudah mengabaikan pengalaman proyek sejenis; data pembanding dapat mengoreksi optimisme.",
      "Untuk jadwal program baru, bandingkan durasi beberapa proyek sebelumnya dan tambahkan cadangan berdasar risiko.",
      "work",
      "Apakah tenggat lebih realistis?"
    ],
    [
      "Pisahkan pengalaman dan ingatan",
      "Evaluasi retrospektif dapat terpengaruh kejadian menonjol atau bagian terakhir, bukan keseluruhan pengalaman.",
      "Catat pengalaman harian perjalanan atau kerja sebelum membuat evaluasi mingguan berdasarkan catatan.",
      "personal",
      "Apakah penilaian akhir berbeda dari catatan sehari-hari?"
    ]
  ],
  "clear": [
    [
      "Kenali respons emosional otomatis",
      "Keputusan sering memburuk ketika dorongan sesaat mengambil alih pertimbangan.",
      "Saat menerima pesan yang membuat jengkel, jangan langsung membalas; identifikasi emosi dan fakta terlebih dahulu.",
      "personal",
      "Apakah respons setelah jeda lebih sesuai tujuan?"
    ],
    [
      "Jaga ego dari keputusan",
      "Kebutuhan terlihat benar bisa membuat seseorang mengabaikan bukti atau mempertahankan gagasan yang kurang tepat.",
      "Sebelum membela usulan, sebutkan satu kondisi yang membuat usulan saya harus direvisi.",
      "work",
      "Apakah saya siap mengganti rekomendasi jika fakta berubah?"
    ],
    [
      "Waspadai tekanan sosial",
      "Pendapat kelompok dan hierarki dapat mengurangi keberanian meninjau masalah secara mandiri.",
      "Minta tim menulis penilaian independen sebelum diskusi opsi; tampung perbedaan secara aman.",
      "work",
      "Apakah ada risiko yang sebelumnya tidak muncul?"
    ],
    [
      "Putus kebiasaan status quo",
      "Meneruskan cara lama sering terasa lebih mudah walaupun alternatif lebih tepat untuk kondisi sekarang.",
      "Pilih satu prosedur rutin dan tanyakan apakah proses ini masih diperlukan serta apakah dapat disederhanakan.",
      "work",
      "Apakah perubahan meningkatkan hasil tanpa mengabaikan kontrol?"
    ],
    [
      "Tanggung jawab atas tindakan",
      "Menata respons lebih bermanfaat daripada berkutat dengan hal yang tidak bisa diubah.",
      "Untuk masalah satu proyek, petakan hal dalam kendali, tindakan berikutnya, dan siapa yang perlu dilibatkan.",
      "work",
      "Apakah langkah selanjutnya jelas dan dapat dijalankan?"
    ],
    [
      "Perbaiki posisi sebelum memilih",
      "Keputusan lebih tenang bila memiliki cadangan waktu, pengetahuan, dukungan dan pilihan.",
      "Jadwalkan analisis risiko sebelum tenggat persetujuan dan siapkan alternatif jika informasi belum lengkap.",
      "work",
      "Apakah keputusan tidak lagi tergantung pada satu pilihan?"
    ],
    [
      "Tetapkan aturan sebelum tekanan datang",
      "Aturan sederhana yang ditetapkan saat tenang dapat mengurangi keputusan impulsif berulang.",
      "Buat ketentuan pribadi: untuk keputusan penting tanpa data lengkap, minta klarifikasi dan dokumentasikan alasan.",
      "work",
      "Apakah aturan membantu mengelola tekanan waktu?"
    ],
    [
      "Tentukan masalah yang benar",
      "Solusi bagus tidak membantu jika pertanyaan dasar keliru atau gejala disamakan dengan penyebab.",
      "Tuliskan masalah dalam satu kalimat, lalu gunakan bukti untuk membedakan gejala dan penyebab.",
      "work",
      "Apakah solusi yang dibahas benar-benar mengenai penyebab?"
    ],
    [
      "Gunakan opsi yang dapat dibalik",
      "Keputusan reversibel dapat diuji cepat; keputusan sulit dibatalkan membutuhkan pemeriksaan lebih mendalam.",
      "Kelompokkan tiga keputusan menurut biaya membaliknya. Pilih satu eksperimen skala kecil sebelum komitmen besar.",
      "work",
      "Informasi apa diperoleh dari eksperimen tersebut?"
    ],
    [
      "Catat keputusan dan pembelajaran",
      "Menilai proses berdasarkan informasi saat keputusan dibuat mencegah pembelajaran yang hanya terpaku pada hasil akhir.",
      "Buat jurnal keputusan: fakta, asumsi, opsi, alasan, risiko dan tanggal tinjau ulang.",
      "work",
      "Apa yang baik atau keliru dalam proses, bukan sekadar hasil?"
    ]
  ],
  "talk": [
    [
      "Sambutan yang memberi perhatian",
      "Kesan awal dipengaruhi fokus, keramahan dan respons terhadap kedatangan orang lain.",
      "Saat bertemu rekan baru, beri kontak mata yang nyaman, sapaan natural dan perhatian penuh sebelum membuka topik.",
      "personal",
      "Apakah interaksi terasa hangat tanpa berlebihan?"
    ],
    [
      "Bahasa tubuh terbuka",
      "Postur dan ekspresi dapat memberi sinyal kesiapan bercakap. Perhatikan norma budaya dan kenyamanan lawan bicara.",
      "Dalam pertemuan, singkirkan HP, arahkan badan secara wajar dan amati apakah komunikasi lebih lancar.",
      "work",
      "Apakah ada gestur yang membuat saya terlihat tidak tertarik?"
    ],
    [
      "Bersiap sebelum networking",
      "Pengetahuan dasar tentang acara memudahkan percakapan yang berguna tanpa harus menghafal skrip.",
      "Sebelum seminar, baca tema acara dan siapkan tiga pertanyaan terkait minat peserta.",
      "work",
      "Pertanyaan mana memunculkan diskusi terbaik?"
    ],
    [
      "Nama dan detail sebagai pengingat",
      "Mengingat nama dan konteks membuat percakapan berlanjut secara personal, tanpa mengumpulkan informasi berlebihan.",
      "Setelah acara, catat nama, peran profesional dan topik tindak lanjut orang yang memang ingin terhubung.",
      "work",
      "Apakah saya dapat menyapa kembali secara tepat?"
    ],
    [
      "Berikan jawaban yang membuka percakapan",
      "Jawaban terlalu pendek atau hanya tentang jabatan dapat menutup kesempatan bertukar pikiran.",
      "Siapkan perkenalan singkat dengan satu aktivitas atau minat yang memungkinkan orang mengajukan pertanyaan lanjutan.",
      "personal",
      "Apakah perkenalan mendorong percakapan dua arah?"
    ],
    [
      "Ikuti minat yang nyata",
      "Pertanyaan terbuka dan tanggapan terhadap kata kunci memudahkan alur alami.",
      "Saat berdiskusi dengan orang baru, perhatikan topik yang ia pilih dan ajukan pertanyaan yang tulus.",
      "personal",
      "Apa yang benar-benar saya pelajari tentang orang ini?"
    ],
    [
      "Pahami bahasa profesional audiens",
      "Keakraban meningkat ketika istilah dan contoh selaras dengan konteks, tapi jangan berpura-pura menguasai bidang yang asing.",
      "Untuk rapat lintas fungsi, pelajari istilah penting dan ubah singkatan teknis menjadi bahasa yang umum.",
      "work",
      "Apakah pihak lain lebih mudah memahami maksud saya?"
    ],
    [
      "Gunakan pujian secara autentik",
      "Pujian yang sesuai bukti lebih berharga daripada sanjungan berlebihan demi memperoleh keuntungan.",
      "Sampaikan penghargaan terhadap satu gagasan atau tindakan yang benar-benar membantu, tanpa meminta imbalan.",
      "work",
      "Apakah penghargaan saya terasa spesifik?"
    ],
    [
      "Etika komunikasi melalui telepon",
      "Tanpa ekspresi visual, kejelasan tujuan, nada dan penghormatan terhadap waktu semakin penting.",
      "Sebelum menelepon, siapkan tujuan singkat, tanyakan apakah waktunya tepat, dan simpulkan tindak lanjut.",
      "work",
      "Apakah pesan tersampaikan tanpa menyita waktu berlebihan?"
    ],
    [
      "Akhiri dan tindak lanjuti dengan baik",
      "Penutupan yang sopan dan tindak lanjut sesuai kesepakatan memberi kesinambungan hubungan.",
      "Setelah pertemuan yang relevan, kirim pesan terima kasih singkat dan satu tindak lanjut yang memang disetujui.",
      "work",
      "Apakah hubungan berkembang secara natural dan saling menghormati?"
    ]
  ],
  "essential": [
    [
      "Sadari bahwa pilihan memiliki harga",
      "Setiap komitmen memakan waktu dan energi yang tidak bisa digunakan untuk hal lain.",
      "Tinjau satu permintaan baru: kegiatan mana yang harus digeser jika permintaan diterima?",
      "work",
      "Apakah pengorbanannya layak untuk manfaat yang diperoleh?"
    ],
    [
      "Tegaskan kriteria prioritas",
      "Memiliki ukuran yang jelas membantu menyaring kesempatan yang menarik tetapi kurang penting.",
      "Buat tiga kriteria keputusan program: kontribusi pada sasaran, urgensi yang valid, dan kapasitas pelaksanaan.",
      "work",
      "Apakah setiap usulan prioritas melewati kriteria ini?"
    ],
    [
      "Sisakan ruang untuk berpikir",
      "Agenda yang penuh tanpa jeda menyulitkan penilaian peluang dan masalah dengan tenang.",
      "Jadwalkan 30 menit tanpa rapat untuk meninjau pilihan dan pekerjaan penting minggu ini.",
      "work",
      "Apakah waktu berpikir menghasilkan prioritas lebih tajam?"
    ],
    [
      "Amati pola di luar detail",
      "Memahami gambaran besar membantu melihat sinyal penting yang tertutup kesibukan harian.",
      "Dari laporan mingguan, pilih satu tren utama dan tanyakan penyebab serta implikasinya terhadap sasaran.",
      "work",
      "Apakah tren tersebut lebih bermakna daripada daftar aktivitas?"
    ],
    [
      "Hargai istirahat dan pemulihan",
      "Kapasitas berpikir dan energi perlu dijaga; selalu tersedia bukan berarti selalu efektif.",
      "Sisihkan waktu tidur yang cukup, kegiatan keluarga, dan jeda yang realistis pada agenda.",
      "personal",
      "Apakah istirahat membantu menjaga fokus dan kesabaran?"
    ],
    [
      "Tolak atau negosiasikan secara elegan",
      "Batasan bisa dinyatakan dengan menghargai permintaan serta menjelaskan prioritas dan pilihan yang tersedia.",
      "Jika pekerjaan tambahan bentrok, tanyakan prioritas mana yang perlu dipindahkan dan tawarkan jadwal alternatif.",
      "work",
      "Apakah kesepakatan terbentuk tanpa komitmen berlebihan?"
    ],
    [
      "Keluar dari komitmen tak produktif",
      "Komitmen masa lalu layak dievaluasi ulang ketika tidak lagi berkontribusi pada tujuan.",
      "Tinjau satu laporan atau rapat berulang: berhenti, sederhanakan, delegasikan, atau pertahankan berdasarkan manfaat.",
      "work",
      "Berapa waktu yang berhasil dikembalikan ke hal penting?"
    ],
    [
      "Ciptakan batas yang jelas",
      "Batas membantu melindungi hal yang bernilai dan mencegah konflik ekspektasi yang berulang.",
      "Tentukan waktu khusus koordinasi nonmendesak dan mekanisme kontak untuk keadaan darurat.",
      "work",
      "Apakah batas jelas bagi tim dan keluarga?"
    ],
    [
      "Bangun cadangan dan hilangkan hambatan",
      "Pelaksanaan lebih lancar ketika keterlambatan yang mungkin terjadi diperhitungkan dan proses penghambat diperbaiki.",
      "Tambahkan buffer realistis untuk satu deadline dan identifikasi satu bottleneck yang perlu diselesaikan lebih awal.",
      "work",
      "Apakah rencana lebih tahan terhadap ketidakpastian?"
    ],
    [
      "Mulai dari kemajuan sederhana",
      "Langkah kecil yang berulang membuat sasaran penting lebih mudah dimulai dibanding menunggu kondisi sempurna.",
      "Pilih satu tindakan minimal yang akan dilakukan hari ini untuk tujuan utama; ulang dan tinjau dalam tujuh hari.",
      "personal",
      "Apakah tindakan kecil menghasilkan ritme yang berkelanjutan?"
    ]
  ],
  "five": [
    [
      "Bangun kredibilitas sebelum klaim",
      "Kepercayaan tumbuh melalui kompetensi, integritas, dan keterbukaan terhadap batas pengetahuan.",
      "Saat mengusulkan proyek, jelaskan bukti kemampuan tim, rujukan data, serta ketidakpastian yang belum terjawab.",
      "work",
      "Apakah alasan mempercayai usulan dapat diperiksa?"
    ],
    [
      "Bernalar dengan bukti",
      "Persuasi yang baik tidak cukup dengan antusiasme; argumen harus menghubungkan data dengan kesimpulan.",
      "Bangun satu lembar rekomendasi dengan klaim, dua bukti, alternatif, dan keterbatasan.",
      "work",
      "Apakah kesimpulan mengikuti data tanpa lompatan logika?"
    ],
    [
      "Hubungkan manfaat dengan emosi secara etis",
      "Orang merespons arti sebuah keputusan bagi kehidupan mereka. Gunakan contoh nyata tanpa mengeksploitasi rasa takut.",
      "Jelaskan dampak satu program pada pelanggan melalui satu contoh yang benar dan tanpa data pribadi.",
      "work",
      "Apakah manfaat terasa konkret namun tetap jujur?"
    ],
    [
      "Jelaskan mengapa hal ini penting",
      "Ide mudah dilupakan ketika audiens hanya melihat mekanismenya tanpa memahami tujuan dan dampak.",
      "Sebelum membahas desain teknis, tulis satu kalimat manfaat bagi pemangku kepentingan dan satu bukti.",
      "work",
      "Apakah manfaat dipahami tanpa penjelasan panjang?"
    ],
    [
      "Sederhanakan pesan kompleks",
      "Bahasa yang jelas membuat keahlian dapat dipahami orang dari bidang berbeda tanpa mereduksi fakta penting.",
      "Ubah penjelasan tentang AMI atau sistem distribusi menjadi tiga kalimat untuk audiens nonteknis.",
      "work",
      "Bagian mana masih membutuhkan klarifikasi?"
    ],
    [
      "Buat perbandingan yang tepat",
      "Analogi dapat mempercepat pemahaman selama batas dan perbedaannya disampaikan secara jujur.",
      "Buat analogi sehari-hari untuk satu konsep listrik, lalu jelaskan satu hal yang tidak tercakup analogi itu.",
      "work",
      "Apakah analogi membantu tanpa menciptakan miskonsepsi?"
    ],
    [
      "Gunakan cerita sebagai jembatan",
      "Cerita kasus mempertemukan angka, masalah dan tujuan manusia; substansi tetap harus dapat diverifikasi.",
      "Uraikan satu keberhasilan tim melalui kondisi awal, tindakan bersama, bukti hasil dan pembelajaran.",
      "work",
      "Apa gagasan yang diingat audiens setelah mendengar cerita?"
    ],
    [
      "Bina kemampuan menyampaikan gagasan",
      "Kemampuan komunikasi adalah bagian dari kompetensi profesional, bukan sekadar pelengkap teknis.",
      "Setiap minggu pilih satu konsep sulit untuk dijelaskan dalam tiga menit kepada orang dari bidang berbeda.",
      "personal",
      "Apakah umpan balik menunjukkan kejelasan meningkat?"
    ],
    [
      "Sesuaikan pesan dengan audiens",
      "Kebutuhan dan keputusan audiens berbeda; fakta sama dapat disusun dengan konteks yang berbeda.",
      "Siapkan versi satu menit untuk GM, versi teknis untuk tim, dan versi manfaat untuk pengguna layanan.",
      "work",
      "Apakah tiap versi menjawab kebutuhan audiensnya tanpa mengubah fakta?"
    ],
    [
      "Tutup dengan permintaan keputusan yang jelas",
      "Komunikasi menjadi tindakan ketika penerima memahami keputusan, langkah atau dukungan yang diminta.",
      "Akhiri proposal dengan satu permintaan spesifik, PIC, tenggat dan cara menilai hasil.",
      "work",
      "Apakah rapat menghasilkan keputusan yang jelas?"
    ]
  ],
  "indistractable": [
    [
      "Bedakan niat dan distraksi",
      "Aktivitas yang sama dapat mendukung atau mengganggu tujuan, tergantung rencana yang dibuat sebelum melakukannya.",
      "Bandingkan jadwal besok dengan penggunaan waktu aktual. Tandai aktivitas yang selaras dengan niat awal.",
      "personal",
      "Apakah distraksi dikenali berdasarkan niat, bukan jenis aplikasi?"
    ],
    [
      "Kenali ketidaknyamanan sebelum beralih",
      "Dorongan untuk menghindar sering muncul bersama rasa bosan, cemas, atau tugas yang terlalu sulit.",
      "Saat ingin meninggalkan tugas, catat emosi dan kebutuhan di balik dorongan, lalu pilih respons yang wajar.",
      "personal",
      "Adakah pola pemicu internal yang berulang?"
    ],
    [
      "Tunda dorongan sebentar",
      "Mengamati dorongan tanpa langsung mengikutinya memberi kesempatan memilih tindakan yang lebih sesuai tujuan.",
      "Saat ingin mengecek media sosial, beri jeda beberapa menit dan selesaikan satu unit tugas lebih dahulu.",
      "personal",
      "Apakah dorongan berubah setelah jeda?"
    ],
    [
      "Buat aktivitas lebih menarik",
      "Tugas penting dapat terasa mudah dihindari jika bentuknya terlalu besar atau tidak memberi umpan balik.",
      "Ubah tugas membosankan menjadi sesi singkat dengan sasaran yang terukur, kemudian lihat kemajuannya.",
      "work",
      "Apakah tugas menjadi lebih mudah dimulai?"
    ],
    [
      "Jadwalkan nilai pribadi",
      "Waktu kerja, hubungan, dan kebutuhan diri harus dijadwalkan agar semua memperoleh perhatian yang layak.",
      "Isi kalender minggu ini dengan slot keluarga, ibadah, istirahat, olahraga dan satu fokus kerja utama.",
      "personal",
      "Apakah jadwal mencerminkan nilai yang saya anut?"
    ],
    [
      "Sync kalender dengan orang terkait",
      "Interupsi sering berasal dari ekspektasi yang tidak tersampaikan; koordinasi membuat waktu fokus lebih realistis.",
      "Beritahu tim kapan tersedia dan kapan fokus, sambil sepakati jalur untuk keadaan darurat.",
      "work",
      "Apakah kebutuhan koordinasi tetap terpenuhi?"
    ],
    [
      "Rancang ulang notifikasi",
      "Pemicu eksternal yang tidak mendukung tujuan sebaiknya dikurangi, tanpa menghilangkan kanal penting.",
      "Tinjau notifikasi ponsel dan komputer; pertahankan peringatan yang penting dan matikan yang tidak relevan.",
      "personal",
      "Berapa interupsi yang turun?"
    ],
    [
      "Kelola email dan chat dengan aturan",
      "Komunikasi digital perlu dikelola berdasarkan urgensi dan tujuan, bukan dorongan mengecek setiap saat.",
      "Tetapkan slot memeriksa pesan biasa dan informasikan standar respons untuk kebutuhan mendesak.",
      "work",
      "Apakah konsentrasi membaik tanpa menghambat komunikasi?"
    ],
    [
      "Tambahkan hambatan pada gangguan",
      "Setelah memahami pemicu dan membuat jadwal, ubah lingkungan agar aktivitas yang tidak diinginkan membutuhkan keputusan sadar.",
      "Pindahkan aplikasi hiburan dari layar depan atau gunakan batas aplikasi selama blok fokus.",
      "personal",
      "Apakah pilihan yang disengaja lebih mudah daripada kebiasaan?"
    ],
    [
      "Bangun komitmen tanpa hukuman",
      "Identitas dan kesepakatan yang dipilih sendiri dapat mendukung konsistensi; pelanggaran menjadi bahan evaluasi, bukan alasan menghukum diri.",
      "Buat komitmen sederhana dengan pasangan atau rekan untuk satu waktu bebas distraksi yang disepakati bersama.",
      "personal",
      "Apa penyesuaian yang membuat komitmen lebih mudah dijaga?"
    ]
  ],
  "human": [
    [
      "Pahami emosi sebelum mengambil kesimpulan",
      "Emosi dapat memengaruhi interpretasi dan keputusan. Kesadaran akan bias perasaan memudahkan pemeriksaan fakta.",
      "Tunda satu keputusan yang muncul saat tersinggung; tulis fakta, asumsi dan alternatif respons yang lebih tenang.",
      "work",
      "Apakah keputusan berubah setelah emosi mereda?"
    ],
    [
      "Latih empati tanpa membaca pikiran",
      "Pemahaman tentang orang lain lebih kuat ketika dibangun dari mendengar dan mengonfirmasi, bukan menebak motif.",
      "Dalam percakapan sulit, tanyakan kekhawatiran lawan bicara dan ulangi pemahaman untuk dikoreksi.",
      "personal",
      "Apa asumsi awal saya yang tidak tepat?"
    ],
    [
      "Bedakan persona dan perilaku konsisten",
      "Kesan awal dan citra yang ditampilkan tidak selalu mewakili kebiasaan seseorang; pola tindakan lebih informatif.",
      "Periksa komitmen dan perilaku yang dapat diamati dari waktu ke waktu sebelum menyimpulkan reliabilitas.",
      "work",
      "Apakah penilaian saya bertumpu pada bukti yang cukup?"
    ],
    [
      "Waspadai pola yang berulang",
      "Perilaku berulang memberi petunjuk tentang kebiasaan, tetapi konteks dan perubahan tetap perlu dipertimbangkan.",
      "Tinjau satu masalah koordinasi berulang berdasarkan kejadian yang terdokumentasi, lalu perbaiki sistem kerja.",
      "work",
      "Apakah masalah berkurang setelah konteks diperbaiki?"
    ],
    [
      "Pahami reaksi defensif",
      "Orang terkadang mempertahankan pandangan karena merasa status, identitas atau kepentingannya terancam.",
      "Saat menyampaikan masukan, fokus pada dampak tindakan dan tanyakan alternatif, bukan menyerang pribadi.",
      "work",
      "Apakah percakapan menghasilkan solusi yang disepakati?"
    ],
    [
      "Akui sisi diri yang kurang nyaman",
      "Kebutuhan akan pengakuan, rasa iri atau keinginan mengendalikan dapat memengaruhi perilaku tanpa disadari.",
      "Dalam refleksi malam, identifikasi satu reaksi pribadi yang tidak ideal dan tindakan pemulihan yang konkret.",
      "personal",
      "Bagaimana menjaga kesadaran tanpa menghakimi diri?"
    ],
    [
      "Amati pengaruh perbandingan sosial",
      "Perbandingan dengan orang lain dapat memicu rasa rendah diri atau persaingan yang tidak produktif.",
      "Ketika membandingkan pencapaian, kembalikan ukuran ke tujuan pribadi dan pilih satu langkah pengembangan.",
      "personal",
      "Apakah fokus bergeser ke kemajuan diri sendiri?"
    ],
    [
      "Perhatikan emosi kelompok",
      "Suasana kelompok dapat memperkuat keyakinan dan tindakan tanpa pemeriksaan independen.",
      "Sebelum rapat keputusan, minta pandangan tertulis dan jadikan perbedaan pendapat sebagai masukan yang sah.",
      "work",
      "Apakah pendapat minoritas terdengar dengan adil?"
    ],
    [
      "Jaga tujuan jangka panjang",
      "Perhatian pada reaksi sesaat dapat mengaburkan konsekuensi jangka panjang bagi reputasi, keluarga dan pekerjaan.",
      "Sebelum merespons konflik, tanya apakah tindakan ini mendukung hubungan dan tujuan satu tahun ke depan.",
      "personal",
      "Respons apa yang paling konsisten dengan nilai saya?"
    ],
    [
      "Pahami konteks manusia di balik kinerja",
      "Kinerja seseorang bisa dipengaruhi kapasitas, motivasi, lingkungan dan tekanan; hindari memberi label kepribadian tanpa dasar.",
      "Saat staf mengalami kendala, diskusikan hambatan, dukungan dan ekspektasi secara pribadi.",
      "work",
      "Apakah bantuan yang diberikan mengarah pada perbaikan nyata?"
    ]
  ],
  "power": [
    [
      "Mengenali struktur kewenangan",
      "Pengaruh dalam organisasi tidak selalu sama dengan jabatan formal. Pemahaman struktur membantu komunikasi yang tepat.",
      "Buat peta pengambil keputusan, penasihat, pelaksana dan pihak terdampak untuk satu program, dengan dasar kewenangan yang jelas.",
      "work",
      "Apakah jalur konsultasi dan persetujuan sudah benar?"
    ],
    [
      "Hargai peran pemberi mandat",
      "Keberhasilan tim dapat menimbulkan ketegangan jika pembagian kontribusi dan tanggung jawab tidak jelas.",
      "Sampaikan pencapaian proyek dengan mengakui kontribusi staf dan dukungan pimpinan secara akurat.",
      "work",
      "Apakah atribusi adil dan sesuai fakta?"
    ],
    [
      "Jaga informasi yang memang perlu dilindungi",
      "Keterbukaan penting, namun informasi yang sensitif atau belum terverifikasi harus dikelola sesuai aturan.",
      "Pisahkan bahan rapat yang boleh disebarkan dari dokumen terbatas; gunakan jalur resmi tanpa menyembunyikan fakta wajib.",
      "work",
      "Apakah transparansi berjalan bersama kepatuhan?"
    ],
    [
      "Kendalikan dorongan berbicara berlebihan",
      "Pernyataan yang tidak perlu dapat membuka kesalahpahaman, terutama ketika fakta belum lengkap.",
      "Siapkan tiga poin faktual sebelum rapat sensitif, lalu jawab pertanyaan sesuai informasi yang benar-benar diketahui.",
      "work",
      "Apakah pesan tetap jelas tanpa spekulasi?"
    ],
    [
      "Waspadai ketergantungan berlebihan",
      "Konsentrasi pengetahuan atau akses pada satu pihak dapat menciptakan kerentanan organisasi.",
      "Dokumentasikan proses kritis, buat mekanisme pengganti dan berbagi kemampuan sesuai aturan akses.",
      "work",
      "Apakah pekerjaan masih dapat berjalan jika satu orang tidak tersedia?"
    ],
    [
      "Kenali kepentingan yang saling terkait",
      "Permintaan dan aliansi lebih mudah dipahami ketika melihat manfaat, kewenangan dan risiko setiap pihak.",
      "Dalam koordinasi antarunit, buat daftar kebutuhan sah semua pihak dan pilih solusi dengan manfaat bersama.",
      "work",
      "Apakah kesepakatan tidak bergantung pada tekanan atau manipulasi?"
    ],
    [
      "Pilih waktu komunikasi dengan bijak",
      "Pesan yang kuat dapat gagal jika disampaikan saat informasi belum siap atau forum tidak tepat.",
      "Tentukan forum dan waktu yang sesuai untuk satu usulan penting; lengkapi data dan koordinasi yang diperlukan.",
      "work",
      "Apakah pihak terkait menerima informasi saat siap membahasnya?"
    ],
    [
      "Tetap mandiri dalam menilai masukan",
      "Sanjungan, tekanan dan janji dapat memengaruhi penilaian. Keputusan tetap harus berdasar kepentingan yang sah.",
      "Untuk satu penawaran atau rekomendasi, cek bukti, konflik kepentingan dan prosedur persetujuan.",
      "work",
      "Apakah rekomendasi bisa dipertanggungjawabkan secara terbuka?"
    ],
    [
      "Bersikap tegas tanpa dominasi",
      "Keberanian bertindak penting ketika ada mandat dan bukti, tetapi ketegasan bukan alasan mengabaikan hak pihak lain.",
      "Sampaikan satu keputusan yang sudah matang dengan alasan, aturan, dan ruang untuk menyampaikan keberatan yang valid.",
      "work",
      "Apakah keputusan tegas sekaligus adil?"
    ],
    [
      "Pelajari manipulasi sebagai perlindungan",
      "Taktik kuasa yang merendahkan orang bukan pedoman moral; memahami pola membantu mengenali dan menghindarinya.",
      "Catat contoh tekanan tidak sehat yang pernah terlihat, tentukan batas yang tepat dan cari jalur konsultasi resmi.",
      "personal",
      "Apa tanda bahaya dan cara menjaga integritas?"
    ]
  ]
};
for(const b of BOOKS){b[5].push(...(BOOK_ADDITIONS[b[0]]||[]))}
let bookQuery='',bookTopic='Semua',bookSelected='',bookScope='all',bookDetailQuery='',bookDetailStatus='all';
const bookTopics=['Semua','Self-management','Fokus','Komunikasi','Keputusan','Strategi','Relasi','Lainnya'];
const bookTaskId=(bookId,num)=>'ri-'+bookId+'-'+num;
function activeAction(bookId,num){return db.tasks.find(t=>t.id===bookTaskId(bookId,num))}
function bookStats(b){let linked=0,done=0;for(let i=0;i<b[5].length;i++){let t=activeAction(b[0],i);if(t)linked++;if(t?.done)done++}return{linked,done}}
function userBook(r){return [r.id,r.book,r.author,r.topic||'Lainnya','',[[r.insightTitle,r.insight,r.action,r.space]],true]}
function allBooks(){return [...BOOKS,...r3list('insight').map(userBook)]}
function getBook(id){return allBooks().find(b=>b[0]===id)}
function knowledge(){
 if(bookSelected){let b=getBook(bookSelected);if(b)return bookDetail(b);bookSelected=''}
 const all=allBooks(),q=bookQuery.trim().toLowerCase(),filtered=all.filter(b=>(bookTopic==='Semua'||b[3]===bookTopic)&&(!q||[b[1],b[2],b[3],...b[5].flat()].join(' ').toLowerCase().includes(q)));
 const actions=db.tasks.filter(t=>t.id.startsWith('ri-')&&scope(t)),complete=actions.filter(t=>t.done).length;
 return heading('Book Insights','Belajar → praktik → refleksi.')+'<div class="hero book-hero"><div class="eyebrow">Knowledge & Action</div><h1>Ide menjadi tindakan.</h1><p>'+complete+' aksi selesai · '+actions.length+' aksi dipilih</p><div class="hero-foot"><span>'+all.length+' bahan bacaan / insight</span><span>'+BOOKS.reduce((a,b)=>a+b[5].length,0)+' latihan awal</span></div></div><div class="section"><div class="section-head"><h2>Perpustakaan</h2><button class="primary" onclick="editInsight()">＋ Insight</button></div><input class="search" id="book-search" placeholder="Cari buku, topik, ide…" value="'+esc(bookQuery)+'" oninput="bookQuery=this.value;renderBookList()"><div class="chips">'+bookTopics.map(t=>'<button class="chip '+(bookTopic===t?'active':'')+'" onclick="bookTopic=\''+t+'\';render()">'+t+'</button>').join('')+'</div><div id="book-list" class="book-grid">'+bookCards(filtered)+'</div></div><p class="sub">Latihan adalah interpretasi praktis orisinal dari tema umum buku, bukan kutipan atau rangkuman pengganti buku. Untuk membaca sumber, buka detail buku.</p>'
}
function bookCards(a){return a.map(b=>{const s=bookStats(b);return '<button class="book-card" onclick="openBook(\''+b[0]+'\')"><div class="book-mark '+(b[3]==='Fokus'?'focus':b[3]==='Komunikasi'?'comm':b[3]==='Strategi'?'strategy':'')+'">'+ico('knowledge')+'</div><div class="book-card-body"><span class="tag">'+esc(b[3])+'</span><h3>'+esc(b[1])+'</h3><p class="small">'+esc(b[2]||'Catatan pribadi')+'</p><p class="meta">'+s.done+'/'+b[5].length+' aksi diterapkan</p></div><span class="book-arrow">›</span></button>'}).join('')||'<div class="panel">'+empty('Belum ada hasil','Coba ubah kata kunci atau topik.')+'</div>'}
function renderBookList(){const all=allBooks(),q=bookQuery.trim().toLowerCase();$('#book-list').innerHTML=bookCards(all.filter(b=>(bookTopic==='Semua'||b[3]===bookTopic)&&(!q||[b[1],b[2],b[3],...b[5].flat()].join(' ').toLowerCase().includes(q))))}
function openBook(id){bookSelected=id;bookDetailQuery='';bookDetailStatus='all';page='knowledge';render();window.scrollTo(0,0)}
function insightPrompt(i){return i[4]||'Apa yang berubah setelah saya mencoba latihan ini? Bukti apa yang saya miliki dan apa langkah berikutnya?'}
function detailRows(b){
 const q=bookDetailQuery.trim().toLowerCase(), status=bookDetailStatus;
 // Preserve original indices even for filtered cards; IDs remain stable across releases.
 return b[5].map((i,n)=>({i,n,t:activeAction(b[0],n)})).filter(({i,t})=>
  (!q||i.join(' ').toLowerCase().includes(q))&&
  (status==='all'||(status==='new'&&!t)||(status==='active'&&t&&!t.done)||(status==='done'&&t?.done)));
}
function detailCards(b){
 const rows=detailRows(b);
 return rows.map(({i,n,t})=>'<article class="panel insight-panel"><div class="insight-meta"><span class="tag">'+(i[3]==='work'?'Kerja':'Pribadi')+'</span><span class="insight-state '+(t?.done?'is-done':'')+'">'+(t?.done?'✓ Diterapkan':t?'Dalam To-do':'Belum dipilih')+'</span></div><h2>'+esc(i[0])+'</h2><p>'+esc(i[1])+'</p><div class="actionbox"><b>Eksperimen praktis</b><p>'+esc(i[2])+'</p></div><div class="reflection-prompt"><b>Pertanyaan evaluasi</b><p>'+esc(insightPrompt(i))+'</p></div><div class="button-row">'+(t?'<button class="secondary" onclick="edit(\'tasks\',\''+t.id+'\')">'+(t.done?'✓ Aksi selesai':'Lihat aksi di To-do')+'</button>':'<button class="primary" onclick="createBookAction(\''+b[0]+'\','+n+')">Jadikan to-do</button>')+'<button class="secondary" onclick="reflectBook(\''+b[0]+'\','+n+')">Refleksi</button></div></article>').join('')||'<div class="panel">'+empty('Belum ada hasil','Ubah filter status atau kata kunci.')+'</div>'
}
function renderDetailResults(){
 const b=getBook(bookSelected);if(!b)return;$('#insight-results').innerHTML=detailCards(b);$('#insight-count').textContent=detailRows(b).length+' dari '+b[5].length+' insight';
}
function bookDetail(b){
 const st=bookStats(b),pct=Math.round(st.done/b[5].length*100);
 const chips=[['all','Semua ('+b[5].length+')'],['new','Belum dipilih ('+(b[5].length-st.linked)+')'],['active','Dalam To-do ('+(st.linked-st.done)+')'],['done','Diterapkan ('+st.done+')']].map(([k,t])=>'<button class="chip '+(bookDetailStatus===k?'active':'')+'" onclick="bookDetailStatus=\''+k+'\';render()">'+t+'</button>').join('');
 const guidance=b[0]==='power'?'<p class="book-guidance">Buku ini membahas taktik kuasa, termasuk taktik yang tidak etis. Latihan di Ruang difokuskan pada kesadaran, perlindungan diri, integritas dan kepemimpinan bertanggung jawab, bukan manipulasi.</p>':'';
 return '<button class="link" onclick="bookSelected=\'\';bookDetailQuery=\'\';bookDetailStatus=\'all\';render()">‹ Perpustakaan</button><div class="section-head"><div><h1>'+esc(b[1])+'</h1><p class="sub">'+esc(b[2])+' · '+esc(b[3])+'</p></div>'+(b[6]?'<button class="secondary" onclick="editInsight(\''+b[0]+'\')">Edit</button>':'')+'</div><div class="panel book-progress-panel"><div class="book-progress-top"><div><b>'+st.done+' / '+b[5].length+' insight diterapkan</b><p class="sub">'+st.linked+' tindakan telah dipilih</p></div><strong>'+pct+'%</strong></div><div class="book-progress-track"><i style="width:'+pct+'%"></i></div></div>'+guidance+'<div class="section insight-filter"><input class="search" id="insight-search" placeholder="Cari insight dalam buku ini…" aria-label="Cari insight dalam buku ini" value="'+esc(bookDetailQuery)+'" oninput="bookDetailQuery=this.value;renderDetailResults()"><div class="chips">'+chips+'</div><p class="small" id="insight-count">'+detailRows(b).length+' dari '+b[5].length+' insight</p></div><div id="insight-results">'+detailCards(b)+'</div>'+(b[4]?'<a class="source-link" href="'+esc(b[4])+'" target="_blank" rel="noopener noreferrer">Sumber tema buku (penulis/penerbit atau sumber publik) ↗</a>':'')+'<p class="sub">Materi ini adalah tema pilihan dengan latihan orisinal dan evaluasi penerapan, bukan pengganti buku. Aksi muncul pada To-do; refleksi disimpan sebagai Cornell Notes.</p>'
}
function createBookAction(id,num){
 const b=getBook(id);if(!b||!b[5][num])return;const x=b[5][num],existing=activeAction(id,num);if(existing){edit('tasks',existing.id);return}
 openSheet('Jadikan tindakan','<form id="editform">'+field('Tindakan','title',x[2],'text',true)+formRoom(space==='all'?x[3]:r3room())+field('Tenggat','date',today(),'date',false)+area('Rencana / ukuran keberhasilan','detail','Terinspirasi dari '+b[1]+': '+x[0]+'\n\nHasil yang ingin dicapai: \n\nEvaluasi: '+insightPrompt(x))+'<div class="sheet-actions"><button class="primary" type="submit">Simpan ke To-do</button></div></form>');
 r3submit(async f=>{const title=f.title.trim();if(!title)throw Error('Tindakan wajib diisi.');const key=bookTaskId(id,num);if(db.tasks.some(t=>t.id===key)){toast('Aksi sudah dibuat');closeSheet();render();return}db.tasks.push({id:key,title,space:f.room,date:f.date||'',priority:'Sedang',detail:f.detail,done:false,updated:new Date().toISOString()});await saveR3('Aksi ditambahkan ke To-do')})
}
function reflectBook(id,num){
 const b=getBook(id),x=b?.[5]?.[num];if(!x)return;
 openSheet('Refleksi penerapan','<form id="editform">'+field('Judul','title','Refleksi: '+b[1],'text',true)+formRoom(space==='all'?x[3]:r3room())+area('Apa yang saya terapkan?','body','','Tulis tindakan nyata, konteks, dan hasil pengamatan.')+area('Apa hasilnya dan langkah berikutnya?','summary','',insightPrompt(x))+'<div class="sheet-actions"><button class="primary" type="submit">Simpan catatan</button></div></form>');
 r3submit(async f=>{if(!f.title.trim())throw Error('Judul wajib diisi.');db.notes.push({id:uid(),title:f.title.trim(),space:f.room,date:today(),type:'cornell',category:'Refleksi buku',cues:x[0],body:f.body,summary:f.summary,updated:new Date().toISOString()});await saveR3('Refleksi disimpan di Catatan')})
}
function editInsight(id){
 const r=id?r3get('insight',id):null;if(id&&!r)return;const v=r||{book:'',author:'',topic:'Lainnya',insightTitle:'',insight:'',action:'',space:r3room()};
 openSheet(r?'Edit insight pribadi':'Insight baru','<form id="editform">'+field('Judul buku / sumber','book',v.book,'text',true)+field('Penulis','author',v.author)+'<label>Topik</label><select name="topic">'+options(bookTopics.slice(1).map(t=>[t,t]),v.topic)+'</select>'+formRoom(v.space)+field('Judul insight','insightTitle',v.insightTitle,'text',true)+area('Pemahaman dengan kata sendiri','insight',v.insight)+area('Tindakan yang akan diterapkan','action',v.action)+'<div class="sheet-actions">'+(r?'<button type="button" class="secondary danger" onclick="removeInsight(\''+r.id+'\')">Hapus</button>':'')+'<button class="primary" type="submit">Simpan insight</button></div></form>');
 r3submit(async f=>{if(!f.book.trim()||!f.insightTitle.trim())throw Error('Judul sumber dan insight wajib diisi.');const key=r?.id||'ri-custom-'+uid();putR3('insight',key,f.room,f.book,{book:f.book.trim(),author:f.author,topic:f.topic,insightTitle:f.insightTitle.trim(),insight:f.insight,action:f.action||'Tentukan satu eksperimen dari insight ini.'});bookSelected=key;bookDetailQuery='';bookDetailStatus='all';await saveR3('Insight disimpan')})
}
async function removeInsight(id){if(!confirm('Hapus insight ini? To-do dan refleksi yang telah dibuat akan tetap ada.'))return;delR3('insight',id);bookSelected='';await saveR3('Insight dihapus')}


// TRAVEL PLANNER — separate trip and activity records, with explicit agenda linking.
let tripSelected='',tripFilter='all',tripDayFilter=0;
const travelTypes=['Penerbangan','Hotel','Transportasi','Wisata','Makan halal','Cafe','Ibadah','Belanja','Dokumen','Lainnya'];
const currencies=['IDR','HKD','CNY','USD','SGD','MYR','EUR','JPY','AUD','THB','Other'];
const travelStatuses=['Rencana','Dipesan','Selesai'];
const tripEventId=id=>'rt-event-'+id;
function tripFor(id){return r3get('trip',id)}
function tripActivities(id){return r3list('tripitem',false).filter(x=>x.tripId===id).sort((a,b)=>a.day-b.day||String(a.time||'').localeCompare(String(b.time||''))||a.name.localeCompare(b.name))}
function linkedEvent(item){return db.events.find(e=>e.id===tripEventId(item.id))}
function safeAmount(v){const n=Number(v);return v!==''&&Number.isFinite(n)&&n>=0?Math.round(n*100)/100:null}
function totalCost(items){let sum={};for(const x of items){const c=currencies.includes(x.currency)?x.currency:'Other';const planned=safeAmount(x.planned??''),actual=safeAmount(x.actual??'');if(planned===null&&actual===null)continue;if(!sum[c])sum[c]={planned:0,actual:0};if(planned!==null)sum[c].planned+=planned;if(actual!==null)sum[c].actual+=actual}return sum}
const money=x=>Number(x).toLocaleString('id-ID',{maximumFractionDigits:2});
function tripStatus(t){const end=addDay(t.start,t.days-1);return end<today()?'Selesai':t.start>today()?'Akan datang':'Sedang berlangsung'}
function tripCount(t){return tripActivities(t.id).filter(x=>x.status==='Selesai').length}
function travel(){
 if(tripSelected){let t=tripFor(tripSelected);if(t&&scope(t))return tripDetail(t);tripSelected=''}
 const ts=r3list('trip').filter(t=>tripFilter==='all'||tripFilter==='future'&&addDay(t.start,t.days-1)>=today()||tripFilter==='past'&&addDay(t.start,t.days-1)<today()).sort((a,b)=>a.start.localeCompare(b.start));
 return heading('Travel Planner','Satu tempat untuk itinerary, booking dan anggaran.')+'<div class="button-row"><button class="primary" onclick="editTrip()">＋ Perjalanan</button><button class="secondary" onclick="editTrip(null,true)">Template HK–Shenzhen–Guangzhou</button></div><div class="chips travel-tabs">'+[['all','Semua'],['future','Akan datang'],['past','Selesai']].map(([k,t])=>'<button class="chip '+(tripFilter===k?'active':'')+'" onclick="tripFilter=\''+k+'\';render()">'+t+'</button>').join('')+'</div><div class="trip-list">'+(ts.map(t=>'<button class="trip-card" onclick="openTrip(\''+t.id+'\')"><div class="trip-cover"><div class="eyebrow">'+esc(tripStatus(t))+'</div><span>'+ico('travel')+'</span><h2>'+esc(t.name)+'</h2><p>'+esc(t.route||'')+'</p></div><div class="trip-card-foot"><div><b>'+fmt(t.start)+' – '+fmt(addDay(t.start,t.days-1),{day:'numeric',month:'short',year:'numeric'})+'</b><div class="meta">'+t.days+' hari · '+tripActivities(t.id).length+' aktivitas</div></div><span>'+tripCount(t)+' selesai ›</span></div></button>').join('')||'<div class="panel">'+empty('Belum ada perjalanan','Buat trip baru atau gunakan template perjalanan Asia Timur.')+'</div>')+'</div>'
}
function openTrip(id){if(!tripFor(id))return;tripSelected=id;tripDayFilter=0;page='travel';render();window.scrollTo(0,0)}
function tripDetail(t){
 const items=tripActivities(t.id),tot=totalCost(items),costHtml=Object.entries(tot).map(([c,s])=>'<div class="budget-line"><b>'+esc(c)+'</b><span>'+money(s.planned)+'</span><span>'+money(s.actual)+'</span></div>').join('');
 const days=Array.from({length:t.days},(_,i)=>i+1),show=tripDayFilter?days.filter(i=>i===tripDayFilter):days;
 const rows=show.map(d=>{const date=addDay(t.start,d-1);let a=items.filter(x=>x.day===d);return '<div class="section trip-day"><div class="section-head"><div><h2>Hari '+d+' <span class="day-date">'+esc(fmt(date,{weekday:'long',day:'numeric',month:'short'}))+'</span></h2><p class="sub">'+(a.length?a.length+' aktivitas':'Belum ada aktivitas')+'</p></div><button class="link" onclick="editTripItem(\''+t.id+'\',null,'+d+')">＋ Aktivitas</button></div><div class="panel">'+(a.map(x=>travelRow(t,x)).join('')||empty('Rencanakan hari ini','Tambah tujuan, transportasi, makan atau waktu istirahat.'))+'</div></div>'}).join('');
 return '<button class="link" onclick="tripSelected=\'\';render()">‹ Semua perjalanan</button><div class="trip-cover detail-cover"><div class="eyebrow">'+esc(tripStatus(t))+'</div><h1>'+esc(t.name)+'</h1><p>'+esc(t.route||'')+'</p><p>'+esc(full(t.start))+' · '+t.days+' hari</p><div class="hero-foot"><span>'+items.filter(x=>x.status==='Selesai').length+'/'+items.length+' aktivitas selesai</span><button class="ghost-light" onclick="editTrip(\''+t.id+'\')">Edit trip</button></div></div>'+(t.notes?'<div class="panel trip-note"><p>'+esc(t.notes)+'</p></div>':'')+'<div class="section"><div class="section-head"><h2>Anggaran perjalanan</h2></div><div class="panel budget-panel"><div class="budget-line budget-heading"><span>Mata uang</span><span>Rencana</span><span>Aktual</span></div>'+(costHtml||'<div class="empty">Isi biaya pada aktivitas untuk memulai penghitungan.</div>')+'<p class="small budget-foot">Total berdasarkan mata uang, tanpa konversi kurs.</p></div></div><div class="button-row travel-actions"><button class="secondary" onclick="tripChecklist(\''+t.id+'\')">＋ Checklist persiapan</button><button class="secondary" onclick="tripCalendar(\''+t.id+'\')">Masukkan itinerary ke Agenda</button></div><div class="section-head itinerary-head"><h2>Itinerary harian</h2><button class="primary" onclick="editTripItem(\''+t.id+'\',null,'+(tripDayFilter||1)+')">＋ Aktivitas</button></div><div class="chips"><button class="chip '+(!tripDayFilter?'active':'')+'" onclick="tripDayFilter=0;render()">Semua hari</button>'+days.map(i=>'<button class="chip '+(tripDayFilter===i?'active':'')+'" onclick="tripDayFilter='+i+';render()">Hari '+i+'</button>').join('')+'</div>'+rows
}
function travelRow(t,x){
 const has=linkedEvent(x);const cost=safeAmount(x.planned??'');
 return '<div class="item trip-item '+(x.status==='Selesai'?'completed':'')+'"><div class="trip-time">'+esc(x.time||'—')+'</div><button class="item-main" onclick="editTripItem(\''+t.id+'\',\''+x.id+'\')"><b>'+esc(x.name)+'</b><div class="meta"><span class="tag">'+esc(x.type)+'</span> '+esc(x.place||'')+'</div>'+(x.notes?'<div class="trip-preview">'+esc(x.notes)+'</div>':'')+'<div class="meta">'+(cost!==null?esc(x.currency)+' '+money(cost)+' · ':'')+(has?'✓ Agenda · ':'')+esc(x.status)+'</div></button><button class="check '+(x.status==='Selesai'?'done':'')+'" onclick="toggleTripItem(\''+t.id+'\',\''+x.id+'\')" aria-label="'+(x.status==='Selesai'?'Batalkan selesai':'Tandai selesai')+'">'+(x.status==='Selesai'?'✓':'')+'</button></div>'
}
function upsertLinkedEvent(t,x){
 const id=tripEventId(x.id),index=db.events.findIndex(e=>e.id===id);
 if(!x.calendar){if(index>=0)db.events.splice(index,1);return}
 const item={id,title:x.name+' · '+t.name,space:t.space,date:addDay(t.start,x.day-1),time:x.time||'',end:x.end||'',location:x.place||'',detail:'Travel Planner · '+x.type+'\n'+(x.notes||''),updated:new Date().toISOString()};
 if(index>=0)db.events[index]=item;else db.events.push(item)
}
function makeTrip(t,key){
 putR3('trip',key,t.room,t.name,{name:t.name,route:t.route,start:t.start,days:t.days,notes:t.notes})
}
function editTrip(id,useTemplate=false){
 const t=id?tripFor(id):null;if(id&&!t)return;
 const v=t||{name:useTemplate?'Hong Kong • Shenzhen • Guangzhou':'',route:useTemplate?'Pekanbaru → Hong Kong → Shenzhen → Guangzhou → pulang':'',start:today(),days:7,notes:useTemplate?'Template contoh, bukan jadwal atau reservasi terverifikasi. Sesuaikan tanggal, visa, jadwal transportasi, tiket, restoran halal, dan waktu sholat.':'',space:r3room()};
 openSheet(t?'Edit perjalanan':useTemplate?'Buat trip dari template':'Perjalanan baru','<form id="editform">'+field('Nama perjalanan','name',v.name,'text',true)+formRoom(v.space)+field('Rute / kota','route',v.route)+field('Tanggal mulai','start',v.start,'date',true)+'<label>Durasi (hari)</label><input type="number" name="days" min="1" max="60" value="'+Number(v.days)+'" required>'+area('Catatan umum','notes',v.notes)+(useTemplate?'<p class="small">14+ contoh kegiatan akan diisi otomatis dan dapat diedit. Biaya tidak diisi, tanggal bukan penawaran perjalanan.</p>':'')+'<div class="sheet-actions">'+(t?'<button type="button" class="secondary danger" onclick="removeTrip(\''+t.id+'\')">Hapus trip</button>':'')+'<button class="primary" type="submit">Simpan perjalanan</button></div></form>');
 r3submit(async f=>{
 const name=f.name.trim(),days=Number(f.days);if(!name||!r3date(f.start)||!Number.isInteger(days)||days<1||days>60)throw Error('Isi nama, tanggal mulai dan durasi 1–60 hari.');
 const key=t?.id||'rt-'+uid(),original=t?tripActivities(key):[];
 if(original.some(x=>x.day>days))throw Error('Durasi lebih pendek dari aktivitas yang sudah ada. Pindahkan atau hapus aktivitas hari terakhir terlebih dulu.');
 makeTrip({name,route:f.route,start:f.start,days,notes:f.notes,room:f.room},key);const saved=tripFor(key);
 for(const x of original){putR3('tripitem',x.id,f.room,x.name,{...x});upsertLinkedEvent(saved,x)}
 if(useTemplate&&!t)addTravelTemplate(saved);
 tripSelected=key;tripDayFilter=0;await saveR3('Perjalanan disimpan')
 })
}
function addTravelTemplate(t){
 const rows=[
 [1,'','Tiba di Hong Kong','Hong Kong','Penerbangan','Sesuaikan waktu penerbangan, transportasi bandara, hotel.'],
 [1,'','Check-in & orientasi sekitar hotel','Hong Kong','Hotel','Konfirmasi jam check-in dan lokasi transportasi.'],
 [1,'','Makan malam halal & jalan santai','Hong Kong','Makan halal','Cari restoran bersertifikat/terverifikasi sebelum berangkat.'],
 [2,'','Hong Kong Disneyland','Hong Kong','Wisata','Cek reservasi, tiket, jam buka dan transportasi.'],
 [2,'','Makan halal / alternatif dekat rute','Hong Kong','Makan halal','Verifikasi pilihan makan dan waktu istirahat.'],
 [3,'','Kowloon / waterfront & foto kota','Hong Kong','Wisata','Sesuaikan cuaca, akses, dan waktu perjalanan.'],
 [3,'','Pindah ke Shenzhen','Hong Kong → Shenzhen','Transportasi','Verifikasi ketentuan imigrasi/visa dan jadwal lintas batas.'],
 [4,'','Jelajah Shenzhen dan tempat foto kota','Shenzhen','Wisata','Pilih area sesuai waktu dan lokasi penginapan.'],
 [4,'','Cafe estetik & oleh-oleh','Shenzhen','Cafe','Cari pilihan halal / minuman sesuai kebutuhan.'],
 [5,'','Transfer ke Guangzhou','Shenzhen → Guangzhou','Transportasi','Cek stasiun, jadwal kereta, dan tiket.'],
 [5,'','Check-in & makan malam halal','Guangzhou','Makan halal','Konfirmasi lokasi, restoran dan transportasi.'],
 [6,'','Jelajah Guangzhou dan pemandangan malam','Guangzhou','Wisata','Pilih area foto dan tempat istirahat.'],
 [6,'','Belanja oleh-oleh dan cafe','Guangzhou','Belanja','Bandingkan harga serta kebutuhan bagasi.'],
 [7,'','Check-out dan perjalanan pulang','Guangzhou','Penerbangan','Cek bandara keberangkatan, jadwal transit, bagasi dan buffer.']
 ];
 for(let d=1;d<=Math.min(t.days,7);d++){const dt=addDay(t.start,d-1);if(dateObj(dt).getDay()===5){rows.push([d,'','Rencana sholat Jumat',d<=3?'Hong Kong / Shenzhen':d===4?'Shenzhen':'Guangzhou','Ibadah','Cari masjid, verifikasi waktu sholat Jumat, dan sesuaikan rute agar tiba lebih awal.'])}}
 for(const [day,time,name,place,type,notes] of rows.filter(x=>x[0]<=t.days)){const id='rti-'+uid();putR3('tripitem',id,t.space,name,{tripId:t.id,day,time,end:'',name,place,type,notes,status:'Rencana',currency:place.includes('Hong Kong')?'HKD':'CNY',planned:'',actual:'',calendar:false})}
}
function editTripItem(tripId,id,day=1){
 const t=tripFor(tripId);if(!t)return;const x=id?r3get('tripitem',id):null;if(id&&!x)return;
 const v=x||{day,time:'',end:'',name:'',place:'',type:'Wisata',notes:'',status:'Rencana',currency:'IDR',planned:'',actual:'',calendar:false};
 openSheet(x?'Edit aktivitas':'Aktivitas perjalanan','<form id="editform">'+field('Aktivitas','name',v.name,'text',true)+'<label>Hari</label><select name="day">'+options(Array.from({length:t.days},(_,i)=>[String(i+1),'Hari '+(i+1)+' · '+fmt(addDay(t.start,i))]),String(v.day))+'</select><div class="form-row"><div>'+field('Mulai','time',v.time,'time')+'</div><div>'+field('Selesai','end',v.end,'time')+'</div></div>'+field('Kota / lokasi','place',v.place)+'<div class="form-row"><div><label>Kategori</label><select name="type">'+options(travelTypes.map(x=>[x,x]),v.type)+'</select></div><div><label>Status</label><select name="status">'+options(travelStatuses.map(x=>[x,x]),v.status)+'</select></div></div><label>Mata uang</label><select name="currency">'+options(currencies.map(x=>[x,x]),v.currency)+'</select><div class="form-row"><div><label>Biaya rencana</label><input type="number" name="planned" step="0.01" min="0" value="'+esc(v.planned??'')+'" placeholder="Opsional"></div><div><label>Biaya aktual</label><input type="number" name="actual" step="0.01" min="0" value="'+esc(v.actual??'')+'" placeholder="Opsional"></div></div>'+area('Catatan / nomor booking / referensi','notes',v.notes)+'<label class="checklabel"><input type="checkbox" name="calendar" '+(v.calendar?'checked':'')+'> Masukkan ke Agenda (mengikuti perubahan itinerary saat disimpan).</label><div class="sheet-actions">'+(x?'<button type="button" class="secondary danger" onclick="removeTripItem(\''+tripId+'\',\''+x.id+'\')">Hapus</button>':'')+'<button class="primary" type="submit">Simpan aktivitas</button></div></form>');
 r3submit(async f=>{
 const name=f.name.trim(),d=Number(f.day);if(!name||d<1||d>t.days||!Number.isInteger(d))throw Error('Isi nama aktivitas dan hari.');
 if(f.time&&f.end&&f.end<f.time)throw Error('Waktu selesai tidak boleh sebelum mulai. Untuk lewat tengah malam, pisahkan kegiatan per hari.');
 const key=x?.id||'rti-'+uid(),obj={tripId,day:d,name,time:f.time,end:f.end,place:f.place,type:f.type,status:f.status,currency:f.currency,planned:safeAmount(f.planned)??'',actual:safeAmount(f.actual)??'',notes:f.notes,calendar:f.calendar==='on'};
 putR3('tripitem',key,t.space,name,obj);upsertLinkedEvent(t,{...obj,id:key});await saveR3('Aktivitas disimpan')
 })
}
async function toggleTripItem(tid,id){let t=tripFor(tid),x=r3get('tripitem',id);if(!t||!x)return;let status=x.status==='Selesai'?'Rencana':'Selesai';putR3('tripitem',id,t.space,x.name,{...x,status});await saveR3('',false)}
async function removeTripItem(tid,id){const t=tripFor(tid),x=r3get('tripitem',id);if(!t||!x||!confirm('Hapus aktivitas dan agenda terkait?'))return;delR3('tripitem',id);db.events=db.events.filter(e=>e.id!==tripEventId(id));await saveR3('Aktivitas dihapus')}
async function removeTrip(id){const t=tripFor(id);if(!t||!confirm('Hapus perjalanan, seluruh aktivitas, dan agenda yang ditautkan? Checklist to-do tetap ada.'))return;const items=tripActivities(id),linked=new Set(items.map(x=>tripEventId(x.id)));for(const x of items)delR3('tripitem',x.id);delR3('trip',id);db.events=db.events.filter(e=>!linked.has(e.id));tripSelected='';await saveR3('Perjalanan dihapus')}
async function tripCalendar(id){const t=tripFor(id),items=t&&tripActivities(id);if(!t||!items.length){toast('Belum ada aktivitas');return}if(!confirm('Buat atau perbarui '+items.length+' agenda dari itinerary? Agenda yang sudah terhubung akan mengikuti data itinerary.'))return;for(const x of items){putR3('tripitem',x.id,t.space,x.name,{...x,calendar:true});upsertLinkedEvent(t,{...x,calendar:true})}await saveR3('Itinerary masuk Agenda',false)}
async function tripChecklist(id){
 const t=tripFor(id);if(!t)return;
 const checklist=['Cek paspor, visa dan ketentuan imigrasi','Pesan / konfirmasi tiket penerbangan','Konfirmasi hotel','Cek transportasi antar kota','Riset restoran halal dan masjid','Siapkan koneksi internet dan pembayaran','Cek bagasi, obat pribadi dan asuransi perjalanan'];
 if(!confirm('Tambahkan checklist persiapan perjalanan ke To-do? Tugas yang sudah ada tidak diduplikasi.'))return;
 const date=addDay(t.start,-7)>today()?addDay(t.start,-7):today();for(let n=0;n<checklist.length;n++){const key='rtc-'+id+'-'+n;if(!db.tasks.some(x=>x.id===key))db.tasks.push({id:key,title:checklist[n]+' · '+t.name,space:t.space,date,priority:'Sedang',done:false,detail:'Persiapan Travel Planner',updated:new Date().toISOString()})}
 await saveR3('Checklist tersedia di To-do',false)
}
function growthHome(){
 const h=habitStats(today()),pct=h.total?Math.round(h.done/h.total*100):0,up=r3list('trip').filter(t=>addDay(t.start,t.days-1)>=today()).sort((a,b)=>a.start.localeCompare(b.start))[0];
 const workActions=db.tasks.filter(t=>t.id.startsWith('ri-')&&scope(t)&&!t.done).length;
 return '<section class="section"><div class="section-head"><h2>Rutinitas hari ini</h2><button class="link" onclick="habitDate=today();setPage(\'habits\')">Habit Tracker ›</button></div><div class="panel habit-home"><div class="habit-home-progress"><div class="habit-ring" style="--pct:'+pct+'%"><b>'+pct+'%</b></div><div><h3>'+h.done+' dari '+h.total+' kebiasaan</h3><p class="small">'+(h.total?'Lacak konsistensi harianmu.':'Mulai dengan kebiasaan kecil.')+'</p></div></div>'+(h.hs.length?h.hs.slice(0,6).map(x=>habitRow(x,today(),true)).join(''):'<div class="empty"><button class="secondary" onclick="setPage(\'habits\')">Atur habit harian</button></div>')+'</div></section><section class="section"><div class="section-head"><h2>Ruang pengembangan</h2></div><div class="module-stack">'+moduleTile('knowledge','Book Insights',workActions?workActions+' aksi menunggu':'Ide buku menjadi aksi nyata','knowledge')+moduleTile('planner','Planner','Prioritas & refleksi harian','planner')+moduleTile('travel','Travel Planner',up?esc(up.name)+' · '+fmt(up.start):'Itinerary & persiapan perjalanan','travel')+moduleTile('finance','Keuangan','Anggaran gajian dan realisasi','finance')+'</div></section>'
}
// Special three-way merge for the compact habit month log (separate days merge independently).
function mergeHabitLog(b,l,r){
 if(!l||!r||l.category!==R3+'habitlog'||r.category!==R3+'habitlog')return null;
 const L=parseR3(l),R=parseR3(r),B=b?parseR3(b):null;
 if(!L||!R||L.habitId!==R.habitId||L.month!==R.month||!Array.isArray(L.days)||!Array.isArray(R.days))return null;
 const bs=new Set(B?.days||[]),ls=new Set(L.days),rs=new Set(R.days),out=[];
 for(let d=1;d<=31;d++){const a=bs.has(d),x=ls.has(d),y=rs.has(d);if(x===y?x:x===a?y:x)out.push(d)}
 const recordMeta=l.updated>r.updated?l:r;
 return {...recordMeta,body:JSON.stringify({habitId:L.habitId,month:L.month,days:out})}
}
