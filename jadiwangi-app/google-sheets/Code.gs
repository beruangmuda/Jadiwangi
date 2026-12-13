const REQUEST_LIMIT = 32 * 1024;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;
const PERIOD_PATTERN = /^[1-9]\d{3}-(?:0[1-9]|1[0-2])$/;

const PAYROLL_HEADERS = [
  'id', 'periode', 'nama', 'jabatan', 'gaji_pokok', 'tunjangan', 'uang_makan',
  'upah_setrika', 'upah_cuci', 'upah_antar', 'kasbon', 'diubah_pada', 'input_json',
];
const MONTH_HEADERS = ['periode', 'omzet', 'cakupan_gaji'];
const ARCHIVE_HEADERS = ['id', 'periode', 'nama', 'jabatan', 'gaji_kotor', 'gaji_bersih', 'sumber'];
const PAYROLL_AMOUNTS = ['baseSalary', 'allowance', 'meal', 'ironing', 'washing', 'delivery', 'cashAdvance'];

const INPUT_FIELDS = ['baseSalary', 'allowance', 'mealDays', 'ironingKg', 'washingKg', 'deliveryTrips', 'cashAdvance'];
const RATE_FIELDS = ['mealPerDay', 'ironingPerKg', 'washingPerKg', 'deliveryPerTrip'];

class BridgeError extends Error {}

function doPost(event) {
  try {
    const request = readRequest_(event);
    const properties = PropertiesService.getScriptProperties();
    const token = properties.getProperty('API_TOKEN');
    if (!TOKEN_PATTERN.test(token || '')) {
      throw new BridgeError('Koneksi Google Sheets belum dikonfigurasi.');
    }
    if (!tokensEqual_(request.token, token)) {
      throw new BridgeError('Token akses tidak valid.');
    }

    let profile;
    let payroll;
    let month;
    switch (request.action) {
      case 'list':
        break;
      case 'saveProfile':
        profile = readProfile_(request.profile);
        break;
      case 'savePayroll':
        payroll = readPayroll_(request.payroll);
        break;
      case 'saveMonth':
        month = readMonth_(request.month);
        break;
      default:
        throw new BridgeError('Aksi tidak dikenal.');
    }

    const spreadsheetId = properties.getProperty('SPREADSHEET_ID');
    if (!/^[A-Za-z0-9_-]{20,128}$/.test(spreadsheetId || '')) {
      throw new BridgeError('Koneksi Google Sheets belum dikonfigurasi.');
    }

    const lock = LockService.getScriptLock();
    if (!lock.tryLock(5000)) {
      throw new BridgeError('Google Sheets sedang digunakan. Coba lagi sebentar.');
    }
    try {
      const workbook = SpreadsheetApp.openById(spreadsheetId);
      const payrollSheet = selectSheet_(workbook, 'Penggajian', PAYROLL_HEADERS);
      const monthSheet = selectSheet_(workbook, 'Omzet', MONTH_HEADERS);
      const archiveSheet = selectSheet_(workbook, 'Arsip Gaji', ARCHIVE_HEADERS, true);
      const timeZone = workbook.getSpreadsheetTimeZone();
      let payrollRows = readRows_(payrollSheet, PAYROLL_HEADERS.length, row => payrollFromRow_(row, timeZone));
      let monthRows = readRows_(monthSheet, MONTH_HEADERS.length, row => monthFromRow_(row, timeZone));
      const archiveRows = archiveSheet
        ? readRows_(archiveSheet, ARCHIVE_HEADERS.length, row => archiveFromRow_(row, timeZone))
        : [];

      let employees = selectSheet_(workbook, 'Karyawan', ['profil_json'], true);
      if (!employees && profile) {
        employees = workbook.insertSheet('Karyawan');
        employees.getRange(1, 1).setValue('profil_json');
      }
      const profiles = employees ? readRows_(employees, 1, row => readProfile_(JSON.parse(row[0]))) : [];
      if (profile) {
        const match = profiles.find(entry => payrollKey_('',entry.value.name) === payrollKey_('',profile.name));
        if (request.create && match) throw new BridgeError('Nama karyawan sudah terdaftar.');
        if (!request.create && !match) throw new BridgeError('Profil karyawan belum terdaftar.');
        employees.getRange(availableRow_(employees, match), 1).setValue(JSON.stringify(profile));
        if (match) match.value = profile;
        else profiles.push({value: profile});
      }
      if (payroll) {
        savePayroll_(payrollSheet, payrollRows, archiveRows, payroll);
        SpreadsheetApp.flush();
        payrollRows = readRows_(payrollSheet, PAYROLL_HEADERS.length, row => payrollFromRow_(row, timeZone));
      }
      if (month) {
        saveMonth_(monthSheet, monthRows, month);
        SpreadsheetApp.flush();
        monthRows = readRows_(monthSheet, MONTH_HEADERS.length, row => monthFromRow_(row, timeZone));
      }

      return response_({
        ok: true,
        data: {
          profiles: profiles.map(entry => entry.value),
          payroll: payrollRows.map(entry => entry.value),
          months: monthRows.map(entry => entry.value),
          archives: archiveRows.map(entry => entry.value),
        },
      });
    } finally {
      lock.releaseLock();
    }
  } catch (error) {
    return response_({
      ok: false,
      error: error instanceof BridgeError ? error.message : 'Google Sheets tidak dapat diakses saat ini.',
    });
  }
}

