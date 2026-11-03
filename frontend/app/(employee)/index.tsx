import React, { useEffect, useState } from "react";
import { View, Text, Pressable } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "@/src/api";
import { useAuth } from "@/src/auth";
import { fonts, makeStyles, radius, shadow, spacing, useTheme } from "@/src/theme";
import { Icon } from "@/src/components/Icon";
import { Portal } from "@gorhom/portal";
import { OrdersPipeline } from "@/src/components/OrdersPipeline";
import { kg } from "@/src/format";
import { msUntilJakartaNightRefresh } from "@/src/summaryCache";

export default function EmployeeHome() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const qc = useQueryClient();
  const { session, logout, loading: authLoading } = useAuth();
  const outletId = session?.currentOutletId ?? null;

  const { data } = useQuery({
    queryKey: ["dashboard", outletId],
    queryFn: () => api.get(`/dashboard${outletId ? `?outlet_id=${outletId}` : ""}`),
    staleTime: msUntilJakartaNightRefresh(), refetchOnMount: false, refetchOnWindowFocus: false, enabled: !!session && !authLoading, placeholderData: (previous) => previous, retry: 1,
  });
  const t = data?.today;
  const queue = data?.queue;
  const employeeId = session?.employee?.id;
  const employeeHasOutlet = !!session?.employee?.outlet_id;
  const [dialog, setDialog] = useState<{ title: string; message: string; confirm?: () => void } | null>(null);
  const { data: closing } = useQuery({
    queryKey: ["daily-closing", employeeId], queryFn: () => api.get("/closings/today"),
    enabled: !!employeeId, staleTime: 15000,
  });
  const postClosing = useMutation({
    mutationFn: () => api.post("/closings/daily", {}),
    onSuccess: (result) => {
      qc.setQueryData(["daily-closing", employeeId], result);
      setDialog({ title: "Closing tersimpan", message: result.message || "Data hari ini siap dikirim saat Backroom terhubung." });
    },
    onError: (error: Error) => setDialog({ title: "Belum dapat posting", message: error.message }),
  });

  const confirmClosing = () => {
    if (!employeeHasOutlet) return setDialog({ title: "Outlet belum diatur", message: "Minta Owner membuat outlet dan menugaskan Anda ke outlet tersebut terlebih dahulu." });
    setDialog({ title: "Posting Closing Hari Ini", message: "Snapshot rincian pelanggan dan transaksi hari ini akan disimpan. Transaksi tetap dapat berjalan setelah posting.", confirm: () => { setDialog(null); postClosing.mutate(); } });
  };

  useEffect(() => {
    if (!outletId) return;
    void qc.prefetchQuery({ queryKey: ["ready-orders", outletId], queryFn: () => api.get(`/orders?status=ready&sort=fifo&outlet_id=${outletId}`), staleTime: 15000 });
    void qc.prefetchQuery({ queryKey: ["orders-today", outletId], queryFn: () => api.get(`/orders?today=true&outlet_id=${outletId}`), staleTime: 15000 });
  }, [outletId, qc]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md, flex: 1 }}>
          <View style={styles.avatar}><Icon name="account-hard-hat" size={22} color={colors.onBrandPrimary} /></View>
          <View style={{ flex: 1 }}>
            <Text style={styles.hello}>{session?.name || "Pegawai"}</Text>
            <Text style={styles.role}>{session?.employee?.role_type === "produksi" ? "Produksi" : session?.employee?.role_type === "kurir" ? "Kurir" : "Admin"}</Text>
          </View>
        </View>
        <Pressable testID="employee-topup" onPress={() => router.push("/manage/topup")} hitSlop={10} style={styles.coinBtn}>
          <Icon name="hand-coin" size={20} color={colors.brandPrimary} />
        </Pressable>
        <Pressable testID="logout-btn" onPress={async () => { await logout(); router.replace("/login"); }} hitSlop={10} style={styles.logoutBtn}>
          <Icon name="logout" size={20} color={colors.error} />
        </Pressable>
      </View>

      <View style={styles.statStrip}>
        <Stat icon="receipt-text" label="Transaksi Hari Ini" value={String(t?.orders ?? 0)} sub={kg(t?.kg)} onPress={() => router.push("/hari-ini")} testID="today-orders-card" />
        <Stat icon="basket-check" label="Siap Diambil" value={String(queue?.ready ?? 0)} onPress={() => router.push("/siap-diambil")} testID="ready-orders-card" />
      </View>
      <View testID="in-progress-card" style={styles.inProgressIndicator}><View style={styles.inProgressCount}><Text style={styles.inProgressNumber}>{String(queue?.in_progress ?? 0)}</Text></View><View><Text style={styles.inProgressTitle}>Dikerjakan</Text><Text style={styles.inProgressSub}>Laundry sedang diproses</Text></View><Icon name="progress-wrench" size={20} color={colors.brandPrimary} /></View>
      <Pressable testID="post-daily-closing" onPress={confirmClosing} disabled={postClosing.isPending} style={({ pressed }) => [styles.closingCard, !employeeHasOutlet && styles.closingSetup, postClosing.isPending && { opacity: 0.6 }, pressed && { opacity: 0.82 }]}>
        <View style={styles.closingIcon}><Icon name="cloud-upload-outline" size={21} color={colors.onBrandPrimary} /></View>
        <View style={{ flex: 1 }}><Text style={styles.closingTitle}>{closing?.dashboard_status === "pending_backroom" ? "Closing Tersimpan" : "Posting Closing Hari Ini"}</Text><Text testID="closing-status" style={styles.closingSub}>{!employeeHasOutlet ? "Atur outlet terlebih dahulu" : closing?.dashboard_status === "pending_backroom" ? "Menunggu koneksi Backroom" : "Simpan rincian pelanggan hari ini"}</Text></View>
        <Icon name={closing?.dashboard_status === "pending_backroom" ? "clock-outline" : "chevron-right"} size={21} color={colors.onBrandPrimary} />
      </Pressable>

      {dialog ? <Portal><View testID="closing-dialog" style={styles.dialogOverlay}><Pressable testID="closing-dialog-backdrop" onPress={() => setDialog(null)} style={styles.dialogBackdrop} /><View style={styles.dialogCard}>
          <Icon name={dialog?.confirm ? "cloud-upload-outline" : "information-outline"} size={27} color={colors.brandPrimary} />
          <Text testID="closing-dialog-title" style={styles.dialogTitle}>{dialog?.title}</Text>
          <Text testID="closing-dialog-message" style={styles.dialogMessage}>{dialog?.message}</Text>
          <View style={styles.dialogActions}><Pressable testID="closing-dialog-dismiss" onPress={() => setDialog(null)} style={styles.dialogCancel}><Text style={styles.dialogCancelText}>{dialog?.confirm ? "Batal" : "Mengerti"}</Text></Pressable>{dialog?.confirm ? <Pressable testID="closing-dialog-confirm" onPress={dialog.confirm} style={styles.dialogConfirm}><Text style={styles.dialogConfirmText}>Posting</Text></Pressable> : null}</View>
        </View></View></Portal> : null}

      <OrdersPipeline outletId={outletId} employeeId={session?.employee?.id} employeeName={session?.name} canCancel={false} todayOnly />

      <Pressable
        testID="btn-terima-order"
        onPress={() => router.push("/order-baru")}
        style={({ pressed }) => [styles.fab, { bottom: spacing.lg }, pressed && { transform: [{ scale: 0.95 }] }]}
      >
        <Icon name="plus" size={24} color={colors.onBrandPrimary} />
        <Text style={styles.fabText}>Terima Order</Text>
      </Pressable>
    </View>
  );
}

