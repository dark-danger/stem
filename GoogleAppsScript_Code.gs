// STEM Statics — Google Sheets + Google Drive Auto-Sync Bridge
// Paste this entire script inside Google Sheet -> Extensions -> Apps Script -> Deploy as Web App

const SHEET_ID = '19CvC_ZHYGgEu1vRv_j28BAIcQcMKXEM66VysGr35iOE';
const ROOT_DRIVE_FOLDER_ID = '1w_7Wg62kmpL7kgEEGe539TD82geAT6-7';

function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents || '{}');

    if (data.action === 'ping') {
      const ss = SpreadsheetApp.openById(data.sheetId || SHEET_ID);
      const folder = DriveApp.getFolderById(data.driveFolderId || ROOT_DRIVE_FOLDER_ID);
      return jsonOut({
        ok: true,
        sheetTitle: ss.getName(),
        folderName: folder.getName(),
      });
    }

    let driveUrl = '';
    if (data.file && data.file.base64) {
      const rootFolder = DriveApp.getFolderById(data.driveFolderId || ROOT_DRIVE_FOLDER_ID);
      const subName = data.file.subfolder || 'Uploads';
      const targetFolder = getOrCreateSubfolder(rootFolder, subName);
      const bytes = Utilities.base64Decode(data.file.base64);
      const blob = Utilities.newBlob(bytes, data.file.mimeType || 'image/jpeg', data.file.name || 'upload.jpg');
      const created = targetFolder.createFile(blob);
      try {
        created.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      } catch (err) {}
      driveUrl = created.getUrl();
    }

    if (data.sheetName && Array.isArray(data.row)) {
      const ss = SpreadsheetApp.openById(data.sheetId || SHEET_ID);
      let sheet = ss.getSheetByName(data.sheetName);
      if (!sheet) {
        sheet = ss.insertSheet(data.sheetName);
        if (Array.isArray(data.headers) && data.headers.length) {
          sheet.appendRow(data.headers);
          sheet.getRange(1, 1, 1, data.headers.length).setFontWeight('bold');
        }
      }
      const rowValues = data.row.map((cell) => (cell === '__DRIVE_URL__' ? driveUrl : cell));
      sheet.appendRow(rowValues);
    }

    return jsonOut({ ok: true, driveUrl });
  } catch (err) {
    return jsonOut({ ok: false, error: err.message });
  }
}

function getOrCreateSubfolder(parent, name) {
  const iter = parent.getFoldersByName(name);
  return iter.hasNext() ? iter.next() : parent.createFolder(name);
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