function response_(result) {
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
}

function readRequest_(event) {
  const body = event && event.postData && event.postData.contents;
  const byteLength = Number(event && event.contentLength);
  if (typeof body !== 'string' || body.length > REQUEST_LIMIT || byteLength > REQUEST_LIMIT) {
    throw new BridgeError('Permintaan tidak valid atau terlalu besar.');
  }
  let request;
  try {
    request = JSON.parse(body);
  } catch {
    throw new BridgeError('Permintaan harus berupa JSON yang valid.');
  }
  if (!isRecord_(request)) throw new BridgeError('Permintaan tidak valid.');
  return request;
}

function tokensEqual_(received, expected) {
  const candidate = typeof received === 'string' ? received : '';
  let difference = candidate.length ^ expected.length;
  for (let index = 0; index < 128; index++) {
    difference |= (candidate.charCodeAt(index) || 0) ^ (expected.charCodeAt(index) || 0);
  }
  return difference === 0;
}

function isRecord_(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function readPeriod_(value) {
  if (typeof value !== 'string' || !PERIOD_PATTERN.test(value)) {
    throw new BridgeError('Periode harus menggunakan format YYYY-MM.');
  }
  return value;
}

function readText_(value, required) {
  if (typeof value !== 'string' || /[\u0000-\u001F\u007F]/.test(value)) {
    throw new BridgeError('Nama atau jabatan tidak valid.');
  }
  const text = value.trim().normalize('NFC');
  if (required && !text) throw new BridgeError('Isi nama pegawai.');
  return text;
}

function readRupiah_(value) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new BridgeError('Nominal harus berupa rupiah bulat, nol atau lebih.');
  }
  return value;
}

function readPayroll_(record) {
  if (!isRecord_(record)) throw new BridgeError('Data penggajian tidak lengkap.');
  const value = {
    month: readPeriod_(record.month),
    employee: readText_(record.employee, true),
    position: readText_(record.position === undefined ? '' : record.position, false),
  };
  for (const field of PAYROLL_AMOUNTS) value[field] = readRupiah_(record[field]);
  return Object.assign(value, readOptionalCalculation_(record));
}

function readMonth_(record) {
  if (!isRecord_(record) || typeof record.payrollComplete !== 'boolean') {
    throw new BridgeError('Tentukan cakupan penggajian pada periode ini.');
  }
  return {
    month: readPeriod_(record.month),
    revenue: record.revenue === null ? null : readRupiah_(record.revenue),
    payrollComplete: record.payrollComplete,
  };
}

function readOptionalCalculation_(record) {
  const calculation = {};
  if (record.input !== undefined) calculation.input = readCalculationFields_(record.input, INPUT_FIELDS);
  if (record.rates !== undefined) calculation.rates = readCalculationFields_(record.rates, RATE_FIELDS);
  return calculation;
}

function readCalculationFields_(value, fields) {
  if (!isRecord_(value)) throw new BridgeError('Rincian perhitungan gaji tidak valid.');
  const details = {};
  for (const field of fields) {
    const item = value[field];
    const whole = field === 'mealDays' || field === 'deliveryTrips';
    if (!isCalculationNumber_(item, whole)) {
      throw new BridgeError('Rincian perhitungan gaji tidak valid.');
    }
    details[field] = item;
  }
  return details;
}

function isCalculationNumber_(value, whole) {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER
      && (!whole || Number.isInteger(value));
  }
  if (typeof value !== 'string' || value.length > 128) return false;
  const text = value.trim().replace(/^rp\.?\s*/i, '');
  let normalized;
  if (/^[1-9]\d{0,2}(?:\.\d{3})+(?:,\d+)?$/.test(text)) {
    normalized = text.replace(/\./g, '').replace(',', '.');
  } else if (/^(?:\d+|\d*[.,]\d+)$/.test(text)) {
    normalized = text.replace(',', '.');
  } else {
    return false;
  }
  return Number(normalized) <= Number.MAX_SAFE_INTEGER
    && (!whole || !normalized.includes('.') || /\.0+$/.test(normalized));
}

function selectSheet_(workbook, name, expected, optional = false) {
  const sheet = workbook.getSheetByName(name);
  if (!sheet && optional) return null;
  if (!sheet) throw new BridgeError('Sheet ' + name + ' belum tersedia.');
  const header = sheet.getRange(1, 1, 1, expected.length).getValues()[0];
  if (expected.some((value, index) => value !== header[index])) {
    throw new BridgeError('Header pada sheet ' + name + ' tidak sesuai.');
  }
  return sheet;
}

function isBlankCell_(value) {
  return value === '' || value === null;
}

