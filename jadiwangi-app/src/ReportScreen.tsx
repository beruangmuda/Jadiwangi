import {LocalizedNumberInput} from './LocalizedNumberInput';
import { useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  useWindowDimensions,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';

import { formatPayrollMonth, formatPayrollRupiah, payrollColors as colors } from './PayrollScreen';
import { parsePayrollNumber } from './payroll';

export type MonthlyReport = {
  month: string;
  employeeNet: number | null;
  payrollNet: number | null;
  revenue: number | null;
  payrollComplete: boolean;
};

type ReportProps = {
  outletName?:string;
  year: number;
  months: readonly MonthlyReport[];
  onYearChange?: (year: number) => void;
  onSaveMonth?: (month: string, revenue: number | null, payrollComplete: boolean) => Promise<void>;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  embedded?: boolean;
  renderDetail?: (row: MonthlyReport) => ReactNode;
  extraTrend?: ReactNode;
};

const abbreviations = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const series = [
  { key: 'employeeNet', label: 'Gaji bersih karyawan terpilih', color: colors.accent },
  { key: 'payrollNet', label: 'Gaji bersih semua pegawai', color: '#E78ABB' },
  { key: 'revenue', label: 'Omzet', color: colors.positive },
] as const;
const percentage = new Intl.NumberFormat('id-ID', { style: 'percent', maximumFractionDigits: 1 });
const chartHeight = 124;

function monthKey(year: number, index: number) {
  return `${year}-${String(index + 1).padStart(2, '0')}`;
}

function byYear(year: number, months: readonly MonthlyReport[]) {
  const records = new Map(months.map((row) => [row.month, row]));
  return abbreviations.map((_, index): MonthlyReport => {
    const month = monthKey(year, index);
    return records.get(month) ?? {
      month, employeeNet: null, payrollNet: null, revenue: null, payrollComplete: false,
    };
  });
}

function scale(values: readonly (number | null)[]) {
  const numbers = values.filter((value): value is number => value !== null && Number.isFinite(value));
  const high = Math.max(0, ...numbers);
  const low = Math.min(0, ...numbers);
  const span = high - low;
  return { low, high, span: span || 1, hasNumbers: numbers.length > 0 };
}

function AnnualTotals({ months }: { months: readonly MonthlyReport[] }) {
  const metrics = [
    { key: 'payrollNet', name: 'Gaji bersih semua pegawai' },
    { key: 'employeeNet', name: 'Gaji bersih karyawan terpilih' },
  ] as const;
  const completed = months.filter((row) => row.payrollComplete && row.payrollNet !== null).length;

  return (
    <Card title="Gaji tahunan">
      <Text style={styles.caption}>
        {completed === 12 ? '12 bulan sudah lengkap.' : `Subtotal dari data yang tercatat · ${completed} dari 12 bulan lengkap`}
      </Text>
      <View style={styles.annualMetrics}>
        {metrics.map(({ key, name }) => {
          const values = months.map((row) => row[key]).filter((value): value is number => value !== null);
          const count = values.length;
          const total = values.reduce((sum, amount) => sum + amount, 0);
          return (
            <View key={key} style={styles.annualMetric}>
              <Text style={styles.caption}>{name}</Text>
              <Text selectable={count > 0} style={styles.annualValue}>
                {count ? formatPayrollRupiah(total) : 'Belum ada data'}
              </Text>
              {count > 0 && count < 12 && <Text style={styles.caption}>{count} dari 12 bulan tercatat</Text>}
            </View>
          );
        })}
      </View>
    </Card>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      {children}
    </View>
  );
}

function Arrow({ previous, label, disabled, onPress }: {
  previous?: boolean;
  label: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.arrowButton, (pressed || disabled) && styles.faded]}
    >
      <Text style={styles.arrow}>{previous ? '‹' : '›'}</Text>
    </Pressable>
  );
}

