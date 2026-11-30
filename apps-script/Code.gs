/**
 * RemukVidraw — Simple License & Browser Device-Lock (Google Sheets + Apps Script)
 *
 * Struktur Sheet (4 Kolom Saja):
 *   A: Lisensi  |  B: Nama  |  C: Active (Checkbox)  |  D: Device
 *
 * Fitur Manajemen di Google Sheet:
 * - Menu "RemukVidraw" otomatis muncul di toolbar Google Sheet:
 *   1. Setup / Rapikan Sheet
 *   2. + Generate 1 Lisensi (langsung isi Nama & dapat kode siap copy)
 *   3. + Generate Banyak Lisensi (Batch untuk stok jualan)
 *   4. Reset Device (Baris Terpilih)
 * - Auto-Generate: Cukup ketik Nama di kolom B baris kosong -> kode lisensi & checkbox Active terisi otomatis!
 *
 * Cara Update Deployment (agar URL Web App TETAP SAMA):
 *   Extensions -> Apps Script -> Paste kode ini -> Save ->
 *   Deploy -> Manage deployments -> ikon pensil (Edit) -> Version: New version -> Deploy.
 */

var SHEET_NAME = 'Licenses';
var HEADERS = ['Lisensi', 'Nama', 'Active', 'Device'];
var KEY_PREFIX = 'RMK';
var KEY_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Tanpa O/0/I/1 agar mudah dibaca

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('RemukVidraw')
    .addItem('+ Generate 1 Lisensi', 'menuGenerateSingleLicense')
    .addItem('+ Generate Banyak Lisensi', 'menuGenerateBatchLicenses')
    .addSeparator()
    .addItem('Reset Device (Baris Terpilih)', 'menuResetSelectedDevice')
    .addSeparator()
    .addItem('Setup / Rapikan Sheet', 'initLicenseSheet')
    .addToUi();
}

/**
 * Auto-isi kode lisensi & checkbox Active saat admin mengetik Nama di kolom B baris baru.
 */
function onEdit(e) {
  if (!e || !e.range) return;
  var sheet = e.range.getSheet();
  if (sheet.getName() !== SHEET_NAME) return;

  var row = e.range.getRow();
  var col = e.range.getColumn();
  if (row < 2 || col !== 2) return; // Hanya pantau kolom B (Nama)

  var nama = String(e.range.getValue() || '').trim();
  if (!nama) return;

  var keyCell = sheet.getRange(row, 1);
  if (!String(keyCell.getValue() || '').trim()) {
    var existing = getExistingKeySet(sheet);
    keyCell.setValue(createUniqueLicenseKey(existing));
  }

  var activeCell = sheet.getRange(row, 3);
  if (activeCell.getValue() === '' || activeCell.getValue() === null) {
    activeCell.insertCheckboxes();
    activeCell.setValue(true);
  }
}

function getOrCreateSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
  }
  return sheet;
}

/**
 * Menyiapkan sheet 4 kolom yang rapi: Lisensi | Nama | Active | Device
 */
function initLicenseSheet() {
  var sheet = getOrCreateSheet();

  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
  } else {
    // Rapikan header jadi 4 kolom saja
    sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
    var extraCols = sheet.getMaxColumns() - HEADERS.length;
    if (extraCols > 0 && sheet.getLastColumn() > HEADERS.length) {
      sheet.getRange(1, HEADERS.length + 1, sheet.getMaxRows(), extraCols).clearContent();
    }
  }

  // Styling header & freeze row 1
  sheet.setFrozenRows(1);
  sheet
    .getRange(1, 1, 1, HEADERS.length)
    .setFontWeight('bold')
    .setBackground('#0F172A')
    .setFontColor('#FFFFFF')
    .setHorizontalAlignment('center');

  // Lebar kolom enak dilihat
  sheet.setColumnWidth(1, 190); // Lisensi
  sheet.setColumnWidth(2, 180); // Nama
  sheet.setColumnWidth(3, 85);  // Active
  sheet.setColumnWidth(4, 280); // Device

  // Tambahkan checkbox di kolom Active untuk baris yang ada
  var lastRow = sheet.getLastRow();
  if (lastRow >= 2) {
    var activeRange = sheet.getRange(2, 3, lastRow - 1, 1);
    var vals = activeRange.getValues();
    for (var i = 0; i < vals.length; i++) {
      vals[i][0] = isRowActiveValue(vals[i][0]);
    }
    activeRange.insertCheckboxes();
    activeRange.setValues(vals);
  }
}

function randomBlock(len) {
  var out = '';
  for (var i = 0; i < len; i++) {
    out += KEY_CHARS.charAt(Math.floor(Math.random() * KEY_CHARS.length));
  }
  return out;
}

function getExistingKeySet(sheet) {
  var set = {};
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return set;
  var values = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (var i = 0; i < values.length; i++) {
    var k = String(values[i][0] || '').trim().toUpperCase();
    if (k) set[k] = true;
  }
  return set;
}

function createUniqueLicenseKey(existingSet) {
  for (var attempt = 0; attempt < 50; attempt++) {
    var key = KEY_PREFIX + '-' + randomBlock(4) + '-' + randomBlock(4);
    if (!existingSet[key]) {
      existingSet[key] = true;
      return key;
    }
  }
  return KEY_PREFIX + '-' + randomBlock(4) + '-' + String(Date.now()).slice(-4);
}

function isRowActiveValue(val) {
  if (val === true) return true;
  var s = String(val || '').trim().toUpperCase();
  return s === 'TRUE' || s === 'ACTIVE' || s === 'AKTIF' || s === 'YA' || s === 'YES' || s === '1';
}

