import {LocalizedNumberInput} from './LocalizedNumberInput';
import type {ProductionWorker} from './supabase';
import {PayrollActivityDetails} from './PayrollActivityDetails';
import {applyPayrollActivity,type PayrollActivity,type PayrollActivityKind,type PayrollActivityDetail} from './payrollActivity';
import { inputsFor, normalizeProfile, type Profile } from './profiles';
import type { PayrollRecord } from './data';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import {
  calculatePayroll,
  applyProductionToPayroll,
  defaultPayrollInput,
  defaultPayrollRates,
  parsePayrollNumber,
  type PayrollInput,
  type PayrollNumber,
  type PayrollRates,
  type PayrollTotals,
} from './payroll';

const colors = {
  paper: '#090B13',
  surface: '#111524',
  border: '#2A3148',
  input: '#0C101B',
  text: '#F6F8FF',
  muted: '#A0ACC6',
  accent: '#67DBFF',
  positive: '#61E1B0',
  danger: '#FF829D',
};

const amountFormat = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 20 });
const periodFormat = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const rupiah = (amount: number) => `${amount < 0 ? '−' : ''}Rp${amountFormat.format(Math.abs(amount))}`;
const quantity = (value: PayrollNumber) => amountFormat.format(parsePayrollNumber(value) ?? 0);
const deduction = (amount: number) => rupiah(-amount);

export { colors as payrollColors, rupiah as formatPayrollRupiah };

export type PayrollEntry = {
  month: string;
  employee: string;
  position: string;
  input: PayrollInput;
  rates: PayrollRates;
};

export function formatPayrollMonth(month: string) {
  const date = new Date(`${month}-01T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? month : periodFormat.format(date);
}

function localMonth(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function shiftMonth(month: string, offset: number) {
  const date = new Date(`${month}-01T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return localMonth();
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 7);
}

type Unit = 'Rp' | 'hari' | 'kg' | 'kali' | 'pcs' | 'trip';
type NumericField<Key> = { key: Key; label: string; unit: Unit };

const earningPairs = [
  [
    { key: 'baseSalary', label: 'Gaji pokok', unit: 'Rp' },
    { key: 'allowance', label: 'Tunjangan', unit: 'Rp' },
  ],
  [
    { key: 'mealDays', label: 'Jumlah hari makan', unit: 'hari' },
    { key: 'deliveryTrips', label: 'Jumlah antar jemput', unit: 'trip' },
  ],
  [
    { key: 'ironingKg', label: 'Berat setrika', unit: 'kg' },
    { key: 'washingKg', label: 'Berat cuci kiloan', unit: 'kg' },
  ],
  [{ key: 'washingPieces', label: 'Jumlah cuci satuan', unit: 'pcs' }],
] as const satisfies readonly (readonly NumericField<keyof PayrollInput>[])[];

const rateFields = [
  { key: 'mealPerDay', label: 'Uang makan per hari', unit: 'Rp' },
  { key: 'ironingPerKg', label: 'Setrika per kg', unit: 'Rp' },
  { key: 'washingPerKg', label: 'Cuci kiloan per kg', unit: 'Rp' },
  { key: 'washingPerPiece', label: 'Cuci satuan per pcs', unit: 'Rp' },
  { key: 'deliveryPerTrip', label: 'Antar per perjalanan', unit: 'Rp' },
] as const satisfies readonly NumericField<keyof PayrollRates>[];