function MonthlyComparison({ row }: { row: MonthlyReport }) {
  const { low, span } = scale(series.map(({ key }) => row[key]));
  const zero = -low / span * 100;
  const ratio = row.payrollNet !== null && row.revenue !== null && row.revenue > 0
    ? percentage.format(row.payrollNet / row.revenue)
    : null;

  return (
    <View style={styles.comparison}>
      {series.map(({ key, label, color }) => {
        const value = row[key];
        const start = value === null ? 0 : (Math.min(value, 0) - low) / span * 100;
        const width = value === null ? 0 : Math.abs(value) / span * 100;
        return (
          <View key={key} style={styles.comparisonLine}>
            <View style={styles.comparisonHead}>
              <Text style={styles.label}>{label}</Text>
              <Text selectable={value !== null} style={value === null ? styles.caption : styles.amount}>
                {value === null ? 'Belum ada data' : formatPayrollRupiah(value)}
              </Text>
            </View>
            <View style={styles.track} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              {value !== null && (
                <View style={[styles.horizontalBar, {
                  backgroundColor: color,
                  left: `${Math.min(start, 100)}%`,
                  width: value === 0 ? 2 : `${Math.min(width, 100)}%`,
                  transform: value === 0 && zero === 100 ? [{ translateX: -2 }] : undefined,
                }]} />
              )}
              {zero > 0 && zero < 100 && <View style={[styles.zeroMark, { left: `${zero}%` }]} />}
            </View>
          </View>
        );
      })}
      {ratio !== null && <Text style={styles.caption}>Gaji bersih semua pegawai terhadap omzet {ratio}</Text>}
      {row.payrollNet !== null && !row.payrollComplete && <Text style={styles.caption}>Gaji bulan ini masih sementara.</Text>}
    </View>
  );
}

function Trend({ months, initialIndex }: { months: readonly MonthlyReport[]; initialIndex: number }) {
  // Chart selection is deliberately independent from the monthly report above it.
  const [point,setPoint]=useState<number|null>(null);
  const selected=point??initialIndex;
  const onSelect=(index:number)=>setPoint(index);
  const current=months[selected];
  const compact = useWindowDimensions().width < 600;
  const start = compact && selected >= 6 ? 6 : 0;
  const visible = compact ? months.slice(start, start + 6) : months;
  const { high, low, span, hasNumbers } = scale(months.flatMap((row) => series.map(({ key }) => row[key])));
  const baseline = high === 0 && low === 0 ? chartHeight : Math.round(chartHeight * high / span);
  const hasMissing = months.some((row) => series.some(({ key }) => row[key] === null));

  return (
    <Card title="Tren Januari–Desember">
      {compact && <View style={styles.halves}>{['Jan–Jun', 'Jul–Des'].map((label, half) => (
        <Pressable key={label} accessibilityRole="button" accessibilityState={{selected: start === half * 6}} aria-selected={start===half*6}
          onPress={() => onSelect(half * 6 + selected % 6)} style={[styles.half, start === half * 6 && styles.activeHalf]}>
          <Text style={styles.secondaryText}>{label}</Text>
        </Pressable>
      ))}</View>}
      <View style={styles.legend}>
        {series.map(({ key, label, color }) => (
          <View key={key} style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: color }]} />
            <Text style={styles.caption}>{label}</Text>
          </View>
        ))}
      </View>
      {hasNumbers && (
        <View style={styles.scaleCaption}>
          <Text style={styles.caption}>{formatPayrollRupiah(low)}</Text>
          <Text style={styles.caption}>{formatPayrollRupiah(high)}</Text>
        </View>
      )}
      <View
        accessible={false}
        style={styles.chart}
      >
        <View style={[styles.baseline, { top: Math.min(baseline, chartHeight - 1) }]} />
        {visible.map((row, index) => (
          <Pressable key={row.month} accessibilityRole="button"
            accessibilityState={{ selected: selected === start + index }} aria-selected={selected===start+index}
            accessibilityLabel={formatPayrollMonth(row.month) + '. ' + series.map(({key,label}) => label + ' ' + (row[key] === null ? 'belum ada data' : formatPayrollRupiah(row[key]))).join(', ')}
            onPress={() => onSelect(start + index)} style={styles.trendMonth}>
            <View style={styles.monthBars}>
              {series.map(({ key, color }) => {
                const value = row[key];
                if (value === null) return <View key={key} style={styles.barLane} />;

                const availableHeight = value < 0 ? chartHeight - baseline : baseline;
                const length = value === 0 ? 2 : Math.min(availableHeight, Math.max(2, Math.abs(value) / span * chartHeight));
                const top = value < 0 ? baseline : Math.max(0, baseline - length);
                return (
                  <View key={key} style={styles.barLane}>
                    <View style={[styles.verticalBar, { backgroundColor: color, height: length, top }]} />
                  </View>
                );
              })}
            </View>
            <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.monthLabel, compact && {fontSize:13}, selected === start + index && {color:colors.accent,fontWeight:"bold"}]}>{abbreviations[start + index]}</Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.trendDetail} accessibilityLiveRegion="polite">
        <Text style={styles.monthTitle}>Grafik · {formatPayrollMonth(current.month)}</Text>
        {series.map(({key,label,color})=><View key={key} style={styles.trendDetailRow}><View style={[styles.legendDot,{backgroundColor:color}]}/><Text style={[styles.caption,{flex:1}]}>{label}</Text><Text style={styles.amount}>{current[key]===null?'—':formatPayrollRupiah(current[key]!)}</Text></View>)}
      </View>
      {hasMissing && (
        <Text style={styles.caption}>
          {hasNumbers ? 'Batang kosong menandakan data belum tersedia.' : 'Belum ada data untuk tahun ini.'}
        </Text>
      )}
    </Card>
  );
}

