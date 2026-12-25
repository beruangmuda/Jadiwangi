import React,{useState} from 'react';
import {Image,Pressable,ScrollView,StyleSheet,Text,TextInput,View} from 'react-native';
import {SafeAreaView,SafeAreaProvider} from 'react-native-safe-area-context';
import {payrollColors as c} from './PayrollScreen';
type Section='home'|'orders'|'customers'|'pricing'|'petty'|'closing'|'accounts'|'audit'|'receipt'|'messages';
type Role='Super Admin'|'Pegawai';
const outlets=['Pulomas','Kalimulya','Ujungberung'];
const sampleReceiptNumber=(outlet:string)=>(({Pulomas:'JWPUL',Kalimulya:'JWKAL',Ujungberung:'JWUBE'} as Record<string,string>)[outlet]??'JW')+'/20261225/001';
const rights=[
 'Buat, revisi, dan batalkan order',
 'Kelola format nota & ketentuan laundry',
 'Kelola pelanggan & riwayat',
 'Kelola layanan, harga & promo',
 'Kelola petty cash & bukti foto',
 'Tinjau dan koreksi closing',
 'Kelola akun Pegawai pada outlet',
 'Lihat riwayat aktivitas',
];
const menu=[
 {id:'orders',title:'Order & Nota',hint:'Revisi, batal, detail',code:'01'},
 {id:'customers',title:'Pelanggan',hint:'Data & loyalitas',code:'02'},
 {id:'pricing',title:'Harga & Promo',hint:'Layanan per outlet',code:'03'},
 {id:'petty',title:'Petty Cash',hint:'Saldo & bukti belanja',code:'04'},
 {id:'accounts',title:'Akun & Hak Akses',hint:'Admin dan pegawai',code:'05'},
 {id:'audit',title:'Riwayat Aktivitas',hint:'Jejak perubahan',code:'06'},
 {id:'receipt',title:'Format Nota WA',hint:'Kontak, alamat & ketentuan',code:'07'},
 {id:'messages',title:'Format Pesan WA',hint:'Notifikasi, promo & feedback',code:'08'},
] as const;
const pink='#F6ACD2',purple='#BC9AFF',darkPink='#322137';
const money=(v:number)=>'Rp'+v.toLocaleString('id-ID');
function Pill({text,pinkTone=false}:{text:string;pinkTone?:boolean}){return <View style={[s.pill,pinkTone&&{backgroundColor:darkPink,borderColor:'#6F425C'}]}><Text style={[s.pillText,pinkTone&&{color:pink}]}>{text}</Text></View>}
function Button({label,onPress,primary=false}:{label:string;onPress:()=>void;primary?:boolean}){return <Pressable accessibilityRole="button" onPress={onPress} style={({pressed})=>[s.button,primary&&{backgroundColor:pink,borderColor:pink},pressed&&{opacity:.75}]}><Text style={[s.btnText,primary&&{color:'#321C34'}]}>{label}</Text></Pressable>}
function Row({title,value,last=false}:{title:string;value:string;last?:boolean}){return <View style={[s.row,!last&&s.separator]}><Text style={s.muted}>{title}</Text><Text style={s.value}>{value}</Text></View>}
function Header({title,subtitle}:{title:string;subtitle?:string}){return <View style={{gap:4}}><Text accessibilityRole="header" style={s.heading}>{title}</Text>{subtitle&&<Text style={s.muted}>{subtitle}</Text>}</View>}
export default function OwnerPosReview(){return <SafeAreaProvider><Review/></SafeAreaProvider>}
function Review(){
 const [page,setPage]=useState<Section>('home'),[outlet,setOutlet]=useState('Pulomas'),[outletOpen,setOutletOpen]=useState(false);
 const [role,setRole]=useState<Role>('Super Admin'),[selected,setSelected]=useState<string[]>(['Pulomas']),[active,setActive]=useState(true),[name,setName]=useState('Admin A'),[notice,setNotice]=useState('');
 const [memberEdit,setMemberEdit]=useState(false),[rightsOpen,setRightsOpen]=useState(false);
 const [receipts,setReceipts]=useState<Record<string,ReceiptTemplate>>({});
 const [draft,setDraft]=useState<ReceiptTemplate>(emptyReceipt());
 const [receiptPreview,setReceiptPreview]=useState(false);
 const [messageSettings,setMessageSettings]=useState<Record<string,MessageDraft>>({});
 const [messageDraft,setMessageDraft]=useState<MessageDraft>(emptyMessage());
 const [messagePreview,setMessagePreview]=useState(false);
 const [member,setMember]=useState({name:'Admin A',role:'Super Admin' as Role,outlets:['Pulomas'],active:true});
 const [filter,setFilter]=useState('');
 function go(next:Section){setPage(next);setNotice('');setMemberEdit(false);setRightsOpen(false);setOutletOpen(false);setFilter('');if(next==='receipt'){setDraft(receipts[outlet]??emptyReceipt());setReceiptPreview(false)}if(next==='messages'){setMessageDraft(messageSettings[outlet]??emptyMessage());setMessagePreview(false)}}
 function memberDraft(){setName(member.name);setRole(member.role);setSelected([...member.outlets]);setActive(member.active);setMemberEdit(true)}
 function storeMember(){if(!name.trim()||!selected.length){setNotice('Isi nama dan pilih minimal satu outlet.');return}setMember({name:name.trim(),role,outlets:[...selected],active});setMemberEdit(false);setNotice('Perubahan disimpan pada rancangan lokal, bukan akun Supabase.')}
  const date='Jumat, 25 Desember 2026';
 return <SafeAreaView style={s.root}>
 <View style={s.top}><View style={s.brand}><Image source={require('../assets/jadiwangi.png')} style={s.logo}/><View style={{flex:1}}><Text style={s.brandName}>Jadiwangi Laundry</Text><Text style={s.muted}>Operations Manager</Text></View><Pill text="Owner" pinkTone/></View>
 <View style={s.nav}>{['Beranda','Gaji','Laporan','Setelan'].map(n=><View key={n} style={[s.navItem,n==='Setelan'&&{backgroundColor:'#39265B'}]}><Text style={[s.navText,n==='Setelan'&&{color:'#DDCCFF'}]}>{n}</Text></View>)}</View></View>
 <ScrollView key={page} contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
 {page!=='home'&&<Pressable accessibilityRole="button" onPress={()=>go('home')}><Text style={s.back}>‹ Kelola POS</Text></Pressable>}
 {page==='home'&&<View style={s.outlet}><Text style={s.muted}>Outlet aktif</Text><Pressable accessibilityRole="button" accessibilityLabel="Pilih outlet aktif" style={s.select} onPress={()=>setOutletOpen(!outletOpen)}><Text style={s.value}>{outlet}</Text><Text style={s.muted}>⌄</Text></Pressable>{outletOpen&&outlets.map(x=><Button key={x} label={x} onPress={()=>{setOutlet(x);setOutletOpen(false);setNotice('')}}/>)}</View>}
 <Text style={s.review}>Rancangan interaktif · data contoh, belum terhubung POS</Text>
 {page==='home'&&<>
 <Header title="Kelola POS" subtitle="Kontrol operasional outlet dari akun Owner."/>
 <Pressable accessibilityRole="button" onPress={()=>go('closing')} style={({pressed})=>[s.hero,pressed&&{opacity:.8}]}><View style={s.row}><View style={{flex:1,gap:6}}><Text style={{fontSize:17,color:'#FDE0F1',fontWeight:'800'}}>Closing Outlet</Text><Text style={s.muted}>{date}</Text></View><Pill text="Contoh" pinkTone/></View><View style={s.heroGrid}><View style={{flex:1}}><Text style={s.muted}>Omzet</Text><Text style={s.heroValue}>{money(1560000)}</Text></View><View style={{flex:1}}><Text style={s.muted}>Pemasukan</Text><Text style={s.heroValue}>{money(1248000)}</Text></View></View><View style={s.row}><Text style={{color:pink,fontWeight:'700'}}>Lihat rekap harian</Text><Text style={{color:pink,fontSize:20}}>›</Text></View></Pressable>
 <Text style={s.section}>Pengelolaan POS</Text>
 <View style={s.grid}>{menu.map(m=><Pressable key={m.id} accessibilityRole="button" onPress={()=>go(m.id)} style={({pressed})=>[s.tile,pressed&&{opacity:.7}]}><View style={s.row}><View style={s.tileBadge}><Text style={{color:purple,fontSize:13,fontWeight:'800'}}>{m.code}</Text></View><Text style={{color:c.muted,fontSize:20}}>›</Text></View><Text style={s.tileTitle}>{m.title}</Text><Text style={s.hint}>{m.hint}</Text></Pressable>)}</View>
 </>}
 {page==='accounts'&&<>
 <Header title="Akun & Hak Akses" subtitle="Super Admin hanya dapat diberikan oleh Owner."/>
 {!memberEdit&&<View style={s.card}><View style={s.row}><Text style={s.section}>Owner</Text><Pill text="Akses penuh" pinkTone/></View><Text style={s.muted}>Semua outlet dan hak akses; pengaturan gaji dan keuangan tetap milik Owner.</Text></View>}
 {!memberEdit?<><View style={s.card}><View style={s.row}><Text style={s.section}>{member.name}</Text><Pill text={member.active?'Aktif':'Nonaktif'}/></View><Text style={{color:pink,fontWeight:'800'}}>{member.role}</Text><Text style={s.muted}>{member.outlets.join(', ')}</Text><Button label="Edit akses" onPress={memberDraft}/></View><View style={s.card}><View style={s.row}><Text style={s.section}>Pegawai A</Text><Pill text="Aktif"/></View><Text style={s.muted}>Pegawai · {outlet}</Text></View><Button label="+ Tambah akun POS" primary onPress={()=>{setName('');setRole('Pegawai');setSelected([outlet]);setActive(true);setMemberEdit(true)}}/></>:<View style={s.card}><Text style={s.section}>Atur akun POS</Text><Text style={s.muted}>Nama akun (contoh)</Text><TextInput value={name} onChangeText={setName} placeholder="Nama" placeholderTextColor={c.muted} style={s.input}/><Text style={s.muted}>Role</Text><View style={s.row}>{(['Super Admin','Pegawai'] as Role[]).map(r=><Pressable key={r} onPress={()=>setRole(r)} style={[s.choice,role===r&&s.chosen]}><Text style={s.value}>{r}</Text></Pressable>)}</View><Text style={s.muted}>Akses outlet</Text>{outlets.map(x=><Pressable key={x} accessibilityRole="checkbox" accessibilityState={{checked:selected.includes(x)}} onPress={()=>setSelected(v=>v.includes(x)?v.filter(z=>z!==x):[...v,x])} style={s.row}><Text style={s.value}>{x}</Text><View style={[s.checkbox,selected.includes(x)&&s.tick]}>{selected.includes(x)&&<Text style={s.tickText}>✓</Text>}</View></Pressable>)}<Pressable accessibilityRole="checkbox" accessibilityState={{checked:active}} style={s.row} onPress={()=>setActive(!active)}><Text style={s.value}>Akun aktif</Text><View style={[s.checkbox,active&&s.tick]}>{active&&<Text style={s.tickText}>✓</Text>}</View></Pressable><Pressable accessibilityRole="button" onPress={()=>setRightsOpen(!rightsOpen)} style={s.row}><View style={{flex:1}}><Text style={s.section}>Hak akses {role}</Text><Text style={s.hint}>{role==='Super Admin'?'8 hak operasional':'4 hak operasional'}</Text></View><Text style={{color:purple,fontWeight:'700'}}>{rightsOpen?'Tutup':'Detail ›'}</Text></Pressable>{rightsOpen&&(role==='Super Admin'?rights:['Buat order','Proses laundry','Catat belanja dengan foto','Closing harian']).map(x=><Text key={x} style={s.muted}>✓ {x}</Text>)}<Button label="Simpan Akses (uji)" primary onPress={storeMember}/><Button label="Batal" onPress={()=>setMemberEdit(false)}/></View>}
 <View style={s.card}><Text style={s.section}>Batasan Super Admin</Text><Text style={s.muted}>Tidak dapat menaikkan role dirinya sendiri, mengakses outlet di luar penugasan, atau melihat gaji Owner. Seluruh koreksi dicatat dalam audit.</Text></View>
 </>}
 {page==='closing'&&<>
 <Header title="Closing Outlet" subtitle={date+' · '+outlet}/>
 <View style={s.hero}><Text style={s.muted}>Pemasukan hari ini</Text><Text style={s.big}>{money(1248000)}</Text><Row title="Omzet hari ini" value={money(1560000)} last/></View>
 <View style={s.card}><Text style={s.section}>Rekap transaksi</Text><Row title="QRIS" value={money(788000)}/><Row title="Tunai" value={money(460000)}/><Row title="Order hari ini" value="24 order"/><Row title="Kiloan aktual" value="120 kg"/><Row title="Premium Care" value="18 pcs" last/></View>
 <View style={s.card}><Text style={s.section}>Petty Cash</Text><Row title="Total belanja hari ini" value={money(60000)}/><Row title="Sisa saldo" value={money(140000)} last/></View><Pill text="Contoh closing, bukan transaksi aktual"/><Text style={s.muted}>Pada versi terhubung, closing ditarik dari catatan POS berdasarkan tanggal dan outlet. Angka tidak disalin sebagai transaksi kedua.</Text>
 </>}
 {page==='orders'&&<>
 <Header title="Order & Nota" subtitle={'Kelola order · '+outlet}/>
 <TextInput value={filter} onChangeText={setFilter} style={s.input} placeholder="Cari nama atau nomor nota" placeholderTextColor={c.muted}/>
 {(!filter||('pelanggan a '+sampleReceiptNumber(outlet).toLowerCase()).includes(filter.toLowerCase()))?<View style={s.card}><View style={s.row}><Text style={s.section}>Pelanggan A</Text><Pill text="Belum lunas" pinkTone/></View><Text style={s.muted}>{sampleReceiptNumber(outlet)} · CKS Regular 5 kg</Text><Text style={s.heroValue}>{money(52500)}</Text><Button label="Atur Format Nota WA" onPress={()=>go('receipt')}/></View>:<Text style={s.muted}>Tidak ada hasil.</Text>}
 <View style={s.card}><Text style={s.section}>Koreksi order</Text><Text style={s.muted}>Revisi layanan, kuantitas, tahap pengerjaan, pembatalan dengan alasan, dan penerbitan ulang nota. Aksi finansial akan meminta konfirmasi; nota lama tetap diarsipkan.</Text></View>
 </>}
 {page==='receipt'&&<>
 <Header title="Format Nota WhatsApp" subtitle={outlet+' · untuk semua nota baru'}/>
 <View style={s.row}><Pressable onPress={()=>setReceiptPreview(false)} style={[s.choice,!receiptPreview&&s.chosen]}><Text style={s.value}>Atur format</Text></Pressable><Pressable onPress={()=>setReceiptPreview(true)} style={[s.choice,receiptPreview&&s.chosen]}><Text style={s.value}>Pratinjau</Text></Pressable></View>
 {!receiptPreview?<><View style={s.card}>
 <Text style={s.section}>Identitas outlet</Text>
 <Text style={s.muted}>Jadiwangi Laundry · {outlet}</Text>
 <Text style={s.muted}>No. WhatsApp outlet</Text><TextInput accessibilityLabel="No. WhatsApp outlet" value={draft.phone} onChangeText={phone=>setDraft(v=>({...v,phone}))} placeholder="Masukkan nomor WhatsApp" placeholderTextColor={c.muted} keyboardType="phone-pad" style={s.input}/>
 <Text style={s.muted}>Alamat outlet</Text><TextInput accessibilityLabel="Alamat outlet" value={draft.address} onChangeText={address=>setDraft(v=>({...v,address}))} placeholder="Masukkan alamat lengkap" placeholderTextColor={c.muted} multiline style={[s.input,{minHeight:68,textAlignVertical:'top'}]}/>
 </View><View style={s.card}><Text style={s.section}>Ketentuan laundry</Text><TextInput accessibilityLabel="Ketentuan laundry" value={draft.terms} onChangeText={terms=>setDraft(v=>({...v,terms}))} placeholder={'Tulis sendiri ketentuan laundry.\nSatu ketentuan per baris.'} maxLength={2000} placeholderTextColor={c.muted} multiline style={[s.input,{minHeight:125,textAlignVertical:'top'}]}/><Text style={s.hint}>{draft.terms.length}/2000 karakter</Text></View>
 <View style={s.card}><Text style={s.section}>Detail order (otomatis)</Text><Text style={s.muted}>No. nota, pelanggan, tanggal masuk, jadwal selesai, layanan, jumlah, harga, ongkir, total & status pembayaran diambil dari POS.</Text></View><Button label="Lihat Pratinjau" onPress={()=>setReceiptPreview(true)}/><Button label="Simpan Format (uji)" primary onPress={()=>{if(!draft.phone.trim()||!draft.address.trim()){setNotice('Lengkapi WhatsApp dan alamat outlet.');return}setReceipts(r=>({...r,[outlet]:{...draft}}));setNotice('Format tersimpan dalam rancangan lokal. WhatsApp tidak dikirim.')}}/></>:<>
 <Text style={s.hint}>Contoh pesan WhatsApp · tanpa lampiran</Text>
 <ReceiptPreview outlet={outlet} template={draft}/>
 <Button label="Edit Format" onPress={()=>setReceiptPreview(false)}/><Button label="Simpan Format (uji)" primary onPress={()=>{if(!draft.phone.trim()||!draft.address.trim()){setNotice('Lengkapi WhatsApp dan alamat outlet.');return}setReceipts(r=>({...r,[outlet]:{...draft}}));setNotice('Format tersimpan dalam rancangan lokal. WhatsApp tidak dikirim.')}}/>
 </>}
 </>}
 {page==='messages'&&<>
 <Header title="Format Pesan WA" subtitle={outlet+' · notifikasi & pelanggan kembali'}/>
 <View style={s.row}><Pressable onPress={()=>setMessagePreview(false)} style={[s.choice,!messagePreview&&s.chosen]}><Text style={s.value}>Atur pesan</Text></Pressable><Pressable onPress={()=>setMessagePreview(true)} style={[s.choice,messagePreview&&s.chosen]}><Text style={s.value}>Pratinjau</Text></Pressable></View>
 {!messagePreview?<><View style={s.card}><Text style={s.section}>Cucian siap diambil / antar</Text><Text style={s.hint}>Nama, nomor nota, total, dan status pembayaran terisi otomatis.</Text><TextInput accessibilityLabel="Penutup notifikasi siap" value={messageDraft.readyIntro} onChangeText={readyIntro=>setMessageDraft(v=>({...v,readyIntro}))} multiline style={[s.input,{minHeight:75,textAlignVertical:'top'}]}/></View>
 <View style={s.card}><Text style={s.section}>Setelah order selesai</Text><TextInput accessibilityLabel="Pesan terima kasih" value={messageDraft.thankYou} onChangeText={thankYou=>setMessageDraft(v=>({...v,thankYou}))} multiline style={[s.input,{minHeight:75,textAlignVertical:'top'}]}/>
 <Text style={s.muted}>Link Google Maps outlet</Text><TextInput accessibilityLabel="Link Google Maps outlet" value={messageDraft.reviewUrl} onChangeText={reviewUrl=>setMessageDraft(v=>({...v,reviewUrl}))} style={s.input} placeholder="https://maps.app.goo.gl/..." placeholderTextColor={c.muted}/>
 <Text style={s.hint}>Ulasan jujur, tidak menjadi syarat diskon.</Text>
 <Text style={s.muted}>WhatsApp Owner untuk feedback dan pengaduan</Text><TextInput accessibilityLabel="WhatsApp Owner" value={messageDraft.ownerPhone} onChangeText={ownerPhone=>setMessageDraft(v=>({...v,ownerPhone}))} style={s.input} keyboardType="phone-pad" placeholder="Masukkan nomor Owner" placeholderTextColor={c.muted}/></View>
 <View style={s.card}><Pressable accessibilityRole="checkbox" accessibilityState={{checked:messageDraft.promoEnabled}} style={s.row} onPress={()=>setMessageDraft(v=>({...v,promoEnabled:!v.promoEnabled}))}><Text style={s.section}>Aktifkan promo</Text><View style={[s.checkbox,messageDraft.promoEnabled&&s.tick]}>{messageDraft.promoEnabled&&<Text style={s.tickText}>✓</Text>}</View></Pressable><TextInput accessibilityLabel="Isi promo" value={messageDraft.promoText} onChangeText={promoText=>setMessageDraft(v=>({...v,promoText}))} multiline style={[s.input,{minHeight:90,textAlignVertical:'top'}]}/><Text style={s.hint}>Hanya pelanggan yang menyetujui promo WhatsApp. Tanpa syarat rating.</Text></View></>:<><View style={s.card}><Text style={s.section}>Cucian siap diambil</Text><Text style={s.value}>{'Halo Kak Pelanggan A!\n\nCucian Kakak dengan nomor nota '+sampleReceiptNumber(outlet)+' sudah selesai dan siap diambil di Jadiwangi '+outlet+'.\n\nTotal: Rp57.500\nPembayaran: BELUM LUNAS\n\n'+messageDraft.readyIntro}</Text></View><View style={s.card}><Text style={s.section}>Pesan setelah order selesai</Text><Text style={s.value}>{['Terima kasih sudah laundry di Jadiwangi, Kak Pelanggan A! 💜',messageDraft.thankYou,messageDraft.reviewUrl?'Bagikan pengalaman jujur di Google Maps:\n'+messageDraft.reviewUrl:'',messageDraft.promoEnabled?'PROMO KHUSUS PELANGGAN (jika menyetujui promo)\n'+messageDraft.promoText:'',messageDraft.ownerPhone?'Saran atau kendala? Hubungi langsung Owner Jadiwangi Laundry: '+messageDraft.ownerPhone:'','Sampai jumpa di order berikutnya!\n#besoksudahwangi'].filter(Boolean).join('\n\n')}</Text></View></>}
 <Button label="Simpan Format Pesan (uji)" primary onPress={()=>{if(messageDraft.promoEnabled&&!messageDraft.promoText.trim()){setNotice('Isi teks promo.');return}setMessageSettings(v=>({...v,[outlet]:{...messageDraft}}));setNotice('Format pesan disimpan pada rancangan lokal.')}}/>
 </>}
 {page==='customers'&&<><Header title="Pelanggan" subtitle={outlet}/><View style={s.card}><Text style={s.section}>Pelanggan A · contoh</Text><Text style={s.muted}>Riwayat pesanan, total pembayaran, ikon loyalitas & data kontak. Perubahan identitas dilacak.</Text></View></>}
 {page==='pricing'&&<><Header title="Harga & Promo" subtitle={outlet}/><View style={s.card}><Text style={s.section}>Kiloan</Text><Text style={s.muted}>Daftar layanan, reguler/express, minimum order, Dettol, softener, serta pilihan ongkir.</Text></View><View style={s.card}><Text style={s.section}>Satuan (Premium Care)</Text><Text style={s.muted}>Daftar harga per pakaian atau meter. Perubahan berlaku untuk order baru, bukan nota historis.</Text></View><View style={s.card}><Text style={s.section}>Promo</Text><Text style={s.muted}>Atur periode, outlet dan aturan kelipatan atau voucher.</Text></View></>}
 {page==='petty'&&<><Header title="Petty Cash" subtitle={outlet}/><View style={s.hero}><Text style={s.muted}>Sisa saldo (contoh)</Text><Text style={s.big}>{money(140000)}</Text></View><View style={s.card}><Text style={s.section}>Riwayat belanja & bukti</Text><Row title="Dana Owner" value={money(200000)}/><Row title="Beli galon" value={money(20000)}/><Row title="Beli gas" value={money(25000)}/><Row title="Iuran kebersihan" value={money(15000)} last/><Text style={s.muted}>Owner/Admin dapat meninjau bukti, alokasi dana, dan koreksi dengan jejak aktivitas.</Text></View></>}
 {page==='audit'&&<><Header title="Riwayat Aktivitas" subtitle={outlet}/><View style={s.card}><Text style={s.section}>Contoh audit</Text><Row title="Admin A · revisi nota" value="17:02"/><Row title="Pegawai A · closing" value="17:10" last/><Text style={s.muted}>Perubahan harga, akses, order, pembayaran dan kas kecil dicatat dengan pengguna, waktu, alasan, dan data sebelum/sesudah.</Text></View></>}
 {!!notice&&<Text accessibilityLiveRegion="polite" style={{color:c.positive,fontSize:13}}>{notice}</Text>}
 </ScrollView></SafeAreaView>;
}
type MessageDraft={readyIntro:string;thankYou:string;reviewUrl:string;ownerPhone:string;promoEnabled:boolean;promoText:string};
const emptyMessage=():MessageDraft=>({readyIntro:'Terima kasih sudah mempercayakan cucian Kakak kepada kami. 💜',thankYou:'Semoga puas dengan hasil laundry kami.',reviewUrl:'',ownerPhone:'',promoEnabled:false,promoText:'Nikmati diskon 5% untuk laundry berikutnya.'});
type ReceiptTemplate={phone:string;address:string;terms:string};
const emptyReceipt=():ReceiptTemplate=>({phone:'',address:'',terms:''});
function ReceiptPreview({outlet,template}:{outlet:string;template:ReceiptTemplate}){
 const title='JADIWANGI LAUNDRY | '+outlet.toUpperCase();
 const terms=template.terms.trim()||'[Ketentuan laundry yang kamu isi]';
 return <View style={{backgroundColor:'#E4F5D9',borderRadius:14,padding:18,gap:10}}>
 <Text selectable style={{color:'#1B2721',fontSize:14,lineHeight:21}}>
 <Text style={{fontWeight:'800'}}>{title}</Text>{'\nWA: '+(template.phone||'[No. WA outlet]')+'\n'+(template.address||'[Alamat outlet]')+'\n\n'}
 <Text style={{fontWeight:'800'}}>{'NOTA '+sampleReceiptNumber(outlet)}</Text>{'\nPelanggan: Pelanggan A\nMasuk: 25 Des 2026, 10.00\nRencana selesai: 27 Des 2026, 10.00\n\n'}
 <Text style={{fontWeight:'800'}}>ORDER</Text>{'\nCuci Kering Setrika Regular 5 kg: Rp52.500\nDettol: Rp5.000\n\n'}
 <Text style={{fontWeight:'800'}}>Total: Rp57.500</Text>{'\nPembayaran: BELUM LUNAS\n\n'}
 <Text style={{fontWeight:'800'}}>KETENTUAN</Text>{'\n'+terms+'\n\nTerima kasih 😊\n#besoksudahwangi'}
 </Text>
 </View>
}
const s=StyleSheet.create({root:{flex:1,backgroundColor:c.paper},top:{backgroundColor:c.surface,padding:14,gap:12,borderBottomWidth:1,borderColor:c.border},brand:{flexDirection:'row',gap:10,alignItems:'center'},logo:{width:42,height:42,borderRadius:10},brandName:{color:c.text,fontSize:16,fontWeight:'800'},nav:{flexDirection:'row',padding:4,gap:4,backgroundColor:c.paper,borderRadius:12},navItem:{flex:1,minHeight:40,justifyContent:'center',alignItems:'center',borderRadius:9},navText:{fontSize:12,color:c.muted,fontWeight:'700'},body:{padding:14,gap:10,paddingBottom:28,maxWidth:620,width:'100%',alignSelf:'center'},heading:{color:c.text,fontSize:26,fontWeight:'800'},section:{fontWeight:'800',color:c.text,fontSize:16},muted:{color:c.muted,fontSize:12,lineHeight:18},hint:{color:c.muted,fontSize:11,lineHeight:15},value:{color:c.text,fontSize:13,fontWeight:'700'},outlet:{padding:12,borderRadius:14,backgroundColor:c.surface,gap:5},select:{borderWidth:1,borderColor:c.border,backgroundColor:c.input,borderRadius:9,minHeight:40,flexDirection:'row',justifyContent:'space-between',alignItems:'center',paddingHorizontal:10},review:{fontSize:10.5,color:c.muted,textAlign:'center'},hero:{backgroundColor:darkPink,borderRadius:18,borderWidth:1,borderColor:'#6F425C',padding:15,gap:12},heroGrid:{flexDirection:'row',gap:10},heroValue:{fontSize:20,color:'#FFD2EB',fontWeight:'900',fontVariant:['tabular-nums']},big:{fontSize:34,color:'#FFD2EB',fontWeight:'900'},row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:9},separator:{borderBottomWidth:1,borderColor:c.border,paddingBottom:10},grid:{flexDirection:'row',flexWrap:'wrap',gap:10},tile:{flexBasis:'48%',flexGrow:1,minWidth:0,backgroundColor:c.surface,borderRadius:14,borderWidth:1,borderColor:c.border,padding:11,gap:4,minHeight:96},tileBadge:{width:26,height:26,borderRadius:9,backgroundColor:'#251C3A',alignItems:'center',justifyContent:'center'},tileTitle:{fontWeight:'800',color:c.text,fontSize:14},card:{backgroundColor:c.surface,borderRadius:16,borderWidth:1,borderColor:c.border,padding:14,gap:10},pill:{borderRadius:20,paddingHorizontal:9,paddingVertical:5,backgroundColor:'#251C3A',borderColor:'#65518C',borderWidth:1},pillText:{color:'#DDCCFF',fontSize:10,fontWeight:'700'},back:{color:purple,fontSize:14,fontWeight:'800'},button:{backgroundColor:'#251C3A',borderColor:'#65518C',borderWidth:1,borderRadius:11,alignItems:'center',justifyContent:'center',minHeight:44,paddingHorizontal:12,paddingVertical:10},btnText:{color:'#DDCCFF',fontWeight:'800',fontSize:13},input:{padding:12,color:c.text,backgroundColor:c.input,borderWidth:1,borderColor:c.border,borderRadius:10,fontSize:14,minHeight:44},choice:{flex:1,borderWidth:1,borderColor:c.border,borderRadius:10,padding:12,alignItems:'center'},chosen:{backgroundColor:darkPink,borderColor:pink},checkbox:{width:21,height:21,borderWidth:1.5,borderColor:c.muted,borderRadius:5,alignItems:'center',justifyContent:'center'},tick:{backgroundColor:pink,borderColor:pink},tickText:{color:'#321C34',fontWeight:'900',fontSize:13}})