function readRows_(sheet, width, parse) {
  const count = sheet.getLastRow() - 1;
  if (count <= 0) return [];
  const values = sheet.getRange(2, 1, count, width).getValues();
  const entries = [];
  values.forEach((row, index) => {
    if (!row.every(isBlankCell_)) entries.push({ row: index + 2, value: parse(row) });
  });
  return entries;
}

function sheetPeriod_(value, timeZone) {
  if (Object.prototype.toString.call(value) === '[object Date]') {
    return readPeriod_(Utilities.formatDate(value, timeZone, 'yyyy-MM'));
  }
  return readPeriod_(value);
}

function payrollFromRow_(row, timeZone) {
  const record = {
    month: sheetPeriod_(row[1], timeZone),
    employee: readText_(row[2], true),
    position: readText_(row[3] === null ? '' : row[3], false),
  };
  record.id = typeof row[0] === 'string' && row[0].trim()
    ? row[0]
    : idForPayroll_(record.month, record.employee);
  PAYROLL_AMOUNTS.forEach((field, index) => {
    record[field] = readRupiah_(row[index + 4]);
  });

  if (typeof row[12] === 'string' && row[12]) {
    try {
      const calculation = JSON.parse(row[12]);
      if (isRecord_(calculation)) Object.assign(record, readOptionalCalculation_(calculation));
    } catch {
      // The stored amount columns still provide the payroll record.
    }
  }
  return record;
}

function monthFromRow_(row, timeZone) {
  return readMonth_({
    month: sheetPeriod_(row[0], timeZone),
    revenue: isBlankCell_(row[1]) ? null : row[1],
    payrollComplete: row[2] === 'lengkap',
  });
}

function archiveFromRow_(row, timeZone) {
  if (!Number.isSafeInteger(row[5])) {
    throw new BridgeError('Gaji bersih pada arsip harus berupa rupiah bulat.');
  }
  const month = sheetPeriod_(row[1], timeZone);
  const employee = readText_(row[2], true);
  return {
    id: typeof row[0] === 'string' && row[0].trim() ? row[0] : 'archive-' + idForPayroll_(month, employee),
    month,
    employee,
    position: readText_(row[3] === null ? '' : row[3], false),
    gross: readRupiah_(row[4]),
    net: row[5],
    source: typeof row[6] === 'string' ? row[6].trim() : '',
  };
}

function payrollKey_(month, employee) {
  const name = employee.normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ').trim();
  return month + ':' + name;
}

function idForPayroll_(month, employee) {
  const digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    payrollKey_(month, employee),
    Utilities.Charset.UTF_8,
  );
  return 'payroll-' + Utilities.base64EncodeWebSafe(digest).replace(/=+$/, '');
}

function safeTextCell_(text) {
  return /^[=+\-@']/.test(text) ? "'" + text : text;
}

function availableRow_(sheet, existing) {
  if (existing) return existing.row;
  const row = sheet.getLastRow() + 1;
  const max = sheet.getMaxRows();
  if (row > max) sheet.insertRowsAfter(max, row - max);
  return row;
}

function savePayroll_(sheet, rows, archives, record) {
  const key = payrollKey_(record.month, record.employee);
  const existing = rows.find(entry => payrollKey_(entry.value.month, entry.value.employee) === key);
  if (!existing && archives.some(entry => payrollKey_(entry.value.month, entry.value.employee) === key)) {
    throw new BridgeError('Slip ini sudah tercatat di arsip untuk bulan tersebut.');
  }
  const row = availableRow_(sheet, existing);
  const id = existing ? existing.value.id : idForPayroll_(record.month, record.employee);
  const calculation = record.input || record.rates
    ? JSON.stringify({ input: record.input, rates: record.rates })
    : '';
  sheet.getRange(row, 1, 1, 4).setNumberFormat('@');
  sheet.getRange(row, 13, 1, 1).setNumberFormat('@');
  sheet.getRange(row, 1, 1, PAYROLL_HEADERS.length).setValues([[
    safeTextCell_(id),
    record.month,
    safeTextCell_(record.employee),
    safeTextCell_(record.position),
    ...PAYROLL_AMOUNTS.map(field => record[field]),
    new Date().toISOString(),
    calculation,
  ]]);
}

function saveMonth_(sheet, rows, record) {
  const existing = rows.find(entry => entry.value.month === record.month);
  const row = availableRow_(sheet, existing);
  sheet.getRange(row, 1, 1, 1).setNumberFormat('@');
  sheet.getRange(row, 1, 1, MONTH_HEADERS.length).setValues([[
    record.month,
    record.revenue === null ? '' : record.revenue,
    record.payrollComplete ? 'lengkap' : 'parsial',
  ]]);
}

function readProfile_(p) {
  if (!isRecord_(p) || !Array.isArray(p.enabled) || !p.enabled.length ||
      p.enabled.some(key => !INPUT_FIELDS.includes(key))) throw new BridgeError('Pilih komponen gaji yang valid.');
  return {name: readText_(p.name,true), position: readText_(p.position,true),
    enabled: [...new Set(p.enabled)], baseSalary: readRupiah_(p.baseSalary),
    allowance: readRupiah_(p.allowance), rates: readCalculationFields_(p.rates,RATE_FIELDS)};
}