function MonthEditor({ row, onSave, onCancel }: {
  row: MonthlyReport;
  onSave: NonNullable<ReportProps['onSaveMonth']>;
  onCancel: () => void;
}) {
  const [revenue, setRevenue] = useState(row.revenue === null ? '' : String(row.revenue));
  const [complete, setComplete] = useState(row.payrollComplete);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const submitting = useRef(false);

  async function save() {
    if (submitting.current) return;
    const number = revenue.trim() ? parsePayrollNumber(revenue) : null;
    if (revenue.trim() && (number === null || !Number.isSafeInteger(number))) {
      setMessage('Masukkan omzet dalam rupiah bulat, nol atau lebih.');
      return;
    }
    submitting.current = true;
    setSaving(true);
    setMessage('');
    try {
      await onSave(row.month, number, complete);
      onCancel();
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : 'Data bulan belum tersimpan. Coba lagi.');
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  return (
    <View style={styles.editor}>
      <Text style={styles.label}>Omzet bulan ini</Text>
      <View style={styles.revenueInput}>
        <Text style={styles.caption}>Rp</Text>
        <LocalizedNumberInput accessibilityLabel="Omzet bulan ini"
          maxLength={128} editable={!saving} value={revenue} style={styles.inputText}
          onChangeText={(value) => { setRevenue(value); setMessage(''); }} />
      </View>
      <Text style={styles.caption}>Kosongkan jika omzet belum tersedia.</Text>
      <View style={styles.settingRow}>
        <Text style={styles.settingLabel}>Data gaji bulan ini lengkap</Text>
        <Switch
          accessibilityLabel="Data gaji bulan ini lengkap"
          value={complete}
          disabled={saving}
          onValueChange={setComplete}
          trackColor={{ false: colors.border, true: '#28586D' }}
          thumbColor={complete ? colors.accent : colors.muted}
        />
      </View>
      {message && <Text accessibilityRole="alert" style={styles.error}>{message}</Text>}
      <View style={styles.actions}>
        <Pressable accessibilityRole="button" disabled={saving} onPress={onCancel}
          style={({ pressed }) => [styles.secondaryButton, pressed && styles.faded]}>
          <Text style={styles.secondaryText}>Batal</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityState={{ busy: saving, disabled: saving }}
          disabled={saving} onPress={() => void save()} style={({ pressed }) => [styles.primaryButton, pressed && styles.faded]}>
          <Text style={styles.primaryText}>{saving ? 'Menyimpan…' : 'Simpan data bulan'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function ReportScreen({ outletName, year, months, onYearChange, onSaveMonth, embedded = false, loading, error, onRetry, renderDetail, extraTrend }: ReportProps) {
  const { width } = useWindowDimensions();
  const desktop = Platform.OS === 'web' && width >= 1100;
  const rows = byYear(year, months);
  const [index, setIndex] = useState<number | null>(null);
  const [editingMonth, setEditingMonth] = useState<string | null>(null);
  const [salaryOpen,setSalaryOpen]=useState(false);
  const current = new Date();
  const available = rows.map((row) => series.some(({ key }) => row[key] !== null)).lastIndexOf(true);
  const currentIndex = current.getFullYear() === year ? current.getMonth() : -1;
  const hasCurrent = currentIndex >= 0 && series.some(({ key }) => rows[currentIndex][key] !== null);
  const selected = index ?? (currentIndex >= 0 ? currentIndex : available >= 0 ? available : 0);
  const row = rows[selected];
  const editing = editingMonth === row.month;

  function selectMonth(next: number) {
    setIndex(next);
    setEditingMonth(null);
  }

  const content = (
    <View style={styles.content}>
      <View style={styles.periodRow}>
        <View style={styles.periodCopy}>
          <Text style={styles.caption}>Laporan cabang</Text>
          <Text accessibilityRole="header" style={styles.pageTitle}>Gaji &amp; omzet {year}</Text>
          {outletName&&<View style={styles.outletTag}><Text style={styles.outletText}>Outlet aktif: {outletName}</Text></View>}
        </View>
        {onYearChange && (
          <View style={styles.arrowGroup}>
            <Arrow previous label="Tahun sebelumnya" onPress={() => { setEditingMonth(null); onYearChange(year - 1); }} />
            <Arrow label="Tahun berikutnya" onPress={() => { setEditingMonth(null); onYearChange(year + 1); }} />
          </View>
        )}
      </View>
      {loading ? (
        <View style={styles.status}>
          <ActivityIndicator color={colors.accent} />
          <Text accessibilityLiveRegion="polite" style={styles.caption}>Memuat laporan…</Text>
        </View>
      ) : error ? (
        <View style={styles.status}>
          <Text accessibilityRole="alert" style={styles.error}>{error}</Text>
          {onRetry && (
            <Pressable accessibilityRole="button" onPress={onRetry}
              style={({ pressed }) => [styles.secondaryButton, pressed && styles.faded]}>
              <Text style={styles.secondaryText}>Coba lagi</Text>
            </Pressable>
          )}
        </View>
      ) : (
        <>
          <View style={{gap:15}}>
          <View>
          <Card title={renderDetail ? "Ringkasan bulanan" : "Perbandingan bulanan"}>
            <View style={styles.periodRow}>
              <Text accessibilityLiveRegion="polite" style={styles.monthTitle}>{formatPayrollMonth(row.month)}</Text>
              <View style={styles.arrowGroup}>
                <Arrow previous label="Bulan laporan sebelumnya" disabled={selected === 0 || editing} onPress={() => selectMonth(selected - 1)} />
                <Arrow label="Bulan laporan berikutnya" disabled={selected === 11 || editing} onPress={() => selectMonth(selected + 1)} />
              </View>
            </View>
            {renderDetail ? renderDetail(row) : <MonthlyComparison row={row} />}
            {!renderDetail && onSaveMonth && (editing ? (
              <MonthEditor key={row.month} row={row} onSave={onSaveMonth}
                onCancel={() => setEditingMonth((value) => value === row.month ? null : value)} />
            ) : (
              <Pressable accessibilityRole="button" onPress={() => setEditingMonth(row.month)}
                style={({ pressed }) => [styles.secondaryButton, pressed && styles.faded]}>
                <Text style={styles.secondaryText}>Ubah omzet dan status</Text>
              </Pressable>
            ))}
          </Card>
          </View>
          </View>
          <Card title="Gaji tahunan & Tren Gaji Pegawai">
            <Pressable accessibilityRole="button" accessibilityLabel={salaryOpen?'Sembunyikan detail gaji tahunan':'Tampilkan detail gaji tahunan'} accessibilityState={{expanded:salaryOpen}} style={styles.secondaryButton} onPress={()=>setSalaryOpen(v=>!v)}>
              <Text style={styles.secondaryText}>{salaryOpen?'Sembunyikan detail ▲':'Detail gaji & tren ▼'}</Text>
            </Pressable>
            {salaryOpen&&<><AnnualTotals months={rows}/><Trend key={year} months={rows} initialIndex={selected}/>{extraTrend}</>}
          </Card>
        </>
      )}
    </View>
  );

  if (embedded) return content;
  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.scroll} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled">
        {content}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export default ReportScreen;

const styles = StyleSheet.create({
  desktopColumns: {flexDirection:'row', gap:16, alignItems:'flex-start'},
  screen: { flex: 1, backgroundColor: colors.paper },
  scroll: { flexGrow: 1, padding: 15, paddingBottom: 32 },
  content: { width: '100%', maxWidth: 1080, alignSelf: 'center', gap: 15 },
  card: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 20, padding: 14, gap: 11 },
  pageTitle: { color: colors.text, fontSize: 21, fontWeight: '800' },
  title: { color: colors.text, fontSize: 17, fontWeight: '800' },
  caption: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  label: { color: colors.text, fontSize: 13, fontWeight: '600', flexShrink: 1 },
  amount: { color: colors.text, fontSize: 17, fontWeight: '800', fontVariant: ['tabular-nums'] },
  periodRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 9 },
  outletTag:{alignSelf:"flex-start",backgroundColor:"#251C3A",borderWidth:1,borderColor:"#48366A",borderRadius:10,paddingHorizontal:10,paddingVertical:6,marginTop:3},outletText:{fontSize:12,color:"#DDCCFF",fontWeight:"700"},
  periodCopy: { flex: 1, minWidth: 0, gap: 3 },
  monthTitle: { color: colors.accent, fontSize: 14, fontWeight: '700', flex: 1 },
  arrowGroup: { flexDirection: 'row', gap: 6 },
  arrowButton: { width: 48, height: 48, borderRadius: 11, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.input, alignItems: 'center', justifyContent: 'center' },
  arrow: { color: colors.accent, fontSize: 23, fontWeight: '700', lineHeight: 28 },
  faded: { opacity: 0.65 },
  comparison: { gap: 11 },
  comparisonLine: { gap: 4 },
  comparisonHead: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', gap: 5 },
  track: { height: 7, borderRadius: 5, backgroundColor: colors.border, overflow: 'hidden' },
  horizontalBar: { position: 'absolute', top: 0, bottom: 0, borderRadius: 3 },
  zeroMark: { position: 'absolute', top: 0, bottom: 0, width: 1, backgroundColor: colors.muted },
  halves: {flexDirection:'row', gap:8},
  half: {flex:1, alignItems:'center', justifyContent:'center', minHeight:48, borderWidth:1, borderColor:colors.border, borderRadius:12},
  activeHalf: {backgroundColor:'#21364D', borderColor:colors.accent},
  trendDetail:{padding:10,gap:6,borderWidth:1,borderColor:colors.border,borderRadius:12,backgroundColor:colors.input,minHeight:105},trendDetailRow:{flexDirection:"row",alignItems:"center",gap:6},
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  scaleCaption: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 5 },
  chart: { position: 'relative', flexDirection: 'row', gap: 2 },
  baseline: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: colors.border },
  trendMonth: { flex: 1, minWidth: 0, gap: 5 },
  monthBars: { height: chartHeight, flexDirection: 'row', gap: 1, paddingHorizontal: 1 },
  barLane: { flex: 1, alignItems: 'stretch', position: 'relative' },
  verticalBar: { position: 'absolute', left: 0, right: 0, borderRadius: 2 },
  monthLabel: { color: colors.muted, fontSize: 9, textAlign: 'center' },
  annualMetrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 11 },
  annualMetric: { flexBasis: 165, flexGrow: 1, flexShrink: 1, minWidth: 0, gap: 3, paddingTop: 8, borderTopWidth: 1, borderColor: colors.border },
  annualValue: { color: colors.text, fontSize: 22, fontWeight: '800', fontVariant: ['tabular-nums'] },
  status: { minHeight: 105, alignItems: 'center', justifyContent: 'center', gap: 9, padding: 14 },
  secondaryButton: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 11, borderWidth: 1, borderColor: colors.border, backgroundColor: '#193450' },
  secondaryText: { color: colors.accent, fontSize: 13, fontWeight: '700' },
  primaryButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 11, backgroundColor: colors.accent },
  primaryText: { color: colors.paper, fontSize: 13, fontWeight: '800' },
  editor: { gap: 8, borderTopWidth: 1, borderColor: colors.border, paddingTop: 11 },
  revenueInput: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: colors.input, borderColor: colors.border, borderWidth: 1, borderRadius: 11, paddingHorizontal: 9 },
  inputText: { flex: 1, minWidth: 0, minHeight: 44, color: colors.text, fontSize: 16, paddingVertical: 7, fontVariant: ['tabular-nums'] },
  settingRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  settingLabel: { flex: 1, minWidth: 0, color: colors.text, fontSize: 13 },
  error: { color: colors.danger, fontSize: 13 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
});