function menuGenerateSingleLicense() {
  var ui = SpreadsheetApp.getUi();
  var resp = ui.prompt(
    'Generate 1 Lisensi Baru',
    'Masukkan Nama Pembeli (boleh dikosongkan):',
    ui.ButtonSet.OK_CANCEL
  );
  if (resp.getSelectedButton() !== ui.Button.OK) return;

  var buyerName = String(resp.getResponseText() || '').trim();
  var sheet = getOrCreateSheet();
  if (sheet.getLastRow() === 0) initLicenseSheet();

  var existing = getExistingKeySet(sheet);
  var newKey = createUniqueLicenseKey(existing);
  var nextRow = sheet.getLastRow() + 1;

  sheet.getRange(nextRow, 1, 1, 4).setValues([[newKey, buyerName, true, '']]);
  sheet.getRange(nextRow, 3).insertCheckboxes().setValue(true);

  ui.alert('Lisensi Berhasil Dibuat', 'Kode Lisensi:\n\n' + newKey, ui.ButtonSet.OK);
}

function menuGenerateBatchLicenses() {
  var ui = SpreadsheetApp.getUi();
  var resp = ui.prompt(
    'Generate Banyak Lisensi',
    'Mau buat berapa lisensi sekaligus? (1 - 100):',
    ui.ButtonSet.OK_CANCEL
  );
  if (resp.getSelectedButton() !== ui.Button.OK) return;

  var count = parseInt(String(resp.getResponseText() || '').trim(), 10);
  if (isNaN(count) || count < 1 || count > 100) {
    ui.alert('Masukkan angka antara 1 sampai 100.');
    return;
  }

  var sheet = getOrCreateSheet();
  if (sheet.getLastRow() === 0) initLicenseSheet();

  var existing = getExistingKeySet(sheet);
  var startRow = sheet.getLastRow() + 1;
  var newRows = [];
  for (var i = 0; i < count; i++) {
    newRows.push([createUniqueLicenseKey(existing), '', true, '']);
  }

  sheet.getRange(startRow, 1, count, 4).setValues(newRows);
  sheet.getRange(startRow, 3, count, 1).insertCheckboxes().setValue(true);

  ui.alert('Berhasil membuat ' + count + ' kode lisensi baru!');
}

function menuResetSelectedDevice() {
  var ui = SpreadsheetApp.getUi();
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  if (sheet.getName() !== SHEET_NAME) {
    ui.alert('Pindah ke tab "' + SHEET_NAME + '" terlebih dahulu.');
    return;
  }

  var range = sheet.getActiveRange();
  if (!range || range.getRow() < 2) {
    ui.alert('Pilih minimal 1 baris lisensi (baris 2 ke bawah) yang mau di-reset.');
    return;
  }

  var startRow = range.getRow();
  var numRows = range.getNumRows();
  sheet.getRange(startRow, 4, numRows, 1).clearContent();
  ui.alert('Device berhasil di-reset untuk ' + numRows + ' baris terpilih.');
}

// ============================================================
// WEB APP ENDPOINT (Dipanggil oleh RemukVidraw saat login)
// ============================================================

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
      message: 'Server lisensi sedang sibuk, coba beberapa detik lagi.',
    });
  }

  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse({
        ok: false,
        code: 'BAD_REQUEST',
        message: 'Permintaan tidak valid.',
      });
    }

    var body = JSON.parse(e.postData.contents);
    var action = String(body.action || 'verify').trim();
    var licenseKey = String(body.licenseKey || '').trim().toUpperCase();
    var deviceHash = String(body.deviceHash || '').trim();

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
        message: 'Kode lisensi tidak lengkap.',
      });
    }

    var sheet = getOrCreateSheet();
    if (sheet.getLastRow() === 0) {
      initLicenseSheet();
    }

    var rows = sheet.getDataRange().getValues();

    for (var i = 1; i < rows.length; i++) {
      var rowKey = String(rows[i][0] || '').trim().toUpperCase();
      if (rowKey !== licenseKey) continue;

      var buyerName = String(rows[i][1] || 'Member').trim();
      var isActive = isRowActiveValue(rows[i][2]);
      var storedDevice = String(rows[i][3] || '').trim();
      var rowNum = i + 1;

      if (!isActive) {
        return jsonResponse({
          ok: false,
          code: 'LICENSE_SUSPENDED',
          message: 'Lisensi ini sedang tidak aktif. Hubungi admin.',
        });
      }

      // Belum pernah dipakai -> Kunci ke browser/device ini
      if (!storedDevice) {
        sheet.getRange(rowNum, 4).setValue(deviceHash);
        return jsonResponse({
          ok: true,
          code: 'ACTIVATED',
          firstActivation: true,
          buyerName: buyerName,
          message: 'Lisensi aktif dan terkunci di browser ini.',
        });
      }

      // Sudah terkunci -> cocokkan device
      if (storedDevice === deviceHash) {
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
        message: 'Lisensi ini sudah dipakai di perangkat lain. Hubungi admin untuk reset.',
      });
    }

    return jsonResponse({
      ok: false,
      code: 'INVALID_KEY',
      message: 'Kode lisensi tidak ditemukan.',
    });
  } catch (err) {
    return jsonResponse({
      ok: false,
      code: 'INTERNAL_ERROR',
      message: 'Terjadi kesalahan server: ' + String(err),
    });
  } finally {
    lock.releaseLock();
  }
}
