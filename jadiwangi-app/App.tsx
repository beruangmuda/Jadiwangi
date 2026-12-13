import { Employees } from './src/Employees';
import type { Profile } from './src/profiles';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Image, Platform, useWindowDimensions, Pressable, ScrollView, StatusBar, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { PayrollScreen, type PayrollEntry } from './src/PayrollScreen';
import { ReportScreen } from './src/ReportScreen';
import { emptyBook, exampleBook, jakartaMonth, summarizeYear, toPayrollRecord, type Book } from './src/data';
import { loadConnection, readOrWrite, storeConnection, type Connection } from './src/sheets';

type Tab = 'Gaji' | 'Laporan' | 'Setelan';
const tabs: readonly Tab[] = ['Gaji', 'Laporan', 'Setelan'];
const initialMonth = jakartaMonth();
const initialYear = Number(initialMonth.slice(0, 4));
const emptyConnection: Connection = { endpoint: '', token: '' };

function messageFrom(cause: unknown) {
  return cause instanceof Error ? cause.message : 'Terjadi kesalahan. Coba lagi.';
}

function Action({ label, onPress, disabled = false, emphasis = false }: {
  label: string; onPress: () => void; disabled?: boolean; emphasis?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button" accessibilityState={{ disabled }}
      disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.action, emphasis && styles.primary, pressed && styles.pressed, disabled && styles.disabled]}
    >
      <Text style={[styles.actionText, emphasis && styles.primaryText]}>{label}</Text>
    </Pressable>
  );
}

export default function App() {
  return <SafeAreaProvider><PayrollApp /></SafeAreaProvider>;
}

