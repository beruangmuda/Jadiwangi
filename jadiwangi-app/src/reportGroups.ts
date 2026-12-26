export type ReportGroup='expenses'|'salary'|'cogs'|'finance'|'transactions'|'products'|'customers'|'closing';
// Annual summary remains separate and pinned above these numbered groups.
const ordered:ReadonlyArray<{id:ReportGroup;name:string}>=[
 {id:'salary',name:'Laporan Pegawai'},
 {id:'finance',name:'Laporan Keuangan'},
 {id:'transactions',name:'Laporan Transaksi'},
 {id:'products',name:'Laporan Produk'},
 {id:'customers',name:'Laporan Pelanggan'},
 {id:'closing',name:'Laporan Closing'},
 {id:'expenses',name:'Pengeluaran'},
 {id:'cogs',name:'COGS'},
];
export const reportGroups=ordered.map((group,index)=>({...group,icon:String(index+1).padStart(2,'0')}));