function Stat({ icon, label, value, sub, onPress, testID }: { icon: string; label: string; value: string; sub?: string; onPress?: () => void; testID?: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable testID={testID} onPress={onPress} disabled={!onPress} style={({ pressed }) => [styles.stat, pressed && onPress && { opacity: 0.75 }]}>
      <Icon name={icon} size={18} color={colors.brand} />
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel} numberOfLines={1}>{label}</Text>
      {sub ? <Text style={styles.statSub}>{sub}</Text> : null}
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: spacing.lg, paddingBottom: spacing.md, backgroundColor: c.surface },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: c.brand, alignItems: "center", justifyContent: "center" },
  hello: { fontFamily: fonts.displayBold, fontSize: 18, color: c.onSurface },
  role: { fontFamily: fonts.bodySemi, fontSize: 13, color: c.muted },
  logoutBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#FFE4E6", alignItems: "center", justifyContent: "center" },
  coinBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: c.brandTertiary, alignItems: "center", justifyContent: "center", marginRight: spacing.sm },
  statStrip: { flexDirection: "row", gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  stat: { flex: 1, backgroundColor: c.surface, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, padding: spacing.md, gap: 2, ...shadow.card },
  inProgressIndicator: { flexDirection: "row", alignItems: "center", alignSelf: "center", gap: spacing.sm, borderRadius: radius.pill, backgroundColor: c.brandTertiary, paddingVertical: 7, paddingHorizontal: spacing.md, marginBottom: spacing.md },
  inProgressCount: { width: 28, height: 28, borderRadius: 14, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
  inProgressNumber: { fontFamily: fonts.displayBold, fontSize: 14, color: c.onBrandPrimary },
  inProgressTitle: { fontFamily: fonts.bodyBold, fontSize: 12, color: c.onSurface },
  inProgressSub: { marginTop: 1, fontFamily: fonts.body, fontSize: 10, color: c.muted },
  closingCard: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginHorizontal: spacing.lg, marginBottom: spacing.md, borderRadius: radius.md, backgroundColor: c.brandPrimary, padding: spacing.md, ...shadow.card },
  closingSetup: { backgroundColor: "#4338CA" },
  closingIcon: { width: 38, height: 38, borderRadius: 19, backgroundColor: "#FFFFFF33", alignItems: "center", justifyContent: "center" },
  closingTitle: { fontFamily: fonts.bodyBold, fontSize: 14, color: c.onBrandPrimary },
  closingSub: { marginTop: 2, fontFamily: fonts.body, fontSize: 11, color: c.onBrandPrimary },
  dialogOverlay: { position: "absolute", inset: 0, justifyContent: "center", padding: spacing.lg, zIndex: 9999 },
  dialogBackdrop: { position: "absolute", inset: 0, backgroundColor: "#0F172A99" },
  dialogCard: { alignItems: "center", gap: spacing.sm, borderRadius: radius.lg, borderWidth: 1, borderColor: "#E2E8F0", backgroundColor: "#FFFFFF", padding: spacing.xl, shadowColor: "#000", shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.25, shadowRadius: 20, elevation: 12, zIndex: 1 },
  dialogTitle: { fontFamily: fonts.displayBold, fontSize: 19, color: "#111827", textAlign: "center" },
  dialogMessage: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: "#374151", textAlign: "center" },
  dialogActions: { flexDirection: "row", alignSelf: "stretch", gap: spacing.sm, marginTop: spacing.sm },
  dialogCancel: { flex: 1, minHeight: 44, borderRadius: radius.md, alignItems: "center", justifyContent: "center", backgroundColor: c.surfaceSecondary },
  dialogCancelText: { fontFamily: fonts.bodyBold, fontSize: 14, color: c.onSurfaceSecondary },
  dialogConfirm: { flex: 1, minHeight: 44, borderRadius: radius.md, alignItems: "center", justifyContent: "center", backgroundColor: c.brandPrimary },
  dialogConfirmText: { fontFamily: fonts.bodyBold, fontSize: 14, color: c.onBrandPrimary },
  statValue: { fontFamily: fonts.displayBold, fontSize: 22, color: c.onSurface },
  statLabel: { fontFamily: fonts.bodySemi, fontSize: 11, color: c.muted },
  statSub: { fontFamily: fonts.bodyBold, fontSize: 11, color: c.brand },
  fab: { position: "absolute", right: spacing.lg, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: c.brandPrimary, borderRadius: radius.pill, paddingVertical: 14, paddingHorizontal: 20, ...shadow.soft },
  fabText: { fontFamily: fonts.displayBold, fontSize: 15, color: c.onBrandPrimary },
}));
