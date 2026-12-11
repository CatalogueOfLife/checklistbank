import { describe, expect, it } from "vitest";
import { archiveContentType, archiveUploadHeaders } from "./upload";

describe("archiveContentType", () => {
  it("takes the type of a data file from its extension", () => {
    expect(archiveContentType({ name: "NameUsage.csv", type: "text/csv" })).toBe("text/csv");
    // Windows calls a csv an Excel file, which the API would read as a spreadsheet
    expect(archiveContentType({ name: "NameUsage.CSV", type: "application/vnd.ms-excel" })).toBe("text/csv");
    expect(archiveContentType({ name: "Taxon.tsv", type: "" })).toBe("text/tab-separated-values");
    expect(archiveContentType({ name: "metadata.yml", type: "" })).toBe("text/yaml");
  });

  it("sends text trees as plain text", () => {
    expect(archiveContentType({ name: "abies.txtree", type: "" })).toBe("text/plain");
    expect(archiveContentType({ name: "abies.tree", type: "" })).toBe("text/plain");
  });

  it("knows archives and spreadsheets", () => {
    expect(archiveContentType({ name: "coldp.zip", type: "application/x-zip-compressed" })).toBe("application/zip");
    expect(archiveContentType({ name: "acef.tar.gz", type: "" })).toBe("application/gzip");
    expect(archiveContentType({ name: "list.xlsx", type: "" })).toBe(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
  });

  it("falls back to the type of the browser, then to a binary stream", () => {
    expect(archiveContentType({ name: "archive.dwca", type: "application/zip" })).toBe("application/zip");
    expect(archiveContentType({ name: "archive", type: "" })).toBe("application/octet-stream");
  });
});

describe("archiveUploadHeaders", () => {
  it("names the file", () => {
    expect(archiveUploadHeaders({ name: "NameUsage.csv", type: "" })).toEqual({
      "Content-Type": "text/csv",
      "X-File-Name": "NameUsage.csv",
    });
  });
});