function NumberField({ label, unit, value, error, disabled = false, onChange }: {
  label: string;
  unit: Unit;
  value: PayrollNumber;
  error?: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const currency = unit === 'Rp';
  const decimal = currency || unit === 'kg';

  return (
    <View style={styles.fieldCell}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={[styles.numericBox, error ? styles.invalidBox : null]}>
        {currency && <Text accessibilityElementsHidden style={styles.unit}>Rp</Text>}
        <LocalizedNumberInput decimal={decimal}
          accessibilityLabel={label}
          accessibilityHint={currency ? 'Nominal dalam rupiah' : `Jumlah dalam ${unit}`}
          autoCorrect={false}
          editable={!disabled}
          maxLength={128}
          onChangeText={onChange}
          selectTextOnFocus
          style={[styles.inputText, styles.numericInput]}
          value={typeof value === 'number' ? amountFormat.format(value) : value}
        />
        {!currency && <Text accessibilityElementsHidden style={styles.unit}>{unit}</Text>}
      </View>
      {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    </View>
  );
}

function IdentityField({ label, value, disabled, onChange }: {
  label: string;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <View style={styles.fieldCell}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        autoCapitalize="words"
        autoCorrect={false}
        editable={!disabled}
        onChangeText={onChange}
        style={[styles.inputText, styles.textInput]}
        value={value}
      />
    </View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function NetSummary({ totals }: { totals: PayrollTotals | null }) {
  return (
    <View style={styles.hero}>
      <Text accessibilityRole="header" style={styles.heroLabel}>Gaji bersih</Text>
      <Text
        accessibilityLiveRegion="polite"
        selectable={!!totals}
        style={[styles.heroAmount, totals && totals.net < 0 ? styles.error : null]}
      >
        {totals ? rupiah(totals.net) : '—'}
      </Text>
      {totals ? (
        <>
          <View style={styles.heroMetrics}>
            <View style={styles.heroMetric}>
              <Text style={styles.muted}>Total potongan</Text>
              <Text selectable style={styles.heroMetricValue}>{deduction(totals.cashAdvance + totals.lateDeduction)}</Text>
            </View>
          </View>
          {totals.net < 0 && <Text style={styles.error}>Total potongan melebihi jumlah komponen gaji.</Text>}
        </>
      ) : (
        <Text style={styles.muted}>Periksa masukan untuk melihat hasil.</Text>
      )}
    </View>
  );
}

function Breakdown({ input, rates, totals, identity, profile }: {
  input: PayrollInput;
  rates: PayrollRates;
  totals: PayrollTotals | null;
  identity: string; profile?: Profile;
}) {
  const formula = (total: PayrollNumber, unit: string, rate: PayrollNumber) =>
    `${quantity(total)} ${unit} × ${rupiah(parsePayrollNumber(rate) ?? 0)}`;
  const lines = [
    { label: 'Gaji pokok', amount: totals?.baseSalary },
    { label: 'Tunjangan', amount: totals?.allowance },
    {
      label: 'Uang makan',
      amount: totals?.meal,
      formula: totals && formula(input.mealDays, 'hari', rates.mealPerDay),
    },
    {
      label: 'Upah setrika',
      amount: totals?.ironing,
      formula: totals && formula(input.ironingKg, 'kg', rates.ironingPerKg),
    },
    {
      label: 'Upah cuci kiloan',
      amount: totals?.washing,
      formula: totals && `${quantity(input.washingKg)} kg ÷ 10 × ${rupiah(Number(rates.washingPerKg) * 10)}`,
    },
    {
      label: 'Upah cuci satuan',
      amount: totals?.washingPiecesPay,
      formula: totals && formula(input.washingPieces??0, 'pcs', rates.washingPerPiece??0),
    },
    {
      label: 'Upah antar',
      amount: totals?.delivery,
      formula: totals && formula(input.deliveryTrips, 'kali', rates.deliveryPerTrip),
    },
  ];

  return (
    <Section title="Rincian gaji">
      {!!identity && <Text style={styles.muted}>{identity}</Text>}
      <View style={styles.lines}>
        {lines.filter((_, i) => !profile || profile.enabled.includes((['baseSalary','allowance','mealDays','ironingKg','washingKg','washingPieces','deliveryTrips'] as const)[i])).map(({ label, amount, formula }) => (
          <View key={label} style={styles.line}>
            <View style={styles.lineCopy}>
              <Text style={styles.lineLabel}>{label}</Text>
              {formula && <Text style={styles.muted}>{formula}</Text>}
            </View>
            <Text selectable={amount !== undefined} style={styles.lineValue}>
              {amount === undefined ? '—' : rupiah(amount)}
            </Text>
          </View>
        ))}
      </View>
      {totals && (
        <View style={styles.lines}>
          <View style={styles.line}>
            <Text style={styles.lineLabel}>Potongan kasbon</Text>
            <Text selectable style={styles.lineValue}>{deduction(totals.cashAdvance)}</Text>
          </View>
          <View style={styles.line}>
            <View style={styles.lineCopy}><Text style={styles.lineLabel}>Potongan terlambat hadir</Text>{input.lateCount!==undefined&&input.lateCount!==''&&<Text style={styles.muted}>{quantity(input.lateCount)} kali terlambat</Text>}</View>
            <Text selectable style={styles.lineValue}>{deduction(totals.lateDeduction)}</Text>
          </View>
          <View style={styles.line}>
            <Text style={styles.netLabel}>Gaji bersih</Text>
            <Text selectable style={[styles.lineValue, styles.netValue, totals.net < 0 && styles.error]}>{rupiah(totals.net)}</Text>
          </View>
        </View>
      )}
    </Section>
  );
}

export function PayrollScreen({ profile, savedRecord, embedded = false, month: controlledMonth, onMonthChange, onSave, productionImport, onConsumeProduction, activityLoader, activityDetailLoader }: {
  embedded?: boolean; profile?: Profile; savedRecord?: PayrollRecord;
  month?: string;
  onMonthChange?: (month: string) => void;
  onSave?: (entry: PayrollEntry) => Promise<void>;
  productionImport?: ProductionWorker;
  onConsumeProduction?: ()=>void;
  activityLoader?:()=>Promise<PayrollActivity>;
  activityDetailLoader?:(kind:PayrollActivityKind,offset:number)=>Promise<PayrollActivityDetail>;
} = {}) {
  const [name, setName] = useState(savedRecord?.employee ?? profile?.name ?? '');
  const [role, setRole] = useState(savedRecord?.position ?? profile?.position ?? '');
  const [selectedMonth, setSelectedMonth] = useState(() => localMonth());
  const [input, setInput] = useState<PayrollInput>(() => savedRecord?.input ? { ...defaultPayrollInput, ...savedRecord.input } : profile ? inputsFor(profile) : { ...defaultPayrollInput });
  const [rates, setRates] = useState<PayrollRates>(() => ({ ...defaultPayrollRates, ...(savedRecord?.rates ?? profile?.rates), washingPerPiece:savedRecord?.rates?.washingPerPiece??profile?.rates.washingPerPiece??0 }));
  const [activity,setActivity]=useState<PayrollActivity|null>(null),[activityBusy,setActivityBusy]=useState(false),[activityError,setActivityError]=useState(''),[activityRetry,setActivityRetry]=useState(0);
  const [activityDetail,setActivityDetail]=useState<PayrollActivityKind|null>(null);
  const activityEdits=useRef(new Set<keyof PayrollInput>());
  const activityRef=useRef(activityLoader);activityRef.current=activityLoader;
  const [ratesExpanded, setRatesExpanded] = useState(false);
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const { totals, errors } = calculatePayroll(input, rates);
  const month = controlledMonth ?? selectedMonth;
  const period = formatPayrollMonth(month);
  const identity = [name.trim(), role.trim(), period].filter(Boolean).join(' · ');
  const invalidRates = rateFields.some(({ key }) => !!errors[key]);
  const enabled = profile ? [...new Set([...normalizeProfile(profile).enabled, ...Object.keys(savedRecord?.input ?? {}).filter((key) => (parsePayrollNumber(savedRecord!.input![key as keyof PayrollInput] ?? 0) ?? 0) > 0) as (keyof PayrollInput)[]])] : undefined;
  const displayProfile = profile && enabled ? { ...profile, enabled } : profile;

  // Automatically prefill only a new slip, and never replace fields the Owner
  // has already edited while data loads. Saved slips require an explicit refresh.
  useEffect(()=>{
    const load=activityRef.current;if(!load)return;
    let live=true;setActivityBusy(true);setActivityError('');
    void load().then(a=>{
      if(!live)return;setActivity(a);
      if(!savedRecord)setInput(previous=>applyPayrollActivity(previous,a,!displayProfile||displayProfile.enabled.includes('deliveryTrips'),activityEdits.current));
    }).catch(e=>{if(live)setActivityError(e instanceof Error?e.message:'Data POS belum tersedia.')}).finally(()=>{if(live)setActivityBusy(false)});
    return()=>{live=false};
  },[month,profile?.name,activityRetry]);
  async function applyActivityAgain(){
    const load=activityRef.current;if(!load||activityBusy)return;
    setActivityBusy(true);setActivityError('');setFeedback(null);activityEdits.current.delete('deliveryTrips');activityEdits.current.delete('lateCount');
    try{const next=await load();setActivity(next);setInput(previous=>applyPayrollActivity(previous,next,!displayProfile||displayProfile.enabled.includes('deliveryTrips'),activityEdits.current));}
    catch(e){setActivityError(e instanceof Error?e.message:'Data POS belum tersedia.');}
    finally{setActivityBusy(false);}
  }

  useEffect(()=>{
    if(!productionImport)return;
    setInput(previous=>applyProductionToPayroll(previous,displayProfile?.enabled??[],productionImport));
    setFeedback({type:'success',text:'Data pekerjaan POS terisi. Periksa dan simpan slip gaji.'});
    onConsumeProduction?.();
  },[productionImport]);

  function moveMonth(offset: number) {
    const next = shiftMonth(month, offset);
    if (controlledMonth === undefined) setSelectedMonth(next);
    onMonthChange?.(next);
    setFeedback(null);
  }

  async function save() {
    if (!onSave || submitting.current || (!savedRecord&&activityBusy)) return;
    if (!name.trim()) {
      setFeedback({ type: 'error', text: 'Isi nama pegawai.' });
      return;
    }
    if (!totals) {
      setFeedback({ type: 'error', text: 'Periksa komponen gaji dan tarif sebelum menyimpan.' });
      return;
    }
    submitting.current = true;
    setSaving(true);
    setFeedback(null);
    try {
      await onSave({ month, employee: name.trim(), position: role.trim(), input, rates });
      setFeedback({ type: 'success', text: `Gaji untuk ${period} tersimpan.` });
    } catch (error) {
      setFeedback({ type: 'error', text: error instanceof Error ? error.message : 'Gaji belum tersimpan. Coba lagi.' });
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  function inputField({ key, label, unit }: NumericField<keyof PayrollInput>) {
    return (
      <NumberField key={key} label={label} unit={unit} value={input[key]??(key==='lateCount'?'':0)} error={errors[key]} disabled={saving || (!!profile && (key === 'baseSalary' || key === 'allowance'))}
        onChange={(value) => { activityEdits.current.add(key);setInput((previous) => ({ ...previous, [key]: value })); setFeedback(null); }} />
    );
  }

  const content = (
    <View style={styles.content}>
      <View style={styles.periodBar}>
        <View style={styles.periodCopy}>
          <Text style={styles.muted}>Periode penggajian</Text>
          <Text accessibilityLiveRegion="polite" style={styles.sectionTitle}>{period}</Text>
        </View>
        {(controlledMonth === undefined || onMonthChange) && (
          <View style={styles.periodActions}>
            <Pressable accessibilityRole="button" accessibilityLabel="Bulan gaji sebelumnya" disabled={saving}
              onPress={() => moveMonth(-1)} style={({ pressed }) => [styles.periodButton, pressed && styles.pressed]}>
              <Text style={styles.chevron}>‹</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Bulan gaji berikutnya" disabled={saving}
              onPress={() => moveMonth(1)} style={({ pressed }) => [styles.periodButton, pressed && styles.pressed]}>
              <Text style={styles.chevron}>›</Text>
            </Pressable>
          </View>
        )}
      </View>
      <NetSummary totals={totals} />

      {errors.total && <Text accessibilityRole="alert" style={styles.error}>{errors.total}</Text>}
      <View style={styles.columns}>
        <View style={styles.formColumn}>
          {!profile && <Section title="Pegawai">
            <View style={styles.fields}>
              <IdentityField label="Nama pegawai" value={name} disabled={saving}
                onChange={(value) => { setName(value); setFeedback(null); }} />
              <IdentityField label="Jabatan" value={role} disabled={saving}
                onChange={(value) => { setRole(value); setFeedback(null); }} />
            </View>
          </Section>}
          <Section title="Komponen gaji">
            {earningPairs.map((pair) => <View key={pair[0].key} style={styles.fields}>{pair.filter(field => !displayProfile || displayProfile.enabled.includes(field.key)).map(inputField)}</View>)}
            {(!displayProfile||displayProfile.enabled.includes('washingPieces'))&&(parsePayrollNumber(rates.washingPerPiece??0)??0)===0&&<Text style={styles.muted}>Tarif cuci satuan masih Rp0/pcs. {profile?'Atur tarif pada komposisi gaji pegawai untuk slip baru.':'Atur tarif per satuan jika diperlukan.'}</Text>}
          </Section>
          {activityLoader&&<View style={{gap:6,padding:11,borderRadius:10,borderWidth:1,borderColor:'#51426D',backgroundColor:'#141829'}}>
            <Text style={styles.lineLabel}>Data POS</Text>
            {activityBusy?<Text style={styles.muted}>Memuat data antar jemput & kehadiran…</Text>:activityError?<><Text style={styles.error}>{activityError}</Text><Pressable onPress={()=>setActivityRetry(v=>v+1)}><Text style={styles.rateButtonText}>Muat ulang</Text></Pressable></>:activity&&!activity.linked?<Text style={styles.muted}>Hubungkan akun POS di Laporan Pegawai agar angka terisi otomatis.</Text>:activity?.recordedDays===0&&activity.deliveryTrips===null?<Text style={styles.muted}>Belum ada catatan POS periode ini. Isi manual jika diperlukan.</Text>:activity?<>
              {(['trips','attendance'] as const).map(kind=><View key={kind} style={{gap:5}}>
                <Pressable accessibilityRole="button" accessibilityLabel={kind==='trips'?'Detail nota antar jemput':'Riwayat login POS'} accessibilityState={{expanded:activityDetail===kind}} disabled={!activityDetailLoader} onPress={()=>setActivityDetail(v=>v===kind?null:kind)} style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingVertical:9,borderTopWidth:1,borderColor:'#2A3148',gap:8}}>
                  <View style={{flex:1}}><Text style={styles.lineLabel}>{kind==='trips'?'Antar jemput':'Riwayat login'}</Text><Text style={styles.muted}>{kind==='trips'?activity.deliveryNotes+' nota': 'Waktu mulai shift POS'}</Text></View>
                  <Text style={styles.lineValue}>{kind==='trips'?(activity.deliveryTrips===null?'—':quantity(activity.deliveryTrips)+' trip'):(activity.lateCount===null?'—':quantity(activity.lateCount)+' terlambat')} {activityDetail===kind?'⌃':'⌄'}</Text>
                </Pressable>
                {activityDetail===kind&&activityDetailLoader&&<PayrollActivityDetails key={kind} kind={kind} load={activityDetailLoader} expected={kind==='trips'?activity.deliveryNotes:activity.lateCount} expectedTrips={activity.deliveryTrips}/>}
              </View>)}
              {activity.unassignedTrips>0&&<Text style={styles.muted}>{activity.unassignedTrips} trip outlet belum terhubung ke pembuat nota.</Text>}
              <Pressable accessibilityRole="button" disabled={saving||activityBusy} onPress={()=>void applyActivityAgain()} style={styles.rateButton}><Text style={styles.rateButtonText}>Isi ulang angka dari POS</Text></Pressable>
            </>:null}
          </View>}
          <Section title="Potongan">
            <View style={styles.fields}>
              {(!displayProfile || displayProfile.enabled.includes('cashAdvance')) && inputField({ key: 'cashAdvance', label: 'Kasbon', unit: 'Rp' })}
              {inputField({ key: 'lateCount', label: 'Jumlah terlambat', unit: 'kali' })}
            </View>
            <View style={styles.fields}>
              {inputField({ key: 'lateDeduction', label: 'Potongan terlambat', unit: 'Rp' })}
            </View>
            <Text style={styles.muted}>Terlambat Shift 1 setelah 07.15 WIB. Nominal potongan dapat diisi sesuai kebijakan.</Text>
          </Section>
          {!profile && <Section title="Tarif per satuan">
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: ratesExpanded }}
              onPress={() => setRatesExpanded((open) => !open)}
              style={({ pressed }) => [styles.rateButton, pressed && styles.pressed]}
            >
              <Text style={styles.rateButtonText}>{ratesExpanded ? 'Tutup pengaturan tarif' : 'Ubah tarif'}</Text>
            </Pressable>
            {ratesExpanded ? (
              <View style={styles.fields}>
                {rateFields.map(({ key, label, unit }) => (
                  <NumberField key={key} label={label} unit={unit} value={rates[key]??0} error={errors[key]} disabled={saving}
                    onChange={(value) => { setRates((previous) => ({ ...previous, [key]: value })); setFeedback(null); }} />
                ))}
              </View>
            ) : invalidRates && (
              <Text accessibilityRole="alert" style={styles.error}>Periksa tarif per satuan.</Text>
            )}
          </Section>}
          {onSave && (
            <View style={styles.saveArea}>
              <Pressable accessibilityRole="button" accessibilityState={{ busy: saving, disabled: saving }}
                disabled={saving||(!savedRecord&&activityBusy)} onPress={() => void save()} style={({ pressed }) => [styles.saveButton, pressed && styles.pressed]}>
                <Text style={styles.saveButtonText}>{saving ? 'Menyimpan…' : 'Simpan gaji'}</Text>
              </Pressable>
              <Text style={styles.muted}>Nama dan periode yang sama akan memperbarui catatan gaji.</Text>
              {feedback && (
                <Text accessibilityLiveRegion="polite" accessibilityRole={feedback.type === 'error' ? 'alert' : undefined}
                  style={feedback.type === 'error' ? styles.error : styles.success}>{feedback.text}</Text>
              )}
            </View>
          )}
        </View>
        <View style={styles.resultsColumn}>
          <Breakdown input={input} rates={rates} totals={totals} identity={identity} profile={displayProfile} />
        </View>
      </View>
    </View>
  );

  if (embedded) return content;

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
      >
        {content}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export default PayrollScreen;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  scroll: { flexGrow: 1, padding: 15, paddingBottom: 32 },
  content: { width: '100%', maxWidth: 1080, alignSelf: 'center', gap: 15 },
  periodBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 9 },
  periodCopy: { flex: 1, minWidth: 0, gap: 3 },
  periodActions: { flexDirection: 'row', gap: 6 },
  periodButton: { width: 44, height: 44, borderRadius: 11, backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  chevron: { color: colors.accent, fontSize: 24, fontWeight: '700', lineHeight: 28 },
  columns: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: 15 },
  formColumn: { flexBasis: 382, flexGrow: 1.3, flexShrink: 1, minWidth: 0, gap: 15 },
  resultsColumn: { flexBasis: 305, flexGrow: 1, flexShrink: 1, minWidth: 0 },
  hero: { backgroundColor: '#18273D', borderLeftWidth: 4, borderLeftColor: '#C6A2FF', borderColor: '#354660', borderWidth: 1, borderRadius: 22, padding: 17, gap: 7 },
  heroLabel: { color: colors.accent, fontSize: 14, fontWeight: '700' },
  heroAmount: { color: colors.text, fontSize: 34, fontWeight: '800', fontVariant: ['tabular-nums'] },
  heroMetrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 5 },
  heroMetric: { flexGrow: 1, flexBasis: 104, gap: 3 },
  heroMetricValue: { color: colors.text, fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  card: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 20, padding: 15, gap: 12 },
  sectionTitle: { color: colors.text, fontSize: 17, fontWeight: '700' },
  muted: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  fields: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  fieldCell: { flexGrow: 1, flexShrink: 1, flexBasis: 112, minWidth: 0, gap: 5 },
  fieldLabel: { color: colors.text, fontSize: 13, fontWeight: '600' },
  inputText: { color: colors.text, fontSize: 16, minHeight: 44, paddingVertical: 7 },
  textInput: { borderRadius: 11, borderColor: colors.border, borderWidth: 1, backgroundColor: colors.input, paddingHorizontal: 10 },
  numericBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.input,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 11,
    paddingHorizontal: 9,
  },
  invalidBox: { borderColor: colors.danger },
  numericInput: { flex: 1, minWidth: 0, fontVariant: ['tabular-nums'] },
  unit: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  rateButton: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: 44, borderRadius: 11, backgroundColor: '#193450', paddingHorizontal: 13, paddingVertical: 7 },
  rateButtonText: { color: colors.accent, fontSize: 13, fontWeight: '700' },
  pressed: { opacity: 0.7 },
  saveArea: { gap: 8 },
  saveButton: { backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', minHeight: 46, borderRadius: 12, padding: 8 },
  saveButtonText: { color: colors.paper, fontSize: 14, fontWeight: '800' },
  success: { color: colors.positive },
  error: { color: colors.danger },
  lines: { gap: 1, borderTopWidth: 1, borderTopColor: colors.border },
  line: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', gap: 5, paddingVertical: 9 },
  lineCopy: { flexGrow: 1, flexShrink: 1, flexBasis: 105, gap: 3 },
  lineLabel: { color: colors.text, fontSize: 13, fontWeight: '600' },
  lineValue: { color: colors.text, fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  netLabel: { color: colors.positive, fontSize: 14, fontWeight: '800' },
  netValue: { color: colors.positive, fontSize: 16 },
});