function PayrollApp() {
  const width = useWindowDimensions().width;
  const desktop = Platform.OS === 'web' && width >= 1100;
  const compact = width < 620;
  const [tab, setTab] = useState<Tab>(desktop ? 'Laporan' : 'Gaji');
  const [book, setBook] = useState<Book>(emptyBook);
  const [connection, setConnection] = useState<Connection | null>(null);
  const [fields, setFields] = useState<Connection>(emptyConnection);
  const [busy, setBusy] = useState(false);
  const [initializing, setInitializing] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [demo, setDemo] = useState(false);
  const [month, setMonth] = useState(initialMonth);
  const [year, setYear] = useState(initialYear);
  const [employee, selectEmployee] = useState('');
  const profiles = book.profiles ?? [];
  const profile = profiles.find(p => p.name === employee) ?? profiles[0];
  async function saveProfile(profile: Profile, create: boolean) {
    if (!connection) throw new Error('Hubungkan Google Sheets di Setelan untuk menyimpan profil.');
    await operate(async () => {
      setBook(await readOrWrite(connection, { action: 'saveProfile', profile, create }));
      setNotice('Profil ' + profile.name + ' tersimpan.');
    });
  }
  const inFlight = useRef(false);

  useEffect(() => {
    let live = true;
    async function initialize() {
      try {
        const previous = await loadConnection();
        if (!live || !previous) return;
        setConnection(previous);
        setFields(previous);
        const storedBook = await readOrWrite(previous, { action: 'list' });
        if (live) setBook(storedBook);
      } catch (cause) {
        if (live) setError(messageFrom(cause));
      } finally {
        if (live) setInitializing(false);
      }
    }
    void initialize();
    return () => { live = false; };
  }, []);

  async function operate(work: () => Promise<void>) {
    if (inFlight.current) throw new Error('Tunggu sampai proses sebelumnya selesai.');
    inFlight.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await work();
    } catch (cause) {
      setError(messageFrom(cause));
      throw cause;
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  function run(work: () => Promise<void>) {
    void operate(work).catch(() => {});
  }

  function connect() {
    run(async () => {
      const next = { endpoint: fields.endpoint.trim(), token: fields.token.trim() };
      const remote = await readOrWrite(next, { action: 'list' });
      await storeConnection(next);
      setBook(remote);
      setConnection(next);
      setFields(next);
      setDemo(false);
      setNotice('Google Sheets terhubung.');
    });
  }

  function disconnect() {
    run(async () => {
      await storeConnection(null);
      setConnection(null);
      setBook(emptyBook);
      setFields(emptyConnection);
      setNotice('Koneksi Google Sheets dilepas dari perangkat ini.');
    });
  }

  function refresh() {
    if (connection) run(async () => {
      setBook(await readOrWrite(connection, { action: 'list' }));
      setNotice('Data Google Sheets sudah dimuat ulang.');
    });
  }

  async function savePayroll(entry: PayrollEntry) {
    if (!connection) throw new Error('Hubungkan Google Sheets di Setelan untuk menyimpan.');
    await operate(async () => {
      const payroll = toPayrollRecord(entry);
      setBook(await readOrWrite(connection, { action: 'savePayroll', payroll }));
      setMonth(entry.month);
      setYear(Number(entry.month.slice(0, 4)));
      setNotice('Gaji ' + payroll.employee + ' tersimpan di Google Sheets.');
    });
  }

  async function saveMonth(month: string, revenue: number | null, payrollComplete: boolean) {
    if (!connection) throw new Error('Hubungkan Google Sheets di Setelan untuk menyimpan.');
    await operate(async () => {
      setBook(await readOrWrite(connection, { action: 'saveMonth', month: { month, revenue, payrollComplete } }));
      setNotice('Omzet dan cakupan gaji tersimpan.');
    });
  }

  function changeTab(next: Tab) {
    setTab(next);
    setNotice('');
  }

  const months = summarizeYear(demo ? exampleBook(year) : book, year, demo ? 'Karyawan A' : profile?.name);
  return (
    <SafeAreaView style={[styles.safe, desktop && {flexDirection:'row'}]}>
      <StatusBar barStyle="light-content" />
      <View style={[styles.header, desktop && styles.rail]}>
        <View style={[styles.headerInner, desktop && styles.railInner]}>
          <View style={styles.brand}><Image accessibilityLabel="Logo Jadiwangi Laundry" source={require('./assets/jadiwangi.png')} style={{width:54,height:54,borderRadius:27}} /><View>
            <Text style={[styles.brandName, desktop && {fontSize:17}]}>Jadiwangi Laundry</Text>
            <Text style={styles.branch}>Penggajian</Text></View>
          </View>
          <View accessibilityRole="tablist" style={[styles.nav, compact && {width:'100%'}, desktop && styles.railNav]}>
            {tabs.map((item) => (
              <Pressable
                accessibilityRole="tab" accessibilityState={{ selected: item === tab }}
                key={item} onPress={() => changeTab(item)}
                style={({ pressed }) => [styles.tab, compact && {flex:1,alignItems:'center'}, item === tab && styles.active, pressed && styles.pressed]}
              >
                <Text style={[styles.tabLabel, item === tab && styles.activeText]}>{item}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      </View>
      {initializing ? (
        <View style={styles.progress}><ActivityIndicator color="#67DBFF" /><Text style={styles.muted}>Memuat data gaji…</Text></View>
      ) : (
        <ScrollView key={tab} style={desktop && {flex:1,minWidth:0}} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.page, desktop && {paddingHorizontal:32,paddingTop:28}]}>
          <View style={styles.content}>
            {demo ? (
              <View style={styles.info}><Text style={styles.infoText}>Data contoh. Angka ini untuk melihat cara kerja grafik.</Text>
                <Action label="Tutup contoh" onPress={() => setDemo(false)} /></View>
            ) : !connection && tab !== 'Setelan' ? (
              <View style={styles.info}><Text style={styles.infoText}>Hubungkan Google Sheets untuk menyimpan dan melihat data gaji.</Text>
                <Action label="Buka Setelan" onPress={() => changeTab('Setelan')} /></View>
            ) : null}
            {!!error && <Text accessibilityRole="alert" style={[styles.feedback, styles.error]}>{error}</Text>}
            {!!notice && <Text accessibilityLiveRegion="polite" style={styles.feedback}>{notice}</Text>}
            {tab === 'Gaji' && (
              <><Employees profiles={profiles} selected={profile} select={selectEmployee} save={saveProfile} />
              {profile && <PayrollScreen key={JSON.stringify([profile,month])} profile={profile} embedded month={month} onMonthChange={setMonth} onSave={connection && !demo ? savePayroll : undefined} />}</>
            )}
            {tab === 'Laporan' && (
              <><Text style={styles.label}>Karyawan pembanding · {demo ? 'Karyawan A' : profile?.name ?? 'Pilih di menu Gaji'}</Text>
              <ReportScreen
                embedded year={year} onYearChange={setYear} months={months} onRetry={connection ? refresh : undefined}
                onSaveMonth={connection && !demo ? saveMonth : undefined}
              /></>
            )}
            {tab === 'Setelan' && (
              <View style={styles.card}>
                <Text accessibilityRole="header" style={styles.title}>Google Sheets</Text>
                <Text style={styles.muted}>Gunakan URL web app Google Apps Script dan kunci akses dari database gaji.</Text>
                <View>
                  <Text style={styles.label}>URL Google Apps Script</Text>
                  <TextInput
                    accessibilityLabel="URL Google Apps Script" keyboardType="url" autoCapitalize="none" autoCorrect={false}
                    placeholder="https://script.google.com/macros/s/…/exec" placeholderTextColor="#8998b5"
                    style={styles.input} value={fields.endpoint} editable={!busy}
                    onChangeText={(endpoint) => setFields((value) => ({ ...value, endpoint }))}
                  />
                </View>
                <View>
                  <Text style={styles.label}>Kunci akses</Text>
                  <TextInput
                    accessibilityLabel="Kunci akses" secureTextEntry autoCapitalize="none" autoCorrect={false}
                    placeholder="Kunci akses database" placeholderTextColor="#8998b5"
                    style={styles.input} value={fields.token} editable={!busy}
                    onChangeText={(token) => setFields((value) => ({ ...value, token }))}
                  />
                </View>
                <View style={styles.actions}>
                  <Action label={busy ? 'Memproses…' : 'Hubungkan'} emphasis disabled={busy || !fields.endpoint.trim() || !fields.token.trim()} onPress={connect} />
                  {connection && <Action label="Muat ulang data" disabled={busy} onPress={refresh} />}
                  {connection && <Action label="Lepas koneksi" disabled={busy} onPress={disconnect} />}
                </View>
                {!connection && <Action label="Lihat grafik contoh" disabled={busy} onPress={() => { setDemo(true); changeTab('Laporan'); }} />}
              </View>
            )}
          </View>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#090B13' },
  header: { backgroundColor: '#111624', borderBottomWidth: 1, borderBottomColor: '#27334a' },
  rail: {width:240, borderRightWidth:1, borderRightColor:'#27334a'},
  railInner: {flexDirection:'column', alignItems:'stretch', justifyContent:'flex-start', flexWrap:'nowrap', paddingTop:28, gap:32},
  railNav: {flexDirection:'column', gap:8, padding:6},
  headerInner: {
    width: '100%', alignSelf: 'center', maxWidth: 1120, paddingHorizontal: 15, paddingVertical: 10,
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10,
  },
  brand: { flexDirection:'row', alignItems:'center', gap: 12 },
  brandName: { color: '#F5F6FF', fontSize: 22, fontWeight: '800' },
  branch: { color: '#AAB4CB', fontSize: 12 },
  nav: { flexDirection: 'row', gap: 4, backgroundColor:'#0B101B', padding:4, borderRadius:14 },
  tab: { justifyContent: 'center', minHeight: 40, borderRadius: 9, paddingHorizontal: 9 },
  active: { backgroundColor: '#193348' },
  tabLabel: { color: '#BCC8E3', fontSize: 13, fontWeight: '700' },
  activeText: { color: '#67DBFF' },
  page: { flexGrow: 1, paddingHorizontal: 12, paddingTop: 18, paddingBottom: 36 },
  content: { width: '100%', maxWidth: 1120, alignSelf: 'center', gap: 10 },
  progress: { flex: 1, gap: 12, justifyContent: 'center', alignItems: 'center' },
  card: {
    backgroundColor: '#111624', borderColor: '#27334a', borderWidth: 1, borderRadius: 20,
    padding: 18, gap: 14, width: '100%', maxWidth: 600, alignSelf: 'center',
  },
  title: { color: '#F5F6FF', fontSize: 25, fontWeight: '800' },
  muted: { color: '#AAB4CB', fontSize: 14, lineHeight: 21 },
  label: { color: '#E4ECFF', fontWeight: '600', fontSize: 13, marginBottom: 7 },
  input: {
    minHeight: 45, color: '#F5F6FF', fontSize: 15, paddingHorizontal: 11, paddingVertical: 9,
    borderRadius: 9, borderWidth: 1, borderColor: '#33415a', backgroundColor: '#0b101c',
  },
  info: {
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between',
    gap: 7, paddingHorizontal: 11, paddingVertical: 8, borderRadius: 12, backgroundColor: '#14273a',
  },
  infoText: { flex: 1, minWidth: 141, color: '#D2E8FB', fontSize: 12, lineHeight: 17 },
  feedback: { color: '#B0F1D2', fontSize: 13, lineHeight: 18, paddingHorizontal: 4 },
  error: { color: '#FF9BAC' },
  actions: { flexDirection: 'row', gap: 7, flexWrap: 'wrap' },
  action: {
    minHeight: 40, paddingHorizontal: 11, borderRadius: 9, borderWidth: 1, borderColor: '#36566F',
    alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start',
  },
  actionText: { color: '#87E3FB', fontWeight: '700', fontSize: 13 },
  primary: { backgroundColor: '#67DBFF', borderColor: '#67DBFF' },
  primaryText: { color: '#101522' },
  pressed: { opacity: 0.72 },
  disabled: { opacity: 0.45 },
});
