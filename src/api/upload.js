// The content type picks the method of the importer and validator that takes an
// upload: a single data file is zipped under its name, which tells the importer
// the ColDP entity of a lone NameUsage.csv (#1771), spreadsheets are read sheet
// by sheet and archives are kept as they are. Browsers don't agree on the types:
// Windows calls a .csv application/vnd.ms-excel, and .tree or .txtree files get
// none. So the extension decides where it is known.
const TYPES = {
  csv: "text/csv",
  tsv: "text/tab-separated-values",
  tab: "text/tab-separated-values",
  txt: "text/plain",
  text: "text/plain",
  tree: "text/plain",
  txtree: "text/plain",
  yaml: "text/yaml",
  yml: "text/yaml",
  zip: "application/zip",
  gz: "application/gzip",
  tgz: "application/gzip",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

export const archiveContentType = (file) => {
  const name = (file?.name || "").toLowerCase();
  const dot = name.lastIndexOf(".");
  const ext = dot < 0 ? "" : name.substring(dot + 1);
  return TYPES[ext] || file?.type || "application/octet-stream";
};

// headers to post a data file or archive to the importer or validator
export const archiveUploadHeaders = (file) => ({
  "Content-Type": archiveContentType(file),
  "X-File-Name": file.name,
});
