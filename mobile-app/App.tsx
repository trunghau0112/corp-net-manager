import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Location from 'expo-location';
import { StatusBar } from 'expo-status-bar';

const DEFAULT_API = 'http://192.168.1.2:4000';

export default function App() {
  const [apiBase, setApiBase] = useState(DEFAULT_API);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<any>(null);
  const [deviceId, setDeviceId] = useState('');
  const [tab, setTab] = useState<'qr' | 'sale' | 'leave'>('qr');

  // Login state
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  // QR Scanner state
  const [permission, requestPermission] = useCameraPermissions();
  const [scanning, setScanning] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const scanLockRef = useRef(false);

  // Sale check-in state
  const [clientName, setClientName] = useState('');
  const [visitNote, setVisitNote] = useState('');
  const [visitPhotoUri, setVisitPhotoUri] = useState<string | null>(null);
  const [takingVisitPhoto, setTakingVisitPhoto] = useState(false);
  const visitCameraRef = useRef<any>(null);

  // Force change password state
  const [oldPw, setOldPw] = useState('');
  const [newPw, setNewPw] = useState('');

  // Leave / Client visit request state
  const [reqReason, setReqReason] = useState('');

  useEffect(() => {
    (async () => {
      let devId = await AsyncStorage.getItem('lan_hr_mobile_id');
      if (!devId) {
        devId = 'mob_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
        await AsyncStorage.setItem('lan_hr_mobile_id', devId);
      }
      setDeviceId(devId);

      const savedApi = await AsyncStorage.getItem('lan_hr_api');
      if (savedApi) setApiBase(savedApi);

      const savedToken = await AsyncStorage.getItem('lan_hr_token');
      if (savedToken) {
        try {
          const res = await fetch(`${savedApi || DEFAULT_API}/api/auth/me`, {
            headers: { Authorization: `Bearer ${savedToken}` },
          });
          if (res.ok) {
            setUser(await res.json());
            setToken(savedToken);
          } else {
            await AsyncStorage.removeItem('lan_hr_token');
          }
        } catch {}
      }
    })();
  }, []);

  const apiCall = async (path: string, options: RequestInit = {}) => {
    const res = await fetch(`${apiBase}${path}`, {
      ...options,
      headers: {
        ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {}),
      },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || `HTTP ${res.status}`);
    return data;
  };

  const handleLogin = async () => {
    try {
      const cleanApi = apiBase.trim();
      setApiBase(cleanApi);
      await AsyncStorage.setItem('lan_hr_api', cleanApi);
      const res = await fetch(`${cleanApi}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password, mobileDeviceId: deviceId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || `HTTP ${res.status}`);
      await AsyncStorage.setItem('lan_hr_token', data.token);
      setToken(data.token);
      setUser(data.user);
    } catch (e: any) {
      Alert.alert('Đăng nhập thất bại', e.message);
    }
  };

  const handleForceChangePassword = async () => {
    try {
      await apiCall('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ oldPassword: oldPw, newPassword: newPw }),
      });
      setUser({ ...user, mustChangePassword: false });
      setOldPw('');
      setNewPw('');
      Alert.alert('Thành công', 'Đã đổi mật khẩu mới!');
    } catch (e: any) {
      Alert.alert('Lỗi', e.message);
    }
  };

  const handleLogout = async () => {
    await AsyncStorage.removeItem('lan_hr_token');
    setToken(null);
    setUser(null);
  };

  const processQrOrPin = async (raw: string) => {
    const clean = (raw || '').trim();
    if (!clean.startsWith('QRLOGIN:') && !/^\d{6}$/.test(clean)) {
      Alert.alert('Mã không hợp lệ', 'Vui lòng quét mã QR trên màn hình Desktop Agent hoặc nhập đúng 6 số.');
      scanLockRef.current = false;
      return;
    }

    try {
      const info = await apiCall(`/api/auth/qr-login/inspect?token=${encodeURIComponent(clean)}`);
      Alert.alert(
        'Xác nhận đăng nhập & Check-in PC',
        `Bạn có chắc muốn đăng nhập tài khoản ${user.fullName} & Check-in trên máy:\n\nMáy: ${info.hostname}\nIP LAN: ${info.ipAddress}`,
        [
          {
            text: 'Từ chối',
            style: 'cancel',
            onPress: () => {
              scanLockRef.current = false;
            },
          },
          {
            text: 'Đồng ý',
            onPress: async () => {
              try {
                const res = await apiCall('/api/auth/qr-login/confirm', {
                  method: 'POST',
                  body: JSON.stringify({ sessionToken: info.sessionToken, mobileDeviceId: deviceId }),
                });
                setManualCode('');
                Alert.alert('Thành công', res.message);
              } catch (err: any) {
                Alert.alert('Lỗi', err.message);
              } finally {
                scanLockRef.current = false;
              }
            },
          },
        ],
      );
    } catch (e: any) {
      Alert.alert('Không thể xác thực', e.message, [
        { text: 'OK', onPress: () => (scanLockRef.current = false) },
      ]);
    }
  };

  const onQrScanned = async ({ data }: { data: string }) => {
    if (scanLockRef.current) return;
    const clean = (data || '').trim();
    if (!clean.startsWith('QRLOGIN:')) return;
    scanLockRef.current = true;
    setScanning(false);
    await processQrOrPin(clean);
  };

  const handleSaleVisitCheckin = async () => {
    if (!clientName.trim()) {
      Alert.alert('Thiếu thông tin', 'Vui lòng nhập tên khách hàng');
      return;
    }
    if (!visitPhotoUri) {
      Alert.alert('Thiếu ảnh', 'Vui lòng chụp ảnh trực tiếp tại điểm hẹn khách hàng');
      return;
    }
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      let lat = 10.7769;
      let lng = 106.7009;
      if (status === 'granted') {
        const pos = await Location.getCurrentPositionAsync({});
        lat = pos.coords.latitude;
        lng = pos.coords.longitude;
      }
      const fd = new FormData();
      fd.append('photo', {
        uri: visitPhotoUri,
        name: `visit_${Date.now()}.jpg`,
        type: 'image/jpeg',
      } as any);
      fd.append('clientName', clientName.trim());
      fd.append('note', visitNote.trim());
      fd.append('latitude', String(lat));
      fd.append('longitude', String(lng));

      await apiCall('/api/attendance/sale-visit', {
        method: 'POST',
        body: fd,
      });
      setClientName('');
      setVisitNote('');
      setVisitPhotoUri(null);
      Alert.alert('Thành công', `Đã Check-in gặp khách kèm ảnh tại GPS (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
    } catch (e: any) {
      Alert.alert('Không thể Check-in', e.message);
    }
  };

  const handleRequestClientVisit = async () => {
    if (!reqReason.trim()) {
      Alert.alert('Thiếu thông tin', 'Vui lòng nhập tên khách hàng / địa điểm');
      return;
    }
    try {
      const today = new Date().toISOString().slice(0, 10);
      await apiCall('/api/hr/leave-requests', {
        method: 'POST',
        body: JSON.stringify({
          category: 'CLIENT_VISIT_OUT',
          startDate: today,
          endDate: today,
          reason: reqReason.trim(),
        }),
      });
      setReqReason('');
      Alert.alert('Đã gửi đơn', 'Yêu cầu đi gặp khách hàng đã gửi tới Leader duyệt.');
    } catch (e: any) {
      Alert.alert('Lỗi', e.message);
    }
  };

  if (!user) {
    if (user.mustChangePassword) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar style="dark" />
        <ScrollView contentContainerStyle={styles.loginBox}>
          <Text style={styles.brand}>BẮT BUỘC ĐỔI MẬT KHẨU</Text>
          <Text style={styles.title}>Đổi mật khẩu lần đầu</Text>
          <Text style={styles.sub}>Tài khoản {user.username} đang dùng mật khẩu tạm 1 lần.</Text>
          <Text style={styles.label}>Mật khẩu tạm hiện tại</Text>
          <TextInput style={styles.input} value={oldPw} onChangeText={setOldPw} secureTextEntry />
          <Text style={styles.label}>Mật khẩu mới (tối thiểu 6 ký tự)</Text>
          <TextInput style={styles.input} value={newPw} onChangeText={setNewPw} secureTextEntry />
          <TouchableOpacity style={styles.primaryBtn} onPress={handleForceChangePassword}>
            <Text style={styles.primaryBtnText}>Xác nhận đổi mật khẩu</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.stopBtn} onPress={handleLogout}>
            <Text style={styles.primaryBtnText}>Đăng xuất</Text>
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
      <SafeAreaView style={styles.container}>
        <StatusBar style="dark" />
        <ScrollView contentContainerStyle={styles.loginBox}>
          <Text style={styles.brand}>LAN-HR MOBILE</Text>
          <Text style={styles.title}>Đăng nhập nhân viên</Text>
          <Text style={styles.sub}>Đăng nhập 1 lần để quét QR máy tính PC & Check-in</Text>

          <Text style={styles.label}>Địa chỉ Server văn phòng</Text>
          <TextInput style={styles.input} value={apiBase} onChangeText={setApiBase} autoCapitalize="none" />

          <Text style={styles.label}>Tên đăng nhập / Mã NV</Text>
          <TextInput
            style={styles.input}
            value={username}
            onChangeText={setUsername}
            placeholder="VD: trantrunghau, hanhduyen..."
            autoCapitalize="none"
          />

          <Text style={styles.label}>Mật khẩu</Text>
          <TextInput
            style={styles.input}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            placeholder="••••••"
          />

          <TouchableOpacity style={styles.primaryBtn} onPress={handleLogin}>
            <Text style={styles.primaryBtnText}>Đăng nhập</Text>
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (user.mustChangePassword) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar style="dark" />
        <ScrollView contentContainerStyle={styles.loginBox}>
          <Text style={styles.brand}>BẮT BUỘC ĐỔI MẬT KHẨU</Text>
          <Text style={styles.title}>Đổi mật khẩu lần đầu</Text>
          <Text style={styles.sub}>Tài khoản {user.username} đang dùng mật khẩu tạm 1 lần.</Text>
          <Text style={styles.label}>Mật khẩu tạm hiện tại</Text>
          <TextInput style={styles.input} value={oldPw} onChangeText={setOldPw} secureTextEntry />
          <Text style={styles.label}>Mật khẩu mới (tối thiểu 6 ký tự)</Text>
          <TextInput style={styles.input} value={newPw} onChangeText={setNewPw} secureTextEntry />
          <TouchableOpacity style={styles.primaryBtn} onPress={handleForceChangePassword}>
            <Text style={styles.primaryBtnText}>Xác nhận đổi mật khẩu</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.stopBtn} onPress={handleLogout}>
            <Text style={styles.primaryBtnText}>Đăng xuất</Text>
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="dark" />
      <View style={styles.header}>
        <View>
          <Text style={styles.headerName}>{user.fullName}</Text>
          <Text style={styles.headerRole}>{user.employeeCode} · {user.role}</Text>
        </View>
        <TouchableOpacity onPress={handleLogout}>
          <Text style={styles.logoutText}>Đăng xuất</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.tabBar}>
        <TouchableOpacity style={[styles.tabBtn, tab === 'qr' && styles.tabActive]} onPress={() => setTab('qr')}>
          <Text style={[styles.tabText, tab === 'qr' && styles.tabTextActive]}>Quét QR PC</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.tabBtn, tab === 'sale' && styles.tabActive]} onPress={() => setTab('sale')}>
          <Text style={[styles.tabText, tab === 'sale' && styles.tabTextActive]}>Check-in Khách</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.tabBtn, tab === 'leave' && styles.tabActive]} onPress={() => setTab('leave')}>
          <Text style={[styles.tabText, tab === 'leave' && styles.tabTextActive]}>Xin Đi Gặp Khách</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        {tab === 'qr' && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Quét QR Đăng Nhập & Check-in PC</Text>
            <Text style={styles.cardSub}>
              Kết nối Wifi LAN công ty và đưa Camera vào mã QR trên màn hình Desktop Agent để đăng nhập & chấm công tức thì.
            </Text>

            {scanning ? (
              <View style={styles.cameraWrap}>
                <View style={{ position: 'relative' }}>
                  <CameraView
                    style={styles.camera}
                    facing="back"
                    barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                    onBarcodeScanned={onQrScanned}
                  />
                  <View style={styles.scanOverlay}>
                    <View style={styles.scanBox} />
                    <Text style={styles.scanHint}>Đưa mã QR trên màn hình PC vào khung</Text>
                  </View>
                </View>
                <TouchableOpacity style={styles.stopBtn} onPress={() => setScanning(false)}>
                  <Text style={styles.primaryBtnText}>Đóng Camera</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: '#2563eb' }]}
                onPress={async () => {
                  if (!permission?.granted) {
                    const res = await requestPermission();
                    if (!res.granted) {
                      Alert.alert('Thiếu quyền Camera', 'Vui lòng cấp quyền Camera trong Cài đặt');
                      return;
                    }
                  }
                  scanLockRef.current = false;
                  setScanning(true);
                }}
              >
                <Text style={styles.primaryBtnText}>Mở Camera Quét QR</Text>
              </TouchableOpacity>
            )}

            <View style={{ marginTop: 18, paddingTop: 16, borderTopWidth: 1, borderColor: '#e2e8f0' }}>
              <Text style={styles.label}>Hoặc nhập mã 6 số trên màn hình PC</Text>
              <TextInput
                style={styles.input}
                value={manualCode}
                onChangeText={setManualCode}
                keyboardType="number-pad"
                maxLength={6}
                placeholder="VD: 482915"
              />
              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={() => {
                  scanLockRef.current = true;
                  processQrOrPin(manualCode);
                }}
              >
                <Text style={styles.primaryBtnText}>Xác nhận bằng 6 số</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {tab === 'sale' && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Check-in Gặp Khách Hàng (GPS + Ảnh)</Text>
            <Text style={styles.label}>Tên khách hàng / Công ty</Text>
            <TextInput style={styles.input} value={clientName} onChangeText={setClientName} placeholder="VD: Công ty ABC" />
            <Text style={styles.label}>Ghi chú cuộc hẹn</Text>
            <TextInput style={styles.input} value={visitNote} onChangeText={setVisitNote} placeholder="Nội dung trao đổi..." />

            {takingVisitPhoto ? (
              <View style={styles.cameraWrap}>
                <CameraView ref={visitCameraRef} style={styles.camera} facing="back" />
                <TouchableOpacity
                  style={styles.primaryBtn}
                  onPress={async () => {
                    if (visitCameraRef.current) {
                      const pic = await visitCameraRef.current.takePictureAsync({ quality: 0.7 });
                      setVisitPhotoUri(pic.uri);
                      setTakingVisitPhoto(false);
                    }
                  }}
                >
                  <Text style={styles.primaryBtnText}>Chụp ảnh ngay</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.stopBtn} onPress={() => setTakingVisitPhoto(false)}>
                  <Text style={styles.primaryBtnText}>Hủy</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: '#2563eb', marginBottom: 10 }]}
                onPress={async () => {
                  if (!permission?.granted) {
                    const res = await requestPermission();
                    if (!res.granted) return;
                  }
                  setTakingVisitPhoto(true);
                }}
              >
                <Text style={styles.primaryBtnText}>
                  {visitPhotoUri ? 'Đã chụp ảnh (Bấm để chụp lại)' : 'Chụp ảnh tại điểm hẹn'}
                </Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity style={styles.primaryBtn} onPress={handleSaleVisitCheckin}>
              <Text style={styles.primaryBtnText}>Xác nhận Check-in GPS</Text>
            </TouchableOpacity>
          </View>
        )}

        {tab === 'leave' && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Xin Đi Gặp Khách Hàng</Text>
            <Text style={styles.cardSub}>
              Gửi đơn cho Leader duyệt để kích hoạt Check-in bên ngoài mạng công ty.
            </Text>
            <TextInput
              style={styles.input}
              value={reqReason}
              onChangeText={setReqReason}
              placeholder="Tên khách hàng, địa điểm, khung giờ..."
            />
            <TouchableOpacity style={styles.primaryBtn} onPress={handleRequestClientVisit}>
              <Text style={styles.primaryBtnText}>Gửi Leader duyệt</Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f1f5f9' },
  loginBox: { padding: 24, paddingTop: 60 },
  brand: { fontSize: 12, fontWeight: '800', color: '#2563eb', letterSpacing: 1.5 },
  title: { fontSize: 24, fontWeight: '800', color: '#0f172a', marginTop: 8 },
  sub: { fontSize: 13, color: '#64748b', marginTop: 4, marginBottom: 24 },
  label: { fontSize: 12, fontWeight: '700', color: '#334155', marginBottom: 6 },
  input: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
    marginBottom: 14,
  },
  primaryBtn: {
    backgroundColor: '#0f172a',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 4,
  },
  stopBtn: { backgroundColor: '#dc2626', borderRadius: 10, paddingVertical: 12, alignItems: 'center', marginTop: 10 },
  primaryBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  header: {
    backgroundColor: '#0f172a',
    paddingHorizontal: 18,
    paddingVertical: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerName: { color: '#fff', fontWeight: '700', fontSize: 15 },
  headerRole: { color: '#94a3b8', fontSize: 11, marginTop: 2 },
  logoutText: { color: '#f87171', fontWeight: '700', fontSize: 12 },
  tabBar: { flexDirection: 'row', backgroundColor: '#fff', borderBottomWidth: 1, borderColor: '#e2e8f0' },
  tabBtn: { flex: 1, paddingVertical: 12, alignItems: 'center' },
  tabActive: { borderBottomWidth: 2, borderColor: '#2563eb' },
  tabText: { fontSize: 12, fontWeight: '600', color: '#64748b' },
  tabTextActive: { color: '#2563eb', fontWeight: '700' },
  body: { padding: 16 },
  card: { backgroundColor: '#fff', borderRadius: 14, padding: 18, borderWidth: 1, borderColor: '#e2e8f0' },
  cardTitle: { fontSize: 16, fontWeight: '700', color: '#0f172a', marginBottom: 6 },
  cardSub: { fontSize: 12, color: '#64748b', marginBottom: 16, lineHeight: 18 },
  cameraWrap: { borderRadius: 12, overflow: 'hidden' },
  camera: { width: '100%', height: 340 },
  scanOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.28)',
  },
  scanBox: {
    width: 210,
    height: 210,
    borderWidth: 2.5,
    borderColor: '#38bdf8',
    borderRadius: 14,
    backgroundColor: 'transparent',
  },
  scanHint: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '700',
    marginTop: 14,
    backgroundColor: 'rgba(15,23,42,0.75)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
});
