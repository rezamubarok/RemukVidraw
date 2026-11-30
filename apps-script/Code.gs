/**
 * RemukVidraw — License Key & Browser Device-Lock Backend (Google Apps Script)
 *
 * Cara pakai:
 * 1. Buat Google Sheet baru, beri nama tab: Licenses
 * 2. Buka Extensions -> Apps Script, paste seluruh kode ini, lalu simpan.
 * 3. Jalankan fungsi `initLicenseSheet()` sekali untuk membuat header otomatis.
 * 4. Klik Deploy -> New deployment -> Web app:
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 5. Salin Web App URL lalu tempel ke `canvas-loader/remukvidraw-canvas.html` (appsScriptUrl).
 */

var SHEET_NAME = 'Licenses';
var HEADERS = [
  'LicenseKey',
  'BuyerName',
  'Email',
  'Status',
  'DeviceHash',
  'ActivatedAt',
  'LastLogin',
  'DeviceInfo',
  'Notes',
];

function initLicenseSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
    // Contoh baris pembeli (bisa dihapus/edit)
    sheet.appendRow([
      'RMK-DEMO-2026',
      'Demo Buyer',
      'buyer@example.com',
      'ACTIVE',
      '',
      '',
      '',
      '',
      'Hapus kolom DeviceHash untuk reset perangkat pembeli',
    ]);
  }
}

function jsonResponse(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function doGet() {
  return jsonResponse({
    ok: true,
    service: 'RemukVidraw License Server',
    timestamp: new Date().toISOString(),
  });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
  } catch (err) {
    return jsonResponse({
      ok: false,
      code: 'SERVER_BUSY',
      message: 'Server lisensi sedang sibuk, silakan coba 3 detik lagi.',
    });
  }

  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse({
        ok: false,
        code: 'BAD_REQUEST',
        message: 'Payload permintaan kosong.',
      });
    }

    var body = JSON.parse(e.postData.contents);
    var action = String(body.action || 'verify').trim();
    var licenseKey = String(body.licenseKey || '').trim().toUpperCase();
    var deviceHash = String(body.deviceHash || '').trim();
    var deviceInfo = String(body.deviceInfo || '').slice(0, 160);

    if (action !== 'verify') {
      return jsonResponse({
        ok: false,
        code: 'UNKNOWN_ACTION',
        message: 'Aksi tidak dikenali.',
      });
    }

    if (!licenseKey || !deviceHash) {
      return jsonResponse({
        ok: false,
        code: 'MISSING_FIELDS',
        message: 'Kode lisensi atau identitas browser tidak lengkap.',
      });
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(SHEET_NAME);
    if (!sheet) {
      initLicenseSheet();
      sheet = ss.getSheetByName(SHEET_NAME);
    }

    var rows = sheet.getDataRange().getValues();
    var nowIso = new Date().toISOString();

    for (var i = 1; i < rows.length; i++) {
      var rowKey = String(rows[i][0] || '').trim().toUpperCase();
      if (rowKey !== licenseKey) continue;

      var buyerName = String(rows[i][1] || 'Pembeli').trim();
      var status = String(rows[i][3] || '').trim().toUpperCase();
      var storedHash = String(rows[i][4] || '').trim();
      var rowNum = i + 1;

      if (status !== 'ACTIVE') {
        return jsonResponse({
          ok: false,
          code: 'LICENSE_SUSPENDED',
          message:
            status === 'EXPIRED'
              ? 'Masa aktif lisensi Anda telah berakhir. Hubungi admin untuk perpanjangan.'
              : 'Lisensi ini sedang dinonaktifkan oleh admin.',
        });
      }

      // Belum pernah dipakai -> Kunci ke browser/device ini
      if (!storedHash) {
        sheet.getRange(rowNum, 5).setValue(deviceHash); // DeviceHash
        sheet.getRange(rowNum, 6).setValue(nowIso); // ActivatedAt
        sheet.getRange(rowNum, 7).setValue(nowIso); // LastLogin
        sheet.getRange(rowNum, 8).setValue(deviceInfo); // DeviceInfo
        return jsonResponse({
          ok: true,
          code: 'ACTIVATED',
          firstActivation: true,
          buyerName: buyerName,
          message: 'Lisensi berhasil diaktifkan dan dikunci ke browser ini.',
        });
      }

      // Sudah terkunci -> cek apakah browser yang sama
      if (storedHash === deviceHash) {
        sheet.getRange(rowNum, 7).setValue(nowIso); // LastLogin
        if (deviceInfo) {
          sheet.getRange(rowNum, 8).setValue(deviceInfo);
        }
        return jsonResponse({
          ok: true,
          code: 'VERIFIED',
          firstActivation: false,
          buyerName: buyerName,
          message: 'Selamat datang kembali, ' + buyerName + '!',
        });
      }

      // Browser/device berbeda -> tolak
      return jsonResponse({
        ok: false,
        code: 'DEVICE_LOCKED',
        message:
          'Lisensi ini sudah terkunci di browser/perangkat lain. Hubungi admin untuk reset device.',
      });
    }

    return jsonResponse({
      ok: false,
      code: 'INVALID_KEY',
      message: 'Kode lisensi tidak ditemukan. Periksa kembali kode Anda.',
    });
  } catch (err) {
    return jsonResponse({
      ok: false,
      code: 'INTERNAL_ERROR',
      message: 'Terjadi kesalahan pada server lisensi: ' + String(err),
    });
  } finally {
    lock.releaseLock();
  }
}
