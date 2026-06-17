import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Appearance,
  AppState,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  PermissionsAndroid, Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from "react-native";

import { BLEPrinter, USBPrinter } from "react-native-thermal-receipt-printer";

import AsyncStorage from "@react-native-async-storage/async-storage";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { SafeAreaView } from "react-native-safe-area-context";




export default function HomeScreen() {

  const [rows, setRows] = useState<any[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);

  const [length, setLength] = useState("");
  const [girth, setGirth] = useState("");

  const [printers, setPrinters] = useState<any[]>([]);
  const [printerModal, setPrinterModal] = useState(false);
  const [selectedPrinter, setSelectedPrinter] = useState<any>(null);
  const [usbPrinters, setUsbPrinters] = useState<any[]>([]);
  const [usbPrinter, setUsbPrinter] = useState<any>(null);
  const [usbConnected, setUsbConnected] = useState(false);
  const [slipNo, setSlipNo] = useState(1);
  const [history, setHistory] = useState<any[]>([]);
  const [showOptions, setShowOptions] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [usbReady, setUsbReady] = useState(false);
  const lengthRef = useRef<TextInput>(null);



  useEffect(() => {
    Appearance.setColorScheme("light");
  }, []);

  const requestAndroidPermissions = async () => {
    if (Platform.OS !== "android") return;

    try {
      const permissions = [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION];

      if (Platform.Version >= 31) {
        permissions.push(
          PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
          PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
        );
      }

      await PermissionsAndroid.requestMultiple(permissions);
    } catch (e) {
      console.log(e);
    }
  };


  // if disconnected to reset the USB State
  const resetUSB = () => {
    setUsbConnected(false);
    setUsbReady(false);
  };

  const ensureUSBReady = async () => {
    await USBPrinter.init(); // throws if fails
    setUsbReady(true);
  };

  useEffect(() => {
    const sub = AppState.addEventListener("change", state => {
      if (state === "background") {
        resetUSB();
      }
    });
    return () => sub.remove();
  }, []);


  useEffect(() => {
    if (showModal) {
      setTimeout(() => {
        lengthRef.current?.focus();
      }, 150);
    }
  }, [showModal]);

  // ===== LOAD STORAGE =====
  useEffect(() => {
    (async () => {
      const saved = await AsyncStorage.getItem("ROWS");
      const sn = await AsyncStorage.getItem("SLIP");
      const h = await AsyncStorage.getItem("CFT_HISTORY");
      if (h) setHistory(JSON.parse(h));
      if (saved) setRows(JSON.parse(saved));
      if (sn) setSlipNo(Number(sn));
    })();
  }, []);

  // ===== SAVE STORAGE =====
  useEffect(() => {
    AsyncStorage.setItem("ROWS", JSON.stringify(rows));
  }, [rows]);

  useEffect(() => {
    AsyncStorage.setItem("SLIP", slipNo.toString());
  }, [slipNo]);

  useEffect(() => {
    AsyncStorage.setItem("CFT_HISTORY", JSON.stringify(history));
  }, [history]);


  const refreshPrinterLists = async () => {
    if (Platform.OS !== "android") return;

    await requestAndroidPermissions();

    try {
      await BLEPrinter.init();
      const ble = await BLEPrinter.getDeviceList();
      setPrinters(Array.isArray(ble) ? ble : []);
    } catch {
      setPrinters([]);
    }

    try {
      await ensureUSBReady();
      const list: any[] = await USBPrinter.getDeviceList();
      setUsbPrinters(Array.isArray(list) ? list : []);
    } catch {
      setUsbReady(false);
      setUsbPrinters([]);
    }
  };

  // ===== INIT PRINTER =====

  useEffect(() => {
    void refreshPrinterLists();
  }, []);


  const retry = async (
    fn: () => Promise<void>,
    retries = 3,
    delay = 700
  ): Promise<void> => {
    try {
      await fn();
    } catch (e) {
      if (retries <= 1) throw e;
      await new Promise(res => setTimeout(res, delay));
      return retry(fn, retries - 1, delay);
    }
  };


  const openPrinterManager = async () => {
    await refreshPrinterLists();
    setPrinterModal(true);
  };

  const connectBLEPrinter = async (p: any) => {
    try {
      await BLEPrinter.connectPrinter(p.inner_mac_address);
      setSelectedPrinter(p);
      setUsbPrinter(null);
      setUsbConnected(false);
      setPrinterModal(false);
    } catch {
      Alert.alert("Printer", "Connection failed");
    }
  };

  const calcCFT = (l: any, g: any) => {
    if (!l || !g) return 0;
    return (Number(l) * Number(g) * Number(g) * 35.314) / 16000000;
  };

  const openAdd = () => {
    setEditId(null);
    setLength("");
    setGirth("");
    setShowModal(true);
  };

  const openEdit = (row: any) => {
    setEditId(row.id);
    setLength(row.length);
    setGirth(row.girth);
    setShowModal(true);
  };

  const saveRow = () => {
    if (!length || !girth) return;

    if (editId !== null) {
      setRows(rows.map((r) => (r.id === editId ? { ...r, length, girth } : r)));
    } else {
      setRows([...rows, { id: Date.now(), length, girth }]);
    }

    setShowModal(false);
  };

  const total = rows
    .reduce((a, r) => a + calcCFT(r.length, r.girth), 0)
    .toFixed(1);


  const connectUSB = async (printer: any = usbPrinter) => {
    const list: any[] = await USBPrinter.getDeviceList();
    setUsbPrinters(Array.isArray(list) ? list : []);

    if (!list?.length) {
      throw new Error("No USB printer found");
    }

    const p =
      printer ??
      list.find(
        (item) =>
          Number(item.vendor_id) === Number(usbPrinter?.vendor_id) &&
          Number(item.product_id) === Number(usbPrinter?.product_id),
      ) ??
      list[0];

    const vendorId = Number(p.vendor_id);
    const productId = Number(p.product_id);

    if (!Number.isFinite(vendorId) || !Number.isFinite(productId)) {
      throw new Error("Invalid USB printer IDs");
    }

    await (USBPrinter.connectPrinter as any)(vendorId, productId);

    await new Promise(res => setTimeout(res, 300));
    setUsbPrinter(p);
    setUsbConnected(true);
    setSelectedPrinter(null);
    return p;
  };

  const connectUSBPrinter = async (p: any) => {
    try {
      await ensureUSBReady();
      await connectUSB(p);
      setPrinterModal(false);
    } catch (e: any) {
      Alert.alert("USB Printer", e?.message ?? "Connection failed");
    }
  };

  // ===== PRINT =====
  const printSlip = async () => {
    const date = new Date().toLocaleString();
    const pad = (text: any, width: number) =>
      String(text).padEnd(width, " ");
    if (rows.length === 0) {
      Alert.alert("No data to print");
      return
    }
    let body = rows
      .map((r, i) => {
        let cftRow
        if (i === rows.length - 1) {
          cftRow = (
            pad(i + 1, 4) +
            pad(r.length, 8) +
            pad(r.girth, 8) +
            pad(calcCFT(r.length, r.girth).toFixed(1), 8)
          );
        } else {
          cftRow = (
            pad(i + 1, 4) +
            pad(r.length, 8) +
            pad(r.girth, 8) +
            pad(calcCFT(r.length, r.girth).toFixed(1), 8) +
            "\n"
          );
        }
        return cftRow
      })
      .join("");


const payload = `
--------------------------------
${body}
--------------------------------
TOTAL: ${total}
`;

    try {
      // BLE first
      if (selectedPrinter) {
        await BLEPrinter.printText(payload);
        const today = new Date().toISOString().slice(0, 10);
        setHistory(prev => [...prev, { date: today, cft: Number(total) }]);
        setSlipNo(s => s + 1);
        return;
      }

      // USB fallback
      if (!usbConnected || !usbPrinter) {
        try {
          await retry(async () => {
            await ensureUSBReady();
            await connectUSB();
          }, 3, 800); // 3 attempts
        } catch (e: any) {
          Alert.alert(
            "USB Error",
            "Unable to connect USB printer.\nPlease reconnect and try again."
          );
          return;
        }
      }
      try {
        await USBPrinter.printText(payload);
      } catch {
        await retry(async () => {
          await ensureUSBReady();
          await connectUSB();
        }, 2, 600);
        await USBPrinter.printText(payload);
      }
      const today = new Date().toISOString().slice(0, 10);
      setHistory(prev => [...prev, { date: today, cft: Number(total) }]);
      setSlipNo(s => s + 1);
    } catch (e) {
      Alert.alert("Print Error", String(e));
    }
  };

  // =====7 DAYS HISTORY =====
  const getLast7Days = () => {
    const now = new Date();

    const map: any = {};

    history.forEach(h => {
      const d = new Date(h.date);
      if ((now.getTime() - d.getTime()) / 86400000 <= 7) {
        map[h.date] = (map[h.date] || 0) + Number(h.cft);
      }
    });

    return Object.entries(map).map(([date, cft]: any) => ({
      date,
      cft: Number(cft.toFixed(1))
    }));
  };

  const last7Total = () =>
    getLast7Days().reduce((a, b) => a + b.cft, 0).toFixed(1);


  // ===== CSV EXPORT =====
  const exportCSV = async () => {
    if (!rows.length) return;

    let csv = "No,Length,Girth,CFT\n";

    rows.forEach((r, i) => {
      csv += `${i + 1},${r.length},${r.girth},${calcCFT(r.length, r.girth).toFixed(
        1,
      )}\n`;
    });

    csv += `,,"Total",${total}\n`;

    const file = new File(Paths.document, "parcel.csv");

    const stream = file.writableStream();
    const writer = stream.getWriter();

    await writer.write(new TextEncoder().encode(csv));
    await writer.close();

    await Sharing.shareAsync(file.uri);
  };


  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.container}>
        <View style={styles.titleBar}>
          <Text style={styles.title}>CFT Calculator</Text>

          <View style={{ flexDirection: "row", gap: 12 }}>
            <TouchableOpacity onPress={openPrinterManager}>
              <Text style={styles.printBtn}>Printers</Text>
            </TouchableOpacity>

            <TouchableOpacity onPress={() => setShowOptions(true)}>
              <Text style={styles.printBtn}>Options</Text>
            </TouchableOpacity>
          </View>
        </View>

        <Text style={styles.printerStatus}>
          {selectedPrinter
            ? `Bluetooth: ${selectedPrinter.device_name}`
            : usbPrinter
              ? `USB: ${usbPrinter.device_name}`
              : "No printer selected"}
        </Text>

        <View style={styles.tableHeader}>
          <Text style={styles.hCell}>No.</Text>
          <Text style={styles.hCell}>Length</Text>
          <Text style={styles.hCell}>Girth</Text>
          <Text style={styles.hCell}>CFT</Text>
        </View>
     {rows.length === 0 && (
          <View style={styles.tableNoData}>
            <Text style={styles.tableNoDataText}>No Data</Text>
          </View>
        )}
        <FlatList
          data={rows}
          keyExtractor={(i) => i.id.toString()}
          renderItem={({ item, index }) => (
            <TouchableOpacity
              onLongPress={() =>
                Alert.alert("Row Options", "What do you want to do?", [
                  {
                    text: "Edit",
                    onPress: () => openEdit(item),
                  },
                  {
                    text: "Delete",
                    style: "destructive",
                    onPress: () =>
                      setRows(rows.filter(r => r.id !== item.id)),
                  },
                  { text: "Cancel", style: "cancel" },
                ])
              }
            >
              <View style={styles.row}>
                <Text style={styles.cell}>{index + 1}</Text>
                <Text style={styles.cell}>{item.length}</Text>
                <Text style={styles.cell}>{item.girth}</Text>
                <Text style={styles.cell}>
                  {calcCFT(item.length, item.girth).toFixed(1)}
                </Text>
              </View>
            </TouchableOpacity>
          )}
        />
       
        <View style={styles.footer}>
          <Text style={styles.total}>Total CFT : {total}</Text>

          <View style={styles.buttons}>
            <TouchableOpacity style={styles.add} onPress={openAdd}>
              <Text style={styles.btnText}>+ Add</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.clear}
              onPress={() =>
                Alert.alert("Clear?", "Remove all parcels?", [
                  { text: "Cancel" },
                  {
                    text: "Clear",
                    style: "destructive",
                    onPress: () => setRows([]),
                  },
                ])
              }
            >
              <Text style={styles.btnText}>Clear</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* ADD MODAL */}
        <Modal transparent visible={showModal} onRequestClose={() => setShowModal(false)}>
          <KeyboardAvoidingView
            behavior={Platform.OS === "android" ? "padding" : "padding"}
            style={styles.modalBg}
          >
            <View style={styles.modalBox}>
              <TextInput
                ref={lengthRef}
                style={styles.input}
                placeholder="Length"
                keyboardType="numeric"
                value={length}
                onChangeText={(t) => setLength(t.replace(/[^0-9.]/g, ""))}
              />

              <TextInput
                style={styles.input}
                placeholder="Girth"
                keyboardType="numeric"
                value={girth}
                onChangeText={(t) => setGirth(t.replace(/[^0-9.]/g, ""))}
              />

              <View style={{ flexDirection: "row", marginTop: 12, gap: 8 }}>
                <TouchableOpacity
                  style={[styles.cancel, { flex: 1 }]}
                  onPress={() => setShowModal(false)}
                >
                  <Text style={styles.modalBtnText}>Cancel</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.save, { flex: 1 }]}
                  onPress={saveRow}
                >
                  <Text style={styles.modalBtnText}>
                    {editId !== null ? "Update" : "Add"}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </KeyboardAvoidingView>
        </Modal>



        {/* PRINTER MODAL */}
        <Modal transparent visible={printerModal}
          onRequestClose={() => setPrinterModal(false)}
        >
          <View style={styles.modalBg}>
            <View style={styles.modalBox}>
              <Text style={styles.modalTitle}>Select Printer</Text>

              <Text style={styles.sectionTitle}>Bluetooth</Text>
              {printers.map((p, i) => (
                <TouchableOpacity key={i} onPress={() => connectBLEPrinter(p)}>
                  <Text style={styles.printerItem}>
                    {p.device_name}
                    {selectedPrinter?.inner_mac_address === p.inner_mac_address ? " (Connected)" : ""}
                  </Text>
                </TouchableOpacity>
              ))}

              {printers.length === 0 && (
                <Text style={styles.emptyPrinterText}>No Bluetooth printers found</Text>
              )}

              <Text style={[styles.sectionTitle, { marginTop: 14 }]}>USB</Text>
              {usbPrinters.map((p, i) => (
                <TouchableOpacity key={`${p.vendor_id}-${p.product_id}-${i}`} onPress={() => connectUSBPrinter(p)}>
                  <Text style={styles.printerItem}>
                    {p.device_name}
                    {usbPrinter?.vendor_id === p.vendor_id && usbPrinter?.product_id === p.product_id ? " (Connected)" : ""}
                  </Text>
                </TouchableOpacity>
              ))}

              {usbPrinters.length === 0 && (
                <Text style={styles.emptyPrinterText}>No USB printers found</Text>
              )}

              <TouchableOpacity style={styles.cancel} onPress={() => setPrinterModal(false)}>
                <Text style={{ color: "#fff", textAlign: "center" }}>Close</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {/* OPTIONS MODAL */}
        <Modal transparent visible={showOptions} onRequestClose={() => setShowOptions(false)}>
          <View style={styles.modalBg}>
            <View style={styles.modalBox}>
              <Text style={styles.modalTitle}>Options</Text>

              <TouchableOpacity onPress={() => { setShowOptions(false); exportCSV(); }}>
                <Text style={{ padding: 10, fontSize: 16 }}>Export CSV</Text>
              </TouchableOpacity>

              <TouchableOpacity onPress={() => { setShowOptions(false); printSlip(); }}>
                <Text style={{ padding: 10, fontSize: 16 }}>Print</Text>
              </TouchableOpacity>

              <TouchableOpacity onPress={() => { setShowOptions(false); setShowHistory(true); }}>
                <Text style={{ padding: 10, fontSize: 16 }}>Last CFT History</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.cancel} onPress={() => setShowOptions(false)}>
                <Text style={{ color: "#fff", textAlign: "center" }}>Close</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {/* HISTORY MODAL */}
        <Modal transparent visible={showHistory} onRequestClose={() => setShowHistory(false)}>
          <View style={styles.modalBg}>
            <View style={styles.modalBox}>
              <Text style={styles.modalTitle}>Last 7 Days</Text>

              {getLast7Days().map((h, i) => (
                <Text key={i}>
                  {h.date} : {h.cft}
                </Text>
              ))}

              <Text style={{ marginTop: 10, fontWeight: "600" }}>
                Total : {last7Total()}
              </Text>

              <TouchableOpacity style={styles.save} onPress={() => setShowHistory(false)}>
                <Text style={{ color: "#fff", textAlign: "center" }}>Close</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      </View>
    </SafeAreaView>

  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: "#f8fafc",
  },
  container: { flex: 1, padding: 16, backgroundColor: "#f8fafc" },
  titleBar: { flexDirection: "row", justifyContent: "space-between" },
  title: { fontSize: 22, fontWeight: "600" },
  printBtn: { color: "#2563eb", fontWeight: "600" },
  printerStatus: { marginTop: 6, color: "#4b5563" },

  tableHeader: {
    flexDirection: "row",
    backgroundColor: "#e5e7eb",
    padding: 10,
    borderRadius: 6,
    marginTop: 10,
  },
  tableNoData: { display: "flex", justifyContent: "center", alignItems: "center",height: 400 },
  tableNoDataText: { fontSize: 18, fontWeight: "400", color: "#7d7d7d" },
  hCell: { flex: 1, fontWeight: "600" , fontSize: 16},
  row: { flexDirection: "row", backgroundColor: "#fff", padding: 12, marginTop: 6 },
  cell: { flex: 1, fontSize: 16, color: "#434343" },

  footer: {
    backgroundColor: "#fff",
    padding: 12,
    marginTop: 6,
    borderRadius: 6,
    paddingBottom: 5
  },
  total: { fontSize: 18, fontWeight: "600", marginBottom: 8 },

  buttons: { flexDirection: "row" },
  add: {
    backgroundColor: "#2563eb",
    padding: 12,
    flex: 1,
    marginRight: 6,
    alignItems: "center",
    borderRadius: 6,
  },
  clear: {
    backgroundColor: "#6b7280",
    padding: 12,
    flex: 1,
    marginLeft: 6,
    alignItems: "center",
    borderRadius: 6,

  },

  btnText: { color: "#fff", fontWeight: "600" },
  modalBg: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.52)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 16, // prevents collapse on small screens
  },

  modalBox: {
    backgroundColor: "#fff",
    padding: 20,
    borderRadius: 8,

    width: "100%",
    maxWidth: 420,   // 👈 KEY FIX (tablet + phone safe)
    elevation: 6,
  },
  modalBtnText: {
    color: "#fff",
    textAlign: "center",
    fontWeight: "600",
  },
  modalTitle: { fontSize: 18, fontWeight: "600", marginBottom: 10, paddingLeft: 10 },
  sectionTitle: { fontSize: 14, fontWeight: "700", paddingHorizontal: 10, color: "#374151" },
  printerItem: { padding: 10, fontSize: 16 },
  emptyPrinterText: { paddingHorizontal: 10, paddingVertical: 8, color: "#6b7280" },

  input: {
    borderWidth: 1, padding: 10, marginVertical: 6, borderRadius: 6
  },

  save: {
    backgroundColor: "#2563eb", padding: 12, marginTop: 10,
    borderRadius: 6
  },
  cancel: {
    backgroundColor: "#6b7280", padding: 12, marginTop: 10,
    borderRadius: 6
  },

});
